// ============================================================================
// ⚡🌿 PEA SMART GRID — LATERAL PHASE TAGGING & FAULT PRUNING ENGINE (scada-phase-filter.js)
// โมดูลจัดการรหัสเฟสสายแยกย่อย (A / B / C / AB / BC / AC / ABC) แบบ Pure Logic
// รองรับทั้ง Browser (window.PeaScadaPhase) และ Node.js Unit Tests (CommonJS/ESM)
// ============================================================================
(function (root, factory) {
    const api = factory();
    if (root) root.PeaScadaPhase = api;
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function () {
    'use strict';

    const PHASE_BIT_A = 4; // 0b100
    const PHASE_BIT_B = 2; // 0b010
    const PHASE_BIT_C = 1; // 0b001
    const PHASE_MASK_ALL = 7; // 0b111 (ABC)

    const VALID_CONDUCTOR_PHASES = ['ABC', 'A', 'B', 'C', 'AB', 'BC', 'AC'];

    const PHASE_META_MAP = {
        ABC: {
            code: 'ABC',
            mask: 7,
            count: 3,
            shortTh: '3 เฟส (ABC)',
            labelTh: 'สายหลัก/กิ่ง 3 เฟส (A-B-C)',
            pillText: '3Φ ABC',
            mapBadgeText: 'ABC',
            bgHex: '#334155',
            textHex: '#f8fafc',
            borderHex: '#94a3b8'
        },
        A: {
            code: 'A',
            mask: 4,
            count: 1,
            shortTh: '1 เฟส (A)',
            labelTh: 'สายแยก 1 เฟส (เฟส A)',
            pillText: '1Φ เฟส A',
            mapBadgeText: '⚡A',
            bgHex: '#dc2626',
            textHex: '#ffffff',
            borderHex: '#fca5a5'
        },
        B: {
            code: 'B',
            mask: 2,
            count: 1,
            shortTh: '1 เฟส (B)',
            labelTh: 'สายแยก 1 เฟส (เฟส B)',
            pillText: '1Φ เฟส B',
            mapBadgeText: '⚡B',
            bgHex: '#d97706',
            textHex: '#ffffff',
            borderHex: '#fde047'
        },
        C: {
            code: 'C',
            mask: 1,
            count: 1,
            shortTh: '1 เฟส (C)',
            labelTh: 'สายแยก 1 เฟส (เฟส C)',
            pillText: '1Φ เฟส C',
            mapBadgeText: '⚡C',
            bgHex: '#2563eb',
            textHex: '#ffffff',
            borderHex: '#93c5fd'
        },
        AB: {
            code: 'AB',
            mask: 6,
            count: 2,
            shortTh: '2 เฟส (AB)',
            labelTh: 'สายแยก 2 เฟส (เฟส A-B)',
            pillText: '2Φ A-B',
            mapBadgeText: '⚡AB',
            bgHex: '#ea580c',
            textHex: '#ffffff',
            borderHex: '#fdba74'
        },
        BC: {
            code: 'BC',
            mask: 3,
            count: 2,
            shortTh: '2 เฟส (BC)',
            labelTh: 'สายแยก 2 เฟส (เฟส B-C)',
            pillText: '2Φ B-C',
            mapBadgeText: '⚡BC',
            bgHex: '#0d9488',
            textHex: '#ffffff',
            borderHex: '#5eead4'
        },
        AC: {
            code: 'AC',
            mask: 5,
            count: 2,
            shortTh: '2 เฟส (AC)',
            labelTh: 'สายแยก 2 เฟส (เฟส A-C)',
            pillText: '2Φ A-C',
            mapBadgeText: '⚡AC',
            bgHex: '#7c3aed',
            textHex: '#ffffff',
            borderHex: '#c4b5fd'
        }
    };

    function countPhaseBits(mask) {
        const m = Number(mask || 0) & PHASE_MASK_ALL;
        return ((m >> 2) & 1) + ((m >> 1) & 1) + (m & 1);
    }

    function maskToPhaseCode(mask) {
        const m = Number(mask || 0) & PHASE_MASK_ALL;
        if (m === 7) return 'ABC';
        if (m === 6) return 'AB';
        if (m === 5) return 'AC';
        if (m === 4) return 'A';
        if (m === 3) return 'BC';
        if (m === 2) return 'B';
        if (m === 1) return 'C';
        return '';
    }

    function extractExplicitAbcMask(raw) {
        if (raw == null) return 0;
        let s = String(raw).trim().toUpperCase();
        if (!s) return 0;
        if (s === '3P' || s === '3Φ' || s === '3PH' || /3\s*เฟส/.test(s)) return PHASE_MASK_ALL;
        // ตัดคำทั่วไปออกเพื่อดึงเฉพาะอักษรเฟส A, B, C (ไม่นับตัว G จาก -G / GND)
        s = s
            .replace(/เฟส|สายแยก|สายหลัก|ลงดิน|ช็อต|PHASE|FAULT|GROUND|GND/gi, ' ')
            .replace(/\b(?:LG|LLG|LL|3P|ALL|AUTO|NONE)\b/g, ' ')
            .replace(/-?G\b/g, '')
            .replace(/[^ABC]/g, '');
        if (!s) return 0;
        let mask = 0;
        if (s.includes('A')) mask |= PHASE_BIT_A;
        if (s.includes('B')) mask |= PHASE_BIT_B;
        if (s.includes('C')) mask |= PHASE_BIT_C;
        return mask;
    }

    function normalizeConductorPhase(raw) {
        if (raw == null || raw === '') return 'ABC';
        const s = String(raw).trim().toUpperCase();
        if (!s || s === 'ABC' || s === 'A-B-C' || s === 'ALL' || s === '3P') return 'ABC';
        if (PHASE_META_MAP[s]) return s;
        if (s === 'CA' || s === 'C-A') return 'AC';
        if (s === 'BA' || s === 'B-A') return 'AB';
        if (s === 'CB' || s === 'C-B') return 'BC';
        const mask = extractExplicitAbcMask(s);
        return maskToPhaseCode(mask) || 'ABC';
    }

    function phaseCodeToMask(raw) {
        const code = normalizeConductorPhase(raw);
        return PHASE_META_MAP[code]?.mask ?? PHASE_MASK_ALL;
    }

    function getPhaseMeta(raw) {
        const code = normalizeConductorPhase(raw);
        return PHASE_META_MAP[code] || PHASE_META_MAP.ABC;
    }

    function getEdgePhaseCode(edge) {
        if (!edge || !edge.ph) return 'ABC';
        return normalizeConductorPhase(edge.ph);
    }

    function getEdgePhaseMask(edge) {
        return phaseCodeToMask(getEdgePhaseCode(edge));
    }

    function getPinPhaseCode(pin) {
        const raw = pin?.scadaNode?.ph || pin?.ph || '';
        if (!raw) return 'ABC';
        return normalizeConductorPhase(raw);
    }

    function getPinPhaseMask(pin) {
        return phaseCodeToMask(getPinPhaseCode(pin));
    }

    function normalizeFaultTargetPhases(rawTarget) {
        if (rawTarget == null) return 'ALL';
        const s = String(rawTarget).trim().toUpperCase();
        if (s === 'NONE' || s === 'OFF' || s === 'DISABLE') return 'NONE';
        if (!s || s === 'ALL' || s === 'AUTO' || s === 'ANY' || s === '-') return 'ALL';
        if (s === 'LG' || s === 'LL' || s === 'LLG') return 'ALL';
        if (s === '3P' || s === 'A-B-C' || s === 'A-B-C-G' || s === 'ABC' || s === 'ABCG') return 'ABC';
        const mask = extractExplicitAbcMask(s);
        return maskToPhaseCode(mask) || 'ALL';
    }

    function buildFaultPhaseRequirement(faultType, faultPhases) {
        const normType = String(faultType || 'LL').trim().toUpperCase();
        const validType = ['LG', 'LL', 'LLG', '3P'].includes(normType) ? normType : 'LL';
        const target = normalizeFaultTargetPhases(faultPhases);
        if (target === 'NONE') {
            return {
                faultType: validType,
                faultPhases: 'NONE',
                requiredMask: 0,
                minPhaseCount: 1,
                isFiltering: false
            };
        }

        let requiredMask = target === 'ALL' ? 0 : phaseCodeToMask(target);
        let minPhaseCount = 1;

        if (validType === '3P') {
            requiredMask = PHASE_MASK_ALL;
            minPhaseCount = 3;
        } else if (validType === 'LL' || validType === 'LLG') {
            minPhaseCount = 2;
            if (requiredMask && countPhaseBits(requiredMask) < 2) {
                // หากชนิดฟอลต์เป็น 2 เฟส แต่ตัวกรองเฟสค้างเป็น 1 เฟส ให้ยึดตัวกรองเฟสเฉพาะเจาะจงเป็นหลัก
                minPhaseCount = countPhaseBits(requiredMask);
            }
        } else {
            minPhaseCount = requiredMask ? countPhaseBits(requiredMask) : 1;
        }

        const effectiveTarget = requiredMask === PHASE_MASK_ALL
            ? 'ABC'
            : (requiredMask > 0 ? maskToPhaseCode(requiredMask) : 'ALL');

        return {
            faultType: validType,
            faultPhases: effectiveTarget,
            requiredMask,
            minPhaseCount,
            isFiltering: requiredMask > 0 || minPhaseCount > 1
        };
    }

    function isPhaseMaskCompatible(availMask, requirementOrFaultType, optFaultPhases) {
        const m = Number(availMask || 0) & PHASE_MASK_ALL;
        if (m === 0) return false;
        const req = (requirementOrFaultType && typeof requirementOrFaultType === 'object')
            ? requirementOrFaultType
            : buildFaultPhaseRequirement(requirementOrFaultType, optFaultPhases);
        if (req.requiredMask > 0 && (m & req.requiredMask) !== req.requiredMask) {
            return false;
        }
        if (countPhaseBits(m) < req.minPhaseCount) {
            return false;
        }
        return true;
    }

    function syncFaultTypeWithTargetPhases(currentFaultType, nextTargetPhases) {
        const curType = ['LG', 'LL', 'LLG', '3P'].includes(String(currentFaultType || '').toUpperCase())
            ? String(currentFaultType).toUpperCase()
            : 'LL';
        const target = normalizeFaultTargetPhases(nextTargetPhases);
        if (target === 'NONE') return { faultType: curType, faultPhases: 'NONE' };
        if (target === 'ALL') return { faultType: curType, faultPhases: 'ALL' };
        const bits = countPhaseBits(phaseCodeToMask(target));
        if (bits === 1) {
            return { faultType: 'LG', faultPhases: target };
        }
        if (bits === 2) {
            return { faultType: curType === 'LLG' ? 'LLG' : 'LL', faultPhases: target };
        }
        return { faultType: '3P', faultPhases: 'ABC' };
    }

    function syncTargetPhasesWithFaultType(nextFaultType, currentTargetPhases) {
        const nextType = ['LG', 'LL', 'LLG', '3P'].includes(String(nextFaultType || '').toUpperCase())
            ? String(nextFaultType).toUpperCase()
            : 'LL';
        const curTarget = normalizeFaultTargetPhases(currentTargetPhases);
        if (curTarget === 'NONE') {
            return { faultType: nextType, faultPhases: 'NONE' };
        }
        if (nextType === '3P') {
            return { faultType: '3P', faultPhases: 'ABC' };
        }
        if (curTarget === 'ALL') {
            return { faultType: nextType, faultPhases: 'ALL' };
        }
        const bits = countPhaseBits(phaseCodeToMask(curTarget));
        if (nextType === 'LG') {
            return { faultType: 'LG', faultPhases: bits === 1 ? curTarget : 'ALL' };
        }
        // LL หรือ LLG
        return { faultType: nextType, faultPhases: bits === 2 ? curTarget : 'ALL' };
    }

    function formatFaultPhaseDisplayTh(faultType, faultPhases) {
        const req = buildFaultPhaseRequirement(faultType, faultPhases);
        if (req.faultPhases === 'NONE') {
            return 'ปิดการตัดกิ่งตามเฟส (ค้นหาทุกซอย)';
        }
        if (req.faultType === '3P' || req.faultPhases === 'ABC') {
            return 'ช็อต 3 เฟส (A-B-C)';
        }
        if (req.faultPhases !== 'ALL') {
            const pairLabel = req.faultPhases.split('').join('-');
            if (req.faultType === 'LG') return `เฟส ${req.faultPhases} ลงดิน (${req.faultPhases}-G)`;
            if (req.faultType === 'LLG') return `ช็อต 2 เฟสลงดิน (${pairLabel}-G)`;
            return `ช็อต 2 เฟส (${pairLabel})`;
        }
        if (req.faultType === 'LG') return 'ลงดิน 1 เฟส (ไม่ระบุเฟส)';
        if (req.faultType === 'LLG') return 'ช็อต 2 เฟสลงดิน (ตัดกิ่ง 1 เฟส)';
        return 'ช็อต 2 เฟส (ตัดกิ่ง 1 เฟส)';
    }

    function inferFaultPhaseAndTypeFromCurrents(input) {
        const rawPhase = String(input?.phaseVal || '').trim().toUpperCase();
        const cA = Math.max(0, parseFloat(input?.currA) || 0);
        const cB = Math.max(0, parseFloat(input?.currB) || 0);
        const cC = Math.max(0, parseFloat(input?.currC) || 0);
        const cG = Math.max(0, parseFloat(input?.currG) || 0);

        let faultType = 'LL';
        let faultPhases = 'ALL';

        if (rawPhase) {
            const hasGround = /(?:^|-)G\b|LG|LLG/.test(rawPhase);
            const target = normalizeFaultTargetPhases(rawPhase);
            const bits = target === 'ALL' ? 0 : countPhaseBits(phaseCodeToMask(target));
            faultPhases = target;
            if (rawPhase.includes('3P') || bits === 3) {
                faultType = '3P';
                faultPhases = 'ABC';
            } else if (bits === 2) {
                faultType = (hasGround || cG >= 160) ? 'LLG' : 'LL';
            } else if (bits === 1) {
                faultType = 'LG';
            } else if (rawPhase === 'LLG') {
                faultType = 'LLG';
            } else if (rawPhase === 'LG') {
                faultType = 'LG';
            }
        } else {
            const phaseEntries = [
                { code: 'A', val: cA },
                { code: 'B', val: cB },
                { code: 'C', val: cC }
            ];
            const nonZero = phaseEntries.filter((e) => e.val > 0);
            const maxP = Math.max(cA, cB, cC);
            const sortedDesc = [...phaseEntries].sort((a, b) => b.val - a.val);

            let surged = phaseEntries.filter((e) => e.val >= 320 && e.val >= maxP * 0.55);

            // รองรับกรณีกรอกเฉพาะช่องเฟสที่เกิดเหตุช่องเดียว หรือฟอลต์ลงดินความต้านทานสูง (กระแส < 320A แต่โดดจากเฟสอื่นชัดเจน)
            if (surged.length === 0 && maxP > 0) {
                if (nonZero.length === 1 && (maxP >= 120 || cG >= 50)) {
                    surged = [nonZero[0]];
                } else if (nonZero.length === 2 && sortedDesc[1].val >= sortedDesc[0].val * 0.65 && sortedDesc[0].val >= 150) {
                    surged = [sortedDesc[0], sortedDesc[1]];
                } else if (cG >= 60 && sortedDesc[0].val >= Math.max(80, sortedDesc[1].val * 1.65)) {
                    surged = [sortedDesc[0]];
                }
            }

            if (surged.length >= 3) {
                faultType = '3P';
                faultPhases = 'ABC';
            } else if (surged.length === 2) {
                faultType = cG >= 160 ? 'LLG' : 'LL';
                faultPhases = normalizeConductorPhase(surged.map((s) => s.code).join(''));
            } else if (surged.length === 1) {
                faultType = 'LG';
                faultPhases = surged[0].code;
            } else if (cG >= 80) {
                faultType = 'LG';
                faultPhases = 'ALL';
            }
        }

        const phaseMap = { A: cA, B: cB, C: cC };
        let autoAmp = 0;
        if (faultType === '3P') {
            const vals = [cA, cB, cC].filter((v) => v > 0);
            const maxP = Math.max(0, ...vals);
            const active = vals.filter((v) => v >= maxP * 0.72);
            autoAmp = active.length >= 2
                ? Math.round(active.reduce((s, v) => s + v, 0) / active.length)
                : maxP;
        } else if (faultType === 'LL' || faultType === 'LLG') {
            if (faultPhases !== 'ALL' && faultPhases.length === 2) {
                const p1 = phaseMap[faultPhases[0]] || 0;
                const p2 = phaseMap[faultPhases[1]] || 0;
                if (faultType === 'LLG') {
                    autoAmp = Math.round(Math.max(p1, p2, cG));
                } else {
                    autoAmp = (p1 > 0 && p2 > 0) ? Math.round((p1 + p2) / 2) : Math.round(Math.max(p1, p2));
                }
            } else {
                const vals = [cA, cB, cC].filter((v) => v > 0).sort((a, b) => b - a);
                autoAmp = faultType === 'LLG'
                    ? Math.round(Math.max(cA, cB, cC, cG))
                    : ((vals.length >= 2 && vals[1] >= vals[0] * 0.65) ? Math.round((vals[0] + vals[1]) / 2) : (vals[0] || 0));
            }
        } else {
            if (faultPhases === 'A' || faultPhases === 'B' || faultPhases === 'C') {
                const pVal = phaseMap[faultPhases] || 0;
                autoAmp = Math.round(Math.max(pVal, cG));
            } else {
                autoAmp = Math.round(Math.max(cA, cB, cC, cG));
            }
        }

        return {
            autoAmp: Math.round(autoAmp),
            faultType,
            faultPhases,
            summaryTh: formatFaultPhaseDisplayTh(faultType, faultPhases)
        };
    }

    /**
     * คำนวณการกระจายเฟสที่มีไฟจริงจากต้นทาง และการตัดซอยสายแยกคนละเฟส (Phase Lateral Pruning)
     * @param {Object} params
     * @param {string} params.sourceId - รหัสหมุดต้นทางเริ่มวัด
     * @param {Map<string, any>} params.pinMap - แผนที่หมุดทั้งหมด
     * @param {Array<any>} params.physicalEdges - รายการท่อนสายไฟที่ active ({ edgeId, uId, vId, groundLenKm, fwdPts, edge, phaseMask? })
     * @param {string} params.faultType - 'LG' | 'LL' | 'LLG' | '3P'
     * @param {string} [params.faultPhases] - 'ALL' | 'A' | 'B' | 'C' | 'AB' | 'BC' | 'AC' | 'ABC'
     * @param {Set<string>} [params.blockedNodes] - หมุดต้นน้ำที่ห้ามย้อน
     * @param {Set<string>} [params.blockedStartNeighbors] - กิ่งข้างหมุดเริ่มต้นที่ห้ามออก
     * @param {Set<string>} [params.blockedHubExitPairs] - คู่ `${u}__${v}` ข้ามฟีดเดอร์ที่บล็อก
     * @param {Set<string>} [params.notPassSet] - หมุดที่ผู้ใช้ระบุว่าไฟฟอลต์ไม่ผ่าน
     * @param {(pin: any) => boolean} [params.isBarrierFn] - ฟังก์ชันเช็กสวิตช์ปลด/หมุดกั้น
     */
    function evaluateGraphPhasePruning(params) {
        const {
            sourceId,
            pinMap,
            physicalEdges = [],
            faultType = 'LL',
            faultPhases = 'ALL',
            blockedNodes = new Set(),
            blockedStartNeighbors = new Set(),
            blockedHubExitPairs = new Set(),
            notPassSet = new Set(),
            isBarrierFn = () => false
        } = params || {};

        const req = buildFaultPhaseRequirement(faultType, faultPhases);
        const srcPin = pinMap?.get?.(sourceId);
        const initMask = srcPin ? getPinPhaseMask(srcPin) : PHASE_MASK_ALL;

        const adjEdges = new Map();
        physicalEdges.forEach((er, idx) => {
            const eId = er.edgeId || `${er.uId}__${er.vId}__${idx}`;
            const eMask = typeof er.phaseMask === 'number' ? (er.phaseMask & PHASE_MASK_ALL) : getEdgePhaseMask(er.edge);
            const item = { er, eId, eMask };
            if (!adjEdges.has(er.uId)) adjEdges.set(er.uId, []);
            if (!adjEdges.has(er.vId)) adjEdges.set(er.vId, []);
            adjEdges.get(er.uId).push({ toId: er.vId, item });
            adjEdges.get(er.vId).push({ toId: er.uId, item });
        });

        // Pass A: กระจายเฟสที่มีอยู่จริงในผัง (Energized Conductor Phase Propagation)
        const nodeAvailMask = new Map();
        const edgeAvailMask = new Map();
        const bfsQueue = [];

        if (sourceId && initMask > 0) {
            nodeAvailMask.set(sourceId, initMask);
            bfsQueue.push(sourceId);
        }

        while (bfsQueue.length > 0) {
            const u = bfsQueue.shift();
            if (u !== sourceId && notPassSet.has(u)) continue;
            const uPin = pinMap?.get?.(u);
            if (u !== sourceId && isBarrierFn(uPin)) continue;

            const uMask = nodeAvailMask.get(u) || 0;
            if (!uMask) continue;

            const list = adjEdges.get(u) || [];
            for (let i = 0; i < list.length; i++) {
                const { toId: v, item } = list[i];
                if ((u === sourceId && blockedStartNeighbors.has(v)) || blockedNodes.has(v)) continue;
                if (blockedHubExitPairs.has(`${u}__${v}`)) continue;

                const vPin = pinMap?.get?.(v);
                const vNodeMask = vPin ? getPinPhaseMask(vPin) : PHASE_MASK_ALL;
                const spanMask = uMask & item.eMask & vNodeMask;
                if (spanMask === 0) continue;

                const prevEdgeMask = edgeAvailMask.get(item.eId) || 0;
                if ((prevEdgeMask | spanMask) !== prevEdgeMask) {
                    edgeAvailMask.set(item.eId, prevEdgeMask | spanMask);
                }

                if (isBarrierFn(vPin)) continue;
                const prevVMask = nodeAvailMask.get(v) || 0;
                const combinedVMask = prevVMask | spanMask;
                if (combinedVMask !== prevVMask) {
                    nodeAvailMask.set(v, combinedVMask);
                    bfsQueue.push(v);
                }
            }
        }

        // Pass B: แยกท่อนสายที่สอดคล้องกับเฟสฟอลต์ vs ท่อนสายแยกที่ถูกตัดออกอัตโนมัติ
        const allowedEdgeIds = new Set();
        const prunedEdgeIds = new Set();
        const prunedSegments = [];
        const prunedPhasesCountMap = {};
        let prunedGroundKm = 0;
        let activeGroundKm = 0;
        let prunedSpansCount = 0;
        let prunedBranchesCount = 0;

        physicalEdges.forEach((er, idx) => {
            const eId = er.edgeId || `${er.uId}__${er.vId}__${idx}`;
            const spanMask = edgeAvailMask.get(eId) || 0;
            if (spanMask === 0) {
                // ท่อนสายที่ไฟไปไม่ถึง (เช่น อยู่หลังสวิตช์ปลด หรือคนละฟีดเดอร์) ไม่นับเป็นการตัดกิ่งตามเฟส
                return;
            }
            if (isPhaseMaskCompatible(spanMask, req)) {
                allowedEdgeIds.add(eId);
                activeGroundKm += Number(er.groundLenKm || 0);
            } else {
                prunedEdgeIds.add(eId);
                prunedSpansCount++;
                const gKm = Number(er.groundLenKm || 0);
                prunedGroundKm += gKm;
                const phCode = maskToPhaseCode(spanMask) || getEdgePhaseCode(er.edge);
                prunedPhasesCountMap[phCode] = (prunedPhasesCountMap[phCode] || 0) + 1;
                if (Array.isArray(er.fwdPts) && er.fwdPts.length >= 2) {
                    prunedSegments.push({
                        edgeId: eId,
                        uId: er.uId,
                        vId: er.vId,
                        phaseCode: phCode,
                        groundLenKm: gKm,
                        pts: er.fwdPts
                    });
                }
                const uCompat = isPhaseMaskCompatible(nodeAvailMask.get(er.uId) || 0, req);
                const vCompat = isPhaseMaskCompatible(nodeAvailMask.get(er.vId) || 0, req);
                if ((uCompat && !vCompat) || (vCompat && !uCompat)) {
                    prunedBranchesCount++;
                }
            }
        });

        if (prunedSpansCount > 0 && prunedBranchesCount === 0) {
            prunedBranchesCount = 1;
        }

        const totalReachableKm = activeGroundKm + prunedGroundKm;
        const savedPct = totalReachableKm > 1e-6
            ? Math.round((prunedGroundKm / totalReachableKm) * 100)
            : 0;

        return {
            requirement: req,
            nodeAvailMask,
            edgeAvailMask,
            allowedEdgeIds,
            prunedEdgeIds,
            prunedSegments,
            prunedPhasesList: Object.keys(prunedPhasesCountMap).sort(),
            prunedPhasesCountMap,
            prunedBranchesCount,
            prunedSpansCount,
            prunedGroundKm: Number(prunedGroundKm.toFixed(3)),
            activeGroundKm: Number(activeGroundKm.toFixed(3)),
            savedPct
        };
    }

    /**
     * ค้นหาท่อนสายปลายน้ำของกิ่งสายแยก (Downstream Lateral Sub-tree) เพื่อตั้งเฟสทั้งซอยในคลิกเดียว
     * ป้องกันไม่ให้ไหลย้อนเข้าสายเมนหลัก (CB/RC/VB/VS/VSC หรือเส้น _ttapTrunk)
     */
    function collectDownstreamLateralEdgeTargets(pins, startFromId, startEdgeIdx) {
        if (!Array.isArray(pins)) return [];
        const pinMap = new Map();
        pins.forEach((p) => { if (p && p.id) pinMap.set(p.id, p); });

        const startPin = pinMap.get(startFromId);
        const startEdge = startPin?.scadaLines?.[startEdgeIdx];
        if (!startPin || !startEdge || !pinMap.has(startEdge.to)) return [];

        const isBreakerNode = (p) => ['CB', 'RC'].includes(String(p?.scadaNode?.t || '').toUpperCase());
        const isMainBackboneEquip = (p) => ['CB', 'RC', 'VB', 'VS', 'VSC', 'GEN'].includes(String(p?.scadaNode?.t || '').toUpperCase());
        const isOpenNode = (p) => {
            const t = String(p?.scadaNode?.t || '').toUpperCase();
            if (t === 'DDE') return true;
            const st = String(p?.scadaNode?.st || 'C').toUpperCase();
            return ['CB', 'RC', 'VB', 'VS', 'VSC', 'S', 'DF'].includes(t) && (st === 'O' || st === 'F');
        };

        // สร้างกราฟไร้ทิศทางเพื่อหาระยะห่าง (Hop distance) จาก CB/RC ต้นทาง ป้องกันกรณีลากสายย้อนจากท้ายซอยมาหาปากซอย
        const undirected = new Map();
        pins.forEach((p) => { if (p?.id) undirected.set(p.id, []); });
        pins.forEach((p) => {
            if (!p?.id || !Array.isArray(p.scadaLines)) return;
            p.scadaLines.forEach((e, idx) => {
                if (!e?.to || !undirected.has(e.to) || e.off) return;
                const ref = { fromId: p.id, edgeIdx: idx, toId: e.to, edge: e };
                undirected.get(p.id).push({ neighborId: e.to, ref });
                undirected.get(e.to).push({ neighborId: p.id, ref });
            });
        });

        const distFromBreaker = new Map();
        const qBrk = [];
        pins.forEach((p) => {
            if (p?.id && isBreakerNode(p) && String(p.scadaNode?.st || 'C') !== 'O') {
                distFromBreaker.set(p.id, 0);
                qBrk.push(p.id);
            }
        });
        if (qBrk.length === 0) {
            pins.forEach((p) => {
                if (p?.id && isBreakerNode(p)) {
                    distFromBreaker.set(p.id, 0);
                    qBrk.push(p.id);
                }
            });
        }
        // Pass 1: ระยะจาก CB/RC ตามเส้นทางที่มีไฟปกติ (หยุดที่สวิตช์ปลด N.O. เพื่อแบ่งเขตฟีดเดอร์ชนกัน)
        while (qBrk.length > 0) {
            const cur = qBrk.shift();
            const d = distFromBreaker.get(cur) || 0;
            if (cur !== startFromId && isOpenNode(pinMap.get(cur))) continue;
            (undirected.get(cur) || []).forEach(({ neighborId }) => {
                if (!distFromBreaker.has(neighborId)) {
                    distFromBreaker.set(neighborId, d + 1);
                    qBrk.push(neighborId);
                }
            });
        }
        // Pass 2: กรณีกิ่งสายแยกอยู่หลังฟิวส์ DF / ใบมีด S ที่ปลดอยู่ชั่วคราว (O/F) ให้คำนวณระยะกายภาพต่อจากฝั่งต้นน้ำเพื่อรู้ทิศปากซอย->ท้ายซอยเสมอ
        if (!distFromBreaker.has(startFromId) || !distFromBreaker.has(startEdge.to)) {
            const qPhys = Array.from(distFromBreaker.keys());
            while (qPhys.length > 0) {
                const cur = qPhys.shift();
                const d = distFromBreaker.get(cur) || 0;
                (undirected.get(cur) || []).forEach(({ neighborId }) => {
                    if (!distFromBreaker.has(neighborId)) {
                        distFromBreaker.set(neighborId, d + 1);
                        qPhys.push(neighborId);
                    }
                });
            }
        }

        // ค้นหาหมุดที่อยู่บนแนวสายเมนหลักซึ่งวิ่งไปหาสวิตช์หลักปลายน้ำ (CB/RC/VB/VS/VSC/GEN) เพื่อป้องกันการตั้งเฟสซอยลามเข้าสายเมน
        const leadsToBackboneNode = new Set();
        const revQueue = [];
        pins.forEach((p) => {
            if (p?.id && isMainBackboneEquip(p)) {
                leadsToBackboneNode.add(p.id);
                revQueue.push(p.id);
            }
        });
        while (revQueue.length > 0) {
            const cur = revQueue.shift();
            const dCur = distFromBreaker.get(cur);
            if (dCur === undefined) continue;
            (undirected.get(cur) || []).forEach(({ neighborId }) => {
                const dPrev = distFromBreaker.get(neighborId);
                if (dPrev !== undefined && dPrev < dCur && !leadsToBackboneNode.has(neighborId)) {
                    leadsToBackboneNode.add(neighborId);
                    revQueue.push(neighborId);
                }
            });
        }

        const uId = startFromId;
        const vId = startEdge.to;
        const du = distFromBreaker.get(uId);
        const dv = distFromBreaker.get(vId);

        let upstreamAnchorId = uId;
        let downstreamHeadId = vId;
        if (du !== undefined && dv !== undefined && dv < du) {
            upstreamAnchorId = vId;
            downstreamHeadId = uId;
        } else if (du === undefined && dv === undefined) {
            const degU = (undirected.get(uId) || []).length;
            const degV = (undirected.get(vId) || []).length;
            if (degV > degU) {
                upstreamAnchorId = vId;
                downstreamHeadId = uId;
            }
        }

        const targets = [{ fromId: startFromId, edgeIdx: startEdgeIdx }];
        const seenEdges = new Set([`${startFromId}__${startEdgeIdx}`]);
        const visitedNodes = new Set([upstreamAnchorId, downstreamHeadId]);

        // หากท่อนที่คลิกเป็นเส้นสายเมนหลัก (_ttapTrunk หรือวิ่งไปหาสวิตช์เมน CB/RC/VB/VS/VSC) ให้เปลี่ยนเฉพาะท่อนเดียว ไม่ลามเข้าสายเมนต่อ
        if (startEdge._ttapTrunk || leadsToBackboneNode.has(downstreamHeadId)) {
            return targets;
        }

        const walkQueue = [downstreamHeadId];
        while (walkQueue.length > 0) {
            const curId = walkQueue.shift();
            const curPin = pinMap.get(curId);
            if (!curPin || isMainBackboneEquip(curPin) || isOpenNode(curPin)) continue;

            const neighbors = undirected.get(curId) || [];
            for (let i = 0; i < neighbors.length; i++) {
                const { neighborId, ref } = neighbors[i];
                const sig = `${ref.fromId}__${ref.edgeIdx}`;
                if (seenEdges.has(sig) || neighborId === upstreamAnchorId) continue;
                if (ref.edge._ttapTrunk || leadsToBackboneNode.has(neighborId)) continue;

                const dCur = distFromBreaker.get(curId);
                const dNext = distFromBreaker.get(neighborId);
                if (dCur !== undefined && dNext !== undefined && dNext < dCur) continue;

                const nextPin = pinMap.get(neighborId);
                if (isBreakerNode(nextPin) || isMainBackboneEquip(nextPin)) continue;

                seenEdges.add(sig);
                targets.push({ fromId: ref.fromId, edgeIdx: ref.edgeIdx });
                if (!visitedNodes.has(neighborId)) {
                    visitedNodes.add(neighborId);
                    walkQueue.push(neighborId);
                }
            }
        }

        return targets;
    }

    return {
        PHASE_BIT_A,
        PHASE_BIT_B,
        PHASE_BIT_C,
        PHASE_MASK_ALL,
        VALID_CONDUCTOR_PHASES,
        PHASE_META_MAP,
        countPhaseBits,
        maskToPhaseCode,
        extractExplicitAbcMask,
        normalizeConductorPhase,
        phaseCodeToMask,
        getPhaseMeta,
        getEdgePhaseCode,
        getEdgePhaseMask,
        getPinPhaseCode,
        getPinPhaseMask,
        normalizeFaultTargetPhases,
        buildFaultPhaseRequirement,
        isPhaseMaskCompatible,
        syncFaultTypeWithTargetPhases,
        syncTargetPhasesWithFaultType,
        formatFaultPhaseDisplayTh,
        inferFaultPhaseAndTypeFromCurrents,
        evaluateGraphPhasePruning,
        collectDownstreamLateralEdgeTargets
    };
});
