// ============================================================================
// PEA SMART GRID — 30-SECOND DIGITAL KYT & ZERO ACCIDENT LOG (scada-kyt-guard.js)
// เช็กลิสต์ความปลอดภัยก่อนปฏิบัติงาน 30 วินาที + AI ตรวจสอบการสวมอุปกรณ์ PPE
// และจุดไม่ปลอดภัยจากภาพถ่ายช่างหน้างาน พร้อมทะเบียนหลักฐานมาตรฐานความปลอดภัย
// ============================================================================
(function () {
    'use strict';

    const STORAGE_KEY_KYT_LOGS = 'elec_kyt_zero_accident_logs_v1';
    const TECH_LOC_MAP_KEY = 'elec_tech_locations_map';
    const CLOUD_SHARD_PREFIX = '__KYT_ZERO_ACCIDENT__';
    const BROADCAST_CHANNEL_NAME = 'pea_kyt_zero_accident_sync_v1';
    const SHARED_GROUP_AI_KEY_PREFIX = 'elec_pm_ai_vision_key_v1__';
    const STATIC_HOST_VISION_MODELS = [
        'gemini-4-hydrogen',
        'gemini-3.8-flash',
        'gemini-3.5-flash-lite',
        'gemini-3.6-flash',
        'gemini-3.1-flash-lite'
    ];
    const resolvedKytModelsByKeyCache = new Map();
    const unsupportedKytModels = new Set();
    const MAX_STORED_LOGS = 250;

    async function resolveAvailableKytVisionModels(apiKey) {
        const keyTag = String(apiKey || '').slice(-10);
        const filterUnsupported = (list) => list.filter((m) => !unsupportedKytModels.has(`${keyTag}:${m}`));
        if (resolvedKytModelsByKeyCache.has(keyTag)) {
            const cached = filterUnsupported(resolvedKytModelsByKeyCache.get(keyTag));
            if (cached.length > 0) return cached;
        }
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null;
        try {
            const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
                headers: { 'x-goog-api-key': apiKey },
                signal: ctrl ? ctrl.signal : undefined
            });
            const data = await res.json().catch(() => null);
            if (res.status === 400 || res.status === 401 || res.status === 403) {
                const errMsg = String(data?.error?.message || '');
                if (
                    res.status === 401 ||
                    /API_KEY_INVALID|API key not valid|key expired|UNAUTHENTICATED|PERMISSION_DENIED|API_KEY_HTTP_REFERRER_BLOCKED|Requests from referer/i.test(errMsg)
                ) {
                    throw new Error('คีย์ AI ประจำกลุ่มไม่ถูกต้อง ถูกจำกัดสิทธิ์โดเมน หรือหมดอายุ กรุณาตรวจสอบคีย์ในระบบผู้ช่วยเสียงสด/แผนงาน PM');
                }
            }
            if (res.ok && Array.isArray(data?.models)) {
                const candidates = [];
                data.models.forEach((m) => {
                    if (!Array.isArray(m?.supportedGenerationMethods) || !m.supportedGenerationMethods.includes('generateContent')) return;
                    const id = String(m.name || '').replace(/^models\//, '').trim();
                    const lowerId = id.toLowerCase();
                    if (/^gemini-4-hydrogen(-preview)?$/i.test(id)) {
                        candidates.push({ id, score: lowerId.endsWith('-preview') ? 1480 : 1500 });
                        return;
                    }
                    const flashMatch = id.match(/^gemini-(\d+(?:\.\d+)?)-flash(-lite)?(-preview)?$/i);
                    if (flashMatch) {
                        const ver = parseFloat(flashMatch[1]);
                        if (isNaN(ver) || ver < 3 || lowerId === 'gemini-3.5-flash') return;
                        const isLite = Boolean(flashMatch[2]);
                        const isPreview = Boolean(flashMatch[3]);
                        const fastLiteBonus = lowerId === 'gemini-3.5-flash-lite' ? 25 : 0;
                        candidates.push({
                            id,
                            score: 1000 + (ver * 100) + (isPreview ? -40 : 20) + (isLite ? 5 : 15) + fastLiteBonus
                        });
                        return;
                    }
                    if (/^gemini-4-(?:neon|argon|carbon)$/i.test(id)) {
                        candidates.push({ id, score: 1180 });
                    }
                });
                candidates.sort((a, b) => b.score - a.score);
                const ordered = candidates.map((c) => c.id);
                if (ordered.length > 0) {
                    resolvedKytModelsByKeyCache.set(keyTag, ordered);
                    const validOrdered = filterUnsupported(ordered);
                    if (validOrdered.length > 0) return validOrdered;
                }
            }
        } catch (err) {
            if (/คีย์ AI ประจำกลุ่มไม่ถูกต้อง/.test(String(err?.message || ''))) throw err;
        } finally {
            if (timer) clearTimeout(timer);
        }
        const fallback = filterUnsupported(STATIC_HOST_VISION_MODELS);
        return fallback.length > 0 ? fallback : STATIC_HOST_VISION_MODELS;
    }

    // ========================================================================
    // 1. PURE DOMAIN DEFINITIONS & VALIDATION (Testable in Node.js via globalThis.__peaKytCore)
    // ========================================================================
    const KYT_WORK_TYPES = {
        hv_line: {
            key: 'hv_line',
            label: 'งานระบบจำหน่ายแรงสูง 22kV / 115kV (ซ่อมสาย / เปลี่ยนอุปกรณ์)',
            shortLabel: 'แรงสูง 22/115kV',
            requiresGrounding: true
        },
        pm_outage: {
            key: 'pm_outage',
            label: 'งานดับไฟบำรุงรักษาตามแผน (PM / ปรับปรุงระบบจำหน่าย)',
            shortLabel: 'แผนงานดับไฟ PM',
            requiresGrounding: true
        },
        fault_repair: {
            key: 'fault_repair',
            label: 'งานแก้ไขกระแสไฟฟ้าขัดข้อง / หม้อแปลง / ฟิวส์ขาด',
            shortLabel: 'แก้ไฟขัดข้อง/หม้อแปลง',
            requiresGrounding: true
        },
        tree_hotline: {
            key: 'tree_hotline',
            label: 'งานตัดต้นไม้ใกล้แนวสาย / งานกระเช้า / บำรุงรักษาทั่วไป',
            shortLabel: 'ตัดต้นไม้/กระเช้า',
            requiresGrounding: false
        }
    };

    const KYT_CHECKLIST_STEPS = [
        {
            id: 'isolate_loto',
            stepNo: '01',
            title: 'ปลดแหล่งจ่ายไฟและแขวนป้ายห้ามสับ (Isolate & LOTO)',
            detail: 'ปลดสวิตช์/ดรอปเอาท์ฟิวส์เห็นจุดตัดชัดเจน แจ้งศูนย์สั่งการ และแขวนป้ายล็อก LOTO เรียบร้อย'
        },
        {
            id: 'check_zero_voltage',
            stepNo: '02',
            title: 'เช็กไฟไร้แรงดันและระวังไฟย้อนกลับ (Verify Zero Voltage)',
            detail: 'ใช้เครื่องตรวจวัดแรงดันเช็กไร้ไฟครบทุกเฟส และระวังกระแสไฟย้อนจาก Solar Rooftop / เครื่องปั่นไฟ'
        },
        {
            id: 'temp_grounding',
            stepNo: '03',
            title: 'ติดตั้งสายดินชั่วคราว (Temporary Grounding)',
            detail: 'ต่อกราวด์ชั่วคราวครอบคลุมด้านต้นทางและท้ายทางของจุดปฏิบัติงาน (หรือยืนยันมาตรการฉนวนงานแรงต่ำ)'
        },
        {
            id: 'wear_full_ppe',
            stepNo: '04',
            title: 'สวมอุปกรณ์ PPE ครบถ้วนพร้อมขึ้นปฏิบัติงาน',
            detail: 'หมวกนิรภัยรัดสายคาง ถุงมือกันไฟฟ้า ชุดปฏิบัติงาน/เสื้อสะท้อนแสง เข็มขัดกันตก และรองเท้าเซฟตี้'
        },
        {
            id: 'barricade_traffic',
            stepNo: '05',
            title: 'กั้นเขตพื้นที่ปฏิบัติงานและกรวยจราจร (Workzone Safety)',
            detail: 'วางกรวยยาง ป้ายเตือนไฟกะพริบ กันประชาชนออกจากรัศมีอันตราย และตกลงสัญญาณมือในทีม'
        }
    ];

    const KYT_HAZARD_TAGS = [
        'ระวังไฟย้อนจาก Solar Rooftop / เครื่องกำเนิดไฟลูกค้า',
        'ทำงานบนที่สูง / เสาไฟริมทางลาดชัน ระวังพลัดตก',
        'ติดผิวจราจรรถวิ่งเร็ว ต้องมีผู้เฝ้าระวังจราจร',
        'ใกล้แนวสายข้างเคียงที่ยังมีไฟ (Live Adjacent Circuit)',
        'กิ่งไม้พาดสาย / รังแมลงหรือสัตว์มีพิษบนเสา',
        'สภาพอากาศชื้น / ลมแรง ต้องหยุดทันทีหากมีฟ้าคะนอง'
    ];

    const PPE_STATUS_META = {
        pass: { label: 'ครบถ้วนปลอดภัย', tone: 'emerald' },
        warning: { label: 'ควรปรับปรุงให้รัดกุม', tone: 'amber' },
        missing: { label: 'ไม่พบ / ขาดอุปกรณ์สำคัญ', tone: 'rose' },
        not_visible: { label: 'มุมภาพมองไม่เห็น (ให้ตรวจซ้ำ)', tone: 'slate' }
    };

    const OVERALL_AI_META = {
        PASS: { label: 'AI ตรวจผ่านเกณฑ์มาตรฐาน PPE', tone: 'emerald' },
        NEEDS_FIX: { label: 'AI พบจุดไม่ปลอดภัย ต้องแก้ไขก่อนเริ่มงาน', tone: 'rose' },
        INVALID_PHOTO: { label: 'ภาพไม่ชัดเจน / ไม่พบช่างในภาพ', tone: 'amber' }
    };

    function escapeHtmlSafe(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function normalizeAiPpeInspectionResult(raw) {
        if (!raw || typeof raw !== 'object') return null;
        const overallStatus = ['PASS', 'NEEDS_FIX', 'INVALID_PHOTO'].includes(raw.overallStatus)
            ? raw.overallStatus
            : 'NEEDS_FIX';
        const validSt = new Set(['pass', 'warning', 'missing', 'not_visible']);
        const ppeItems = Array.isArray(raw.ppeItems)
            ? raw.ppeItems.map((it) => ({
                itemKey: String(it?.itemKey || 'ppe').trim(),
                itemLabel: String(it?.itemLabel || 'อุปกรณ์ PPE').trim(),
                status: validSt.has(String(it?.status)) ? String(it?.status) : 'warning',
                observation: String(it?.observation || '-').trim()
            }))
            : [];
        const unsafeFindings = Array.isArray(raw.unsafeFindings)
            ? raw.unsafeFindings.map((x) => String(x || '').trim()).filter(Boolean)
            : [];
        const recommendations = Array.isArray(raw.recommendations)
            ? raw.recommendations.map((x) => String(x || '').trim()).filter(Boolean)
            : [];
        return {
            overallStatus,
            personCount: Math.max(0, Number.isFinite(Number(raw.personCount)) ? Math.round(Number(raw.personCount)) : 0),
            summary: String(raw.summary || '').trim(),
            ppeItems,
            unsafeFindings,
            recommendations,
            inspectedAt: String(raw.inspectedAt || new Date().toISOString())
        };
    }

    function validateKytSubmissionInput(input) {
        const raw = input && typeof input === 'object' ? input : {};
        const leaderName = String(raw.leaderName || '').trim();
        if (!leaderName) {
            return { ok: false, error: 'กรุณาระบุชื่อหัวหน้าชุดหรือช่างผู้ยืนยันความปลอดภัย' };
        }

        const jobRef = String(raw.jobRef || '').trim();
        if (!jobRef) {
            return { ok: false, error: 'กรุณาระบุชื่องาน / รหัสวงจร / เลขใบงาน หรือแผน PM ก่อนบันทึก' };
        }

        const workType = KYT_WORK_TYPES[raw.workType] ? raw.workType : 'hv_line';
        const checkedSet = new Set(Array.isArray(raw.checkedStepIds) ? raw.checkedStepIds.map(String) : []);
        const missingSteps = KYT_CHECKLIST_STEPS.filter((s) => !checkedSet.has(s.id));
        if (missingSteps.length > 0) {
            return {
                ok: false,
                error: `กรุณากดยืนยันขั้นตอนความปลอดภัยให้ครบทั้ง 5 ข้อ (ยังขาดข้อ ${missingSteps.map((s) => s.stepNo).join(', ')})`
            };
        }

        const photoDataUrl = String(raw.photoDataUrl || '').trim();
        if (!photoDataUrl || !/^data:image\/(?:jpeg|png|webp);base64,/i.test(photoDataUrl)) {
            return {
                ok: false,
                error: 'กรุณาถ่ายหรือแนบรูปช่างสวมอุปกรณ์ PPE หน้างาน 1 ภาพ เพื่อเก็บเป็นหลักฐานมาตรฐานความปลอดภัย'
            };
        }

        const aiResult = normalizeAiPpeInspectionResult(raw.aiInspection);
        if (!aiResult) {
            return {
                ok: false,
                error: 'กรุณากดปุ่ม "ให้ AI ตรวจสอบอุปกรณ์ PPE จากภาพ" ก่อนบันทึกหลักฐานเริ่มปฏิบัติงาน'
            };
        }

        if (aiResult.overallStatus === 'INVALID_PHOTO') {
            return {
                ok: false,
                error: 'AI ไม่พบบุคลากรช่างในภาพหรือภาพไม่ชัดเจน กรุณาถ่ายภาพช่างสวมอุปกรณ์ PPE หน้างานใหม่'
            };
        }

        const correctiveAck = Boolean(raw.correctiveConfirmed);
        const correctiveNote = String(raw.correctiveNote || '').trim();
        if (aiResult.overallStatus === 'NEEDS_FIX' && !correctiveAck) {
            return {
                ok: false,
                error: 'AI พบจุดที่ไม่ปลอดภัย กรุณาถ่ายภาพใหม่หลังสวม PPE ครบ หรือกดยืนยันว่าได้แก้ไขตามคำแนะนำ AI เรียบร้อยแล้วก่อนเริ่มงาน'
            };
        }

        const latRaw = raw.lat !== '' && raw.lat !== null && raw.lat !== undefined ? Number(raw.lat) : null;
        const lonRaw = raw.lon !== '' && raw.lon !== null && raw.lon !== undefined ? Number(raw.lon) : null;
        const hasValidCoords =
            latRaw !== null &&
            lonRaw !== null &&
            Number.isFinite(latRaw) &&
            Number.isFinite(lonRaw) &&
            Math.abs(latRaw) <= 90 &&
            Math.abs(lonRaw) <= 180;

        const hazards = Array.isArray(raw.selectedHazards)
            ? raw.selectedHazards.map((h) => String(h || '').trim()).filter(Boolean)
            : [];

        const nowIso = new Date().toISOString();
        const clearanceStatus = aiResult.overallStatus === 'PASS' ? 'CLEARED_PASS' : 'CLEARED_AFTER_FIX';

        return {
            ok: true,
            record: {
                id: String(raw.id || `kyt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
                createdAt: String(raw.createdAt || nowIso),
                updatedAt: nowIso,
                ownerGroup: String(raw.ownerGroup || 'กฟส.บึง').trim(),
                leaderName,
                teamCount: Math.max(1, Math.min(50, Math.round(Number(raw.teamCount) || 1))),
                workType,
                jobRef,
                linkedSourceType: String(raw.linkedSourceType || 'manual').trim(),
                linkedSourceId: String(raw.linkedSourceId || '').trim(),
                feeder: String(raw.feeder || '').trim().toUpperCase(),
                lat: hasValidCoords ? Number(latRaw.toFixed(6)) : null,
                lon: hasValidCoords ? Number(lonRaw.toFixed(6)) : null,
                checkedStepIds: KYT_CHECKLIST_STEPS.map((s) => s.id),
                selectedHazards: hazards,
                correctiveConfirmed: correctiveAck,
                correctiveNote,
                clearanceStatus,
                photoThumbDataUrl: String(raw.photoThumbDataUrl || photoDataUrl),
                aiInspection: aiResult
            }
        };
    }

    function getBangkokDateIsoPure(isoStr) {
        try {
            const d = isoStr ? new Date(isoStr) : new Date();
            if (isNaN(d.getTime())) return '';
            const bkkMs = d.getTime() + 7 * 3600 * 1000;
            return new Date(bkkMs).toISOString().slice(0, 10);
        } catch (e) {
            return '';
        }
    }

    function computeKytComplianceStats(records, todayBkkIso) {
        const list = (Array.isArray(records) ? records : []).filter((r) => r && !r._deleted);
        const refDay = todayBkkIso || getBangkokDateIsoPure();
        let todayCount = 0;
        let aiDirectPassCount = 0;
        let remediatedCount = 0;

        for (const r of list) {
            if (getBangkokDateIsoPure(r.createdAt) === refDay) todayCount++;
            if (r.clearanceStatus === 'CLEARED_PASS' || r.aiInspection?.overallStatus === 'PASS') {
                aiDirectPassCount++;
            } else if (r.clearanceStatus === 'CLEARED_AFTER_FIX') {
                remediatedCount++;
            }
        }

        return {
            totalCount: list.length,
            todayCount,
            aiDirectPassCount,
            remediatedCount
        };
    }

    function formatThaiDateTimeShort(isoStr) {
        try {
            const d = new Date(isoStr);
            if (isNaN(d.getTime())) return '-';
            return d.toLocaleString('th-TH', {
                timeZone: 'Asia/Bangkok',
                day: '2-digit',
                month: 'short',
                year: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            }) + ' น.';
        } catch (e) {
            return String(isoStr || '-');
        }
    }

    function formatKytLineSummary(rec) {
        if (!rec) return '';
        const wt = KYT_WORK_TYPES[rec.workType]?.shortLabel || 'งานระบบจำหน่าย';
        const aiSt = rec.clearanceStatus === 'CLEARED_PASS'
            ? 'AI ตรวจ PPE ผ่านครบถ้วน'
            : 'AI แจ้งเตือนจุดเสี่ยง -> แก้ไขครบก่อนเริ่มงานแล้ว';
        const lines = [
            `หลักฐานเช็กลิสต์ความปลอดภัยก่อนเริ่มงาน (Digital KYT / Zero Accident)`,
            `หน่วยงาน: ${rec.ownerGroup || '-'} · เวลา: ${formatThaiDateTimeShort(rec.createdAt)}`,
            `งาน/วงจร: ${rec.jobRef || '-'}${rec.feeder ? ` (${rec.feeder})` : ''} · ประเภท: ${wt}`,
            `หัวหน้าชุด/ผู้ยืนยัน: ${rec.leaderName || '-'} (ทีมงาน ${rec.teamCount || 1} นาย)`,
            `เช็กลิสต์ความปลอดภัย: ยืนยันครบ 5/5 ขั้นตอน (ปลดไฟ/LOTO · เช็กไร้ไฟ · ต่อกราวด์ · สวม PPE · กั้นพื้นที่จราจร)`,
            `ผลตรวจภาพ PPE ด้วย AI: ${aiSt}`,
            rec.aiInspection?.summary ? `สรุป AI: ${rec.aiInspection.summary}` : '',
            rec.correctiveNote ? `การแก้ไขเพิ่มเติม: ${rec.correctiveNote}` : '',
            (rec.lat !== null && rec.lon !== null)
                ? `พิกัดหน้างาน: https://www.google.com/maps?q=${Number(rec.lat).toFixed(6)},${Number(rec.lon).toFixed(6)}`
                : ''
        ].filter(Boolean);
        return lines.join('\n');
    }

    function buildKytCsvRows(records) {
        const headers = [
            'รหัสหลักฐาน',
            'วัน-เวลาบันทึก',
            'สังกัด กฟส.',
            'ประเภทงาน',
            'อ้างอิงใบงาน/แผน PM/อุปกรณ์',
            'วงจร/ฟีดเดอร์',
            'หัวหน้าชุด/ช่างผู้ยืนยัน',
            'จำนวนทีมงาน(คน)',
            'เช็กลิสต์ 5 ขั้นตอน',
            'ผลการตรวจ PPE ด้วย AI',
            'สรุปผลตรวจจาก AI',
            'จุดไม่ปลอดภัยที่ AI พบ',
            'คำแนะนำ/การแก้ไขก่อนเริ่มงาน',
            'ความเสี่ยงหน้างาน (KYT)',
            'พิกัด GPS'
        ];
        const rows = (Array.isArray(records) ? records : [])
            .filter((r) => r && !r._deleted)
            .map((r) => [
                r.id || '-',
                formatThaiDateTimeShort(r.createdAt),
                r.ownerGroup || '-',
                KYT_WORK_TYPES[r.workType]?.shortLabel || r.workType || '-',
                r.jobRef || '-',
                r.feeder || '-',
                r.leaderName || '-',
                String(r.teamCount || 1),
                'ครบ 5/5 ข้อ',
                r.clearanceStatus === 'CLEARED_PASS' ? 'ผ่านเกณฑ์ทันที' : 'แก้ไขตามคำแนะนำ AI แล้ว',
                r.aiInspection?.summary || '-',
                (r.aiInspection?.unsafeFindings || []).join('; ') || '-',
                [...(r.aiInspection?.recommendations || []), r.correctiveNote || ''].filter(Boolean).join('; ') || '-',
                (r.selectedHazards || []).join('; ') || '-',
                r.lat !== null && r.lon !== null ? `${r.lat}, ${r.lon}` : '-'
            ]);
        return { headers, rows };
    }

    function resolveSharedVoiceApiKeyFromMap(entriesMap, activeBranch) {
        const sanitizeKey = (v) => String(v || '').replace(/[^\x21-\x7E]/g, '').trim();
        const store = entriesMap && typeof entriesMap === 'object' ? entriesMap : {};
        const branch = String(activeBranch || 'กฟส.บึง').trim();
        const isAdminAll = !branch || branch === '__ADMIN_ALL__';

        if (!isAdminAll) {
            const directBranchKey = sanitizeKey(store[`${SHARED_GROUP_AI_KEY_PREFIX}${branch}`]);
            if (directBranchKey) return directBranchKey;
        }

        const globalVoiceKey = sanitizeKey(store.gemini_api_key);
        if (globalVoiceKey) return globalVoiceKey;

        for (const [k, v] of Object.entries(store)) {
            if (String(k).startsWith(SHARED_GROUP_AI_KEY_PREFIX)) {
                const candidate = sanitizeKey(v);
                if (candidate) return candidate;
            }
        }
        return '';
    }

    const PureKytCore = {
        KYT_WORK_TYPES,
        KYT_CHECKLIST_STEPS,
        KYT_HAZARD_TAGS,
        PPE_STATUS_META,
        OVERALL_AI_META,
        SHARED_GROUP_AI_KEY_PREFIX,
        normalizeAiPpeInspectionResult,
        validateKytSubmissionInput,
        computeKytComplianceStats,
        formatKytLineSummary,
        buildKytCsvRows,
        resolveSharedVoiceApiKeyFromMap
    };

    globalThis.__peaKytCore = PureKytCore;

    if (typeof window === 'undefined' || typeof document === 'undefined') {
        return;
    }

    // ========================================================================
    // 2. BROWSER STATE, STORAGE & CLOUD SHARD SYNC
    // ========================================================================
    let kytLogsCache = [];
    let activeKytTab = 'checklist'; // 'checklist' | 'archive'
    let checkedStepSet = new Set();
    let selectedHazardSet = new Set();
    let stagedFullPhotoDataUrl = '';
    let stagedThumbPhotoDataUrl = '';
    let stagedPhotoMimeType = 'image/jpeg';
    let currentAiInspection = null;
    let isAiInspecting = false;
    let archiveFilterMode = 'ALL'; // 'ALL' | 'CLEARED_PASS' | 'CLEARED_AFTER_FIX'
    let archiveSearchKeyword = '';
    let selectedDetailRecordId = '';
    let currentLinkedContext = { sourceType: 'manual', sourceId: '', feeder: '' };
    let kytBroadcast = null;

    try {
        if (typeof BroadcastChannel !== 'undefined') {
            kytBroadcast = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        }
    } catch (e) {}

    function getCurrentBranchSafe() {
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

    function getSharedVoiceApiKey() {
        const rawRead = (k) => {
            try {
                return localStorage.getItem(k) || window.PeaCore?.rawStorageGet?.(k) || '';
            } catch (e) {
                return '';
            }
        };
        const branch = getCurrentBranchSafe();
        const snapshot = {};
        if (branch && branch !== '__ADMIN_ALL__') {
            snapshot[`${SHARED_GROUP_AI_KEY_PREFIX}${branch}`] = rawRead(`${SHARED_GROUP_AI_KEY_PREFIX}${branch}`);
        }
        snapshot.gemini_api_key = rawRead('gemini_api_key');
        try {
            for (let i = 0; i < localStorage.length; i++) {
                const k = localStorage.key(i) || '';
                if (k.startsWith(SHARED_GROUP_AI_KEY_PREFIX) && !(k in snapshot)) {
                    snapshot[k] = rawRead(k);
                }
            }
        } catch (e) {}
        return resolveSharedVoiceApiKeyFromMap(snapshot, branch);
    }

    function getCurrentUserDisplaySafe() {
        const raw = (
            localStorage.getItem('elec_app_current_user') ||
            localStorage.getItem('elec_app_last_user_session') ||
            ''
        ).trim();
        const fmt = window.PeaCore?.formatTechDisplayName || window.formatTechDisplayName;
        if (typeof fmt === 'function') {
            return fmt(raw || 'ผู้ปฏิบัติงาน');
        }
        return (raw.split('::')[0] || '').trim() || 'ผู้ปฏิบัติงาน';
    }

    function isViewerReadonlySafe() {
        try {
            if (typeof window.isViewerRole === 'function' && window.isViewerRole()) return true;
            if (typeof window.PeaCore?.isViewerRole === 'function' && window.PeaCore.isViewerRole()) return true;
        } catch (e) {}
        const role = String(localStorage.getItem('elec_app_current_role') || '').split('::')[0].trim().toLowerCase();
        return role === 'viewer';
    }

    function showKytToast(msg) {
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

    function getBranchKytShardKey(branchGroup) {
        const grp = String(branchGroup || 'กฟส.บึง').trim();
        return `${CLOUD_SHARD_PREFIX}${grp === '__ADMIN_ALL__' ? 'กฟส.บึง' : grp}`;
    }

    function mergeKytLogsById(listA, listB) {
        const map = new Map();
        const ingest = (arr) => {
            if (!Array.isArray(arr)) return;
            for (const item of arr) {
                if (!item || !item.id) continue;
                const prev = map.get(item.id);
                if (!prev) {
                    map.set(item.id, item);
                } else {
                    const tPrev = Date.parse(prev.updatedAt || prev.createdAt || '') || 0;
                    const tCur = Date.parse(item.updatedAt || item.createdAt || '') || 0;
                    if (tCur >= tPrev) {
                        // Preserve local thumbnail and Drive photo URL across local & cloud shard merges
                        const merged = {
                            ...prev,
                            ...item,
                            photoThumbDataUrl: item.photoThumbDataUrl || prev.photoThumbDataUrl || '',
                            photoDriveUrl: item.photoDriveUrl || prev.photoDriveUrl || '',
                            photoFileId: item.photoFileId || prev.photoFileId || ''
                        };
                        map.set(item.id, merged);
                    } else {
                        map.set(item.id, {
                            ...prev,
                            photoThumbDataUrl: prev.photoThumbDataUrl || item.photoThumbDataUrl || '',
                            photoDriveUrl: prev.photoDriveUrl || item.photoDriveUrl || '',
                            photoFileId: prev.photoFileId || item.photoFileId || ''
                        });
                    }
                }
            }
        };
        ingest(listA);
        ingest(listB);
        return Array.from(map.values()).sort(
            (a, b) => (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0)
        );
    }

    function readKytLogsFromStorage() {
        let localArr = [];
        try {
            const raw = localStorage.getItem(STORAGE_KEY_KYT_LOGS);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed)) localArr = parsed;
            }
        } catch (e) {}

        let shardArr = [];
        try {
            const rawLoc = localStorage.getItem(TECH_LOC_MAP_KEY);
            if (rawLoc) {
                const locMap = JSON.parse(rawLoc);
                if (locMap && typeof locMap === 'object') {
                    for (const [k, v] of Object.entries(locMap)) {
                        if (k.startsWith(CLOUD_SHARD_PREFIX) && v && typeof v.recordsJson === 'string') {
                            try {
                                const arr = JSON.parse(v.recordsJson);
                                if (Array.isArray(arr)) shardArr.push(...arr);
                            } catch (e2) {}
                        }
                    }
                }
            }
        } catch (e) {}

        const merged = mergeKytLogsById(localArr, shardArr).slice(0, MAX_STORED_LOGS);
        kytLogsCache = merged;
        return merged.filter((r) => !r._deleted);
    }

    function getScopedKytLogs() {
        const all = readKytLogsFromStorage();
        const grp = getCurrentBranchSafe();
        if (!grp || grp === '__ADMIN_ALL__') return all;
        return all.filter((r) => !r.ownerGroup || r.ownerGroup === grp);
    }

    function parseFiniteNumberOrNull(val) {
        if (val === null || val === undefined) return null;
        const s = String(val).trim();
        if (!s) return null;
        const n = Number(s);
        return Number.isFinite(n) ? n : null;
    }

    function resolveKytCloudApiUrl(branchGroup) {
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

    function getKytCloudAuthFields() {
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

    async function uploadKytPhotoToDriveIfOnline(dataUrl, branchGroup, jobRef) {
        if (isViewerReadonlySafe() || Boolean(window.PeaCore?.simSandbox?.active) || navigator.onLine === false) return null;
        const m = String(dataUrl || '').match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (!m) return null;
        const auth = getKytCloudAuthFields();
        if (!auth.authUser || !auth.authToken) return null;
        const normGrp = String(branchGroup || getCurrentBranchSafe() || 'กฟส.บึง').trim();
        const safeGrp = !normGrp || normGrp === '__ADMIN_ALL__' ? 'กฟส.บึง' : normGrp;
        let apiUrl = resolveKytCloudApiUrl(safeGrp);
        if (!apiUrl) return null;

        const bodyStr = JSON.stringify({
            ...auth,
            action: 'uploadJobPhoto',
            group: safeGrp,
            jobLabel: ('KYT_' + String(jobRef || 'Safety')).slice(0, 80),
            mimeType: m[1],
            base64Data: m[2]
        });

        for (let hop = 0; hop < 2; hop++) {
            try {
                window.PeaCore?.unlockCloudWrite?.(15000);
                const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
                const timer = ctrl ? setTimeout(() => ctrl.abort(), 14000) : null;
                const res = await fetch(`${apiUrl}?group=${encodeURIComponent(safeGrp)}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: bodyStr,
                    signal: ctrl ? ctrl.signal : undefined
                });
                if (timer) clearTimeout(timer);
                const json = await res.json().catch(() => null);
                if (json?.wrongNode === true && json?.targetApiUrl && hop === 0) {
                    const redir = String(json.targetApiUrl).split('?')[0].trim();
                    if (redir.includes('script.google.com')) {
                        apiUrl = redir;
                        continue;
                    }
                }
                const driveUrl = String(json?.thumbUrl || json?.viewUrl || json?.directUrl || '').trim();
                if (json?.status === 'ok' && /^https?:\/\//i.test(driveUrl)) {
                    return { driveUrl, fileId: String(json.fileId || '').trim() };
                }
                break;
            } catch (e) {
                break;
            }
        }
        return null;
    }

    const PENDING_KYT_SYNC_KEY = 'elec_pending_sync_kyt_logs_v1';

    function readPendingKytBranches() {
        try {
            const arr = JSON.parse(localStorage.getItem(PENDING_KYT_SYNC_KEY) || '[]');
            return Array.isArray(arr) ? arr.filter(Boolean) : [];
        } catch (e) {
            return [];
        }
    }

    function markKytBranchPending(grp) {
        if (!grp) return;
        const set = new Set(readPendingKytBranches());
        set.add(grp);
        try { localStorage.setItem(PENDING_KYT_SYNC_KEY, JSON.stringify(Array.from(set))); } catch (e) {}
    }

    function clearKytBranchPending(grp) {
        const next = readPendingKytBranches().filter((g) => g !== grp);
        try {
            if (next.length > 0) localStorage.setItem(PENDING_KYT_SYNC_KEY, JSON.stringify(next));
            else localStorage.removeItem(PENDING_KYT_SYNC_KEY);
        } catch (e) {}
    }

    function isConfirmedKytGasSuccess(res, json) {
        if (!res || !res.ok || !json || typeof json !== 'object') return false;
        if (json.status === 'error' || json.ok === false || json.busy === true || json.unauthorized === true) return false;
        if (json.wrongNode === true || json.skippedBusyRam === true || json.skippedQuota === true || json.patched === false) return false;
        return true;
    }

    async function pushKytShardToCloud(branchGroup, branchRecords) {
        if (isViewerReadonlySafe() || Boolean(window.PeaCore?.simSandbox?.active)) return false;
        const normGrp = String(branchGroup || getCurrentBranchSafe() || 'กฟส.บึง').trim();
        const safeGrp = !normGrp || normGrp === '__ADMIN_ALL__' ? 'กฟส.บึง' : normGrp;
        const shardKey = getBranchKytShardKey(safeGrp);
        const nowIso = new Date().toISOString();
        const safeRecords = Array.isArray(branchRecords)
            ? branchRecords
            : readKytLogsFromStorage().filter((r) => !r.ownerGroup || r.ownerGroup === safeGrp);
        // Strip heavy photo data from cloud metadata shard to stay well within Google Sheets cell quota while preserving full local IndexedDB photo evidence
        const compactCloudRecords = safeRecords.slice(0, 60).map((r) => {
            const copy = { ...r };
            delete copy.photoThumbDataUrl;
            return copy;
        });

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
            recordsJson: JSON.stringify(compactCloudRecords)
        };

        try {
            const rawLoc = localStorage.getItem(TECH_LOC_MAP_KEY);
            const locMap = rawLoc ? JSON.parse(rawLoc) : {};
            if (locMap && typeof locMap === 'object') {
                locMap[shardKey] = shardPayload;
                localStorage.setItem(TECH_LOC_MAP_KEY, JSON.stringify(locMap));
            }
        } catch (e) {}

        markKytBranchPending(safeGrp);
        const sheetUrl = resolveKytCloudApiUrl(safeGrp);
        if (!sheetUrl || navigator.onLine === false) return false;

        try {
            if (typeof window.PeaCore?.unlockCloudWrite === 'function') {
                window.PeaCore.unlockCloudWrite(15000);
            }
            const authFields = getKytCloudAuthFields();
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
            if (isConfirmedKytGasSuccess(res, json)) {
                clearKytBranchPending(safeGrp);
                return true;
            }
        } catch (e) {}
        return false;
    }

    async function flushPendingKytShards() {
        if (navigator.onLine === false || isViewerReadonlySafe() || Boolean(window.PeaCore?.simSandbox?.active)) return;
        const pending = readPendingKytBranches();
        if (!pending.length) return;
        const allList = kytLogsCache || readKytLogsFromStorage();
        for (const grp of pending) {
            const branchList = allList.filter((r) => !r.ownerGroup || r.ownerGroup === grp);
            await pushKytShardToCloud(grp, branchList);
        }
    }

    window.addEventListener('online', () => { flushPendingKytShards().catch(() => {}); });
    setTimeout(() => { flushPendingKytShards().catch(() => {}); }, 4700);

    function persistKytLogs(fullList, changedBranchGroup) {
        kytLogsCache = (Array.isArray(fullList) ? fullList : []).slice(0, MAX_STORED_LOGS);
        try {
            localStorage.setItem(STORAGE_KEY_KYT_LOGS, JSON.stringify(kytLogsCache));
        } catch (e) {
            // Slim older thumbnails if localStorage fallback is constrained
            try {
                const slim = kytLogsCache.map((r, idx) => (idx < 40 ? r : { ...r, photoThumbDataUrl: '' }));
                localStorage.setItem(STORAGE_KEY_KYT_LOGS, JSON.stringify(slim));
            } catch (e2) {}
        }

        const targetGrp = String(changedBranchGroup || getCurrentBranchSafe() || 'กฟส.บึง').trim();
        const normGrp = targetGrp === '__ADMIN_ALL__' ? 'กฟส.บึง' : targetGrp;
        const branchList = kytLogsCache.filter((r) => !r.ownerGroup || r.ownerGroup === normGrp);
        pushKytShardToCloud(normGrp, branchList).catch(() => {});

        try {
            kytBroadcast?.postMessage({ type: 'KYT_LOGS_UPDATED', ts: Date.now() });
            const safeOrigin = window.location.origin && window.location.origin !== 'null' ? window.location.origin : '*';
            if (window.PeaCore?.isEmbeddedIframe && window.parent && window.parent !== window) {
                window.parent.postMessage({ type: 'KYT_LOGS_UPDATED', ts: Date.now() }, safeOrigin);
            }
            const leftFrame = document.getElementById('leftBrowserIframe');
            if (leftFrame?.contentWindow) {
                leftFrame.contentWindow.postMessage({ type: 'KYT_LOGS_UPDATED', ts: Date.now() }, safeOrigin);
            }
        } catch (e) {}

        refreshKytEntryBadges();
    }

    // ========================================================================
    // 3. IMAGE RESIZING FOR FAST AI ANALYSIS & ARCHIVE EVIDENCE THUMBNAIL
    // ========================================================================
    function compressImageFileForKyt(file) {
        return new Promise((resolve, reject) => {
            if (!file || !/^image\//i.test(file.type || '')) {
                reject(new Error('กรุณาเลือกไฟล์รูปภาพเท่านั้น'));
                return;
            }
            const reader = new FileReader();
            reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
            reader.onload = () => {
                const srcUrl = String(reader.result || '');
                const img = new Image();
                img.onerror = () => reject(new Error('ไฟล์รูปภาพเสียหายหรือไม่รองรับ'));
                img.onload = () => {
                    try {
                        const w = img.naturalWidth || img.width || 800;
                        const h = img.naturalHeight || img.height || 600;

                        // 1) Analysis image (max 1024px)
                        const maxAiDim = 1024;
                        const aiScale = Math.min(1, maxAiDim / Math.max(w, h));
                        const aiCanvas = document.createElement('canvas');
                        aiCanvas.width = Math.max(1, Math.round(w * aiScale));
                        aiCanvas.height = Math.max(1, Math.round(h * aiScale));
                        const aiCtx = aiCanvas.getContext('2d');
                        aiCtx.drawImage(img, 0, 0, aiCanvas.width, aiCanvas.height);
                        const fullDataUrl = aiCanvas.toDataURL('image/jpeg', 0.84);

                        // 2) Stored evidence thumbnail (max 420px)
                        const maxThumbDim = 420;
                        const thScale = Math.min(1, maxThumbDim / Math.max(w, h));
                        const thCanvas = document.createElement('canvas');
                        thCanvas.width = Math.max(1, Math.round(w * thScale));
                        thCanvas.height = Math.max(1, Math.round(h * thScale));
                        const thCtx = thCanvas.getContext('2d');
                        thCtx.drawImage(img, 0, 0, thCanvas.width, thCanvas.height);
                        const thumbDataUrl = thCanvas.toDataURL('image/jpeg', 0.72);

                        resolve({
                            fullDataUrl,
                            thumbDataUrl,
                            mimeType: 'image/jpeg'
                        });
                    } catch (err) {
                        reject(err);
                    }
                };
                img.src = srcUrl;
            };
            reader.readAsDataURL(file);
        });
    }

    // ========================================================================
    // 4. ACCESSIBLE MODAL UI (Frontend Design Compliant: Zero border-l-4, Zero Pill Clutter, Tabular Nums)
    // ========================================================================
    function injectKytGuardStyles() {
        if (document.getElementById('peaKytGuardStyles')) return;
        const st = document.createElement('style');
        st.id = 'peaKytGuardStyles';
        st.textContent = `
            #peaKytModal { z-index: 1478 !important; }
            .pea-kyt-tabular { font-variant-numeric: tabular-nums; }
            .pea-kyt-step-btn {
                min-height: 52px;
                transition: background-color 140ms ease, border-color 140ms ease, transform 140ms ease;
            }
            .pea-kyt-step-btn:active {
                transform: scale(0.992);
            }
            .pea-kyt-archive-scroll {
                max-height: 58dvh;
            }
            .pea-kyt-photo-preview {
                max-height: 240px;
                object-fit: cover;
            }
            .pea-kyt-tablist {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
            }
            .pea-kyt-tab-btn {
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
                .pea-kyt-tablist {
                    display: inline-flex;
                    width: auto;
                }
                .pea-kyt-tab-btn {
                    width: auto;
                    white-space: nowrap;
                    padding: 0.375rem 0.875rem;
                    font-size: 0.75rem;
                }
            }
            .pea-kyt-archive-toolbar {
                display: flex;
                flex-direction: column;
                align-items: stretch;
                gap: 0.5rem;
            }
            .pea-kyt-archive-controls {
                display: flex;
                flex-direction: column;
                align-items: stretch;
                gap: 0.5rem;
                width: 100%;
            }
            .pea-kyt-archive-controls input,
            .pea-kyt-archive-controls select {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
            }
            @media (min-width: 640px) {
                .pea-kyt-archive-toolbar {
                    flex-direction: row;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                }
                .pea-kyt-archive-controls {
                    flex-direction: row;
                    flex: 1 1 320px;
                    width: auto;
                    align-items: center;
                }
                .pea-kyt-archive-controls input {
                    flex: 1 1 180px;
                    width: auto;
                }
                .pea-kyt-archive-controls select {
                    width: auto;
                }
            }
            .pea-kyt-header-grad {
                background: linear-gradient(135deg, #047857 0%, #0f766e 48%, #1d4ed8 100%);
                color: #ffffff;
            }
            .pea-kyt-nav-strip {
                background: linear-gradient(90deg, #f0fdf4 0%, #eff6ff 100%);
                border-bottom: 1px solid #bae6fd;
            }
            .pea-kyt-tablist-vibrant {
                background: linear-gradient(90deg, #d1fae5 0%, #dbeafe 100%);
                border: 1px solid #99f6e4;
            }
            .pea-kyt-tab-chk-active {
                background: linear-gradient(135deg, #059669 0%, #047857 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(5, 150, 105, 0.28);
            }
            .pea-kyt-tab-chk-idle {
                background: rgba(255, 255, 255, 0.68);
                color: #065f46;
            }
            .pea-kyt-tab-chk-idle:hover {
                background: #ffffff;
                color: #047857;
            }
            .pea-kyt-tab-arc-active {
                background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(37, 99, 235, 0.28);
            }
            .pea-kyt-tab-arc-idle {
                background: rgba(255, 255, 255, 0.68);
                color: #1e40af;
            }
            .pea-kyt-tab-arc-idle:hover {
                background: #ffffff;
                color: #1d4ed8;
            }
            .pea-kyt-btn-emerald {
                background: linear-gradient(135deg, #059669 0%, #047857 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(5, 150, 105, 0.24);
            }
            .pea-kyt-btn-emerald:hover {
                filter: brightness(1.06);
            }
            .pea-kyt-btn-royal {
                background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(37, 99, 235, 0.24);
            }
            .pea-kyt-btn-royal:hover {
                filter: brightness(1.06);
            }
            .pea-kyt-btn-ai {
                background: linear-gradient(135deg, #7c3aed 0%, #4338ca 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(109, 40, 217, 0.24);
            }
            .pea-kyt-btn-ai:hover:not(:disabled) {
                filter: brightness(1.07);
            }
            .pea-kyt-btn-ai:disabled {
                background: #e0e7ff;
                color: #4338ca;
                border: 1px dashed #a5b4fc;
                box-shadow: none;
                opacity: 0.92;
            }
            .pea-kyt-btn-sky {
                background: linear-gradient(135deg, #e0f2fe 0%, #dbeafe 100%);
                color: #1d4ed8;
                border: 1px solid #93c5fd;
            }
            .pea-kyt-btn-sky:hover {
                background: #dbeafe;
                color: #1e3a8a;
            }
            .pea-kyt-btn-reset {
                background: #fff1f2;
                color: #be123c;
                border: 1px solid #fecdd3;
            }
            .pea-kyt-btn-reset:hover {
                background: #ffe4e6;
            }
            .pea-kyt-photo-panel {
                background: linear-gradient(180deg, #f0f9ff 0%, #eef2ff 100%);
                border: 1px solid #bae6fd;
            }
            .pea-kyt-step-checked {
                background: linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%);
                border-color: #10b981;
            }
            .pea-kyt-step-idle {
                background: #ffffff;
                border-color: #cbd5e1;
            }
            .pea-kyt-step-idle:hover {
                background: #f0f9ff;
                border-color: #7dd3fc;
            }
            .pea-kyt-hazard-active {
                background: linear-gradient(135deg, #ea580c 0%, #c2410c 100%);
                color: #ffffff;
                border-color: #c2410c;
                box-shadow: 0 2px 8px rgba(234, 88, 12, 0.22);
            }
            .pea-kyt-hazard-idle {
                background: #fffbeb;
                color: #9a3412;
                border-color: #fcd34d;
            }
            .pea-kyt-hazard-idle:hover {
                background: #fef3c7;
            }
            .pea-kyt-stat-blue {
                background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%);
                border: 1px solid #93c5fd;
            }
            .pea-kyt-stat-teal {
                background: linear-gradient(135deg, #ecfeff 0%, #ccfbf1 100%);
                border: 1px solid #5eead4;
            }
            .pea-kyt-stat-emerald {
                background: linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%);
                border: 1px solid #6ee7b7;
            }
            .pea-kyt-stat-amber {
                background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%);
                border: 1px solid #fcd34d;
            }
            .pea-kyt-empty-card {
                background: linear-gradient(180deg, #f0fdf4 0%, #eff6ff 100%);
                border: 1px dashed #6ee7b7;
            }
        `;
        document.head.appendChild(st);
    }

    function ensureKytModalDom() {
        if (document.getElementById('peaKytModal')) return;
        injectKytGuardStyles();

        const modal = document.createElement('div');
        modal.id = 'peaKytModal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-labelledby', 'peaKytModalTitle');
        modal.className = 'fixed inset-0 bg-slate-950/75 hidden flex items-center justify-center p-2 sm:p-4';

        const workTypeOptions = Object.values(KYT_WORK_TYPES)
            .map((wt) => `<option value="${escapeHtmlSafe(wt.key)}">${escapeHtmlSafe(wt.label)}</option>`)
            .join('');

        modal.innerHTML = `
            <div class="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92dvh] overflow-hidden border border-teal-200 flex flex-col text-slate-900">
                <!-- Header -->
                <div class="pea-kyt-header-grad px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 border-b border-teal-700 shrink-0">
                    <div class="min-w-0">
                        <h2 id="peaKytModalTitle" class="text-sm sm:text-base font-bold tracking-wide truncate text-white">เช็กลิสต์ความปลอดภัยก่อนปฏิบัติงาน 30 วินาที (Digital KYT / Zero Accident)</h2>
                        <p class="text-[11px] text-teal-100 truncate">ยืนยัน 5 ขั้นตอนความปลอดภัยระบบแรงสูง/PM พร้อมให้ AI ตรวจอุปกรณ์ PPE จากภาพถ่ายหน้างาน</p>
                    </div>
                    <button type="button" id="peaKytCloseModalBtn" aria-label="ปิดหน้าต่างเช็กลิสต์ความปลอดภัย KYT" class="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/30 text-xs font-bold transition whitespace-nowrap shrink-0">ปิดหน้าต่าง</button>
                </div>

                <!-- Segmented Navigation Bar -->
                <div class="pea-kyt-nav-strip px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                    <div class="pea-kyt-tablist pea-kyt-tablist-vibrant items-center gap-1 p-1 rounded-xl" role="tablist" aria-label="สลับหน้าเช็กลิสต์และทะเบียนหลักฐาน">
                        <button type="button" id="peaKytTabChecklistBtn" role="tab" aria-selected="true" class="pea-kyt-tab-btn pea-kyt-tab-chk-active rounded-lg font-bold transition">
                            <span>เช็กลิสต์ก่อนเริ่มงาน <span class="whitespace-nowrap">30 วินาที</span></span>
                        </button>
                        <button type="button" id="peaKytTabArchiveBtn" role="tab" aria-selected="false" class="pea-kyt-tab-btn pea-kyt-tab-arc-idle rounded-lg font-bold transition">
                            <span>ทะเบียนหลักฐาน <span class="whitespace-nowrap">Zero Accident (<span id="peaKytArchiveCountNum" class="pea-kyt-tabular">0</span>)</span></span>
                        </button>
                    </div>

                    <div id="peaKytStepProgressSummary" class="text-xs font-bold text-teal-800 pea-kyt-tabular">
                        ยืนยันแล้ว 0 / 5 ขั้นตอน
                    </div>
                    <button type="button" id="peaKytNewEntryQuickBtn" class="hidden pea-kyt-btn-emerald px-3.5 py-1.5 rounded-lg text-xs font-bold transition max-w-full">
                        + บันทึกเช็กลิสต์ KYT งานใหม่
                    </button>
                </div>

                <!-- Body: Tab 1 (30-Second Checklist + Photo AI PPE Inspection) -->
                <div id="peaKytChecklistPane" class="flex-1 overflow-y-auto p-4 sm:p-6">
                    <form id="peaKytForm" novalidate class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                        <!-- Left Column: Work Context + 5-Step Safety Checklist -->
                        <div class="lg:col-span-7 space-y-4">
                            <div id="peaKytFormErrorBox" role="alert" class="hidden p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-semibold"></div>

                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label for="peaKytWorkTypeSelect" class="block text-xs font-bold text-indigo-900 mb-1">ประเภทงานที่จะเริ่มปฏิบัติ</label>
                                    <select id="peaKytWorkTypeSelect" class="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs font-semibold text-slate-900 focus:border-indigo-500">
                                        ${workTypeOptions}
                                    </select>
                                </div>
                                <div>
                                    <label for="peaKytJobRefInput" class="block text-xs font-bold text-teal-800 mb-1">อ้างอิงใบงาน / แผน PM / อุปกรณ์ *</label>
                                    <input type="text" id="peaKytJobRefInput" required placeholder="เช่น แผน PM วงจร F1 หรือ สับเปลี่ยนดรอปเอาท์หม้อแปลง..." class="w-full px-3 py-2 rounded-lg border border-teal-300 bg-white text-xs font-medium text-slate-900 focus:border-teal-500">
                                </div>
                            </div>

                            <div class="grid grid-cols-1 sm:grid-cols-12 gap-3">
                                <div class="sm:col-span-5">
                                    <label for="peaKytLeaderInput" class="block text-xs font-bold text-indigo-900 mb-1">หัวหน้าชุด / ช่างผู้ยืนยัน *</label>
                                    <input type="text" id="peaKytLeaderInput" required placeholder="ชื่อ-สกุล ช่างผู้รับผิดชอบ" class="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs font-medium text-slate-900 focus:border-indigo-500">
                                </div>
                                <div class="sm:col-span-3">
                                    <label for="peaKytTeamCountInput" class="block text-xs font-bold text-teal-800 mb-1">จำนวนทีม (คน)</label>
                                    <input type="number" id="peaKytTeamCountInput" min="1" max="50" value="2" class="w-full px-3 py-2 rounded-lg border border-teal-200 bg-white text-xs font-bold text-teal-900 text-center pea-kyt-tabular">
                                </div>
                                <div class="sm:col-span-4">
                                    <label for="peaKytFeederInput" class="block text-xs font-bold text-blue-800 mb-1">วงจร / ฟีดเดอร์</label>
                                    <input type="text" id="peaKytFeederInput" placeholder="เช่น F1, BNG6" class="w-full px-3 py-2 rounded-lg border border-blue-200 bg-white text-xs font-bold text-blue-900 uppercase pea-kyt-tabular">
                                </div>
                            </div>

                            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-teal-100">
                                <div>
                                    <h3 class="text-xs sm:text-sm font-bold text-emerald-800">ยืนยัน 5 ขั้นตอนความปลอดภัยสำคัญก่อนเริ่มงาน</h3>
                                    <p class="text-[11px] text-teal-700">แตะยืนยันทีละข้อหลังจากตรวจสอบหน้างานจริงครบถ้วน</p>
                                </div>
                                <button type="button" id="peaKytCheckAllBtn" class="pea-kyt-btn-sky px-3 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap shrink-0">เลือกยืนยันครบทุกข้อ</button>
                            </div>

                            <div id="peaKytStepsContainer" class="space-y-2"></div>

                            <div class="pt-2 border-t border-amber-200/70 space-y-2">
                                <div class="flex items-center justify-between gap-2">
                                    <span class="text-xs font-bold text-amber-800">คาดการณ์ความเสี่ยงหน้างาน (KYT Hazard Focus — เลือกได้หลายข้อ)</span>
                                </div>
                                <div id="peaKytHazardTagsContainer" class="flex flex-wrap gap-1.5"></div>
                            </div>

                            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-sky-100 text-xs">
                                <div class="flex items-center gap-2 min-w-0">
                                    <span class="font-bold text-blue-800 shrink-0">พิกัดหน้างาน:</span>
                                    <span id="peaKytCoordsLabel" class="pea-kyt-tabular font-semibold text-teal-800 truncate">ยังไม่ได้ระบุพิกัด GPS</span>
                                    <input type="hidden" id="peaKytLatInput" value="">
                                    <input type="hidden" id="peaKytLonInput" value="">
                                </div>
                                <button type="button" id="peaKytCaptureGpsBtn" class="pea-kyt-btn-sky px-3 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap shrink-0">ดึงพิกัด GPS ปัจจุบัน</button>
                            </div>
                        </div>

                        <!-- Right Column: 1-Photo Upload + AI PPE Safety Verification + Submit -->
                        <div class="lg:col-span-5 space-y-4 p-4 rounded-xl pea-kyt-photo-panel">
                            <div class="space-y-1">
                                <h3 class="text-xs sm:text-sm font-bold text-indigo-950">แนบรูปช่างสวมอุปกรณ์ PPE หน้างาน (1 ภาพ) *</h3>
                                <p class="text-[11px] text-indigo-800/90">ถ่ายภาพช่างขณะสวมหมวกนิรภัย ถุงมือ ชุดปฏิบัติงาน เข็มขัดกันตก และรองเท้าเซฟตี้ ให้ AI ตรวจความพร้อมก่อนเริ่มงาน</p>
                            </div>

                            <div class="space-y-2.5">
                                <input type="file" id="peaKytPhotoInput" accept="image/*" capture="environment" class="sr-only">
                                <div class="flex flex-wrap gap-2">
                                    <label for="peaKytPhotoInput" id="peaKytPickPhotoLabel" class="pea-kyt-btn-royal flex-1 min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer flex items-center justify-center text-center leading-snug transition">
                                        ถ่ายภาพ / เลือกรูปช่างสวม PPE
                                    </label>
                                    <button type="button" id="peaKytClearPhotoBtn" class="hidden pea-kyt-btn-reset px-3 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0">ลบรูป</button>
                                </div>

                                <div id="peaKytPhotoPreviewWrap" class="hidden rounded-xl overflow-hidden border border-indigo-200 bg-white">
                                    <img id="peaKytPhotoPreviewImg" src="" alt="ภาพถ่ายช่างสวมอุปกรณ์ PPE หน้างาน" referrerPolicy="no-referrer" class="w-full pea-kyt-photo-preview">
                                </div>

                                <button type="button" id="peaKytRunAiBtn" disabled class="pea-kyt-btn-ai w-full min-h-[42px] py-2.5 px-4 rounded-xl text-xs font-bold leading-snug text-center transition">
                                    ให้ AI ตรวจสอบอุปกรณ์ PPE จากภาพ
                                </button>
                            </div>

                            <!-- AI PPE Inspection Result Card -->
                            <div id="peaKytAiResultBox" class="hidden space-y-3 pt-2 border-t border-indigo-200/70 text-xs"></div>

                            <!-- Remediation Confirmation when AI detects missing/unsafe PPE -->
                            <div id="peaKytRemediationBox" class="hidden p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-2 text-xs text-amber-950">
                                <label class="flex items-start gap-2 cursor-pointer font-bold">
                                    <input type="checkbox" id="peaKytCorrectiveAckChk" class="mt-0.5 rounded border-amber-400 text-amber-700">
                                    <span>ยืนยันว่าทีมช่างได้สวมอุปกรณ์เพิ่มเติมและแก้ไขจุดไม่ปลอดภัยตามคำแนะนำ AI เรียบร้อยแล้วก่อนเริ่มปฏิบัติงาน</span>
                                </label>
                                <div>
                                    <label for="peaKytCorrectiveNoteInput" class="block text-[11px] font-semibold text-amber-900 mb-1">บันทึกการแก้ไขเพิ่มเติม (ถ้ามี)</label>
                                    <input type="text" id="peaKytCorrectiveNoteInput" placeholder="เช่น รัดสายรัดคางหมวกนิรภัยและสวมถุงมือยางกันไฟฟ้าครบแล้ว" class="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs text-slate-900">
                                </div>
                            </div>

                            <div class="pt-2 border-t border-indigo-200/70 space-y-2">
                                <button type="submit" id="peaKytSubmitBtn" class="pea-kyt-btn-emerald w-full min-h-[44px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold leading-snug text-center transition">
                                    ยืนยันผ่าน KYT และบันทึกหลักฐานก่อนเริ่มงาน
                                </button>
                                <button type="button" id="peaKytResetFormBtn" class="pea-kyt-btn-reset w-full py-1.5 px-3 rounded-lg text-xs font-bold transition">
                                    ล้างข้อมูลฟอร์มเริ่มต้นใหม่
                                </button>
                            </div>
                        </div>
                    </form>
                </div>

                <!-- Body: Tab 2 (Zero Accident Compliance Evidence Archive) -->
                <div id="peaKytArchivePane" class="hidden flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                    <!-- Summary Metrics Strip -->
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div class="p-3 rounded-xl pea-kyt-stat-blue">
                            <div class="text-[11px] text-blue-800 font-bold">หลักฐานสะสมทั้งหมด</div>
                            <div id="peaKytStatTotal" class="text-lg font-extrabold text-blue-900 pea-kyt-tabular mt-0.5">0</div>
                        </div>
                        <div class="p-3 rounded-xl pea-kyt-stat-teal">
                            <div class="text-[11px] text-teal-800 font-bold">บันทึกวันนี้</div>
                            <div id="peaKytStatToday" class="text-lg font-extrabold text-teal-900 pea-kyt-tabular mt-0.5">0</div>
                        </div>
                        <div class="p-3 rounded-xl pea-kyt-stat-emerald">
                            <div class="text-[11px] text-emerald-800 font-bold">AI ตรวจ PPE ผ่านทันที</div>
                            <div id="peaKytStatPass" class="text-lg font-extrabold text-emerald-800 pea-kyt-tabular mt-0.5">0</div>
                        </div>
                        <div class="p-3 rounded-xl pea-kyt-stat-amber">
                            <div class="text-[11px] text-amber-900 font-bold">ตรวจพบจุดเสี่ยงและแก้ไขแล้ว</div>
                            <div id="peaKytStatFixed" class="text-lg font-extrabold text-amber-800 pea-kyt-tabular mt-0.5">0</div>
                        </div>
                    </div>

                    <!-- Search, Filter & Export Controls -->
                    <div class="pea-kyt-archive-toolbar pb-3 border-b border-blue-100">
                        <div class="pea-kyt-archive-controls">
                            <input type="search" id="peaKytArchiveSearchInput" placeholder="ค้นหาชื่องาน, วงจร, ชื่อช่าง, สังกัด กฟส...." aria-label="ค้นหาทะเบียนหลักฐานความปลอดภัย" class="px-3 py-2 sm:py-1.5 rounded-lg border border-blue-200 bg-white text-xs text-slate-900 focus:border-blue-500">
                            <select id="peaKytArchiveFilterSelect" aria-label="กรองตามผลการตรวจ PPE" class="px-2.5 py-2 sm:py-1.5 rounded-lg border border-blue-200 bg-blue-50/50 text-xs font-bold text-blue-900">
                                <option value="ALL">แสดงทุกสถานะหลักฐาน</option>
                                <option value="CLEARED_PASS">AI ตรวจ PPE ผ่านเกณฑ์ทันที</option>
                                <option value="CLEARED_AFTER_FIX">พบจุดเสี่ยงและแก้ไขก่อนเริ่มงานแล้ว</option>
                            </select>
                        </div>
                        <button type="button" id="peaKytExportCsvBtn" class="pea-kyt-btn-royal px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold text-center transition shrink-0">
                            ส่งออกรายงานหลักฐาน CSV
                        </button>
                    </div>

                    <!-- Selected Record Evidence Detail View -->
                    <div id="peaKytDetailCardWrap" class="hidden p-4 rounded-xl bg-blue-50/50 border border-blue-200 space-y-3 text-xs"></div>

                    <!-- Archive List -->
                    <div id="peaKytArchiveListWrap" class="pea-kyt-archive-scroll overflow-y-auto space-y-2 pr-0.5"></div>
                </div>
            </div>
        `;

        document.body.appendChild(modal);

        // Wire modal events
        modal.addEventListener('click', (ev) => {
            if (ev.target === modal) closePeaKytModal();
        });
        document.getElementById('peaKytCloseModalBtn')?.addEventListener('click', closePeaKytModal);
        document.getElementById('peaKytTabChecklistBtn')?.addEventListener('click', () => switchPeaKytTab('checklist'));
        document.getElementById('peaKytTabArchiveBtn')?.addEventListener('click', () => switchPeaKytTab('archive'));
        document.getElementById('peaKytNewEntryQuickBtn')?.addEventListener('click', () => switchPeaKytTab('checklist'));

        document.getElementById('peaKytCheckAllBtn')?.addEventListener('click', () => {
            if (checkedStepSet.size === KYT_CHECKLIST_STEPS.length) {
                checkedStepSet.clear();
            } else {
                KYT_CHECKLIST_STEPS.forEach((s) => checkedStepSet.add(s.id));
            }
            renderKytChecklistStepsUI();
        });

        document.getElementById('peaKytCaptureGpsBtn')?.addEventListener('click', () => captureCurrentKytGps(true));
        document.getElementById('peaKytPhotoInput')?.addEventListener('change', handleKytPhotoFileSelected);
        document.getElementById('peaKytClearPhotoBtn')?.addEventListener('click', clearStagedKytPhoto);
        document.getElementById('peaKytRunAiBtn')?.addEventListener('click', runAiPpeInspectionOnStagedPhoto);
        document.getElementById('peaKytForm')?.addEventListener('submit', handleKytFormSubmit);
        document.getElementById('peaKytResetFormBtn')?.addEventListener('click', () => resetKytChecklistForm());

        document.getElementById('peaKytArchiveSearchInput')?.addEventListener('input', (ev) => {
            archiveSearchKeyword = String(ev.target?.value || '');
            renderKytArchivePaneUI();
        });
        document.getElementById('peaKytArchiveFilterSelect')?.addEventListener('change', (ev) => {
            archiveFilterMode = String(ev.target?.value || 'ALL');
            renderKytArchivePaneUI();
        });
        document.getElementById('peaKytExportCsvBtn')?.addEventListener('click', exportKytArchiveCsv);
    }

    function switchPeaKytTab(tabName) {
        activeKytTab = tabName === 'archive' ? 'archive' : 'checklist';
        const btnChk = document.getElementById('peaKytTabChecklistBtn');
        const btnArc = document.getElementById('peaKytTabArchiveBtn');
        const paneChk = document.getElementById('peaKytChecklistPane');
        const paneArc = document.getElementById('peaKytArchivePane');

        const progEl = document.getElementById('peaKytStepProgressSummary');
        const newQuickBtn = document.getElementById('peaKytNewEntryQuickBtn');

        if (activeKytTab === 'checklist') {
            btnChk?.setAttribute('aria-selected', 'true');
            btnArc?.setAttribute('aria-selected', 'false');
            if (btnChk) btnChk.className = 'pea-kyt-tab-btn pea-kyt-tab-chk-active rounded-lg font-bold transition';
            if (btnArc) btnArc.className = 'pea-kyt-tab-btn pea-kyt-tab-arc-idle rounded-lg font-bold transition';
            progEl?.classList.remove('hidden');
            newQuickBtn?.classList.add('hidden');
            paneChk?.classList.remove('hidden');
            paneArc?.classList.add('hidden');
        } else {
            btnChk?.setAttribute('aria-selected', 'false');
            btnArc?.setAttribute('aria-selected', 'true');
            if (btnArc) btnArc.className = 'pea-kyt-tab-btn pea-kyt-tab-arc-active rounded-lg font-bold transition';
            if (btnChk) btnChk.className = 'pea-kyt-tab-btn pea-kyt-tab-chk-idle rounded-lg font-bold transition';
            progEl?.classList.add('hidden');
            newQuickBtn?.classList.remove('hidden');
            paneChk?.classList.add('hidden');
            paneArc?.classList.remove('hidden');
            renderKytArchivePaneUI();
        }
    }

    function renderKytChecklistStepsUI() {
        const wrap = document.getElementById('peaKytStepsContainer');
        if (!wrap) return;

        wrap.innerHTML = KYT_CHECKLIST_STEPS.map((step) => {
            const checked = checkedStepSet.has(step.id);
            return `
                <button type="button"
                    data-kyt-step-id="${escapeHtmlSafe(step.id)}"
                    aria-pressed="${checked ? 'true' : 'false'}"
                    class="pea-kyt-step-btn w-full text-left p-3 rounded-xl border flex items-start justify-between gap-3 ${
                        checked ? 'pea-kyt-step-checked' : 'pea-kyt-step-idle'
                    }">
                    <div class="min-w-0 space-y-0.5">
                        <div class="text-xs font-bold ${checked ? 'text-emerald-950' : 'text-slate-900'}">
                            <span class="pea-kyt-tabular ${checked ? 'text-emerald-700' : 'text-blue-600'} font-extrabold mr-1">${escapeHtmlSafe(step.stepNo)}.</span>${escapeHtmlSafe(step.title)}
                        </div>
                        <div class="text-[11px] ${checked ? 'text-emerald-800' : 'text-slate-600'} leading-snug">${escapeHtmlSafe(step.detail)}</div>
                    </div>
                    <span class="shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                        checked ? 'pea-kyt-btn-emerald' : 'pea-kyt-btn-sky'
                    }">
                        ${checked ? 'ยืนยันแล้ว' : 'แตะยืนยัน'}
                    </span>
                </button>
            `;
        }).join('');

        wrap.querySelectorAll('[data-kyt-step-id]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const sid = btn.getAttribute('data-kyt-step-id');
                if (!sid) return;
                if (checkedStepSet.has(sid)) checkedStepSet.delete(sid);
                else checkedStepSet.add(sid);
                hideKytFormError();
                renderKytChecklistStepsUI();
            });
        });

        const progEl = document.getElementById('peaKytStepProgressSummary');
        if (progEl) {
            const doneCount = checkedStepSet.size;
            progEl.textContent = doneCount === KYT_CHECKLIST_STEPS.length
                ? `ยืนยันครบ ${doneCount} / ${KYT_CHECKLIST_STEPS.length} ขั้นตอน`
                : `ยืนยันแล้ว ${doneCount} / ${KYT_CHECKLIST_STEPS.length} ขั้นตอน`;
            progEl.className = `${activeKytTab === 'checklist' ? '' : 'hidden '}text-xs font-bold pea-kyt-tabular ${
                doneCount === KYT_CHECKLIST_STEPS.length ? 'text-emerald-700' : 'text-blue-800'
            }`;
        }

        const checkAllBtn = document.getElementById('peaKytCheckAllBtn');
        if (checkAllBtn) {
            checkAllBtn.textContent = checkedStepSet.size === KYT_CHECKLIST_STEPS.length
                ? 'ยกเลิกการเลือกทั้งหมด'
                : 'เลือกยืนยันครบทุกข้อ';
        }
    }

    function renderKytHazardTagsUI() {
        const wrap = document.getElementById('peaKytHazardTagsContainer');
        if (!wrap) return;

        wrap.innerHTML = KYT_HAZARD_TAGS.map((tag, idx) => {
            const active = selectedHazardSet.has(tag);
            return `
                <button type="button"
                    data-kyt-hazard-idx="${idx}"
                    aria-pressed="${active ? 'true' : 'false'}"
                    class="px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                        active ? 'pea-kyt-hazard-active' : 'pea-kyt-hazard-idle'
                    }">
                    ${escapeHtmlSafe(tag)}
                </button>
            `;
        }).join('');

        wrap.querySelectorAll('[data-kyt-hazard-idx]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const idx = Number(btn.getAttribute('data-kyt-hazard-idx'));
                const tag = KYT_HAZARD_TAGS[idx];
                if (!tag) return;
                if (selectedHazardSet.has(tag)) selectedHazardSet.delete(tag);
                else selectedHazardSet.add(tag);
                renderKytHazardTagsUI();
            });
        });
    }

    function showKytFormError(msg) {
        const box = document.getElementById('peaKytFormErrorBox');
        if (!box) return;
        box.textContent = msg;
        box.classList.remove('hidden');
        box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }

    function hideKytFormError() {
        document.getElementById('peaKytFormErrorBox')?.classList.add('hidden');
    }

    function updateCoordsDisplay(lat, lon) {
        const latInp = document.getElementById('peaKytLatInput');
        const lonInp = document.getElementById('peaKytLonInput');
        const lbl = document.getElementById('peaKytCoordsLabel');
        const parsedLat = parseFiniteNumberOrNull(lat);
        const parsedLon = parseFiniteNumberOrNull(lon);
        if (parsedLat !== null && parsedLon !== null) {
            const la = parsedLat.toFixed(6);
            const lo = parsedLon.toFixed(6);
            if (latInp) latInp.value = la;
            if (lonInp) lonInp.value = lo;
            if (lbl) lbl.textContent = `${la}, ${lo}`;
        } else {
            if (latInp) latInp.value = '';
            if (lonInp) lonInp.value = '';
            if (lbl) lbl.textContent = 'ยังไม่ได้ระบุพิกัด GPS';
        }
    }

    function captureCurrentKytGps(showToastFeedback = false) {
        if (!navigator.geolocation) {
            if (showToastFeedback) showKytToast('เบราว์เซอร์ไม่รองรับการดึงพิกัด GPS');
            return;
        }
        const btn = document.getElementById('peaKytCaptureGpsBtn');
        if (btn) {
            btn.disabled = true;
            btn.textContent = 'กำลังจับพิกัด...';
        }
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = 'ดึงพิกัด GPS ปัจจุบัน';
                }
                updateCoordsDisplay(pos.coords.latitude, pos.coords.longitude);
                if (showToastFeedback) showKytToast('บันทึกพิกัด GPS หน้างานเรียบร้อยแล้ว');
            },
            () => {
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = 'ดึงพิกัด GPS ปัจจุบัน';
                }
                if (showToastFeedback) showKytToast('ไม่สามารถดึงพิกัด GPS ได้ในขณะนี้');
            },
            { enableHighAccuracy: true, timeout: 6500, maximumAge: 60000 }
        );
    }

    function clearStagedKytPhoto() {
        stagedFullPhotoDataUrl = '';
        stagedThumbPhotoDataUrl = '';
        stagedPhotoMimeType = 'image/jpeg';
        currentAiInspection = null;

        const inp = document.getElementById('peaKytPhotoInput');
        if (inp) inp.value = '';
        document.getElementById('peaKytPhotoPreviewWrap')?.classList.add('hidden');
        document.getElementById('peaKytClearPhotoBtn')?.classList.add('hidden');
        const aiBtn = document.getElementById('peaKytRunAiBtn');
        if (aiBtn) {
            aiBtn.disabled = true;
            aiBtn.textContent = 'ให้ AI ตรวจสอบอุปกรณ์ PPE จากภาพ';
        }
        const pickLbl = document.getElementById('peaKytPickPhotoLabel');
        if (pickLbl) pickLbl.textContent = 'ถ่ายภาพ / เลือกรูปช่างสวม PPE';

        document.getElementById('peaKytAiResultBox')?.classList.add('hidden');
        document.getElementById('peaKytRemediationBox')?.classList.add('hidden');
        const ackChk = document.getElementById('peaKytCorrectiveAckChk');
        if (ackChk) ackChk.checked = false;
    }

    async function handleKytPhotoFileSelected(ev) {
        const file = ev.target?.files?.[0];
        if (!file) return;
        hideKytFormError();
        try {
            const compressed = await compressImageFileForKyt(file);
            stagedFullPhotoDataUrl = compressed.fullDataUrl;
            stagedThumbPhotoDataUrl = compressed.thumbDataUrl;
            stagedPhotoMimeType = compressed.mimeType;
            currentAiInspection = null;

            const prevImg = document.getElementById('peaKytPhotoPreviewImg');
            if (prevImg) prevImg.src = stagedFullPhotoDataUrl;
            document.getElementById('peaKytPhotoPreviewWrap')?.classList.remove('hidden');
            document.getElementById('peaKytClearPhotoBtn')?.classList.remove('hidden');

            const pickLbl = document.getElementById('peaKytPickPhotoLabel');
            if (pickLbl) pickLbl.textContent = 'เปลี่ยนรูปถ่ายหน้างานใหม่';

            const aiBtn = document.getElementById('peaKytRunAiBtn');
            if (aiBtn) {
                aiBtn.disabled = false;
                aiBtn.textContent = 'ให้ AI ตรวจสอบอุปกรณ์ PPE จากภาพ';
            }

            document.getElementById('peaKytAiResultBox')?.classList.add('hidden');
            document.getElementById('peaKytRemediationBox')?.classList.add('hidden');

            // Automatically start AI PPE inspection right after photo selection for a true 30-second workflow
            await runAiPpeInspectionOnStagedPhoto();
        } catch (err) {
            showKytFormError(err?.message || 'ไม่สามารถประมวลผลรูปภาพได้ กรุณาลองใหม่');
        }
    }

    function renderAiInspectionResultUI(result) {
        const box = document.getElementById('peaKytAiResultBox');
        const remBox = document.getElementById('peaKytRemediationBox');
        if (!box) return;

        if (!result) {
            box.classList.add('hidden');
            remBox?.classList.add('hidden');
            return;
        }

        const meta = OVERALL_AI_META[result.overallStatus] || OVERALL_AI_META.NEEDS_FIX;
        const headerToneCls =
            meta.tone === 'emerald'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : meta.tone === 'amber'
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-rose-50 border-rose-300 text-rose-950';

        const itemsHtml = (result.ppeItems || [])
            .map((it) => {
                const stMeta = PPE_STATUS_META[it.status] || PPE_STATUS_META.warning;
                const stTextCls =
                    stMeta.tone === 'emerald'
                        ? 'text-emerald-800'
                        : stMeta.tone === 'rose'
                        ? 'text-rose-700'
                        : stMeta.tone === 'amber'
                        ? 'text-amber-800'
                        : 'text-slate-600';
                return `
                    <div class="py-1.5 border-b border-slate-200/80 last:border-b-0 flex flex-col gap-0.5">
                        <div class="flex items-center justify-between gap-2">
                            <span class="font-bold text-slate-900">${escapeHtmlSafe(it.itemLabel)}</span>
                            <span class="font-bold text-[11px] whitespace-nowrap ${stTextCls}">${escapeHtmlSafe(stMeta.label)}</span>
                        </div>
                        <div class="text-[11px] text-slate-600">${escapeHtmlSafe(it.observation)}</div>
                    </div>
                `;
            })
            .join('');

        const unsafeHtml =
            result.unsafeFindings && result.unsafeFindings.length > 0
                ? `
                    <div class="p-2.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1">
                        <div class="font-bold text-rose-900">จุดที่ไม่ปลอดภัย / ต้องแก้ไข:</div>
                        <ul class="list-disc pl-4 space-y-0.5 text-[11px] text-rose-900">
                            ${result.unsafeFindings.map((u) => `<li>${escapeHtmlSafe(u)}</li>`).join('')}
                        </ul>
                    </div>
                `
                : '';

        const recHtml =
            result.recommendations && result.recommendations.length > 0
                ? `
                    <div class="p-2.5 rounded-xl bg-white border border-slate-200 space-y-1">
                        <div class="font-bold text-slate-900">คำแนะนำตามมาตรฐานความปลอดภัย กฟภ.:</div>
                        <ul class="list-disc pl-4 space-y-0.5 text-[11px] text-slate-700">
                            ${result.recommendations.map((r) => `<li>${escapeHtmlSafe(r)}</li>`).join('')}
                        </ul>
                    </div>
                `
                : '';

        box.innerHTML = `
            <div class="p-3 rounded-xl border ${headerToneCls} space-y-1">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <span class="font-bold">${escapeHtmlSafe(meta.label)}</span>
                    <span class="text-[11px] font-semibold pea-kyt-tabular">พบช่างในภาพ ${result.personCount} คน</span>
                </div>
                <p class="text-[11.5px] leading-relaxed">${escapeHtmlSafe(result.summary)}</p>
            </div>
            ${itemsHtml ? `<div class="p-2.5 rounded-xl bg-white border border-slate-200">${itemsHtml}</div>` : ''}
            ${unsafeHtml}
            ${recHtml}
        `;
        box.classList.remove('hidden');

        if (result.overallStatus === 'NEEDS_FIX') {
            remBox?.classList.remove('hidden');
        } else {
            remBox?.classList.add('hidden');
        }
    }

    async function runAiPpeInspectionOnStagedPhoto() {
        if (isAiInspecting) return;
        if (isViewerReadonlySafe()) {
            showKytFormError('บัญชีผู้สำรวจข้อมูล (Viewer) ไม่สามารถสั่งตรวจสอบและบันทึกหลักฐานปฏิบัติงานได้');
            return;
        }
        if (!stagedFullPhotoDataUrl) {
            showKytFormError('กรุณาแนบรูปช่างหน้างานก่อนกดตรวจสอบด้วย AI');
            return;
        }
        hideKytFormError();
        isAiInspecting = true;

        const aiBtn = document.getElementById('peaKytRunAiBtn');
        const resultBox = document.getElementById('peaKytAiResultBox');
        if (aiBtn) {
            aiBtn.disabled = true;
            aiBtn.textContent = 'AI กำลังตรวจอุปกรณ์ PPE และจุดเสี่ยง...';
        }
        if (resultBox) {
            resultBox.innerHTML = `
                <div class="p-3 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-medium">
                    กำลังวิเคราะห์หมวกนิรภัย ถุงมือกันไฟฟ้า ชุดปฏิบัติงาน เข็มขัดกันตก รองเท้าเซฟตี้ และสภาพแวดล้อมหน้างาน...
                </div>
            `;
            resultBox.classList.remove('hidden');
        }

        const wtKey = document.getElementById('peaKytWorkTypeSelect')?.value || 'hv_line';
        const wtLabel = KYT_WORK_TYPES[wtKey]?.label || '';
        const jobRef = document.getElementById('peaKytJobRefInput')?.value || '';
        const sharedVoiceKey = getSharedVoiceApiKey();

        async function runStaticHostFallbackWithVoiceKey(apiKey) {
            const rawBase64 = String(stagedFullPhotoDataUrl || '').replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '').replace(/\s+/g, '');
            const sysText =
                'คุณคือวิศวกรความปลอดภัยอาวุโส (Safety Officer — Zero Accident) ของการไฟฟ้าส่วนภูมิภาค (กฟภ. / PEA) ' +
                'ตรวจภาพถ่ายช่างไฟฟ้าหน้างานก่อนเริ่มงาน 6 หมวดเสมอ: helmet (หมวกนิรภัยและสายรัดคาง), gloves (ถุงมือกันไฟฟ้า), attire_vest (ชุดปฏิบัติงาน/เสื้อสะท้อนแสง), ' +
                'harness (เข็มขัดกันตก), footwear (รองเท้าเซฟตี้กันไฟฟ้า), workzone (กรวยจราจร/พื้นที่ปลอดภัย). ' +
                'หากมุมกล้องมองไม่เห็นส่วนใดให้ระบุ status เป็น not_visible, หากในภาพไม่มีคนเลยให้ตั้ง overallStatus เป็น INVALID_PHOTO, ' +
                'หากขาด PPE หรือใส่ไม่รัดกุมให้ตั้ง overallStatus เป็น NEEDS_FIX พร้อมชี้จุดไม่ปลอดภัยใน unsafeFindings และคำแนะนำแก้ไขตามมาตรฐานความปลอดภัยใน recommendations.';
            const promptText =
                `ตรวจสอบความพร้อมอุปกรณ์ PPE และความปลอดภัยหน้างานจากภาพถ่ายนี้:\n` +
                `- ประเภทงาน: ${wtLabel || 'งานระบบจำหน่ายแรงสูง / แผน PM'}\n` +
                `- อ้างอิงใบงาน / วงจร: ${jobRef || '-'}\n` +
                `ตรวจครบทั้ง 6 หมวด (helmet, gloves, attire_vest, harness, footwear, workzone) เป็นภาษาไทยกระชับชัดเจน`;
            const responseSchema = {
                type: 'OBJECT',
                properties: {
                    overallStatus: { type: 'STRING' },
                    personCount: { type: 'INTEGER' },
                    summary: { type: 'STRING' },
                    ppeItems: {
                        type: 'ARRAY',
                        items: {
                            type: 'OBJECT',
                            properties: {
                                itemKey: { type: 'STRING' },
                                itemLabel: { type: 'STRING' },
                                status: { type: 'STRING' },
                                observation: { type: 'STRING' }
                            },
                            required: ['itemKey', 'itemLabel', 'status', 'observation']
                        }
                    },
                    unsafeFindings: { type: 'ARRAY', items: { type: 'STRING' } },
                    recommendations: { type: 'ARRAY', items: { type: 'STRING' } }
                },
                required: ['overallStatus', 'personCount', 'summary', 'ppeItems', 'unsafeFindings', 'recommendations']
            };

            const keyTag = String(apiKey || '').slice(-10);
            const candidateModels = await resolveAvailableKytVisionModels(apiKey);
            let lastErr = null;
            for (const modelId of candidateModels) {
                const baseGenCfg = {
                    responseMimeType: 'application/json',
                    responseSchema
                };
                const lowThinkingCfg = {
                    ...baseGenCfg,
                    thinkingConfig: { thinkingLevel: 'LOW' }
                };

                for (const genCfg of [lowThinkingCfg, baseGenCfg]) {
                    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
                    const timer = ctrl ? setTimeout(() => ctrl.abort(), 24000) : null;
                    try {
                        const resp = await fetch(
                            `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent`,
                            {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/json',
                                    'x-goog-api-key': apiKey
                                },
                                body: JSON.stringify({
                                    systemInstruction: { parts: [{ text: sysText }] },
                                    contents: [
                                        {
                                            parts: [
                                                { inlineData: { mimeType: stagedPhotoMimeType || 'image/jpeg', data: rawBase64 } },
                                                { text: promptText }
                                            ]
                                        }
                                    ],
                                    generationConfig: genCfg
                                }),
                                signal: ctrl ? ctrl.signal : undefined
                            }
                        );
                        const data = await resp.json().catch(() => null);
                        if (resp.ok && data) {
                            const parts = data?.candidates?.[0]?.content?.parts || [];
                            const rawJson = parts
                                .filter((pt) => !pt?.thought && typeof pt?.text === 'string')
                                .map((pt) => pt.text)
                                .join('\n')
                                .trim();
                            if (rawJson) {
                                return JSON.parse(rawJson);
                            }
                        }
                        const errMsg = String(data?.error?.message || `HTTP ${resp.status}`);
                        if (
                            resp.status === 401 ||
                            /API_KEY_INVALID|API key not valid|key expired|UNAUTHENTICATED|API_KEY_HTTP_REFERRER_BLOCKED|Requests from referer/i.test(errMsg)
                        ) {
                            throw new Error('คีย์ AI ประจำกลุ่มไม่ถูกต้อง ถูกจำกัดสิทธิ์โดเมน หรือหมดอายุ กรุณาตรวจสอบคีย์ในระบบผู้ช่วยเสียงสด/แผนงาน PM');
                        }
                        if (resp.status === 404 || /not found|is not supported for generateContent/i.test(errMsg)) {
                            unsupportedKytModels.add(`${keyTag}:${modelId}`);
                            lastErr = new Error(errMsg);
                            break;
                        }
                        if (resp.status === 400 && genCfg === lowThinkingCfg) continue;
                        lastErr = new Error(errMsg);
                        break;
                    } catch (e) {
                        if (/คีย์ AI ประจำกลุ่มไม่ถูกต้อง/.test(String(e?.message || ''))) throw e;
                        lastErr = e;
                        break;
                    } finally {
                        if (timer) clearTimeout(timer);
                    }
                }
            }
            throw lastErr || new Error('ไม่สามารถเชื่อมต่อบริการ AI ตรวจอุปกรณ์ PPE ได้ในขณะนี้');
        }

        try {
            const reqHeaders = { 'Content-Type': 'application/json' };
            if (sharedVoiceKey) {
                reqHeaders['x-pea-group-ai-key'] = sharedVoiceKey;
            }

            let rawInspectionPayload = null;
            let shouldFallbackToClientVoiceKey = false;
            let serverErrorMsg = '';

            try {
                const res = await fetch('./api/kyt-ppe-inspect', {
                    method: 'POST',
                    headers: reqHeaders,
                    body: JSON.stringify({
                        imageBase64: stagedFullPhotoDataUrl,
                        mimeType: stagedPhotoMimeType,
                        workTypeLabel: wtLabel,
                        jobRef,
                        checkedSteps: Array.from(checkedStepSet)
                    })
                });

                const payload = await res.json().catch(() => ({}));
                if (res.ok && payload?.status !== 'error') {
                    rawInspectionPayload = payload.result || payload;
                } else if ((res.status === 404 || res.status === 405 || res.status === 502 || res.status === 503) && sharedVoiceKey) {
                    // Static web host (no /api/kyt-ppe-inspect route) or unconfigured server env -> use pea-live-voice.js shared key
                    shouldFallbackToClientVoiceKey = true;
                } else {
                    serverErrorMsg =
                        payload?.message ||
                        (res.status === 404
                            ? 'ยังไม่ได้ตั้งค่าคีย์ AI ประจำกลุ่ม (ใช้คีย์เดียวกับผู้ช่วยเสียงสด pea-live-voice.js / ปฏิทินแผนงาน PM ได้ทันที)'
                            : `ไม่สามารถวิเคราะห์รูปภาพได้ (HTTP ${res.status})`);
                }
            } catch (netErr) {
                if (sharedVoiceKey) {
                    shouldFallbackToClientVoiceKey = true;
                } else {
                    serverErrorMsg = netErr?.message || 'ไม่สามารถเชื่อมต่อระบบ AI ตรวจ PPE ได้';
                }
            }

            if (!rawInspectionPayload && shouldFallbackToClientVoiceKey && sharedVoiceKey) {
                rawInspectionPayload = await runStaticHostFallbackWithVoiceKey(sharedVoiceKey);
            }

            if (!rawInspectionPayload) {
                throw new Error(
                    serverErrorMsg ||
                        'ยังไม่ได้ตั้งค่าคีย์ AI ประจำกลุ่ม (สามารถใช้คีย์เดียวกับผู้ช่วยเสียงสด pea-live-voice.js / ปฏิทินแผนงาน PM ได้ทันที)'
                );
            }

            currentAiInspection = normalizeAiPpeInspectionResult(rawInspectionPayload);
            renderAiInspectionResultUI(currentAiInspection);

            if (currentAiInspection?.overallStatus === 'PASS') {
                checkedStepSet.add('wear_full_ppe');
                renderKytChecklistStepsUI();
                showKytToast('AI ตรวจสอบอุปกรณ์ PPE ผ่านเกณฑ์ความปลอดภัย');
            } else if (currentAiInspection?.overallStatus === 'NEEDS_FIX') {
                showKytToast('AI พบจุดที่ควรแก้ไขตามมาตรฐานความปลอดภัย กรุณาตรวจสอบรายละเอียด');
            }
        } catch (err) {
            currentAiInspection = null;
            if (resultBox) {
                resultBox.innerHTML = `
                    <div class="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-semibold">
                        ${escapeHtmlSafe(err?.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อระบบ AI ตรวจ PPE')}
                    </div>
                `;
                resultBox.classList.remove('hidden');
            }
        } finally {
            isAiInspecting = false;
            if (aiBtn) {
                aiBtn.disabled = !stagedFullPhotoDataUrl;
                aiBtn.textContent = currentAiInspection
                    ? 'ให้ AI ตรวจสอบรูปภาพนี้อีกครั้ง'
                    : 'ให้ AI ตรวจสอบอุปกรณ์ PPE จากภาพ';
            }
        }
    }

    function resetKytChecklistForm(prefill = null) {
        hideKytFormError();
        checkedStepSet.clear();
        selectedHazardSet.clear();
        clearStagedKytPhoto();

        const p = prefill && typeof prefill === 'object' ? prefill : {};
        currentLinkedContext = {
            sourceType: String(p.sourceType || 'manual'),
            sourceId: String(p.sourceId || ''),
            feeder: String(p.feeder || '')
        };

        const wtSel = document.getElementById('peaKytWorkTypeSelect');
        if (wtSel) wtSel.value = KYT_WORK_TYPES[p.workType] ? p.workType : 'hv_line';

        const refInp = document.getElementById('peaKytJobRefInput');
        if (refInp) refInp.value = String(p.jobRef || '');

        const fdInp = document.getElementById('peaKytFeederInput');
        if (fdInp) fdInp.value = String(p.feeder || '');

        const leaderInp = document.getElementById('peaKytLeaderInput');
        if (leaderInp) leaderInp.value = String(p.leaderName || getCurrentUserDisplaySafe());

        const cntInp = document.getElementById('peaKytTeamCountInput');
        if (cntInp) cntInp.value = String(p.teamCount || 2);

        const noteInp = document.getElementById('peaKytCorrectiveNoteInput');
        if (noteInp) noteInp.value = '';

        if (Array.isArray(p.defaultHazards)) {
            p.defaultHazards.forEach((h) => {
                if (KYT_HAZARD_TAGS.includes(h)) selectedHazardSet.add(h);
            });
        }

        const preLat = parseFiniteNumberOrNull(p.lat);
        const preLon = parseFiniteNumberOrNull(p.lon);
        if (preLat !== null && preLon !== null) {
            updateCoordsDisplay(preLat, preLon);
        } else {
            updateCoordsDisplay(null, null);
            captureCurrentKytGps(false);
        }

        renderKytChecklistStepsUI();
        renderKytHazardTagsUI();
    }

    function handleKytFormSubmit(ev) {
        ev.preventDefault();
        if (isViewerReadonlySafe()) {
            showKytFormError('บัญชีผู้สำรวจข้อมูล (Viewer) ไม่สามารถบันทึกหลักฐานปฏิบัติงานได้');
            return;
        }
        hideKytFormError();

        const validation = validateKytSubmissionInput({
            ownerGroup: getCurrentBranchSafe() === '__ADMIN_ALL__' ? 'กฟส.บึง' : getCurrentBranchSafe(),
            leaderName: document.getElementById('peaKytLeaderInput')?.value,
            teamCount: document.getElementById('peaKytTeamCountInput')?.value,
            workType: document.getElementById('peaKytWorkTypeSelect')?.value,
            jobRef: document.getElementById('peaKytJobRefInput')?.value,
            linkedSourceType: currentLinkedContext.sourceType,
            linkedSourceId: currentLinkedContext.sourceId,
            feeder: document.getElementById('peaKytFeederInput')?.value,
            lat: document.getElementById('peaKytLatInput')?.value,
            lon: document.getElementById('peaKytLonInput')?.value,
            checkedStepIds: Array.from(checkedStepSet),
            selectedHazards: Array.from(selectedHazardSet),
            photoDataUrl: stagedFullPhotoDataUrl,
            photoThumbDataUrl: stagedThumbPhotoDataUrl,
            aiInspection: currentAiInspection,
            correctiveConfirmed: document.getElementById('peaKytCorrectiveAckChk')?.checked,
            correctiveNote: document.getElementById('peaKytCorrectiveNoteInput')?.value
        });

        if (!validation.ok) {
            showKytFormError(validation.error);
            return;
        }

        const newRecord = validation.record;
        const rawPhotoForCloud = stagedFullPhotoDataUrl || newRecord.photoThumbDataUrl || '';
        const existingAll = readKytLogsFromStorage();
        const updatedList = [newRecord, ...existingAll];
        persistKytLogs(updatedList, newRecord.ownerGroup);

        selectedDetailRecordId = newRecord.id;
        resetKytChecklistForm();
        switchPeaKytTab('archive');
        showKytToast('บันทึกหลักฐานเช็กลิสต์ความปลอดภัย KYT / Zero Accident เรียบร้อยแล้ว');

        if (rawPhotoForCloud.startsWith('data:image/') && navigator.onLine !== false) {
            uploadKytPhotoToDriveIfOnline(rawPhotoForCloud, newRecord.ownerGroup, newRecord.jobRef)
                .then((uploaded) => {
                    if (!uploaded?.driveUrl) return;
                    const latestAll = readKytLogsFromStorage();
                    const idx = latestAll.findIndex((r) => r && String(r.id) === String(newRecord.id));
                    if (idx === -1) return;
                    latestAll[idx] = {
                        ...latestAll[idx],
                        photoDriveUrl: uploaded.driveUrl,
                        photoFileId: uploaded.fileId || '',
                        updatedAt: new Date().toISOString()
                    };
                    persistKytLogs(latestAll, newRecord.ownerGroup);
                    renderKytArchivePaneUI();
                })
                .catch(() => {});
        }
    }

    // ========================================================================
    // 5. ZERO ACCIDENT ARCHIVE LIST, EVIDENCE VIEWER, LINE COPY & CSV EXPORT
    // ========================================================================
    function copyTextToClipboardSafe(text, okMsg) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(
                () => showKytToast(okMsg),
                () => fallbackCopy(text, okMsg)
            );
            return;
        }
        fallbackCopy(text, okMsg);
    }

    function fallbackCopy(text, okMsg) {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            ta.remove();
            showKytToast(okMsg);
        } catch (e) {}
    }

    function renderKytDetailCardUI(record) {
        const wrap = document.getElementById('peaKytDetailCardWrap');
        if (!wrap) return;
        if (!record) {
            wrap.classList.add('hidden');
            return;
        }

        const wtLabel = KYT_WORK_TYPES[record.workType]?.label || record.workType;
        const statusText =
            record.clearanceStatus === 'CLEARED_PASS'
                ? 'AI ตรวจอุปกรณ์ PPE ผ่านเกณฑ์ครบถ้วน'
                : 'ตรวจพบจุดเสี่ยงและยืนยันแก้ไขครบถ้วนก่อนเริ่มงาน';

        const ppeRowsHtml = (record.aiInspection?.ppeItems || [])
            .map((it) => {
                const stMeta = PPE_STATUS_META[it.status] || PPE_STATUS_META.warning;
                return `<div class="flex items-start justify-between gap-2 py-1 border-b border-slate-200/70 last:border-b-0"><span class="font-semibold text-slate-800">${escapeHtmlSafe(it.itemLabel)}: <span class="font-normal text-slate-600">${escapeHtmlSafe(it.observation)}</span></span><span class="font-bold text-[11px] shrink-0 text-slate-800">${escapeHtmlSafe(stMeta.label)}</span></div>`;
            })
            .join('');

        const recs = record.aiInspection?.recommendations || [];
        const hazards = record.selectedHazards || [];

        wrap.innerHTML = `
            <div class="flex items-start justify-between gap-3 pb-2 border-b border-slate-200">
                <div class="min-w-0">
                    <div class="font-bold text-sm text-slate-900">${escapeHtmlSafe(record.jobRef)}</div>
                    <div class="text-[11px] text-slate-600 pea-kyt-tabular mt-0.5">
                        ${escapeHtmlSafe(record.ownerGroup || '-')} · ${escapeHtmlSafe(formatThaiDateTimeShort(record.createdAt))} · หัวหน้าชุด ${escapeHtmlSafe(record.leaderName)} (ทีม ${record.teamCount || 1} คน)${record.feeder ? ` · วงจร ${escapeHtmlSafe(record.feeder)}` : ''}
                    </div>
                </div>
                <button type="button" id="peaKytCloseDetailBtn" class="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-semibold shrink-0">ย่อรายละเอียด</button>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div class="md:col-span-4">
                    ${
                        (record.photoThumbDataUrl || record.photoDriveUrl)
                            ? `<img src="${escapeHtmlSafe(record.photoThumbDataUrl || record.photoDriveUrl)}" alt="หลักฐานภาพถ่าย PPE หน้างาน" referrerPolicy="no-referrer" class="w-full rounded-xl border border-slate-300 object-cover max-h-56">`
                            : `<div class="p-6 rounded-xl bg-slate-200/70 border border-slate-300 text-center text-slate-600 text-xs font-medium">บันทึกซิงค์จากคลาวด์ (ไม่มีภาพถ่ายแนบ)</div>`
                    }
                </div>
                <div class="md:col-span-8 space-y-2.5">
                    <div class="text-xs">
                        <span class="font-bold text-slate-800">ประเภทงาน:</span> ${escapeHtmlSafe(wtLabel)}
                    </div>
                    <div class="text-xs">
                        <span class="font-bold text-slate-800">สถานะมาตรฐานความปลอดภัย:</span>
                        <span class="font-bold ${record.clearanceStatus === 'CLEARED_PASS' ? 'text-emerald-700' : 'text-amber-800'}">${escapeHtmlSafe(statusText)}</span>
                    </div>
                    ${record.aiInspection?.summary ? `<div class="p-2.5 rounded-lg bg-white border border-slate-200 text-slate-800">${escapeHtmlSafe(record.aiInspection.summary)}</div>` : ''}
                    ${ppeRowsHtml ? `<div class="p-2.5 rounded-lg bg-white border border-slate-200">${ppeRowsHtml}</div>` : ''}
                    ${recs.length > 0 ? `<div class="text-[11px] text-slate-700"><span class="font-bold">คำแนะนำ AI:</span> ${escapeHtmlSafe(recs.join(' | '))}</div>` : ''}
                    ${record.correctiveNote ? `<div class="text-[11px] text-amber-900 font-semibold">บันทึกการแก้ไขก่อนเริ่มงาน: ${escapeHtmlSafe(record.correctiveNote)}</div>` : ''}
                    ${hazards.length > 0 ? `<div class="text-[11px] text-slate-600"><span class="font-bold">ความเสี่ยงหน้างานที่เฝ้าระวัง:</span> ${escapeHtmlSafe(hazards.join(' · '))}</div>` : ''}
                    <div class="flex flex-wrap gap-2 pt-1">
                        <button type="button" id="peaKytCopyLineDetailBtn" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition">คัดลอกสรุปหลักฐานส่ง LINE</button>
                        ${
                            record.lat !== null && record.lon !== null
                                ? `<a href="https://www.google.com/maps?q=${Number(record.lat).toFixed(6)},${Number(record.lon).toFixed(6)}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-semibold no-underline">ดูพิกัดหน้างานบนแผนที่</a>`
                                : ''
                        }
                    </div>
                </div>
            </div>
        `;
        wrap.classList.remove('hidden');

        document.getElementById('peaKytCloseDetailBtn')?.addEventListener('click', () => {
            selectedDetailRecordId = '';
            wrap.classList.add('hidden');
        });
        document.getElementById('peaKytCopyLineDetailBtn')?.addEventListener('click', () => {
            copyTextToClipboardSafe(formatKytLineSummary(record), 'คัดลอกหลักฐาน KYT สำหรับส่งห้อง LINE เรียบร้อยแล้ว');
        });
    }

    function renderKytArchivePaneUI() {
        const records = getScopedKytLogs();
        const stats = computeKytComplianceStats(records);

        const elTotal = document.getElementById('peaKytStatTotal');
        const elToday = document.getElementById('peaKytStatToday');
        const elPass = document.getElementById('peaKytStatPass');
        const elFixed = document.getElementById('peaKytStatFixed');
        if (elTotal) elTotal.textContent = String(stats.totalCount);
        if (elToday) elToday.textContent = String(stats.todayCount);
        if (elPass) elPass.textContent = String(stats.aiDirectPassCount);
        if (elFixed) elFixed.textContent = String(stats.remediatedCount);

        const kw = archiveSearchKeyword.trim().toLowerCase();
        const filtered = records.filter((r) => {
            if (archiveFilterMode !== 'ALL' && r.clearanceStatus !== archiveFilterMode) return false;
            if (!kw) return true;
            const hay = `${r.jobRef || ''} ${r.feeder || ''} ${r.leaderName || ''} ${r.ownerGroup || ''} ${r.aiInspection?.summary || ''}`.toLowerCase();
            return hay.includes(kw);
        });

        const selectedRec = selectedDetailRecordId
            ? records.find((r) => String(r.id) === String(selectedDetailRecordId)) || null
            : null;
        renderKytDetailCardUI(selectedRec);

        const listWrap = document.getElementById('peaKytArchiveListWrap');
        if (!listWrap) return;

        if (filtered.length === 0) {
            listWrap.innerHTML = `
                <div class="pea-kyt-empty-card p-8 rounded-xl text-center space-y-2.5">
                    <div class="text-sm font-bold text-teal-900">ยังไม่มีหลักฐานเช็กลิสต์ความปลอดภัย KYT ในหมวดที่เลือก</div>
                    <p class="text-xs text-teal-800/90">ก่อนเริ่มปฏิบัติงานระบบแรงสูงหรือแผน PM ให้ทีมช่างกดยืนยัน 5 ขั้นตอนและถ่ายภาพตรวจ PPE ด้วย AI เพื่อบันทึกเป็นหลักฐาน</p>
                    <button type="button" id="peaKytEmptyStartBtn" class="pea-kyt-btn-emerald px-4 py-2 rounded-xl text-xs font-bold transition">เริ่มทำเช็กลิสต์ KYT รายการแรก</button>
                </div>
            `;
            document.getElementById('peaKytEmptyStartBtn')?.addEventListener('click', () => switchPeaKytTab('checklist'));
            return;
        }

        listWrap.innerHTML = filtered
            .map((r) => {
                const wtShort = KYT_WORK_TYPES[r.workType]?.shortLabel || 'งานระบบจำหน่าย';
                const statusShort =
                    r.clearanceStatus === 'CLEARED_PASS'
                        ? 'AI ตรวจ PPE ผ่านเกณฑ์'
                        : 'แก้ไขตามคำแนะนำ AI แล้ว';
                const statusColor =
                    r.clearanceStatus === 'CLEARED_PASS' ? 'text-emerald-700' : 'text-amber-800';

                return `
                    <div class="p-3 rounded-xl bg-white border border-blue-200 hover:border-blue-400 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition">
                        <div class="flex items-start gap-3 min-w-0">
                            ${
                                (r.photoThumbDataUrl || r.photoDriveUrl)
                                    ? `<img src="${escapeHtmlSafe(r.photoThumbDataUrl || r.photoDriveUrl)}" alt="รูป PPE ช่าง ${escapeHtmlSafe(r.leaderName)}" referrerPolicy="no-referrer" class="w-14 h-14 rounded-lg object-cover border border-blue-200 shrink-0">`
                                    : `<div class="w-14 h-14 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-[10px] font-extrabold text-blue-700 shrink-0">KYT</div>`
                            }
                            <div class="min-w-0 space-y-0.5">
                                <div class="font-bold text-xs sm:text-sm text-indigo-950 truncate">${escapeHtmlSafe(r.jobRef)}</div>
                                <div class="text-[11px] text-blue-800/90 pea-kyt-tabular">
                                    ${escapeHtmlSafe(formatThaiDateTimeShort(r.createdAt))} · ${escapeHtmlSafe(r.ownerGroup || '-')} · ${escapeHtmlSafe(wtShort)}${r.feeder ? ` · วงจร ${escapeHtmlSafe(r.feeder)}` : ''}
                                </div>
                                <div class="text-[11px] text-slate-700">
                                    ผู้ยืนยัน: <span class="font-bold text-teal-900">${escapeHtmlSafe(r.leaderName)}</span> (ทีม ${r.teamCount || 1} คน) · ยืนยันครบ 5/5 ข้อ · <span class="font-bold ${statusColor}">${escapeHtmlSafe(statusShort)}</span>
                                </div>
                            </div>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                            <button type="button" data-kyt-view-id="${escapeHtmlSafe(r.id)}" class="pea-kyt-btn-sky px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap">ดูหลักฐาน</button>
                            <button type="button" data-kyt-copy-id="${escapeHtmlSafe(r.id)}" class="pea-kyt-btn-emerald px-2.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap">คัดลอก LINE</button>
                        </div>
                    </div>
                `;
            })
            .join('');

        listWrap.querySelectorAll('[data-kyt-view-id]').forEach((btn) => {
            btn.addEventListener('click', () => {
                selectedDetailRecordId = btn.getAttribute('data-kyt-view-id') || '';
                renderKytArchivePaneUI();
                document.getElementById('peaKytDetailCardWrap')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });
        });

        listWrap.querySelectorAll('[data-kyt-copy-id]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const rid = btn.getAttribute('data-kyt-copy-id');
                const found = records.find((x) => String(x.id) === String(rid));
                if (found) {
                    copyTextToClipboardSafe(formatKytLineSummary(found), 'คัดลอกหลักฐาน KYT สำหรับส่งห้อง LINE เรียบร้อยแล้ว');
                }
            });
        });
    }

    function exportKytArchiveCsv() {
        const records = getScopedKytLogs();
        if (records.length === 0) {
            showKytToast('ยังไม่มีข้อมูลหลักฐานความปลอดภัยสำหรับส่งออก');
            return;
        }
        const { headers, rows } = buildKytCsvRows(records);
        const branchName = (getCurrentBranchSafe() === '__ADMIN_ALL__' ? 'ทุกสาขา' : getCurrentBranchSafe()).replace(
            /[\\/:*?"<>|\s]+/g,
            '_'
        );
        const filename = `PEA_ZeroAccident_KYT_${branchName}_${getBangkokDateIsoPure()}.csv`;

        if (typeof window.PeaCore?.downloadCsvFallback === 'function') {
            window.PeaCore.downloadCsvFallback(headers, rows, filename);
        } else {
            const csvBody = [headers, ...rows]
                .map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
                .join('\r\n');
            const blob = new Blob(['\uFEFF' + csvBody], { type: 'text/csv;charset=utf-8;' });
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => {
                URL.revokeObjectURL(a.href);
                a.remove();
            }, 1000);
        }
        showKytToast('ส่งออกไฟล์ทะเบียนหลักฐานความปลอดภัย Zero Accident (.CSV) สำเร็จ');
    }

    // ========================================================================
    // 6. ENTRY POINTS & INTEGRATION ACROSS PAGE2.HTML, INDEX.HTML, SCADA & PM
    // ========================================================================
    function openPeaKytModal(options = null) {
        ensureKytModalDom();
        const opts = options && typeof options === 'object' ? options : {};
        const tab = opts.tab === 'archive' ? 'archive' : 'checklist';

        if (opts.prefill || !document.getElementById('peaKytJobRefInput')?.value) {
            resetKytChecklistForm(opts.prefill || null);
        }
        refreshKytEntryBadges();
        switchPeaKytTab(tab);

        document.getElementById('peaKytModal')?.classList.remove('hidden');
    }

    function closePeaKytModal() {
        document.getElementById('peaKytModal')?.classList.add('hidden');
    }

    function injectKytEntryButtons() {
        injectKytGuardStyles();

        // 1) page2.html Top Header Quick Button (next to สรุปพัสดุ)
        const matTopBtn = document.getElementById('openMatSummaryTopBtn');
        if (matTopBtn?.parentElement && !document.getElementById('btnOpenPeaKytTechHeader')) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'btnOpenPeaKytTechHeader';
            btn.className = 'bg-teal-900/90 hover:bg-teal-950 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-teal-200/40 whitespace-nowrap shrink-0 pea-kyt-tabular';
            btn.textContent = 'เช็กลิสต์ KYT (0)';
            btn.addEventListener('click', () => openPeaKytModal({ tab: 'checklist' }));
            matTopBtn.parentElement.insertBefore(btn, matTopBtn);
        }

        // 2) page2.html SCADA Control Toolbar Button
        const scadaToolbar = document.getElementById('scadaControlToolbar');
        if (scadaToolbar && !document.getElementById('btnOpenPeaKytScadaToolbar')) {
            const safetySlot = document.getElementById('scadaCatSafetySlot') || scadaToolbar.querySelector('.flex.items-center.gap-1\\.5.flex-wrap:last-child');
            if (safetySlot) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.id = 'btnOpenPeaKytScadaToolbar';
                btn.className = 'bg-teal-700 hover:bg-teal-600 text-white border border-teal-300/50 px-2.5 py-1 rounded-xl text-[11px] font-bold shadow transition whitespace-nowrap shrink-0 pea-kyt-tabular';
                btn.textContent = 'เช็กลิสต์ KYT (0)';
                btn.addEventListener('click', () => openPeaKytModal({ tab: 'checklist' }));
                safetySlot.insertBefore(btn, safetySlot.firstChild);
            }
        }

        // 3) page2.html #inspectModal (Technician Field Job Inspection Modal) Quick KYT Banner
        const modalSummaryEl = document.getElementById('modalJobSummary');
        if (modalSummaryEl?.parentElement && !document.getElementById('peaInspectModalKytQuickBar')) {
            const bar = document.createElement('div');
            bar.id = 'peaInspectModalKytQuickBar';
            bar.className = 'p-2.5 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-between gap-2 text-xs';
            bar.innerHTML = `
                <div class="min-w-0">
                    <div class="font-bold text-teal-950">ความปลอดภัยก่อนขึ้นปฏิบัติงาน (Zero Accident)</div>
                    <div class="text-[11px] text-teal-800 truncate">ยืนยันเช็กลิสต์ 30 วินาที และถ่ายรูปตรวจ PPE ด้วย AI</div>
                </div>
                <button type="button" id="btnLaunchKytFromInspectModal" class="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold transition whitespace-nowrap shrink-0">เช็กลิสต์ KYT + ตรวจ PPE</button>
            `;
            modalSummaryEl.insertAdjacentElement('afterend', bar);

            document.getElementById('btnLaunchKytFromInspectModal')?.addEventListener('click', () => {
                const summaryText = (document.getElementById('modalJobSummary')?.textContent || '').replace(/\s+/g, ' ').trim();
                const inspName = (document.getElementById('techInspectorInput')?.value || '').trim();
                openPeaKytModal({
                    tab: 'checklist',
                    prefill: {
                        workType: 'fault_repair',
                        jobRef: summaryText.slice(0, 120) || 'งานตรวจสอบแก้ไขกระแสไฟฟ้าขัดข้อง',
                        leaderName: inspName || getCurrentUserDisplaySafe(),
                        sourceType: 'tech_job'
                    }
                });
            });
        }

        // 4) index.html Hero Bar & Tab 1 Action Bar
        const heroCallBtn = document.getElementById('peaGroupCallLeftHeroBtn');
        if (heroCallBtn?.parentElement && !document.getElementById('btnOpenPeaKytHero')) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'btnOpenPeaKytHero';
            btn.className = 'flex items-center gap-1 bg-teal-700 hover:bg-teal-800 text-white px-3 py-1.5 rounded-lg shadow-sm transition whitespace-nowrap shrink-0 pea-kyt-tabular';
            btn.textContent = 'เช็กลิสต์ KYT (0)';
            btn.addEventListener('click', () => openPeaKytModal({ tab: 'checklist' }));
            heroCallBtn.parentElement.appendChild(btn);
        }

        const tab1ActionBar = document.getElementById('tab1ScadaActionBtns');
        if (tab1ActionBar && !document.getElementById('btnOpenPeaKytTab1')) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'btnOpenPeaKytTab1';
            btn.className = 'bg-teal-700 hover:bg-teal-800 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-sm transition whitespace-nowrap shrink-0 pea-kyt-tabular';
            btn.textContent = 'เช็กลิสต์ KYT (0)';
            btn.addEventListener('click', () => {
                const feeder = (document.getElementById('circuitSelect')?.value || '').trim();
                const dev = (document.getElementById('deviceInput')?.value || '').trim();
                openPeaKytModal({
                    tab: 'checklist',
                    prefill: {
                        workType: 'hv_line',
                        jobRef: feeder ? `งานแก้ไขเหตุวงจร ${feeder}${dev ? ` (${dev})` : ''}` : (dev || ''),
                        feeder,
                        sourceType: 'tab1_fault'
                    }
                });
            });
            tab1ActionBar.appendChild(btn);
        }

        // 5) PM Plan Form Modal Quick Launch Button
        const pmScrollBody = document.getElementById('pmPlanFormScrollBody');
        if (pmScrollBody && !document.getElementById('peaPmKytQuickLaunchBar')) {
            const bar = document.createElement('div');
            bar.id = 'peaPmKytQuickLaunchBar';
            bar.className = 'p-3 rounded-xl bg-teal-50 border border-teal-200 flex flex-wrap items-center justify-between gap-2 text-xs';
            bar.innerHTML = `
                <div class="min-w-0">
                    <div class="font-bold text-teal-950">เช็กลิสต์ความปลอดภัยก่อนเริ่มงาน PM (Digital KYT 30 วินาที)</div>
                    <div class="text-[11px] text-teal-800">ให้ทีมช่างยืนยันเช็กไร้ไฟ ต่อกราวด์ และถ่ายรูปให้ AI ตรวจอุปกรณ์ PPE เก็บเป็นหลักฐานแผนงานนี้</div>
                </div>
                <button type="button" id="btnLaunchKytFromPmForm" class="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold transition whitespace-nowrap shrink-0">เปิดเช็กลิสต์ KYT + ตรวจ PPE</button>
            `;
            pmScrollBody.insertBefore(bar, pmScrollBody.firstChild);

            document.getElementById('btnLaunchKytFromPmForm')?.addEventListener('click', () => {
                const pmTitle = (document.getElementById('pmTitleInput')?.value || '').trim();
                const pmDate = (document.getElementById('pmDateInput')?.value || '').trim();
                openPeaKytModal({
                    tab: 'checklist',
                    prefill: {
                        workType: 'pm_outage',
                        jobRef: pmTitle ? `แผน PM: ${pmTitle}${pmDate ? ` (${pmDate})` : ''}` : 'งานบำรุงรักษาตามแผน PM',
                        sourceType: 'pm_plan'
                    }
                });
            });
        }
    }

    function refreshKytEntryBadges() {
        injectKytEntryButtons();
        const logs = getScopedKytLogs();
        const stats = computeKytComplianceStats(logs);
        const label = `เช็กลิสต์ KYT (${stats.todayCount > 0 ? `วันนี้ ${stats.todayCount}` : stats.totalCount})`;

        ['btnOpenPeaKytTechHeader', 'btnOpenPeaKytScadaToolbar', 'btnOpenPeaKytHero', 'btnOpenPeaKytTab1'].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.textContent = label;
        });

        const arcNum = document.getElementById('peaKytArchiveCountNum');
        if (arcNum) arcNum.textContent = String(logs.length);
    }

    // Helper for launching KYT directly from a specific SCADA pin or PM card
    window.openPeaKytForScadaPin = function (pinId, pinName, feeder, lat = null, lon = null) {
        openPeaKytModal({
            tab: 'checklist',
            prefill: {
                workType: 'hv_line',
                jobRef: pinName ? `ปฏิบัติงานที่อุปกรณ์ ${pinName}` : `ปฏิบัติงานหมุด ${pinId || ''}`,
                feeder: feeder || '',
                lat,
                lon,
                sourceType: 'scada_pin',
                sourceId: pinId || '',
                defaultHazards: ['ระวังไฟย้อนจาก Solar Rooftop / เครื่องกำเนิดไฟลูกค้า']
            }
        });
    };

    window.openPeaKytForScadaPinById = function (pinId) {
        let pin = null;
        try {
            const list = JSON.parse(localStorage.getItem('elec_labeled_places_list') || '[]');
            if (Array.isArray(list)) {
                pin = list.find((p) => p && String(p.id) === String(pinId)) || null;
            }
        } catch (e) {}
        const fd = pin?.scadaNode?.fd || pin?.feeder || '';
        const lat = parseFiniteNumberOrNull(pin?.lat);
        const lon = parseFiniteNumberOrNull(pin?.lon ?? pin?.lng);
        window.openPeaKytForScadaPin(pinId, pin?.name || '', fd, lat, lon);
    };

    window.openPeaKytForPmPlan = function (planId, planTitle, planDate, lat = null, lon = null) {
        openPeaKytModal({
            tab: 'checklist',
            prefill: {
                workType: 'pm_outage',
                jobRef: planTitle ? `แผน PM: ${planTitle}${planDate ? ` (${planDate})` : ''}` : 'งานตามแผนดับไฟ PM',
                lat,
                lon,
                sourceType: 'pm_plan',
                sourceId: planId || ''
            }
        });
    };

    window.openPeaKytForPmPlanById = function (planId) {
        let plan = null;
        try {
            const list = JSON.parse(localStorage.getItem('elec_pm_calendar_plans_v1') || '[]');
            if (Array.isArray(list)) {
                plan = list.find((p) => p && String(p.id) === String(planId)) || null;
            }
        } catch (e) {}
        const lat = parseFiniteNumberOrNull(plan?.lat);
        const lon = parseFiniteNumberOrNull(plan?.lon);
        window.openPeaKytForPmPlan(planId, plan?.title || '', plan?.date || '', lat, lon);
    };

    window.openPeaKytModal = openPeaKytModal;
    window.closePeaKytModal = closePeaKytModal;
    window.refreshPeaKytBadges = refreshKytEntryBadges;

    function initKytModule() {
        injectKytEntryButtons();
        refreshKytEntryBadges();

        // Capture Escape key so closing #peaKytModal never accidentally closes underlying PM or SCADA modals,
        // while yielding to higher-priority system dialogs stacked above #peaKytModal.
        document.addEventListener(
            'keydown',
            (ev) => {
                if (ev.key !== 'Escape') return;
                if (
                    document.querySelector(
                        '#customConfirmModal:not(.hidden), #customAlertModal:not(.hidden), #customPromptModal:not(.hidden), #peaCriticalImpactAlertModal:not(.hidden), #pmAiKeyConfigModal:not(.hidden)'
                    )
                ) {
                    return;
                }
                const modal = document.getElementById('peaKytModal');
                if (modal && !modal.classList.contains('hidden')) {
                    ev.preventDefault();
                    ev.stopImmediatePropagation();
                    closePeaKytModal();
                }
            },
            true
        );

        const syncHandler = () => {
            refreshKytEntryBadges();
            const modal = document.getElementById('peaKytModal');
            if (modal && !modal.classList.contains('hidden') && activeKytTab === 'archive') {
                renderKytArchivePaneUI();
            }
        };

        window.addEventListener('storage', (ev) => {
            if (!ev.key || ev.key === STORAGE_KEY_KYT_LOGS || ev.key === TECH_LOC_MAP_KEY || ev.key === 'elec_app_current_group') {
                syncHandler();
            }
        });

        window.addEventListener('message', (ev) => {
            if (ev.data && ev.data.type === 'KYT_LOGS_UPDATED') syncHandler();
        });

        if (kytBroadcast) {
            kytBroadcast.onmessage = (ev) => {
                if (ev.data && ev.data.type === 'KYT_LOGS_UPDATED') syncHandler();
            };
        }

        if (typeof window.PeaCore?.onRealtimeChange === 'function') {
            window.PeaCore.onRealtimeChange((changedKeys) => {
                if (!Array.isArray(changedKeys) || changedKeys.some((k) => k === STORAGE_KEY_KYT_LOGS || k === TECH_LOC_MAP_KEY || k === 'elec_app_current_group')) {
                    syncHandler();
                }
            });
        }

        // Re-check dynamic DOM containers (including deep descendants like #scadaControlToolbar inside #techMainApp)
        let kytDomCheckTimer = null;
        const observer = new MutationObserver(() => {
            if (kytDomCheckTimer) return;
            kytDomCheckTimer = setTimeout(() => {
                kytDomCheckTimer = null;
                if (
                    (document.getElementById('pmPlanFormScrollBody') && !document.getElementById('peaPmKytQuickLaunchBar')) ||
                    (document.getElementById('scadaControlToolbar') && !document.getElementById('btnOpenPeaKytScadaToolbar'))
                ) {
                    refreshKytEntryBadges();
                }
            }, 150);
        });
        observer.observe(document.body, { childList: true, subtree: true });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initKytModule);
    } else {
        initKytModule();
    }
})();
