// ============================================================================
// 🔀⚡ PEA SMART GRID — AUTO TIE-SWITCH & ISOLATION ADVISOR v1.4.1 (scada-tie-advisor.js)
// วิเคราะห์แผนปลดกั้นโซนสายเสีย (หัว-ท้าย) + ค้นหาสวิตช์พ่วง (Tie Switch) จ่ายไฟคืนอัตโนมัติ
// + อัปเกรดเชิงลึก v1.4.1: Instant Line Redraw on Sim Exit, Multi-Stage Cascaded Breaker Reclose,
//   Direct Fault-Zone DG/GEN Isolation, Live Cloud LOTO Re-Calc in Sim, Shared Tie Deduplication,
//   Capture-Phase Click Shield on Map Pick & Camera-Preserving Background Sync
// ============================================================================
(function () {
    'use strict';

    const STORAGE_KEY_LABELS = 'elec_labeled_places_list';
    const STORAGE_KEY_DELETED = 'elec_deleted_labeled_places_map';
    const TX_STORAGE_KEY = 'elec_tx_load_records_v1';

    const SOURCE_PIN_TYPES = new Set(['CB', 'RC', 'GEN']);
    const ISOLATING_SW_TYPES = new Set(['CB', 'RC', 'VB', 'VS', 'VSC', 'S', 'DF']);
    const TIE_CAPABLE_TYPES = new Set(['VB', 'VS', 'VSC', 'S', 'RC', 'CB']);
    const RECLOSER_CAPABLE_TYPES = new Set(['CB', 'RC', 'VB']);
    const DEFAULT_BUS_KV = 22.6;

    const escHtml = (s) => String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    let capturedMap = null;
    let tieLayerGroup = null;
    let panelOpen = false;
    let isPickingOnMap = false;
    let mapPickCleanupFn = null;
    let selectedFaultEdgeKey = '';
    let selectedFaultPoint = null;
    let selectedFaultMeta = null;
    let lastAdvisorPlan = null;
    let selectedOptionByIsland = {}; // islandIdx -> optionIdx
    let preSimBackupJson = null;
    let isApplyingSimPreview = false;
    let lastActiveScopeKey = '';
    let lastKnownLiveLotoSig = '';

    // ========================================================================
    // 1. ระบบเชื่อมแผนที่ Leaflet, สิทธิ์ 40 สาขา และการคัดลอกข้อความลง LINE
    // ========================================================================
    function injectTieAdvisorStyles() {
        if (document.getElementById('peaScadaTieAdvisorCss') || !document.head) return;
        const st = document.createElement('style');
        st.id = 'peaScadaTieAdvisorCss';
        st.textContent = `
            @keyframes peaTiePulse { 0% { transform: scale(0.88); opacity: 0.95; } 70%, 100% { transform: scale(1.65); opacity: 0; } }
            #labeledInteractiveMap.pea-tie-pick-cursor { cursor: crosshair !important; }
            #labeledInteractiveMap.scada-draw-cursor .leaflet-scadaTieAdvisorPane-pane *,
            #labeledInteractiveMap.scada-move-wire-active .leaflet-scadaTieAdvisorPane-pane *,
            #labeledInteractiveMap.scada-move-pin-active .leaflet-scadaTieAdvisorPane-pane *,
            #labeledInteractiveMap.scada-cut-dde-active .leaflet-scadaTieAdvisorPane-pane * { pointer-events: none !important; }
            .pea-tie-sim-float-badge { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); z-index: 445; background: linear-gradient(135deg,rgba(19,78,74,0.96),rgba(15,23,42,0.96)); color: #f0fdfa; border: 1.5px solid #5eead4; padding: 4px 10px 4px 12px; border-radius: 9999px; font-size: 11px; font-weight: 800; box-shadow: 0 4px 14px rgba(15,23,42,0.6); display: flex; align-items: center; gap: 8px; white-space: nowrap; }
        `;
        document.head.appendChild(st);
    }

    function attachMapInstance(mapObj) {
        const container = mapObj?.getContainer?.();
        if (!mapObj || container?.id !== 'labeledInteractiveMap') return false;
        if (capturedMap === mapObj && tieLayerGroup && capturedMap.hasLayer?.(tieLayerGroup)) return true;
        capturedMap = mapObj;
        if (!capturedMap.getPane('scadaTieAdvisorPane')) {
            const p = capturedMap.createPane('scadaTieAdvisorPane');
            p.style.zIndex = '636';
        }
        tieLayerGroup = L.layerGroup().addTo(capturedMap);
        updateFloatingTieSimBadge();
        return true;
    }

    function tryDiscoverMap() {
        if (capturedMap && capturedMap.getContainer?.()?.isConnected) return true;
        for (const m of [window.labeledMap, window.scadaMap, window.equipMap, window.__labeledLeafletMap]) {
            if (attachMapInstance(m)) return true;
        }
        const el = document.getElementById('labeledInteractiveMap');
        if (el) {
            for (const k of Object.keys(el)) {
                const v = el[k];
                if (v && typeof v.createPane === 'function' && typeof v.getContainer === 'function' && attachMapInstance(v)) return true;
            }
        }
        return false;
    }

    function hookLeafletMap() {
        if (typeof window.L === 'undefined' || !L.Map) return;
        if (!L.Map.__peaTieAdvisorHooked) {
            L.Map.__peaTieAdvisorHooked = true;
            L.Map.addInitHook(function () { setTimeout(() => attachMapInstance(this), 0); });
            ['invalidateSize', 'setView', 'fitBounds'].forEach((fn) => {
                const orig = L.Map.prototype[fn];
                if (typeof orig !== 'function' || orig.__peaTieWrapped) return;
                const wrapped = function () {
                    attachMapInstance(this);
                    return orig.apply(this, arguments);
                };
                wrapped.__peaTieWrapped = true;
                L.Map.prototype[fn] = wrapped;
            });
        }
        tryDiscoverMap();
    }

    function haversineKm(lat1, lon1, lat2, lon2) {
        if (typeof window.calcHaversineKm === 'function') return window.calcHaversineKm(lat1, lon1, lat2, lon2);
        const R = 6371.0088, toRad = Math.PI / 180;
        const dLat = (lat2 - lat1) * toRad, dLon = (lon2 - lon1) * toRad;
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
        return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
    }

    function parseTieDateMs(rawVal) {
        if (!rawVal || rawVal === true) return 0;
        if (typeof rawVal === 'number') return isNaN(rawVal) ? 0 : rawVal;
        const s = String(rawVal).trim();
        if (!s || s === '-') return 0;
        const th = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4}|\d{2})(?!\d)(?:[,\s|\-]+(?:เวลา\s*)?(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?)?/);
        if (th) {
            let d = parseInt(th[1], 10) || 1, m = parseInt(th[2], 10) || 1, yr = parseInt(th[3], 10) || 2569;
            if (m > 12 && d <= 12) { const tmp = d; d = m; m = tmp; }
            if (yr < 100) yr += (yr >= 45 ? 1957 : 2000);
            else if (yr > 2400) yr -= 543;
            const ms = Date.UTC(yr, m - 1, d, parseInt(th[4] || '0', 10), parseInt(th[5] || '0', 10), parseInt(th[6] || '0', 10)) - (7 * 3600 * 1000);
            if (!isNaN(ms) && ms > 0) return ms;
        }
        const t = new Date(s).getTime();
        return isNaN(t) ? 0 : t;
    }

    function normGrpRaw(raw) {
        if (typeof window.normalizePeaGroupName === 'function') return window.normalizePeaGroupName(raw) || '';
        let g = String(raw || '').replace(/[\r\n\t]+/g, ' ').trim().replace(/\s+/g, ' ');
        if (!g || g.toLowerCase() === 'admin' || g.toUpperCase() === 'ALL' || g === '__ADMIN_ALL__') return '';
        if (/[()[\]{}<>\\\/]/.test(g) || /^\d+$/.test(g)) return '';
        g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/, '$1.')
             .replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/, '$1.')
             .replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/, '$1.');
        return g.trim();
    }

    function getPinOwnerGroup(pin) {
        if (pin?.ownerGroup && String(pin.ownerGroup).trim()) return normGrpRaw(pin.ownerGroup) || 'กฟส.บึง';
        if (pin?.ownerUser && typeof window.getUserGroupName === 'function') {
            const g = window.getUserGroupName(pin.ownerUser);
            if (g) return normGrpRaw(g) || 'กฟส.บึง';
        }
        return 'กฟส.บึง';
    }

    function getCurrentScopeKey() {
        let curGrp = '';
        try {
            curGrp = (typeof window.getCurrentUserGroup === 'function' ? window.getCurrentUserGroup() : '') ||
                     localStorage.getItem('elec_app_current_group') || '';
        } catch (e) {}
        const cleanGrp = normGrpRaw(curGrp);
        const isAdminAll = typeof window.isCurrentUserAdmin === 'function' && window.isCurrentUserAdmin() && !cleanGrp;
        return isAdminAll ? '__ADMIN_ALL__' : (cleanGrp || 'กฟส.บึง');
    }

    function getRealUnderlyingPinsJson() {
        const Core = window.PeaCore;
        if (preSimBackupJson) return preSimBackupJson;
        if (Core?.rawStorageGet) return Core.rawStorageGet(STORAGE_KEY_LABELS) || '[]';
        return localStorage.getItem(STORAGE_KEY_LABELS) || '[]';
    }

    function getVisiblePins(overrideRawStr = null) {
        const Core = window.PeaCore;
        let rawPins = [], delMap = {};
        try { rawPins = JSON.parse(overrideRawStr ?? getRealUnderlyingPinsJson()); } catch (e) {}
        try {
            const delRaw = Core?.rawStorageGet ? Core.rawStorageGet(STORAGE_KEY_DELETED) : localStorage.getItem(STORAGE_KEY_DELETED);
            delMap = JSON.parse(delRaw || '{}');
        } catch (e) {}
        const scopeKey = getCurrentScopeKey();
        const filterScoped = (list) => (Array.isArray(list) ? list : []).filter((p) => {
            if (!p?.id || isNaN(parseFloat(p.lat)) || isNaN(parseFloat(p.lon))) return false;
            const delIso = delMap[p.id] || Core?.ramIndex?.delPinsObj?.[p.id];
            if (delIso) {
                const delMs = parseTieDateMs(delIso);
                const pinMs = parseTieDateMs(p.updatedAt);
                if (delMs <= 0 || pinMs <= delMs) return false;
            }
            if (scopeKey === '__ADMIN_ALL__') return true;
            return getPinOwnerGroup(p) === scopeKey;
        });
        const realScoped = filterScoped(rawPins);
        if (realScoped.length > 0 || overrideRawStr !== null) return realScoped;
        if (Core?.simSandbox?.active && Core.simSandbox.workingJson) {
            try {
                return filterScoped(JSON.parse(Core.simSandbox.workingJson || '[]'));
            } catch (e) {}
        }
        return [];
    }

    function getLiveCommittedLotoMap() {
        const lotoMap = new Map();
        const Core = window.PeaCore;
        const collectFromList = (arr) => {
            (Array.isArray(arr) ? arr : []).forEach((p) => {
                if (!p?.id) return;
                const updMs = parseTieDateMs(p.updatedAt);
                const ex = lotoMap.get(p.id);
                if (ex && updMs > 0 && ex.updMs > updMs) return;
                if (p.scadaNode?.loto && String(p.scadaNode.loto).trim()) {
                    lotoMap.set(p.id, {
                        loto: String(p.scadaNode.loto).trim(),
                        lotoBy: String(p.scadaNode.lotoBy || '').trim(),
                        updMs
                    });
                } else if (ex && updMs > ex.updMs) {
                    lotoMap.delete(p.id);
                }
            });
        };
        try {
            const rawStr = Core?.rawStorageGet ? Core.rawStorageGet(STORAGE_KEY_LABELS) : localStorage.getItem(STORAGE_KEY_LABELS);
            collectFromList(JSON.parse(rawStr || '[]'));
        } catch (e) {}
        try {
            const deferredPins = Core?.simSandbox?.deferredCloudLocReg?.electricEquipmentPins;
            if (Array.isArray(deferredPins)) collectFromList(deferredPins);
        } catch (e) {}
        return lotoMap;
    }

    function buildLiveLotoSignature(lotoMapOpt = null) {
        const mp = lotoMapOpt || getLiveCommittedLotoMap();
        if (!mp || mp.size === 0) return '';
        return Array.from(mp.entries())
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([id, m]) => `${id}:${m.loto}:${m.lotoBy}`)
            .join('|');
    }

    function loadTxLoadMapByBranchAndPeaNo() {
        const map = new Map();
        try {
            const Core = window.PeaCore;
            const rawTx = Core?.rawStorageGet ? Core.rawStorageGet(TX_STORAGE_KEY) : localStorage.getItem(TX_STORAGE_KEY);
            const list = JSON.parse(rawTx || '[]');
            const scopeKey = getCurrentScopeKey();
            (Array.isArray(list) ? list : []).forEach((r) => {
                if (!r || r.deleted || !r.peaNo) return;
                const rGrp = normGrpRaw(r.ownerGroup) || 'กฟส.บึง';
                if (scopeKey !== '__ADMIN_ALL__' && rGrp !== scopeKey) return;
                const cleanPea = String(r.peaNo).trim();
                const scopedKey = `${rGrp}::${cleanPea}`;
                if (!map.has(scopedKey)) map.set(scopedKey, r);
                if (!map.has(cleanPea)) map.set(cleanPea, r);
            });
        } catch (e) {}
        return map;
    }

    function copyTextWithBtnFeedback(text, toastMsg, btnEl = null) {
        const done = () => {
            window.showToast?.(toastMsg);
            if (btnEl && btnEl.tagName === 'BUTTON') {
                if (!btnEl.dataset.origHtml) btnEl.dataset.origHtml = btnEl.innerHTML;
                btnEl.innerHTML = '✅ คัดลอกแล้ว!';
                clearTimeout(btnEl.__cpTimer);
                btnEl.__cpTimer = setTimeout(() => {
                    if (btnEl.dataset.origHtml) btnEl.innerHTML = btnEl.dataset.origHtml;
                }, 1700);
            }
        };
        const fallback = () => {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            try { document.execCommand('copy'); done(); } catch (e) {}
            document.body.removeChild(ta);
        };
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done).catch(fallback);
        else fallback();
    }

    // ========================================================================
    // 2. สร้างโครงข่ายกราฟไฟฟ้า 22kV, แยกสถานะ O / F และประเมินโหลดหม้อแปลง
    // ========================================================================
    function getPinEquipType(pin) {
        if (!pin) return 'PIN';
        const explicit = String(pin.scadaNode?.t || 'PIN').toUpperCase();
        if (explicit !== 'PIN') return explicit;
        const nm = String(pin.name || '');
        if (/\(\s*CB\b/i.test(nm)) return 'CB';
        if (/\(\s*RC\b/i.test(nm)) return 'RC';
        return 'PIN';
    }

    function isPinIsolatingSwitch(pin) {
        return ISOLATING_SW_TYPES.has(getPinEquipType(pin));
    }

    function getPinSwitchState(pin) {
        const t = getPinEquipType(pin);
        if (t === 'DDE') return 'O';
        if (!ISOLATING_SW_TYPES.has(t) && t !== 'GEN') return 'C';
        const st = String(pin?.scadaNode?.st || 'C').toUpperCase();
        return (st === 'O' || st === 'F') ? st : 'C';
    }

    function isPinNonConducting(pin) {
        return getPinSwitchState(pin) !== 'C';
    }

    function isPinOpenNO(pin) {
        return getPinEquipType(pin) !== 'DDE' && getPinSwitchState(pin) === 'O';
    }

    function isPinTrippedOrFaulted(pin) {
        return getPinSwitchState(pin) === 'F';
    }

    function getPinInterlockNote(pin) {
        return String(pin?.scadaNode?.lk || '').trim();
    }

    function hasPinLoto(pin, liveLotoMap = null) {
        if (pin?.scadaNode?.loto && String(pin.scadaNode.loto).trim()) return true;
        return Boolean(liveLotoMap && pin?.id && liveLotoMap.has(pin.id));
    }

    function getPinLotoMeta(pin, liveLotoMap = null) {
        if (pin?.scadaNode?.loto && String(pin.scadaNode.loto).trim()) {
            return {
                reason: String(pin.scadaNode.loto).trim(),
                by: String(pin.scadaNode.lotoBy || '').trim()
            };
        }
        const live = liveLotoMap?.get(pin?.id);
        return { reason: live?.loto || 'ติดป้ายห้ามสับไฟ', by: live?.lotoBy || '' };
    }

    function isNodeTTap(pin, allPins) {
        if (!pin) return false;
        const t = getPinEquipType(pin);
        if (t !== 'TAP' && t !== 'PIN') return false;
        if (t === 'TAP' || pin.isTTap === true) return true;
        if (/^(?:•\s*)?t-tap\b|จุดแทป|แทปสาย|แทปกลางสาย|หมุดแทป/i.test(`${pin.name || ''} ${pin.note || ''}`)) return true;
        if (Array.isArray(pin.scadaLines) && pin.scadaLines.some((l) => l && (l._ttapTrunk || l._ttapFromId))) return true;
        return Array.isArray(allPins) && allPins.some((p) => p && p.id !== pin.id && Array.isArray(p.scadaLines) && p.scadaLines.some((l) => l && l.to === pin.id && l._ttapId));
    }

    function normalizeFeederCode(raw) {
        const s = String(raw || '').trim().replace(/\s+/g, '').toUpperCase();
        if (!s || /^[-–—]+$/.test(s) || s === 'N/A' || s === 'NA' || s === 'NONE' || s === 'NULL' || s === 'ALL') return '';
        const m = s.match(/\b([A-Z]{2,4}\d{1,2})\b/);
        return m ? m[1] : s;
    }

    function extractPinFeederCode(pin) {
        if (!pin) return '';
        const explicitFd = normalizeFeederCode(pin.scadaNode?.fd);
        if (explicitFd) return explicitFd;
        const m = String(pin.name || '').trim().match(/\b([A-Z]{2,4}\d{1,2})(?:S|VS|VSC|RC|CB|VB|DF|F|-)/i);
        return m ? m[1].toUpperCase() : '';
    }

    function resolveSourceFeederCode(src, adj, edgesMap) {
        if (!src) return '';
        const own = extractPinFeederCode(src);
        if (own) return own;
        const rawLines = Array.isArray(src.scadaLines) ? src.scadaLines : [];
        for (let i = 0; i < rawLines.length; i++) {
            const l = rawLines[i];
            const fd = normalizeFeederCode(l?.fd);
            if (fd && !l?.off && String(l?.st || '').toUpperCase() !== 'O') return fd;
        }
        const nbs = adj?.get(src.id) || [];
        for (let i = 0; i < nbs.length; i++) {
            const e = edgesMap?.get(nbs[i].edgeKey);
            if (e && !e.isOpenEdge && e.fd) return normalizeFeederCode(e.fd);
        }
        return String(src.name || '').trim();
    }

    function parsePinTransformerLoad(pin, txRecordMap) {
        if (!pin) return null;
        const eqT = getPinEquipType(pin);
        if (SOURCE_PIN_TYPES.has(eqT) || ['VB', 'VS', 'VSC', 'S'].includes(eqT)) return null;
        const txt = `${pin.name || ''} ${pin.note || ''}`;
        const mPea = txt.match(/\b(\d{2}-\d{5,7})\b/);
        const mKva = txt.match(/\b(30|50|75|100|125|160|200|250|315|400|500|630|800|1000|1250|1600|2000)\s*(?:kva|k\b)/i);
        const isNamedTx = eqT === 'TR' || /หม้อแปลง|\bTR\b/i.test(txt);
        if (!mPea && !mKva && !isNamedTx) return null;

        const peaNo = mPea ? mPea[1] : '';
        const pGrp = getPinOwnerGroup(pin);
        const txRec = peaNo ? (txRecordMap.get(`${pGrp}::${peaNo}`) || txRecordMap.get(peaNo)) : null;
        const ratedKva = txRec?.kva ? Number(txRec.kva) : (mKva ? Number(mKva[1]) : 100);
        let demandKva = ratedKva * 0.55;
        if (txRec?.totals) {
            const sumLtAmp = (Number(txRec.totals.sumA) || 0) + (Number(txRec.totals.sumB) || 0) + (Number(txRec.totals.sumC) || 0);
            if (sumLtAmp > 0) demandKva = (sumLtAmp * 230) / 1000;
        }
        return { peaNo, ratedKva, demandKva, measured: Boolean(txRec) };
    }

    function detectRootPowerSourceIds(pins, pinMap, adj, edgesMap) {
        const rootIds = new Set();
        const busHubIds = new Set();
        const isSourceCandidate = (p) => SOURCE_PIN_TYPES.has(getPinEquipType(p));

        pins.forEach((p) => {
            const t = getPinEquipType(p);
            if (t === 'GEN' || /^(?:สฟฟ\.?|สถานีไฟฟ้า)|busbar|\bbus\b/i.test(String(p.name || '').trim())) {
                busHubIds.add(p.id);
                return;
            }
            if (isSourceCandidate(p)) return;
            const closedNbs = (adj.get(p.id) || []).filter((nb) => !edgesMap.get(nb.edgeKey)?.isOpenEdge);
            if (closedNbs.length < 2) return;
            const connectedFeeders = new Set();
            let brkCount = 0;
            closedNbs.forEach((nb) => {
                if (nb.lenKm > 0.65) return;
                const nbP = pinMap.get(nb.toId);
                if (nbP && isSourceCandidate(nbP) && getPinEquipType(nbP) !== 'GEN') {
                    brkCount++;
                    connectedFeeders.add(`${getPinOwnerGroup(nbP)}::${extractPinFeederCode(nbP) || nbP.id}`);
                }
            });
            if (brkCount >= 2 && connectedFeeders.size >= 2) busHubIds.add(p.id);
        });

        const allBreakers = pins.filter((p) => {
            const t = getPinEquipType(p);
            return t === 'CB' || t === 'RC';
        });

        const byBranchFeeder = new Map();
        pins.forEach((p) => {
            const t = getPinEquipType(p);
            if (t === 'GEN') {
                rootIds.add(p.id);
                return;
            }
            if (t !== 'CB' && t !== 'RC') return;
            const fd = resolveSourceFeederCode(p, adj, edgesMap);
            const hasStdCode = Boolean(extractPinFeederCode(p) || /^[A-Z]{2,4}\d{1,2}$/.test(fd));
            if (!hasStdCode) {
                rootIds.add(p.id);
                return;
            }
            const bfKey = `${getPinOwnerGroup(p)}::${fd}`;
            if (!byBranchFeeder.has(bfKey)) byBranchFeeder.set(bfKey, []);
            byBranchFeeder.get(bfKey).push(p);
        });

        byBranchFeeder.forEach((groupPins) => {
            if (groupPins.length === 1) {
                rootIds.add(groupPins[0].id);
                return;
            }

            const groupPinIdSet = new Set(groupPins.map((p) => p.id));
            const assigned = new Set();
            const components = [];

            groupPins.forEach((startPin) => {
                if (assigned.has(startPin.id)) return;
                const startNbs = (adj.get(startPin.id) || []).filter((nb) => !edgesMap.get(nb.edgeKey)?.isOpenEdge);
                if (startNbs.length === 0) {
                    assigned.add(startPin.id);
                    components.push([startPin]);
                    return;
                }
                const compMembers = [];
                const vis = new Set([startPin.id]);
                const q = [startPin.id];
                const srcFd = resolveSourceFeederCode(startPin, adj, edgesMap);
                const srcGrp = getPinOwnerGroup(startPin);

                while (q.length > 0) {
                    const cur = q.shift();
                    if (groupPinIdSet.has(cur) && !assigned.has(cur)) {
                        assigned.add(cur);
                        const memberPin = pinMap.get(cur);
                        if (memberPin) compMembers.push(memberPin);
                    }
                    (adj.get(cur) || []).forEach((nb) => {
                        if (edgesMap.get(nb.edgeKey)?.isOpenEdge || vis.has(nb.toId) || busHubIds.has(nb.toId)) return;
                        const nbP = pinMap.get(nb.toId);
                        if (!nbP || getPinOwnerGroup(nbP) !== srcGrp) return;
                        const nbT = getPinEquipType(nbP);
                        if (nbT === 'CB' || nbT === 'RC') {
                            const nbFd = resolveSourceFeederCode(nbP, adj, edgesMap);
                            if (nbFd && srcFd && nbFd !== srcFd) return;
                        }
                        vis.add(nb.toId);
                        q.push(nb.toId);
                    });
                }
                if (compMembers.length > 0) components.push(compMembers);
            });

            const wiredComps = components.filter((c) => c.some((p) => (adj.get(p.id) || []).length > 0));
            const targetComps = wiredComps.length > 0 ? wiredComps : [groupPins];

            targetComps.forEach((compPins) => {
                if (compPins.length === 1) {
                    rootIds.add(compPins[0].id);
                    return;
                }
                const scored = compPins.map((p) => {
                    const pGrp = getPinOwnerGroup(p);
                    const pFd = resolveSourceFeederCode(p, adj, edgesMap);
                    const closedNbs = (adj.get(p.id) || []).filter((nb) => !edgesMap.get(nb.edgeKey)?.isOpenEdge);
                    const deg = closedNbs.length;
                    if (deg === 0) return { p, score: -100, minClusterDist: 999, deg: 99 };

                    const nearHub = closedNbs.some((nb) => busHubIds.has(nb.toId) && nb.lenKm <= 0.85);
                    let minClusterDist = 999;
                    allBreakers.forEach((other) => {
                        if (other.id === p.id || getPinOwnerGroup(other) !== pGrp) return;
                        if (resolveSourceFeederCode(other, adj, edgesMap) === pFd) return;
                        const d = haversineKm(Number(p.lat), Number(p.lon), Number(other.lat), Number(other.lon));
                        if (d < minClusterDist) minClusterDist = d;
                    });
                    const nearStationCluster = minClusterDist <= 0.65;
                    const isTrueEndTerminal = deg === 1;
                    const isOpenSw = getPinSwitchState(p) === 'O';
                    const nm = String(p.name || '');
                    const isSubBreakerName = getPinEquipType(p) === 'CB' ||
                        /\b[A-Z]{2,4}\d{1,2}(?:CB|F)-?0*\d+\b/i.test(nm) ||
                        /\b[A-Z]{2,4}\d{1,2}S-0*1\b/i.test(nm) ||
                        /\(\s*CB\b|สถานี|สฟฟ/i.test(nm);

                    const score =
                        (nearHub ? 40 : 0) +
                        (nearStationCluster ? 22 : 0) +
                        (isSubBreakerName ? 18 : 0) +
                        (isTrueEndTerminal ? 14 : 0) -
                        (isOpenSw ? 12 : 0);

                    return { p, score, minClusterDist, deg };
                });

                scored.sort((a, b) =>
                    (b.score - a.score) ||
                    (a.minClusterDist - b.minClusterDist) ||
                    (a.deg - b.deg) ||
                    String(a.p.name || '').localeCompare(String(b.p.name || ''), 'th')
                );
                rootIds.add(scored[0].p.id);
            });
        });

        const visComp = new Set();
        pins.forEach((p) => {
            if (visComp.has(p.id) || (adj.get(p.id) || []).length === 0) return;
            const comp = [];
            const q = [p.id];
            visComp.add(p.id);
            while (q.length > 0) {
                const cur = q.shift();
                comp.push(cur);
                (adj.get(cur) || []).forEach((nb) => {
                    if (edgesMap.get(nb.edgeKey)?.isOpenEdge || visComp.has(nb.toId)) return;
                    visComp.add(nb.toId);
                    q.push(nb.toId);
                });
            }
            if (!comp.some((id) => rootIds.has(id) && getPinEquipType(pinMap.get(id)) !== 'GEN')) {
                const rcs = comp.filter((id) => ['CB', 'RC'].includes(getPinEquipType(pinMap.get(id)))).sort((a, b) => {
                    const degA = (adj.get(a) || []).filter((nb) => !edgesMap.get(nb.edgeKey)?.isOpenEdge).length;
                    const degB = (adj.get(b) || []).filter((nb) => !edgesMap.get(nb.edgeKey)?.isOpenEdge).length;
                    return (degA <= 1 ? 0 : 1) - (degB <= 1 ? 0 : 1);
                });
                if (rcs[0]) rootIds.add(rcs[0]);
            }
        });

        return rootIds;
    }

    function buildNetworkTopology(overridePinsStr = null) {
        const pins = getVisiblePins(overridePinsStr);
        const pinMap = new Map(pins.map((p) => [p.id, p]));
        const adj = new Map();
        const edgesMap = new Map();
        pins.forEach((p) => adj.set(p.id, []));

        pins.forEach((p) => {
            const pGrp = getPinOwnerGroup(p);
            (p.scadaLines || []).forEach((e, idx) => {
                const dst = pinMap.get(e?.to);
                if (!dst || dst.id === p.id || getPinOwnerGroup(dst) !== pGrp) return;
                const fwdPts = [[Number(p.lat), Number(p.lon)], ...(e.w || []).map((w) => [Number(w[0]), Number(w[1])]), [Number(dst.lat), Number(dst.lon)]];
                let lenKm = 0;
                for (let i = 0; i < fwdPts.length - 1; i++) lenKm += haversineKm(fwdPts[i][0], fwdPts[i][1], fwdPts[i + 1][0], fwdPts[i + 1][1]);
                if (lenKm <= 0) return;

                const idA = p.id <= dst.id ? p.id : dst.id;
                const idB = p.id <= dst.id ? dst.id : p.id;
                const orderedPts = p.id <= dst.id ? fwdPts : [...fwdPts].reverse();
                const geomSig = orderedPts.map((pt) => `${pt[0].toFixed(5)},${pt[1].toFixed(5)}`).join(';');
                const isOpenEdge = Boolean(e.off || e.manualNO === true || String(e.st || '').toUpperCase() === 'O');
                const fdCode = normalizeFeederCode(e.fd);
                const basePairGeomKey = `${idA}__${idB}__${geomSig}`;

                // ยุบรวมเฉพาะเส้นย้อนทิศทาง (dst -> p) ที่เป็นวงจรเดียวกัน ไม่ยุบรวมสายคู่ขนานต่างวงจรบนเสาเดียวกัน
                let dupMatch = null;
                edgesMap.forEach((cand) => {
                    if (dupMatch || cand.basePairGeomKey !== basePairGeomKey) return;
                    const sameOwner = cand.rawRefs.some((r) => r.ownerId === p.id);
                    if (sameOwner) return;
                    const fdCompat = !cand.explicitFd || !fdCode || cand.explicitFd === fdCode;
                    if (fdCompat && cand.isOpenEdge === isOpenEdge) dupMatch = cand;
                });

                if (dupMatch) {
                    if (!dupMatch.fd && fdCode) dupMatch.fd = fdCode;
                    if (!dupMatch.explicitFd && fdCode) dupMatch.explicitFd = fdCode;
                    dupMatch.rawRefs.push({ ownerId: p.id, lineIdx: idx });
                    return;
                }

                const edgeKey = edgesMap.has(basePairGeomKey)
                    ? `${basePairGeomKey}__${fdCode || `${p.id}_${idx}`}`
                    : basePairGeomKey;

                const rec = {
                    edgeKey,
                    basePairGeomKey,
                    uId: p.id,
                    vId: dst.id,
                    pts: fwdPts,
                    lenKm,
                    isOpenEdge,
                    explicitFd: fdCode,
                    fd: fdCode || extractPinFeederCode(p) || extractPinFeederCode(dst),
                    spec: e.lb || (e.st === 'ug' ? 'UG 240' : '22kV'),
                    rawRefs: [{ ownerId: p.id, lineIdx: idx }]
                };
                edgesMap.set(edgeKey, rec);
                adj.get(p.id).push({ toId: dst.id, edgeKey, lenKm, pts: fwdPts });
                adj.get(dst.id).push({ toId: p.id, edgeKey, lenKm, pts: [...fwdPts].reverse() });
            });
        });

        const rootSourceIds = detectRootPowerSourceIds(pins, pinMap, adj, edgesMap);
        return { pins, pinMap, adj, edges: Array.from(edgesMap.values()), edgesMap, rootSourceIds };
    }

    function computeNominalFeederTree(pins, pinMap, adj, edgesMap, rootSourceIds) {
        const tree = new Map();
        const pq = [];
        pins.forEach((p) => {
            if (!rootSourceIds.has(p.id)) return;
            const initCost = getPinEquipType(p) === 'GEN' ? 5000 : 0;
            const fd = resolveSourceFeederCode(p, adj, edgesMap);
            tree.set(p.id, {
                rootId: p.id,
                feeder: fd,
                cost: initCost,
                distKm: 0,
                parentPinId: '',
                parentEdgeKey: ''
            });
            pq.push({ id: p.id, cost: initCost });
        });

        while (pq.length > 0) {
            let minIdx = 0;
            for (let i = 1; i < pq.length; i++) if (pq[i].cost < pq[minIdx].cost) minIdx = i;
            const cur = pq[minIdx];
            pq[minIdx] = pq[pq.length - 1];
            pq.pop();
            const curInfo = tree.get(cur.id);
            if (!curInfo || cur.cost > curInfo.cost + 1e-6) continue;

            const curPin = pinMap.get(cur.id);
            const curSt = getPinSwitchState(curPin);
            const curPinFd = extractPinFeederCode(curPin);

            (adj.get(cur.id) || []).forEach((nb) => {
                if (rootSourceIds.has(nb.toId) && getPinEquipType(pinMap.get(nb.toId)) !== 'GEN') return;
                const eObj = edgesMap.get(nb.edgeKey);
                if (!eObj) return;
                const edgeFd = normalizeFeederCode(eObj.fd);
                const isSameHomeFeeder = Boolean(curInfo.feeder) &&
                    (!edgeFd || edgeFd === curInfo.feeder) &&
                    (!curPinFd || curPinFd === curInfo.feeder);
                const nodePassPenalty = rootSourceIds.has(cur.id)
                    ? 0
                    : (curSt === 'C' ? 0 : (curSt === 'F' ? 50 : (isSameHomeFeeder ? 500 : 100000)));
                const edgePenalty = eObj.isOpenEdge ? 100000 : 0;
                const nextCost = curInfo.cost + nodePassPenalty + edgePenalty + nb.lenKm;
                const prev = tree.get(nb.toId);
                if (!prev || nextCost < prev.cost - 1e-6) {
                    tree.set(nb.toId, {
                        rootId: curInfo.rootId,
                        feeder: curInfo.feeder,
                        cost: nextCost,
                        distKm: curInfo.distKm + nb.lenKm,
                        parentPinId: cur.id,
                        parentEdgeKey: nb.edgeKey
                    });
                    pq.push({ id: nb.toId, cost: nextCost });
                }
            });
        }
        return tree;
    }

    function pointToSegmentDistKm(pLat, pLon, aLat, aLon, bLat, bLon) {
        const cosLat = Math.cos(((aLat + bLat) * 0.5 * Math.PI) / 180);
        const px = (pLon - aLon) * cosLat, py = pLat - aLat;
        const bx = (bLon - aLon) * cosLat, by = bLat - aLat;
        const lenSq = bx * bx + by * by;
        const t = lenSq > 1e-12 ? Math.max(0, Math.min(1, (px * bx + py * by) / lenSq)) : 0;
        const projLat = aLat + t * (bLat - aLat);
        const projLon = aLon + t * (bLon - aLon);
        return { distKm: haversineKm(pLat, pLon, projLat, projLon), lat: projLat, lon: projLon };
    }

    function getEdgeEffectiveFeeders(er, baseEnergized = null, nominalTree = null) {
        const s = new Set();
        const own = normalizeFeederCode(er?.fd);
        if (own) s.add(own);
        const lu = normalizeFeederCode(baseEnergized?.get(er?.uId)?.feeder);
        const lv = normalizeFeederCode(baseEnergized?.get(er?.vId)?.feeder);
        if (lu) s.add(lu);
        if (lv) s.add(lv);
        const nu = normalizeFeederCode(nominalTree?.get(er?.uId)?.feeder);
        const nv = normalizeFeederCode(nominalTree?.get(er?.vId)?.feeder);
        if (nu) s.add(nu);
        if (nv) s.add(nv);
        return s;
    }

    function findClosestEdgeToCoord(lat, lon, edges, maxDistKm = 0.30, preferFeeder = '', baseEnergized = null, nominalTree = null) {
        const wantFd = normalizeFeederCode(preferFeeder);
        let bestEdge = null, bestDist = maxDistKm, bestScore = Infinity, bestPt = null;
        edges.forEach((er) => {
            const fdSet = wantFd ? getEdgeEffectiveFeeders(er, baseEnergized, nominalTree) : null;
            const fdPenalty = (wantFd && fdSet && fdSet.size > 0 && !fdSet.has(wantFd)) ? 0.25 : 0;
            const openPenalty = er.isOpenEdge ? 0.08 : 0;
            for (let i = 0; i < er.pts.length - 1; i++) {
                const hit = pointToSegmentDistKm(lat, lon, er.pts[i][0], er.pts[i][1], er.pts[i + 1][0], er.pts[i + 1][1]);
                if (hit.distKm <= maxDistKm) {
                    const score = hit.distKm + fdPenalty + openPenalty;
                    if (score < bestScore - 1e-9) {
                        bestScore = score;
                        bestDist = hit.distKm;
                        bestEdge = er;
                        bestPt = [Number(hit.lat.toFixed(6)), Number(hit.lon.toFixed(6))];
                    }
                }
            }
        });
        return bestEdge ? { edge: bestEdge, point: bestPt, distKm: bestDist } : null;
    }

    function resolveFaultEdgeFromTopo(targetSpec, edgesMap, edges, baseEnergized = null, nominalTree = null) {
        const spec = (typeof targetSpec === 'string') ? { faultEdgeKey: targetSpec } : (targetSpec || {});
        const {
            faultEdgeKey = '',
            faultFromId = '',
            faultToId = '',
            faultOwnerLine = null,
            faultFeeder = '',
            faultPoint = null
        } = spec;

        if (faultOwnerLine && faultOwnerLine.ownerId != null && typeof faultOwnerLine.lineIdx === 'number') {
            const exactByRef = edges.find((e) =>
                Array.isArray(e.rawRefs) && e.rawRefs.some((r) => r.ownerId === faultOwnerLine.ownerId && r.lineIdx === faultOwnerLine.lineIdx)
            );
            if (exactByRef) return exactByRef;
        }

        if (faultEdgeKey && edgesMap.has(faultEdgeKey)) return edgesMap.get(faultEdgeKey);

        if (faultFromId && faultToId) {
            const pairMatches = edges.filter((e) =>
                (e.uId === faultFromId && e.vId === faultToId) || (e.uId === faultToId && e.vId === faultFromId)
            );
            if (pairMatches.length === 1) return pairMatches[0];
            if (pairMatches.length > 1) {
                if (Array.isArray(faultPoint) && faultPoint.length >= 2) {
                    const subHit = findClosestEdgeToCoord(faultPoint[0], faultPoint[1], pairMatches, 5.0, faultFeeder, baseEnergized, nominalTree);
                    if (subHit) return subHit.edge;
                }
                const wantFd = normalizeFeederCode(faultFeeder);
                if (wantFd) {
                    const fdHit = pairMatches.find((e) => getEdgeEffectiveFeeders(e, baseEnergized, nominalTree).has(wantFd) && !e.isOpenEdge) ||
                                  pairMatches.find((e) => getEdgeEffectiveFeeders(e, baseEnergized, nominalTree).has(wantFd));
                    if (fdHit) return fdHit;
                }
                return pairMatches.find((e) => !e.isOpenEdge) || pairMatches[0];
            }
        }

        if (faultEdgeKey) {
            const parts = String(faultEdgeKey).split('__');
            if (parts.length >= 2) {
                const pairPrefix = `${parts[0]}__${parts[1]}__`;
                const pairMatches = edges.filter((e) => e.edgeKey.startsWith(pairPrefix));
                if (pairMatches.length === 1) return pairMatches[0];
                if (pairMatches.length > 1 && Array.isArray(faultPoint)) {
                    const subHit = findClosestEdgeToCoord(faultPoint[0], faultPoint[1], pairMatches, 2.0, faultFeeder, baseEnergized, nominalTree);
                    if (subHit) return subHit.edge;
                }
            }
        }

        if (Array.isArray(faultPoint) && faultPoint.length >= 2) {
            const wantFd = normalizeFeederCode(faultFeeder);
            if (wantFd) {
                const fdPool = edges.filter((e) => getEdgeEffectiveFeeders(e, baseEnergized, nominalTree).has(wantFd));
                if (fdPool.length > 0) {
                    const fdHit = findClosestEdgeToCoord(faultPoint[0], faultPoint[1], fdPool, 0.35, wantFd, baseEnergized, nominalTree);
                    if (fdHit) return fdHit.edge;
                }
            }
            const hit = findClosestEdgeToCoord(faultPoint[0], faultPoint[1], edges, 0.35, wantFd, baseEnergized, nominalTree);
            if (hit) return hit.edge;
        }
        return null;
    }

    function computeEnergizedStateMap(pins, pinMap, adj, edgesMap, rootSourceIds, forcedOpenPinIds, blockedEdgeKeys, faultedNodeIds, forcedClosedPinIds = null) {
        const energized = new Map();
        const pq = [];
        const isSimulatedClosed = (p) => {
            if (!p || forcedOpenPinIds.has(p.id) || faultedNodeIds.has(p.id)) return false;
            if (forcedClosedPinIds && forcedClosedPinIds.has(p.id)) return true;
            return !isPinNonConducting(p);
        };

        const activeSources = pins.filter((p) => rootSourceIds.has(p.id) && isSimulatedClosed(p))
            .sort((a, b) => (getPinEquipType(a) === 'GEN' ? 1 : 0) - (getPinEquipType(b) === 'GEN' ? 1 : 0));

        activeSources.forEach((src) => {
            const fd = resolveSourceFeederCode(src, adj, edgesMap) || src.name;
            energized.set(src.id, { sourceId: src.id, sourceName: src.name, feeder: fd, distKm: 0, parentPinId: '' });
            pq.push({ id: src.id, d: 0, prio: getPinEquipType(src) === 'GEN' ? 1 : 0 });
        });

        const vis = new Set();
        while (pq.length > 0) {
            pq.sort((a, b) => (a.prio - b.prio) || (a.d - b.d));
            const cur = pq.shift();
            if (vis.has(cur.id)) continue;
            vis.add(cur.id);

            const curInfo = energized.get(cur.id);
            const curPin = pinMap.get(cur.id);
            if (!isSimulatedClosed(curPin)) continue;

            (adj.get(cur.id) || []).forEach((nb) => {
                if (blockedEdgeKeys.has(nb.edgeKey) || faultedNodeIds.has(nb.toId)) return;
                const edgeObj = edgesMap.get(nb.edgeKey);
                if (!edgeObj || edgeObj.isOpenEdge) return;
                const nbPin = pinMap.get(nb.toId);
                if (!isSimulatedClosed(nbPin)) return;
                if (rootSourceIds.has(nb.toId) && energized.has(nb.toId)) return;

                const nd = cur.d + nb.lenKm;
                const ex = energized.get(nb.toId);
                if (!ex || nd < ex.distKm - 1e-6) {
                    // ยึดรหัสวงจรตามเบรกเกอร์ต้นทางที่จ่ายไฟมาจริง ไม่ให้ชื่อหมุดปลายทาง/พ่วงย้อน (เช่น BNF10VS-605) มาทับรหัสวงจรจ่ายไฟจริง (เช่น ESU02)
                    const nextFd = curInfo.feeder || normalizeFeederCode(edgeObj.fd) || extractPinFeederCode(nbPin);
                    energized.set(nb.toId, {
                        sourceId: curInfo.sourceId,
                        sourceName: curInfo.sourceName,
                        feeder: nextFd,
                        distKm: nd,
                        parentPinId: cur.id
                    });
                    pq.push({ id: nb.toId, d: nd, prio: cur.prio });
                }
            });
        }
        return energized;
    }

    function selectDownstreamEdgesAfterSwitch(fp, adj, edgesMap, pinMap, rootSourceIds, baseEnergized, nominalTree) {
        const closedNbs = (adj.get(fp.id) || []).filter((nb) => !edgesMap.get(nb.edgeKey)?.isOpenEdge);
        if (closedNbs.length === 0) return [];

        if (rootSourceIds.has(fp.id)) {
            return closedNbs
                .filter((nb) => getPinEquipType(pinMap.get(nb.toId)) !== 'GEN')
                .map((nb) => edgesMap.get(nb.edgeKey))
                .filter(Boolean);
        }

        // กรณีสวิตช์ปลด ('O') หรือทริป ('F') อยู่แล้ว และด้านหนึ่งมีไฟเลี้ยง แต่อีกด้านไม่มีไฟ -> ด้านที่ไม่มีไฟคือด้านท้ายน้ำ 100%
        if (isPinNonConducting(fp)) {
            const liveNbs = closedNbs.filter((nb) => baseEnergized.has(nb.toId));
            const deadNbs = closedNbs.filter((nb) => !baseEnergized.has(nb.toId) && !rootSourceIds.has(nb.toId));
            if (liveNbs.length > 0 && deadNbs.length > 0) {
                return deadNbs.map((nb) => edgesMap.get(nb.edgeKey)).filter(Boolean);
            }
        }

        // กรณีสวิตช์ต่ออยู่ ('C') และมีไฟเลี้ยง -> เช็คสายลูกท้ายน้ำจากโครงสร้างต้นไม้จริง (ไม่ลบ 0.005 กม. จนลามย้อนเข้าสายต้นทาง)
        const liveFp = baseEnergized.get(fp.id);
        if (liveFp) {
            const strictLiveDown = closedNbs.filter((nb) => {
                if (rootSourceIds.has(nb.toId) || nb.toId === liveFp.parentPinId) return false;
                const nbLive = baseEnergized.get(nb.toId);
                if (!nbLive) return true;
                if (nbLive.parentPinId === fp.id) return true;
                return nbLive.sourceId === liveFp.sourceId && nbLive.distKm > liveFp.distKm + 1e-6;
            });
            if (strictLiveDown.length > 0) {
                return strictLiveDown.map((nb) => edgesMap.get(nb.edgeKey)).filter(Boolean);
            }
        }

        // กรณีไฟดับทั้งสองฝั่ง (เช่น CB ต้นสถานีทริปพร้อมกัน) -> อิงโครงสร้างต้นไม้ประจำวงจรจากเบรกเกอร์หน้าสถานี ไม่ย้อนจาก Tie Switch
        const nomFp = nominalTree.get(fp.id);
        if (nomFp) {
            const nomDown = closedNbs.filter((nb) => {
                if (rootSourceIds.has(nb.toId)) return false;
                if (nb.toId === nomFp.parentPinId || nb.edgeKey === nomFp.parentEdgeKey) return false;
                const nomNb = nominalTree.get(nb.toId);
                if (!nomNb) return true;
                if (nomNb.parentPinId === fp.id) return true;
                if (nomNb.rootId !== nomFp.rootId) return true;
                return nomNb.cost > nomFp.cost + 1e-6;
            });
            if (nomDown.length > 0) {
                return nomDown.map((nb) => edgesMap.get(nb.edgeKey)).filter(Boolean);
            }
        }

        return closedNbs.map((nb) => edgesMap.get(nb.edgeKey)).filter(Boolean);
    }

    // ========================================================================
    // 3. สมองกลวางแผนสับ-ปลด (FLISR: Fault Isolation & Tie Restoration Engine)
    // ========================================================================
    function analyzeSwitchingPlanForTarget({
        faultEdgeKey = '',
        faultFromId = '',
        faultToId = '',
        faultOwnerLine = null,
        faultFeeder = '',
        faultPinId = '',
        faultPoint = null,
        faultAtSwitchPole = false
    }) {
        const baseTopo = buildNetworkTopology(preSimBackupJson);
        const { pins, pinMap, adj, edges, edgesMap, rootSourceIds } = baseTopo;
        if (!edges.length) return { error: 'ยังไม่มีเส้นสายไฟในผัง SCADA สำหรับวิเคราะห์สับพ่วง' };

        const liveLotoMap = getLiveCommittedLotoMap();
        lastKnownLiveLotoSig = buildLiveLotoSignature(liveLotoMap);
        const txRecordMap = loadTxLoadMapByBranchAndPeaNo();
        const baseEnergized = computeEnergizedStateMap(pins, pinMap, adj, edgesMap, rootSourceIds, new Set(), new Set(), new Set());
        const nominalTree = computeNominalFeederTree(pins, pinMap, adj, edgesMap, rootSourceIds);

        let seedEdges = [];
        let seedPassThroughPinId = '';
        let targetTitle = '';
        let markerCoord = faultPoint;

        const hasEdgeSpec = Boolean(faultEdgeKey || faultOwnerLine || (faultFromId && faultToId) || (!faultPinId && faultPoint));
        const resolvedEdge = hasEdgeSpec
            ? resolveFaultEdgeFromTopo(
                { faultEdgeKey, faultFromId, faultToId, faultOwnerLine, faultFeeder, faultPoint },
                edgesMap,
                edges,
                baseEnergized,
                nominalTree
            )
            : null;

        if (resolvedEdge) {
            selectedFaultEdgeKey = resolvedEdge.edgeKey;
            seedEdges.push(resolvedEdge);
            const uP = pinMap.get(resolvedEdge.uId), vP = pinMap.get(resolvedEdge.vId);
            const fdBadge = resolvedEdge.fd ? ` (${resolvedEdge.fd})` : '';
            targetTitle = `สายช่วง ${uP?.name || '-'} ↔ ${vP?.name || '-'}${fdBadge}`;
            if (!markerCoord) {
                const mid = resolvedEdge.pts[Math.floor(resolvedEdge.pts.length / 2)] || resolvedEdge.pts[0];
                markerCoord = [mid[0], mid[1]];
            } else {
                const snapHit = findClosestEdgeToCoord(markerCoord[0], markerCoord[1], [resolvedEdge], 5.0);
                if (snapHit?.point) markerCoord = snapHit.point;
            }
            selectedFaultPoint = markerCoord;
        } else if (faultPinId && pinMap.has(faultPinId)) {
            const fp = pinMap.get(faultPinId);
            markerCoord = markerCoord || [Number(fp.lat), Number(fp.lon)];
            if (isPinIsolatingSwitch(fp) && !faultAtSwitchPole) {
                seedEdges = selectDownstreamEdgesAfterSwitch(fp, adj, edgesMap, pinMap, rootSourceIds, baseEnergized, nominalTree);
                targetTitle = `โซนสายด้านหลัง ${fp.name}`;
            } else {
                seedPassThroughPinId = fp.id;
                seedEdges = (adj.get(fp.id) || []).map((nb) => edgesMap.get(nb.edgeKey)).filter((e) => e && !e.isOpenEdge);
                targetTitle = `ชำรุดที่จุด ${fp.name}`;
            }
        }

        if (!seedEdges.length) {
            return { error: 'ไม่พบช่วงสายที่เชื่อมกับจุดที่เลือก กรุณาแตะเลือกเส้นสายบนแผนที่' };
        }

        // ขั้นที่ 1: ขยายหาขอบเขตโซนสายเสียจนชนสวิตช์ปลดกั้นทุกด้าน (รวมถึงสั่งปลดกั้นไฟย้อนจาก GEN ที่ต่อตรงในโซนสายเสีย)
        const faultedEdgeKeys = new Set();
        const faultedInteriorNodes = new Set();
        const boundarySwitchIds = new Set();
        const alreadyOpenBoundaryIds = new Set();
        const qNodes = [];

        if (seedPassThroughPinId) faultedInteriorNodes.add(seedPassThroughPinId);

        const inspectEndpoint = (pid) => {
            const p = pinMap.get(pid);
            if (!p) return;
            if (getPinEquipType(p) === 'GEN') {
                if (pid !== seedPassThroughPinId) {
                    if (isPinNonConducting(p)) alreadyOpenBoundaryIds.add(pid);
                    else boundarySwitchIds.add(pid);
                }
                return;
            }
            if (pid !== seedPassThroughPinId && isPinNonConducting(p)) {
                alreadyOpenBoundaryIds.add(pid);
                return;
            }
            if (pid !== seedPassThroughPinId && isPinIsolatingSwitch(p)) {
                boundarySwitchIds.add(pid);
                return;
            }
            if (!faultedInteriorNodes.has(pid)) {
                faultedInteriorNodes.add(pid);
                qNodes.push(pid);
            }
        };

        seedEdges.forEach((se) => {
            faultedEdgeKeys.add(se.edgeKey);
            inspectEndpoint(se.uId);
            inspectEndpoint(se.vId);
        });

        while (qNodes.length > 0) {
            const curId = qNodes.shift();
            (adj.get(curId) || []).forEach((nb) => {
                if (faultedEdgeKeys.has(nb.edgeKey)) return;
                const eObj = edgesMap.get(nb.edgeKey);
                if (!eObj || eObj.isOpenEdge) return;
                faultedEdgeKeys.add(nb.edgeKey);
                inspectEndpoint(nb.toId);
            });
        }

        let faultZoneTxCount = 0, faultZoneKva = 0;
        faultedInteriorNodes.forEach((nid) => {
            const tx = parsePinTransformerLoad(pinMap.get(nid), txRecordMap);
            if (tx) { faultZoneTxCount++; faultZoneKva += tx.ratedKva; }
        });

        // หาชุดบรรพบุรุษตามโครงสร้างต้นไม้ประจำวงจรของโซนชำรุด เพื่อแยกสวิตช์ต้นสายแท้ ออกจากสวิตช์พ่วง N.O. ท้ายสาย
        const faultZoneTouchNodes = new Set(faultedInteriorNodes);
        faultedEdgeKeys.forEach((ek) => {
            const eObj = edgesMap.get(ek);
            if (eObj) {
                faultZoneTouchNodes.add(eObj.uId);
                faultZoneTouchNodes.add(eObj.vId);
            }
        });
        const faultNominalAncestors = new Set();
        const faultNominalRoots = new Set();
        faultedInteriorNodes.forEach((nid) => {
            let curNom = nominalTree.get(nid);
            if (curNom?.rootId) faultNominalRoots.add(curNom.rootId);
            let guard = 0;
            while (curNom && curNom.parentPinId && guard++ < 500) {
                faultNominalAncestors.add(curNom.parentPinId);
                curNom = nominalTree.get(curNom.parentPinId);
            }
        });
        if (faultNominalAncestors.size === 0) {
            // กรณีช่วงสายเสียสั้นอยู่ระหว่างสวิตช์หัว-ท้ายโดยไม่มีหมุดกลางโซน ให้คิดต้นทุนผ่านตัวสวิตช์เข้าสู่สายเสีย (กัน Tie N.O. ที่อยู่ใกล้สถานีข้างเคียงถูกเลือกเป็นต้นน้ำผิดฝั่ง)
            const calcEntryCostIntoEdge = (pid, nomInfo, edgeObj) => {
                if (!nomInfo) return Infinity;
                if (rootSourceIds.has(pid)) return nomInfo.cost;
                const pObj = pinMap.get(pid);
                const st = getPinSwitchState(pObj);
                if (st === 'C') return nomInfo.cost;
                if (st === 'F') return nomInfo.cost + 50;
                const edgeFd = normalizeFeederCode(edgeObj?.fd);
                const pinFd = extractPinFeederCode(pObj);
                const sameFd = Boolean(nomInfo.feeder) && (!edgeFd || edgeFd === nomInfo.feeder) && (!pinFd || pinFd === nomInfo.feeder);
                return nomInfo.cost + (sameFd ? 500 : 100000);
            };
            faultedEdgeKeys.forEach((ek) => {
                const eObj = edgesMap.get(ek);
                if (!eObj) return;
                const nu = nominalTree.get(eObj.uId), nv = nominalTree.get(eObj.vId);
                const cu = calcEntryCostIntoEdge(eObj.uId, nu, eObj);
                const cv = calcEntryCostIntoEdge(eObj.vId, nv, eObj);
                const pickU = cu <= cv;
                const nearerNom = (nu && nv) ? (pickU ? nu : nv) : (nu || nv || null);
                const nearerId = (nu && nv) ? (pickU ? eObj.uId : eObj.vId) : (nu ? eObj.uId : eObj.vId);
                if (nearerId) faultNominalAncestors.add(nearerId);
                if (nearerNom?.rootId) faultNominalRoots.add(nearerNom.rootId);
                let curNom = nearerNom;
                let guard = 0;
                while (curNom && curNom.parentPinId && guard++ < 500) {
                    faultNominalAncestors.add(curNom.parentPinId);
                    curNom = nominalTree.get(curNom.parentPinId);
                }
            });
        }

        // ขั้นที่ 2: จำลองปลดสวิตช์ขอบเขตเพื่อแยกสวิตช์กั้นต้นทาง / สวิตช์กั้นท้ายทาง / เบรกเกอร์ทริปซ้อนหลายชั้น
        let postIsoEnergized = computeEnergizedStateMap(
            pins, pinMap, adj, edgesMap, rootSourceIds,
            boundarySwitchIds, faultedEdgeKeys, faultedInteriorNodes
        );

        const upstreamSwitches = [];
        const upstreamSwitchIdSet = new Set();
        const downstreamBoundarySet = new Set();
        const candidateRecloseMap = new Map();
        const lotoBlockedSwitches = [];
        const damagedBlockedSwitches = [];
        const adjacentFaultTieSwitches = [];

        const pushUpstreamSwitch = (pinObj) => {
            if (!pinObj || upstreamSwitchIdSet.has(pinObj.id)) return;
            upstreamSwitchIdSet.add(pinObj.id);
            upstreamSwitches.push(pinObj);
        };

        const addLotoBlocked = (pinObj, roleLabel) => {
            if (!pinObj || lotoBlockedSwitches.some((x) => x.id === pinObj.id)) return;
            const meta = getPinLotoMeta(pinObj, liveLotoMap);
            lotoBlockedSwitches.push({
                id: pinObj.id,
                name: pinObj.name,
                role: roleLabel,
                reason: meta.reason,
                by: meta.by
            });
        };

        const addDamagedBlocked = (pinObj, roleLabel) => {
            if (!pinObj || damagedBlockedSwitches.some((x) => x.id === pinObj.id)) return;
            damagedBlockedSwitches.push({
                id: pinObj.id,
                name: pinObj.name,
                role: roleLabel,
                note: getPinInterlockNote(pinObj) || 'สถานะทริป/ฟิวส์ขาด/ชำรุด (F)'
            });
        };

        // สำรวจย้อนขึ้นต้นสายจากสวิตช์กั้นจุดเสีย เพื่อหาทั้งเส้นทางต้นกำลัง และเก็บเบรกเกอร์/รีคลอสเซอร์ที่ทริปซ้อนอยู่ต้นสายมาสับจ่ายคืน
        const walkUpstreamFromBoundarySwitch = (startSwId) => {
            const visUp = new Set([startSwId, ...Array.from(faultedInteriorNodes), ...Array.from(boundarySwitchIds)]);
            const uq = [startSwId];
            const localRecloseCandidates = [];
            let foundUpstreamSourcePath = false;

            while (uq.length > 0) {
                const cid = uq.shift();
                (adj.get(cid) || []).forEach((nb) => {
                    if (faultedEdgeKeys.has(nb.edgeKey) || visUp.has(nb.toId)) return;
                    const eObj = edgesMap.get(nb.edgeKey);
                    if (!eObj || eObj.isOpenEdge) return;
                    visUp.add(nb.toId);
                    const np = pinMap.get(nb.toId);
                    if (!np) return;
                    const npType = getPinEquipType(np);
                    if (npType === 'GEN') return;

                    if (postIsoEnergized.has(np.id)) {
                        foundUpstreamSourcePath = true;
                    }

                    const isSubstationRoot = rootSourceIds.has(np.id);
                    if (isSubstationRoot) {
                        foundUpstreamSourcePath = true;
                        if (isPinNonConducting(np)) {
                            if (hasPinLoto(np, liveLotoMap)) addLotoBlocked(np, 'ต้นสาย');
                            else localRecloseCandidates.push(np);
                        }
                    } else if (RECLOSER_CAPABLE_TYPES.has(npType) && isPinTrippedOrFaulted(np)) {
                        if (hasPinLoto(np, liveLotoMap)) {
                            addLotoBlocked(np, 'รีคลอสเซอร์ต้นสาย');
                            if (faultNominalAncestors.has(np.id)) foundUpstreamSourcePath = true;
                        } else {
                            localRecloseCandidates.push(np);
                            uq.push(np.id);
                        }
                    } else if (isPinOpenNO(np) && faultNominalAncestors.has(np.id)) {
                        // กรณีพนักงานปลดสวิตช์ต้นสาย ('O') ไว้ก่อนเปิด FLISR ให้รู้ว่าเป็นฝั่งต้นสาย แต่ไม่สั่งสับคืนอัตโนมัติถ้าติด LOTO
                        if (hasPinLoto(np, liveLotoMap)) {
                            addLotoBlocked(np, 'สวิตช์ต้นสาย');
                            foundUpstreamSourcePath = true;
                        } else {
                            if (RECLOSER_CAPABLE_TYPES.has(npType)) localRecloseCandidates.push(np);
                            uq.push(np.id);
                        }
                    } else if (!isPinNonConducting(np)) {
                        uq.push(np.id);
                    }
                });
            }

            return { foundUpstreamSourcePath, localRecloseCandidates };
        };

        // 2.1 สำรวจแยกสวิตช์กั้นต้นทาง (สถานะ 'C') และเดินทะลุรีคลอสเซอร์กลางสายที่ทริป ('F') ขึ้นไปเก็บ CB หน้าสถานีครบทุกชั้น
        boundarySwitchIds.forEach((swId) => {
            const swPin = pinMap.get(swId);
            if (!swPin) return;
            if (getPinEquipType(swPin) === 'GEN') {
                pushUpstreamSwitch(swPin);
                return;
            }
            const hasImmediateLiveSide = (rootSourceIds.has(swId) && !isPinNonConducting(swPin)) || (adj.get(swId) || []).some((nb) => {
                if (faultedEdgeKeys.has(nb.edgeKey) || edgesMap.get(nb.edgeKey)?.isOpenEdge) return false;
                return postIsoEnergized.has(nb.toId);
            });

            if (hasImmediateLiveSide) {
                pushUpstreamSwitch(swPin);
                return;
            }

            const { foundUpstreamSourcePath, localRecloseCandidates } = walkUpstreamFromBoundarySwitch(swId);
            if (foundUpstreamSourcePath) {
                pushUpstreamSwitch(swPin);
                localRecloseCandidates.forEach((rcPin) => candidateRecloseMap.set(rcPin.id, rcPin));
            } else {
                downstreamBoundarySet.add(swId);
            }
        });

        // 2.2 ตรวจสอบสวิตช์ที่ทริป ('F') หรือปลด ('O') อยู่ติดขอบเขตจุดเสียโดยตรง:
        //     - แยกสวิตช์กั้นต้นสายจริง ออกจากสวิตช์พ่วง N.O. ท้ายสาย (ไม่ให้สวิตช์พ่วง N.O. ถูกเข้าใจผิดเป็นตัวกั้นต้นทาง!)
        //     - หากสวิตช์กลางสายทริป ('F') กั้นจุดเสียไว้แล้ว และ CB หน้าสถานีทริปซ้อนด้วย ให้สับ CB หน้าสถานีคืนเพื่อช่วยโหลดช่วงต้นสาย
        alreadyOpenBoundaryIds.forEach((openSwId) => {
            const opPin = pinMap.get(openSwId);
            if (!opPin) return;
            const opType = getPinEquipType(opPin);
            if (opType === 'GEN') {
                pushUpstreamSwitch(opPin);
                return;
            }
            if (rootSourceIds.has(openSwId)) {
                pushUpstreamSwitch(opPin);
                return;
            }

            const nonFaultNbs = (adj.get(openSwId) || []).filter((nb) => !faultedEdgeKeys.has(nb.edgeKey) && !edgesMap.get(nb.edgeKey)?.isOpenEdge);
            const isNominalUpstream = faultNominalAncestors.has(openSwId);
            const hasSameFeederLiveUpstream = nonFaultNbs.some((nb) => {
                const feed = postIsoEnergized.get(nb.toId);
                if (!feed) return false;
                if (faultNominalRoots.size > 0 && faultNominalRoots.has(feed.sourceId)) return true;
                return isNominalUpstream;
            });

            if (isPinTrippedOrFaulted(opPin)) {
                const upWalk = walkUpstreamFromBoundarySwitch(openSwId);
                if (isNominalUpstream || hasSameFeederLiveUpstream || upWalk.foundUpstreamSourcePath) {
                    pushUpstreamSwitch(opPin);
                    upWalk.localRecloseCandidates.forEach((rcPin) => candidateRecloseMap.set(rcPin.id, rcPin));
                }
                return;
            }

            // กรณีสถานะ 'O' (ปลดอยู่แล้ว): เป็นตัวกั้นต้นสายเฉพาะเมื่ออยู่ฝั่งต้นน้ำของวงจรเดียวกันเท่านั้น
            if (isNominalUpstream) {
                const upWalk = walkUpstreamFromBoundarySwitch(openSwId);
                if (hasSameFeederLiveUpstream || upWalk.foundUpstreamSourcePath) {
                    pushUpstreamSwitch(opPin);
                    upWalk.localRecloseCandidates.forEach((rcPin) => candidateRecloseMap.set(rcPin.id, rcPin));
                    return;
                }
            }

            // หากเป็นสวิตช์พ่วง N.O. ท้ายสายที่ติดกับช่วงสายชำรุดโดยตรง และอีกฝั่งมีไฟจากวงจรข้างเคียงรออยู่ -> เตือนห้ามสับพ่วงเด็ดขาด
            const standbySideFeed = nonFaultNbs.map((nb) => postIsoEnergized.get(nb.toId)).find(Boolean);
            if (standbySideFeed && TIE_CAPABLE_TYPES.has(opType)) {
                adjacentFaultTieSwitches.push({
                    id: opPin.id,
                    name: opPin.name,
                    backupFeeder: standbySideFeed.feeder || 'วงจรข้างเคียง'
                });
            }
        });

        // 2.3 เรียงลำดับสับจ่ายคืนต้นสายจากหน้าสถานีออกไปกลางสาย (CB ➔ VB) และคัดเฉพาะจุดที่มีไฟเลี้ยงมาถึงจริง
        let recloseSourceSwitches = Array.from(candidateRecloseMap.values())
            .filter((s) => !upstreamSwitchIdSet.has(s.id) && !alreadyOpenBoundaryIds.has(s.id))
            .sort((a, b) => {
                const rootDiff = (rootSourceIds.has(a.id) ? 0 : 1) - (rootSourceIds.has(b.id) ? 0 : 1);
                if (rootDiff !== 0) return rootDiff;
                return (nominalTree.get(a.id)?.cost ?? 999999) - (nominalTree.get(b.id)?.cost ?? 999999);
            });

        if (recloseSourceSwitches.length > 0) {
            const reclosedIdSet = new Set(recloseSourceSwitches.map((s) => s.id));
            postIsoEnergized = computeEnergizedStateMap(
                pins, pinMap, adj, edgesMap, rootSourceIds,
                boundarySwitchIds, faultedEdgeKeys, faultedInteriorNodes,
                reclosedIdSet
            );
            recloseSourceSwitches = recloseSourceSwitches.filter((s) => postIsoEnergized.has(s.id));
        }

        // ขั้นที่ 3: ค้นหากลุ่มสายส่วนดีที่ไฟดับหลังปลดกั้น เพื่อหาสวิตช์พ่วง (Tie Switch) จ่ายไฟย้อนคืน
        const visitedHealthy = new Set();
        const visitedHealthyEdges = new Set();
        const restorableIslands = [];
        const deadEndSpurSummary = { txCount: 0, kva: 0, lineKm: 0, pinCount: 0 };

        // คำนวณโหลดปัจจุบัน (Base Amp) และพิกัดกระแสสายส่งต้นทาง (Ampacity) ของแต่ละแหล่งจ่ายไฟสำรองก่อนรับโหลดพ่วง
        const sourceBaseDemandKvaMap = new Map();
        postIsoEnergized.forEach((feed, nid) => {
            if (!feed?.sourceId) return;
            const tx = parsePinTransformerLoad(pinMap.get(nid), txRecordMap);
            if (tx && tx.demandKva > 0) {
                sourceBaseDemandKvaMap.set(feed.sourceId, (sourceBaseDemandKvaMap.get(feed.sourceId) || 0) + tx.demandKva);
            }
        });
        const getBackupSourceAmpMetrics = (sourceId) => {
            const baseKva = sourceBaseDemandKvaMap.get(sourceId) || 0;
            const baseAmp = Number((baseKva / (Math.sqrt(3) * DEFAULT_BUS_KV)).toFixed(1));
            let ampacity = 340; // ค่ามาตรฐานสาย 185 sq.mm SAC 22kV
            const outEdges = adj.get(sourceId) || [];
            let maxFoundAmp = 0;
            outEdges.forEach((nb) => {
                const eObj = edgesMap.get(nb.edgeKey);
                const cbCode = eObj?.rawRefs?.[0] ? (pinMap.get(eObj.rawRefs[0].ownerId)?.scadaLines?.[eObj.rawRefs[0].lineIdx]?.cb || '') : '';
                const prof = cbCode ? window.PeaGridOpsCore?.getConductorProfile?.(cbCode) : null;
                if (prof?.ampacity > maxFoundAmp) maxFoundAmp = Number(prof.ampacity);
            });
            if (maxFoundAmp >= 100) ampacity = maxFoundAmp;
            return { baseAmp, ampacity };
        };

        const evaluateCandidateIsland = (islandNodes, islandEdges, borderingDownstreamSwIds, nonCondSwitchCandidates, openEdgeKeyCandidates) => {
            islandEdges.forEach((ek) => visitedHealthyEdges.add(ek));
            let txCount = 0, ratedKva = 0, demandKva = 0, lineKm = 0;
            islandNodes.forEach((nid) => {
                const tx = parsePinTransformerLoad(pinMap.get(nid), txRecordMap);
                if (tx) { txCount++; ratedKva += tx.ratedKva; demandKva += tx.demandKva; }
            });
            islandEdges.forEach((ek) => { lineKm += edgesMap.get(ek)?.lenKm || 0; });
            const estAmp22kV = Number((demandKva / (Math.sqrt(3) * DEFAULT_BUS_KV)).toFixed(1));

            const validTieOptions = [];

            nonCondSwitchCandidates.forEach((tieId) => {
                const tiePin = pinMap.get(tieId);
                if (!tiePin || !TIE_CAPABLE_TYPES.has(getPinEquipType(tiePin))) return;
                const tieNbs = adj.get(tieId) || [];
                const touchesFaultDirectly = tieNbs.some((nb) => faultedEdgeKeys.has(nb.edgeKey) || faultedInteriorNodes.has(nb.toId));
                if (touchesFaultDirectly) return;

                if (hasPinLoto(tiePin, liveLotoMap)) {
                    addLotoBlocked(tiePin, 'สวิตช์พ่วง');
                    return;
                }
                if (isPinTrippedOrFaulted(tiePin)) {
                    addDamagedBlocked(tiePin, 'สวิตช์พ่วง');
                    return;
                }
                if (!isPinOpenNO(tiePin)) return;

                let bestFeedInfo = null;
                tieNbs.forEach((nb) => {
                    const eObj = edgesMap.get(nb.edgeKey);
                    if (!eObj || eObj.isOpenEdge) return;
                    const feed = postIsoEnergized.get(nb.toId);
                    if (!feed) return;
                    const isGenSrc = getPinEquipType(pinMap.get(feed.sourceId)) === 'GEN';
                    const candDist = Number((feed.distKm + nb.lenKm).toFixed(2));
                    if (!bestFeedInfo || ((isGenSrc ? 1 : 0) < (bestFeedInfo.isGenSrc ? 1 : 0)) || (isGenSrc === bestFeedInfo.isGenSrc && candDist < bestFeedInfo.totalDistKm)) {
                        bestFeedInfo = {
                            sourceId: feed.sourceId,
                            sourceName: feed.sourceName,
                            feeder: feed.feeder || normalizeFeederCode(eObj.fd) || extractPinFeederCode(pinMap.get(nb.toId)) || 'วงจรข้างเคียง',
                            totalDistKm: candDist,
                            isGenSrc
                        };
                    }
                });

                if (bestFeedInfo) {
                    const srcMetrics = getBackupSourceAmpMetrics(bestFeedInfo.sourceId);
                    validTieOptions.push({
                        mode: 'pin',
                        tieId: tiePin.id,
                        tieName: tiePin.name,
                        tieType: getPinEquipType(tiePin),
                        interlock: getPinInterlockNote(tiePin),
                        lat: Number(tiePin.lat),
                        lon: Number(tiePin.lon),
                        backupSourceId: bestFeedInfo.sourceId,
                        backupFeeder: bestFeedInfo.feeder,
                        backupSourceName: bestFeedInfo.sourceName,
                        backupDistKm: bestFeedInfo.totalDistKm,
                        backupBaseAmp: srcMetrics.baseAmp,
                        backupAmpacity: srcMetrics.ampacity,
                        isGenSrc: bestFeedInfo.isGenSrc
                    });
                }
            });

            openEdgeKeyCandidates.forEach((ek) => {
                const eObj = edgesMap.get(ek);
                if (!eObj) return;
                const uInSide = islandNodes.has(eObj.uId) || borderingDownstreamSwIds.has(eObj.uId);
                const deadEndId = uInSide ? eObj.uId : eObj.vId;
                const liveSideId = uInSide ? eObj.vId : eObj.uId;
                if (faultedInteriorNodes.has(liveSideId) || faultedInteriorNodes.has(deadEndId)) return;

                const deadPin = pinMap.get(deadEndId), livePin = pinMap.get(liveSideId);
                if (hasPinLoto(deadPin, liveLotoMap)) { addLotoBlocked(deadPin, 'จุดปลดสายพ่วง'); return; }
                if (hasPinLoto(livePin, liveLotoMap)) { addLotoBlocked(livePin, 'จุดปลดสายพ่วง'); return; }
                if (isPinTrippedOrFaulted(deadPin) || isPinTrippedOrFaulted(livePin)) return;

                const feed = postIsoEnergized.get(liveSideId);
                if (!feed) return;
                const isGenSrc = getPinEquipType(pinMap.get(feed.sourceId)) === 'GEN';
                const midPt = eObj.pts[Math.floor(eObj.pts.length / 2)] || [Number(deadPin?.lat ?? livePin?.lat ?? 0), Number(deadPin?.lon ?? livePin?.lon ?? 0)];
                const srcMetrics = getBackupSourceAmpMetrics(feed.sourceId);
                validTieOptions.push({
                    mode: 'edge',
                    edgeKey: ek,
                    tieId: ek,
                    tieName: `จุดปลดสาย ${deadPin?.name || ''} ↔ ${livePin?.name || ''}`,
                    tieType: 'JUMP',
                    interlock: getPinInterlockNote(deadPin) || getPinInterlockNote(livePin),
                    lat: Number(midPt[0]),
                    lon: Number(midPt[1]),
                    backupSourceId: feed.sourceId,
                    backupFeeder: feed.feeder || 'วงจรข้างเคียง',
                    backupSourceName: feed.sourceName,
                    backupDistKm: Number((feed.distKm + eObj.lenKm).toFixed(2)),
                    backupBaseAmp: srcMetrics.baseAmp,
                    backupAmpacity: srcMetrics.ampacity,
                    isGenSrc
                });
            });

            validTieOptions.sort((a, b) => ((a.isGenSrc ? 1 : 0) - (b.isGenSrc ? 1 : 0)) || (a.backupDistKm - b.backupDistKm));

            const sampleNames = Array.from(islandNodes)
                .map((nid) => pinMap.get(nid))
                .filter((p) => p && !isNodeTTap(p, pins))
                .slice(0, 2)
                .map((p) => p.name);
            const fallbackSwName = Array.from(borderingDownstreamSwIds).map((id) => pinMap.get(id)?.name).filter(Boolean)[0] || '';
            const zoneLabel = sampleNames.length
                ? `โซน ${sampleNames.join(' - ')}`
                : (fallbackSwName ? `โซนท้ายสวิตช์ ${fallbackSwName}` : 'โซนปลายสายส่วนดี');

            if (validTieOptions.length > 0) {
                restorableIslands.push({
                    zoneLabel,
                    islandNodes,
                    islandEdges,
                    requiredDownstreamSwitches: Array.from(borderingDownstreamSwIds).map((id) => pinMap.get(id)).filter(Boolean),
                    tieOptions: validTieOptions,
                    txCount,
                    ratedKva,
                    estAmp22kV,
                    lineKm: Number(lineKm.toFixed(2))
                });
            } else {
                deadEndSpurSummary.pinCount += islandNodes.size;
                deadEndSpurSummary.txCount += txCount;
                deadEndSpurSummary.kva += ratedKva;
                deadEndSpurSummary.lineKm += lineKm;
            }
        };

        // 3.1 สำรวจกลุ่มสายส่วนดีที่มีหมุดภายในโซน
        pins.forEach((startPin) => {
            if (visitedHealthy.has(startPin.id)) return;
            if (faultedInteriorNodes.has(startPin.id) || boundarySwitchIds.has(startPin.id)) return;
            if (postIsoEnergized.has(startPin.id) || isPinNonConducting(startPin)) return;

            const incidentHealthyEdges = (adj.get(startPin.id) || []).filter((nb) => !faultedEdgeKeys.has(nb.edgeKey));
            if (incidentHealthyEdges.length === 0) return;

            const islandNodes = new Set([startPin.id]);
            const islandEdges = new Set();
            const borderingDownstreamSwIds = new Set();
            const nonCondSwitchCandidates = new Set();
            const openEdgeKeyCandidates = new Set();
            const iq = [startPin.id];
            visitedHealthy.add(startPin.id);

            while (iq.length > 0) {
                const uid = iq.shift();
                (adj.get(uid) || []).forEach((nb) => {
                    if (faultedEdgeKeys.has(nb.edgeKey)) return;
                    const eObj = edgesMap.get(nb.edgeKey);
                    if (!eObj) return;

                    if (eObj.isOpenEdge) {
                        openEdgeKeyCandidates.add(nb.edgeKey);
                        return;
                    }
                    const nbPin = pinMap.get(nb.toId);
                    if (!nbPin) return;

                    if (boundarySwitchIds.has(nb.toId)) {
                        if (downstreamBoundarySet.has(nb.toId)) borderingDownstreamSwIds.add(nb.toId);
                        islandEdges.add(nb.edgeKey);
                        return;
                    }
                    if (isPinNonConducting(nbPin)) {
                        nonCondSwitchCandidates.add(nb.toId);
                        islandEdges.add(nb.edgeKey);
                        return;
                    }
                    if (faultedInteriorNodes.has(nb.toId) || postIsoEnergized.has(nb.toId)) return;

                    islandEdges.add(nb.edgeKey);
                    if (!visitedHealthy.has(nb.toId)) {
                        visitedHealthy.add(nb.toId);
                        islandNodes.add(nb.toId);
                        iq.push(nb.toId);
                    }
                });
            }

            evaluateCandidateIsland(islandNodes, islandEdges, borderingDownstreamSwIds, nonCondSwitchCandidates, openEdgeKeyCandidates);
        });

        // 3.2 สำรวจช่วงสายสั้นจากสวิตช์กั้นท้ายทางที่ลากชนหมุด Tie (O) โดยตรงแบบไม่มีหมุดคั่นกลาง
        downstreamBoundarySet.forEach((dswId) => {
            (adj.get(dswId) || []).forEach((nb) => {
                if (faultedEdgeKeys.has(nb.edgeKey) || visitedHealthyEdges.has(nb.edgeKey)) return;
                const eObj = edgesMap.get(nb.edgeKey);
                const nbPin = pinMap.get(nb.toId);
                if (!eObj || !nbPin) return;

                if (eObj.isOpenEdge) {
                    evaluateCandidateIsland(new Set(), new Set([nb.edgeKey]), new Set([dswId]), new Set(), new Set([nb.edgeKey]));
                } else if (isPinNonConducting(nbPin)) {
                    evaluateCandidateIsland(new Set(), new Set([nb.edgeKey]), new Set([dswId]), new Set([nb.toId]), new Set());
                }
            });
        });

        const faultEdgeList = Array.from(faultedEdgeKeys).map((ek) => edgesMap.get(ek)).filter(Boolean);
        const faultPolylines = faultEdgeList.map((er) => er.pts);

        return {
            targetTitle,
            markerCoord,
            faultEdgeList,
            faultPolylines,
            faultZoneTxCount,
            faultZoneKva,
            upstreamSwitches,
            recloseSourceSwitches,
            lotoBlockedSwitches,
            damagedBlockedSwitches,
            adjacentFaultTieSwitches,
            restorableIslands,
            deadEndSpurSummary,
            rootSourceIds,
            edgesMap
        };
    }

    function resolveVisualEdgePolyline(edgeRec, renderedByRawKey) {
        if (!edgeRec) return null;
        if (renderedByRawKey && Array.isArray(edgeRec.rawRefs)) {
            for (let i = 0; i < edgeRec.rawRefs.length; i++) {
                const r = edgeRec.rawRefs[i];
                const visPts = renderedByRawKey.get(`${r.ownerId}__${r.lineIdx}`);
                if (visPts && visPts.length >= 2) return visPts;
            }
        }
        return edgeRec.pts;
    }

    // ========================================================================
    // 4. วาดแผนผังสับ-ปลดบน Leaflet Map และระบบจำลองผล (External Sandbox Preview)
    // ========================================================================
    function renderAdvisorMapOverlay(plan, autoFit = true) {
        if (!tieLayerGroup || !capturedMap || !plan) return;
        tieLayerGroup.clearLayers();
        const bounds = [];
        const renderedSnap = typeof window.__peaScadaGetRenderedEdgesSnapshot === 'function'
            ? window.__peaScadaGetRenderedEdgesSnapshot()
            : null;
        const renderedByRawKey = new Map();
        (renderedSnap?.edges || []).forEach((it) => {
            if (it?.rawEdgeKey && Array.isArray(it.pts) && it.pts.length >= 2) {
                renderedByRawKey.set(it.rawEdgeKey, it.pts);
            }
        });

        if (plan.markerCoord) {
            bounds.push(plan.markerCoord);
            const faultIcon = L.divIcon({
                className: '',
                html: `<div style="position:relative;width:42px;height:42px;display:flex;align-items:center;justify-content:center;"><div style="position:absolute;inset:0;border-radius:9999px;background:rgba(244,63,94,0.38);border:2px solid #f43f5e;animation:peaTiePulse 1.15s infinite ease-out;"></div><div style="position:relative;z-index:2;background:#be123c;color:#fff;border:2px solid #fde047;border-radius:9999px;padding:1px 6px;font-size:10px;font-weight:900;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.6);">⚡จุดเสีย</div></div>`,
                iconSize: [42, 42], iconAnchor: [21, 21]
            });
            L.marker(plan.markerCoord, { icon: faultIcon, pane: 'scadaTieAdvisorPane' })
                .addTo(tieLayerGroup)
                .bindPopup(`<div style="font-family:'Prompt',sans-serif;" class="text-xs font-bold text-rose-700">⚡ ${escHtml(plan.targetTitle)}</div>`);
        }

        const visualFaultPolys = Array.isArray(plan.faultEdgeList) && plan.faultEdgeList.length > 0
            ? plan.faultEdgeList.map((er) => resolveVisualEdgePolyline(er, renderedByRawKey)).filter(Boolean)
            : (plan.faultPolylines || []);

        visualFaultPolys.forEach((pts) => {
            if (pts.length < 2) return;
            L.polyline(pts, { pane: 'scadaTieAdvisorPane', color: '#ef4444', weight: 8, opacity: 0.42, interactive: false }).addTo(tieLayerGroup);
            L.polyline(pts, { pane: 'scadaTieAdvisorPane', color: '#fef08a', weight: 2.5, dashArray: '5, 6', opacity: 0.95, interactive: false }).addTo(tieLayerGroup);
        });

        const addStepMarker = (pin, badgeTxt, bgHex, borderHex, roleDesc) => {
            const lat = Number(pin.lat), lon = Number(pin.lon);
            bounds.push([lat, lon]);
            const lkTxt = getPinInterlockNote(pin);
            const ic = L.divIcon({
                className: '',
                html: `<div style="position:relative;display:inline-block;transform:translate(-50%,-155%);"><div style="background:${bgHex};color:#fff;border:2px solid ${borderHex};border-radius:10px;padding:2px 7px;font-family:'Prompt',sans-serif;font-size:10px;font-weight:900;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.55);">${escHtml(badgeTxt)}</div></div>`,
                iconSize: [0, 0], iconAnchor: [0, 0]
            });
            L.marker([lat, lon], { icon: ic, pane: 'scadaTieAdvisorPane' })
                .addTo(tieLayerGroup)
                .bindPopup(`<div style="font-family:'Prompt',sans-serif;min-width:210px;" class="text-xs space-y-1"><div class="font-extrabold text-slate-800">${escHtml(badgeTxt)} — ${escHtml(pin.name)}</div><div class="text-[11px] text-slate-600">${escHtml(roleDesc)}</div>${lkTxt ? `<div class="p-1 rounded bg-amber-50 border border-amber-300 text-amber-900 font-bold text-[10px]">⚠️ Interlock: ${escHtml(lkTxt)}</div>` : ''}<a href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=driving" target="_blank" rel="noopener" style="display:block;text-align:center;background:#2563eb;color:#fff;padding:4px 8px;border-radius:7px;font-weight:700;text-decoration:none;margin-top:4px;">🚗 นำทางไปสวิตช์นี้</a></div>`);
        };

        plan.upstreamSwitches.forEach((sw) => {
            const isGen = getPinEquipType(sw) === 'GEN';
            const nonCond = isPinNonConducting(sw);
            const lbl = isGen
                ? (nonCond ? '🔴 กั้น DG/GEN (ปลดแล้ว)' : '🔴 ปลดกั้นไฟย้อน DG/GEN')
                : (nonCond
                    ? (isPinTrippedOrFaulted(sw) ? '🔴 กั้นต้นทาง (ทริปอยู่)' : '🔴 กั้นต้นทาง (ปลดแล้ว)')
                    : '🔴 ปลดกั้นต้นทาง');
            const desc = isGen
                ? 'ปลดแยกผู้ผลิตไฟฟ้ารายเล็กออกจากโซนสายเสีย ป้องกันไฟย้อนเข้าจุดชำรุด'
                : 'ปลดแยกจุดเสียออกจากสายหลักด้านต้นทาง';
            addStepMarker(sw, lbl, '#dc2626', '#fde047', desc);
        });

        plan.recloseSourceSwitches.forEach((src) => {
            addStepMarker(src, '🟢 สับจ่ายคืนต้นสาย', '#0284c7', '#bae6fd', 'สับจ่ายไฟคืนช่วงต้นสายที่ปลอดภัยหลังปลดกั้นจุดเสียแล้ว');
        });

        const drawnDownSw = new Set();
        const groupedTieMarkers = new Map();

        plan.restorableIslands.forEach((isl, islIdx) => {
            isl.islandEdges.forEach((ek) => {
                const pts = resolveVisualEdgePolyline(plan.edgesMap.get(ek), renderedByRawKey);
                if (pts && pts.length >= 2) {
                    L.polyline(pts, { pane: 'scadaTieAdvisorPane', color: '#10b981', weight: 7, opacity: 0.42, interactive: false }).addTo(tieLayerGroup);
                }
            });
            isl.requiredDownstreamSwitches.forEach((dsw) => {
                if (drawnDownSw.has(dsw.id)) return;
                drawnDownSw.add(dsw.id);
                addStepMarker(dsw, '🔴 ปลดกั้นท้ายทาง', '#e11d48', '#fecdd3', 'ปลดกั้นท้ายโซนเสียก่อนรับไฟพ่วงย้อนกลับ');
            });

            const optIdx = selectedOptionByIsland[islIdx] || 0;
            const chosenTie = isl.tieOptions[optIdx] || isl.tieOptions[0];
            if (chosenTie) {
                const tieKey = `${chosenTie.mode}__${chosenTie.tieId}`;
                if (!groupedTieMarkers.has(tieKey)) {
                    groupedTieMarkers.set(tieKey, { chosenTie, sumKva: 0, sumAmp: 0 });
                }
                const g = groupedTieMarkers.get(tieKey);
                g.sumKva += isl.ratedKva;
                g.sumAmp = Number((g.sumAmp + isl.estAmp22kV).toFixed(1));
            }
        });

        groupedTieMarkers.forEach(({ chosenTie, sumKva, sumAmp }) => {
            bounds.push([chosenTie.lat, chosenTie.lon]);
            const tieIc = L.divIcon({
                className: '',
                html: `<div style="position:relative;display:inline-block;transform:translate(-50%,-135%);"><div style="background:#059669;color:#fff;border:2px solid #6ee7b7;border-radius:10px;padding:2px 8px;font-family:'Prompt',sans-serif;font-size:10.5px;font-weight:900;white-space:nowrap;box-shadow:0 4px 14px rgba(5,150,105,0.75);">🟢 สับพ่วง (${escHtml(chosenTie.backupFeeder)})</div></div>`,
                iconSize: [0, 0], iconAnchor: [0, 0]
            });
            L.marker([chosenTie.lat, chosenTie.lon], { icon: tieIc, pane: 'scadaTieAdvisorPane' })
                .addTo(tieLayerGroup)
                .bindPopup(`<div style="font-family:'Prompt',sans-serif;min-width:215px;" class="text-xs space-y-1"><div class="font-extrabold text-emerald-700">🟢 สับพ่วง: ${escHtml(chosenTie.tieName)}</div><div class="text-[11px] text-slate-600">รับไฟจาก: <b>${escHtml(chosenTie.backupFeeder)}</b> (${escHtml(chosenTie.backupSourceName)})<br>โหลดที่รับพ่วง: ~${sumKva.toLocaleString()} kVA (~${sumAmp} A)</div>${chosenTie.interlock ? `<div class="p-1 rounded bg-amber-50 border border-amber-300 text-amber-900 font-bold text-[10px]">⚠️ Interlock: ${escHtml(chosenTie.interlock)}</div>` : ''}<a href="https://www.google.com/maps/dir/?api=1&destination=${chosenTie.lat},${chosenTie.lon}&travelmode=driving" target="_blank" rel="noopener" style="display:block;text-align:center;background:#059669;color:#fff;padding:4px 8px;border-radius:7px;font-weight:700;text-decoration:none;margin-top:4px;">🚗 นำทางไปจุดสับพ่วง</a></div>`);
        });

        if (autoFit) {
            if (bounds.length >= 2) capturedMap.fitBounds(bounds, { padding: [48, 48], maxZoom: 16 });
            else if (bounds.length === 1) capturedMap.setView(bounds[0], 15);
        }
    }

    function updateFloatingTieSimBadge() {
        const mapEl = document.getElementById('labeledInteractiveMap');
        let bdg = document.getElementById('scadaTieSimFloatingBadge');
        if (preSimBackupJson && mapEl?.parentElement) {
            if (!bdg) {
                bdg = document.createElement('div');
                bdg.id = 'scadaTieSimFloatingBadge';
                bdg.className = 'pea-tie-sim-float-badge';
                bdg.innerHTML = `<span>🧪 จำลองสับพ่วงบนผังอยู่ (ไม่กระทบผังจริง)</span><button type="button" onclick="restoreTieAdvisorSimPreview()" class="bg-amber-400 hover:bg-amber-300 text-slate-950 px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold shadow">↩️ คืนค่าผังปกติ</button>`;
                if (typeof L !== 'undefined' && L.DomEvent) {
                    L.DomEvent.disableClickPropagation(bdg);
                    L.DomEvent.disableScrollPropagation(bdg);
                }
                mapEl.parentElement.appendChild(bdg);
            }
        } else if (bdg) {
            bdg.remove();
        }
    }

    function forceScadaEngineFullRedraw() {
        const Core = window.PeaCore;
        window.__onScadaPinsSynced?.();
        Core?.notifyStorageUpdated?.([STORAGE_KEY_LABELS, 'elec_app_current_role']);
        if (typeof window.renderLabeledPlacesList === 'function') window.renderLabeledPlacesList(true);
        if (typeof window.onScadaLineWeightChange === 'function') {
            const curW = parseFloat(localStorage.getItem('elec_scada_line_weight') || '1.8') || 1.8;
            window.onScadaLineWeightChange(curW);
        }
    }

    let preSimWasDemoOnlySandbox = false;

    function syncSimSandboxResetIfExited() {
        if (preSimBackupJson && window.PeaCore?.simSandbox && !window.PeaCore.simSandbox.active) {
            preSimBackupJson = null;
            preSimWasDemoOnlySandbox = false;
            document.getElementById('btnRestoreTieSim')?.classList.add('hidden');
            updateFloatingTieSimBadge();
        }
    }

    function previewTieAdvisorInSim(silentToast = false) {
        if (!lastAdvisorPlan) return !silentToast && window.showToast?.('⚠️ กรุณาคำนวณแผนสับพ่วงก่อนจำลองผล');
        const Core = window.PeaCore;
        syncSimSandboxResetIfExited();

        // กรณีสาขายังไม่มีหมุดผังจริงแต่กำลังเปิดชุดผังสาธิตจำลองใน Sandbox อยู่ ให้เก็บชุดผังสาธิตไว้ก่อนปิดแผงซ้อมมือ เพื่อไม่ให้ผังสาธิตหายเป็นศูนย์หมุด
        let demoFallbackJson = null;
        if (!preSimBackupJson && Core?.simSandbox?.active && Core.simSandbox.workingJson) {
            const realCheck = getVisiblePins(Core?.rawStorageGet ? (Core.rawStorageGet(STORAGE_KEY_LABELS) || '[]') : '[]');
            if (realCheck.length === 0) {
                demoFallbackJson = Core.simSandbox.workingJson;
            }
        }

        if (document.getElementById('scadaSimDashboardPanel') && typeof window.toggleScadaSimMode === 'function') {
            window.toggleScadaSimMode(false, true);
        }

        if (!preSimBackupJson) {
            if (demoFallbackJson) {
                preSimBackupJson = demoFallbackJson;
                preSimWasDemoOnlySandbox = true;
            } else {
                preSimBackupJson = Core?.rawStorageGet
                    ? (Core.rawStorageGet(STORAGE_KEY_LABELS) || '[]')
                    : (localStorage.getItem(STORAGE_KEY_LABELS) || '[]');
                preSimWasDemoOnlySandbox = false;
            }
        }

        isApplyingSimPreview = true;
        try {
            const liveLotoMap = getLiveCommittedLotoMap();
            const workingPins = JSON.parse(preSimBackupJson);
            const pinById = new Map(workingPins.map((p) => [p?.id, p]));

            liveLotoMap.forEach((meta, pid) => {
                const p = pinById.get(pid);
                if (p) {
                    const fallbackT = getPinEquipType(p) === 'PIN' ? 'VS' : getPinEquipType(p);
                    p.scadaNode = Object.assign({}, p.scadaNode || { t: fallbackT }, { loto: meta.loto, lotoBy: meta.lotoBy });
                }
            });

            const recloseIdSet = new Set(lastAdvisorPlan.recloseSourceSwitches.map((s) => s.id));
            const setPinSwitchState = (pid, stateCode) => {
                const p = pinById.get(pid);
                if (!p) return;
                if (stateCode === 'C' && (hasPinLoto(p, liveLotoMap) || (!recloseIdSet.has(pid) && isPinTrippedOrFaulted(p)))) {
                    return;
                }
                const curSt = getPinSwitchState(p);
                if (curSt === stateCode && p.scadaNode) return;
                const fallbackT = getPinEquipType(p) === 'PIN' ? 'VS' : getPinEquipType(p);
                p.scadaNode = Object.assign({}, p.scadaNode || { t: fallbackT }, { st: stateCode });
                p.updatedAt = new Date().toISOString();
            };

            lastAdvisorPlan.upstreamSwitches.forEach((sw) => {
                if (!isPinNonConducting(sw)) setPinSwitchState(sw.id, 'O');
            });
            lastAdvisorPlan.recloseSourceSwitches.forEach((src) => setPinSwitchState(src.id, 'C'));

            lastAdvisorPlan.restorableIslands.forEach((isl, islIdx) => {
                isl.requiredDownstreamSwitches.forEach((dsw) => setPinSwitchState(dsw.id, 'O'));
                const chosen = isl.tieOptions[selectedOptionByIsland[islIdx] || 0] || isl.tieOptions[0];
                if (!chosen) return;
                if (chosen.mode === 'pin') {
                    setPinSwitchState(chosen.tieId, 'C');
                } else if (chosen.mode === 'edge') {
                    const edgeRec = lastAdvisorPlan.edgesMap.get(chosen.edgeKey);
                    (edgeRec?.rawRefs || []).forEach(({ ownerId, lineIdx }) => {
                        const op = pinById.get(ownerId);
                        const ln = op?.scadaLines?.[lineIdx];
                        if (ln) {
                            delete ln.off;
                            ln.manualNO = false;
                            if (String(ln.st || '').toUpperCase() === 'O') ln.st = 'oh';
                            op.updatedAt = new Date().toISOString();
                        }
                    });
                }
            });

            const workingJson = JSON.stringify(workingPins);
            if (!Core?.simSandbox?.active && typeof Core?.enterSimSandbox === 'function') {
                Core.enterSimSandbox(workingPins);
            } else if (Core?.simSandbox) {
                Core.simSandbox.active = true;
                Core.simSandbox.workingJson = workingJson;
                Core.refreshRamPinsIndex?.(workingPins);
            }
            localStorage.setItem(STORAGE_KEY_LABELS, workingJson);

            forceScadaEngineFullRedraw();
            if (typeof requestAnimationFrame === 'function') {
                requestAnimationFrame(() => { if (lastAdvisorPlan) renderAdvisorMapOverlay(lastAdvisorPlan, false); });
            }
            document.getElementById('btnRestoreTieSim')?.classList.remove('hidden');
            updateFloatingTieSimBadge();
            if (!silentToast) {
                window.showToast?.('🧪 จำลองสับ-ปลดและจ่ายไฟพ่วงบนผังแล้ว (โหมดซ้อมปลอดภัย ไม่กระทบคลาวด์)');
            }
        } catch (e) {
            if (!silentToast) window.showToast?.('⚠️ ไม่สามารถจำลองสถานะสวิตช์ได้');
        } finally {
            isApplyingSimPreview = false;
        }
    }

    function restoreTieAdvisorSimPreview(silent = false) {
        const Core = window.PeaCore;
        const backupStr = preSimBackupJson;
        const wasDemoOnly = preSimWasDemoOnlySandbox;
        preSimBackupJson = null;
        preSimWasDemoOnlySandbox = false;

        isApplyingSimPreview = true;
        try {
            if (wasDemoOnly && backupStr && Core?.simSandbox) {
                const restoredDemoPins = JSON.parse(backupStr);
                Core.simSandbox.active = true;
                Core.simSandbox.workingJson = backupStr;
                Core.refreshRamPinsIndex?.(restoredDemoPins);
                localStorage.setItem(STORAGE_KEY_LABELS, backupStr);
            } else if (Core?.simSandbox?.active && typeof Core.exitSimSandbox === 'function') {
                Core.exitSimSandbox(null);
            } else if (backupStr) {
                localStorage.setItem(STORAGE_KEY_LABELS, backupStr);
            }
            document.getElementById('btnRestoreTieSim')?.classList.add('hidden');
            updateFloatingTieSimBadge();
            forceScadaEngineFullRedraw();
            if (typeof requestAnimationFrame === 'function') {
                requestAnimationFrame(() => { if (lastAdvisorPlan) renderAdvisorMapOverlay(lastAdvisorPlan, false); });
            }
        } finally {
            isApplyingSimPreview = false;
        }
        if (!silent) window.showToast?.('↩️ คืนค่าสถานะสวิตช์และสีสายไฟกลับสู่ผังปกติเรียบร้อยแล้ว');
    }

    // ตรวจจับการแขวน/ปลดป้าย LOTO สดจากหน้างานและคำนวณแผนใหม่ทันทีโดยไม่ดึงมุมกล้องผู้ใช้งาน
    function checkLiveLotoChangesAndRefresh() {
        const curSig = buildLiveLotoSignature();
        if (curSig === lastKnownLiveLotoSig) return false;
        lastKnownLiveLotoSig = curSig;
        if (!lastAdvisorPlan) return false;

        const pinId = document.getElementById('scadaTieFaultPinSelect')?.value || '';
        const faultAtPole = document.getElementById('scadaTieFaultScopeSelect')?.value === 'AT_PIN';
        if (!pinId && !selectedFaultEdgeKey && !selectedFaultPoint) return false;

        const updated = pinId
            ? analyzeSwitchingPlanForTarget({ faultPinId: pinId, faultAtSwitchPole: faultAtPole })
            : analyzeSwitchingPlanForTarget(Object.assign({}, selectedFaultMeta || {}, {
                faultEdgeKey: selectedFaultEdgeKey,
                faultPoint: selectedFaultPoint || lastAdvisorPlan.markerCoord
            }));
        if (!updated.error) {
            lastAdvisorPlan = updated;
            renderAdvisorMapOverlay(updated, false);
            renderAdvisorResultPanel(updated);
            if (preSimBackupJson) previewTieAdvisorInSim(true);
            window.showToast?.('🔒 อัปเดตด่วน: พบการเปลี่ยนแปลงป้ายล็อก LOTO จากหน้างาน ระบบปรับแผนสับพ่วงใหม่ให้แล้ว');
            return true;
        }
        return false;
    }

    // ========================================================================
    // 5. สร้างใบลำดับคำสั่งสับ-ปลด (Switching Order) ส่งเข้า LINE และแสดงผล UI
    // ========================================================================
    function buildSwitchingOrderSteps(plan) {
        if (!plan) return [];
        const steps = [];
        let stepNo = 1;

        plan.upstreamSwitches.forEach((sw) => {
            const isGen = getPinEquipType(sw) === 'GEN';
            const nonCond = isPinNonConducting(sw);
            const stText = isPinTrippedOrFaulted(sw) ? 'ทริป/ฟิวส์ขาดอยู่แล้ว' : 'ปลดอยู่แล้ว';
            steps.push({
                no: stepNo++,
                action: 'OPEN',
                badge: isGen
                    ? (nonCond ? `🔴 ตรวจสอบปลดกั้น DG/GEN (${stText})` : '🔴 สั่งปลดกั้นไฟย้อน DG/GEN')
                    : (nonCond ? `🔴 ตรวจสอบปลดกั้นต้นทาง (${stText})` : '🔴 สั่งปลด (กั้นต้นทาง)'),
                pinId: sw.id,
                name: sw.name,
                interlock: getPinInterlockNote(sw),
                lat: Number(sw.lat),
                lon: Number(sw.lon),
                note: isGen
                    ? 'ปลดแยกผู้ผลิตไฟฟ้ารายเล็ก (DG/GEN) ออกจากโซนสายเสีย ป้องกันไฟย้อนเข้าจุดชำรุด'
                    : (plan.rootSourceIds?.has(sw.id)
                        ? 'ปลดต้นทางแยกช่วงสายที่ชำรุด (ห้ามสับคืนจนกว่าจะซ่อมเสร็จ)'
                        : 'ปลดแยกโซนสายเสียเพื่อให้ช่วงต้นสายจ่ายไฟได้ตามปกติ')
            });
        });

        plan.recloseSourceSwitches.forEach((src) => {
            const wasTripped = isPinTrippedOrFaulted(src);
            steps.push({
                no: stepNo++,
                action: 'CLOSE_SRC',
                badge: wasTripped ? '🟢 ตรวจสอบรีเลย์ & สับจ่ายคืนต้นสาย' : '🟢 สับจ่ายคืนต้นสาย',
                pinId: src.id,
                name: src.name,
                interlock: getPinInterlockNote(src),
                lat: Number(src.lat),
                lon: Number(src.lon),
                note: 'จ่ายไฟคืนช่วงต้นสายที่ปลอดภัย (ทำหลังปลดสวิตช์กั้นจุดเสียเรียบร้อยแล้วเท่านั้น)'
            });
        });

        const addedDownIds = new Set();
        plan.restorableIslands.forEach((isl) => {
            isl.requiredDownstreamSwitches.forEach((dsw) => {
                if (addedDownIds.has(dsw.id)) return;
                addedDownIds.add(dsw.id);
                steps.push({
                    no: stepNo++,
                    action: 'OPEN',
                    badge: '🔴 สั่งปลด (กั้นท้ายทาง)',
                    pinId: dsw.id,
                    name: dsw.name,
                    interlock: getPinInterlockNote(dsw),
                    lat: Number(dsw.lat),
                    lon: Number(dsw.lon),
                    note: `กั้นโซนสายเสียก่อนรับไฟพ่วงย้อนเข้า ${isl.zoneLabel}`
                });
            });
        });

        // ยุบรวมคำสั่งสับพ่วงกรณีหลายโซนย่อยเลือกสวิตช์พ่วง 3 ทางตัวเดียวกัน ไม่ให้สั่งสับซ้ำซ้อน
        const groupedTieSteps = new Map();
        plan.restorableIslands.forEach((isl, islIdx) => {
            const chosen = isl.tieOptions[selectedOptionByIsland[islIdx] || 0] || isl.tieOptions[0];
            if (!chosen) return;
            const tieKey = `${chosen.mode}__${chosen.tieId}`;
            if (!groupedTieSteps.has(tieKey)) {
                groupedTieSteps.set(tieKey, { chosen, islands: [] });
            }
            groupedTieSteps.get(tieKey).islands.push(isl);
        });

        groupedTieSteps.forEach(({ chosen, islands }) => {
            const sumTx = islands.reduce((s, x) => s + x.txCount, 0);
            const sumKva = islands.reduce((s, x) => s + x.ratedKva, 0);
            const sumAmp = Number(islands.reduce((s, x) => s + x.estAmp22kV, 0).toFixed(1));
            const sumKm = Number(islands.reduce((s, x) => s + x.lineKm, 0).toFixed(2));
            const baseAmp = Number(chosen.backupBaseAmp || 0);
            const capAmp = Math.max(100, Number(chosen.backupAmpacity || 340));
            const postAmp = Number((baseAmp + sumAmp).toFixed(1));
            const postPct = Number(((postAmp / capAmp) * 100).toFixed(1));
            const capTag = postPct >= 100 ? '🔴 เกินพิกัดสาย!' : (postPct > 80 ? '🟠 เฝ้าระวังโหลดตึง' : '🟢 พิกัดปลอดภัย');
            const loadNote = sumTx > 0
                ? ` • คืนไฟหม้อแปลง ${sumTx} เครื่อง (~${sumKva.toLocaleString()} kVA / +${sumAmp} A) • คาดการณ์โหลดรวมหลังสับ ~${postAmp}/${capAmp} A (${postPct}% ${capTag})`
                : ` • คืนไฟสายยาว ${sumKm} กม. • คาดการณ์โหลดวงจรรับพ่วง ~${postAmp}/${capAmp} A (${postPct}% ${capTag})`;
            steps.push({
                no: stepNo++,
                action: 'CLOSE_TIE',
                badge: `🟢 สั่งสับพ่วง (${chosen.backupFeeder})`,
                pinId: chosen.mode === 'pin' ? chosen.tieId : '',
                name: chosen.tieName,
                interlock: chosen.interlock || '',
                lat: chosen.lat,
                lon: chosen.lon,
                postTransferPct: postPct,
                postTransferAmp: postAmp,
                ampacity: capAmp,
                note: `รับไฟจาก ${chosen.backupFeeder} (${chosen.backupSourceName} ระยะ ${chosen.backupDistKm} กม.)${loadNote}`
            });
        });

        return steps;
    }

    function buildSwitchingOrderReportText() {
        if (!lastAdvisorPlan) return '';
        const p = lastAdvisorPlan;
        const steps = buildSwitchingOrderSteps(p);
        if (!steps.length && !p.lotoBlockedSwitches?.length && !p.damagedBlockedSwitches?.length) return '';

        const scopeKey = getCurrentScopeKey();
        const scopeLabel = scopeKey === '__ADMIN_ALL__' ? 'ทุกสาขา' : scopeKey;
        const lines = [
            `🔀 แผนลำดับสับ-ปลดสวิตช์พ่วงจ่ายไฟคืน (${scopeLabel})`,
            `⚡ จุดเกิดเหตุ : ${p.targetTitle}`,
            `⚠️ กฎความปลอดภัย : ต้องปลดกั้นหัว-ท้ายโซนสายเสียให้ครบก่อนสับพ่วงเสมอ`
        ];
        if (p.lotoBlockedSwitches?.length) {
            lines.push(`🔒 ห้ามสับทับป้าย LOTO : ${p.lotoBlockedSwitches.map((x) => `${x.name} (${x.reason})`).join(', ')}`);
        }
        if (p.damagedBlockedSwitches?.length) {
            lines.push(`🚫 ข้ามสวิตช์ชำรุด/ทริป (F) : ${p.damagedBlockedSwitches.map((x) => x.name).join(', ')}`);
        }
        if (p.adjacentFaultTieSwitches?.length) {
            lines.push(`⛔ ห้ามสับสวิตช์พ่วงติดจุดเสียโดยตรง : ${p.adjacentFaultTieSwitches.map((x) => `${x.name} (ชน ${x.backupFeeder})`).join(', ')}`);
        }
        lines.push(`━━━━━━━━━━━━━━━━━━`);

        steps.forEach((s) => {
            lines.push(
                `ขั้นที่ ${s.no}) ${s.badge} : ${s.name}`,
                `   ↳ ${s.note}`
            );
            if (s.interlock) lines.push(`   ⚠️ คำเตือน Interlock : ${s.interlock}`);
            lines.push(`   📍 https://www.google.com/maps?q=${s.lat},${s.lon}`);
        });
        if (p.faultZoneTxCount > 0 || p.deadEndSpurSummary.txCount > 0) {
            const unresTx = p.faultZoneTxCount + p.deadEndSpurSummary.txCount;
            const unresKva = p.faultZoneKva + p.deadEndSpurSummary.kva;
            lines.push(`━━━━━━━━━━━━━━━━━━`, `🛠️ หม้อแปลงในโซนรอซ่อม/สายปลายตัน : ${unresTx} เครื่อง (รวม ${unresKva.toLocaleString()} kVA)`);
        }
        return lines.join('\n');
    }

    function renderAdvisorResultPanel(plan) {
        const box = document.getElementById('scadaTieAdvisorResultBox');
        if (!box) return;
        if (!plan) {
            box.innerHTML = '';
            box.classList.add('hidden');
            return;
        }
        box.classList.remove('hidden');

        const steps = buildSwitchingOrderSteps(plan);
        const lotoWarnHtml = plan.lotoBlockedSwitches?.length
            ? `<div class="px-2.5 py-1.5 rounded-lg bg-red-950/90 border border-red-400/70 text-[10.5px] text-red-200 font-bold">🔒 <b>ระบบล็อกนิรภัยข้ามสวิตช์ติดป้าย LOTO อัตโนมัติ:</b> ${plan.lotoBlockedSwitches.map((x) => `${escHtml(x.name)} ("${escHtml(x.reason)}"${x.by ? ` • ${escHtml(x.by)}` : ''})`).join(', ')}</div>`
            : '';

        const damagedWarnHtml = plan.damagedBlockedSwitches?.length
            ? `<div class="px-2.5 py-1.5 rounded-lg bg-rose-950/80 border border-amber-400/60 text-[10.5px] text-amber-200 font-bold">🚫 <b>ข้ามสวิตช์พ่วงสถานะทริป/ชำรุด (F) อัตโนมัติ:</b> ${plan.damagedBlockedSwitches.map((x) => `${escHtml(x.name)} (${escHtml(x.note)})`).join(', ')}</div>`
            : '';

        const adjTieWarnHtml = plan.adjacentFaultTieSwitches?.length
            ? `<div class="px-2.5 py-1.5 rounded-lg bg-rose-950/90 border border-rose-400/70 text-[10.5px] text-rose-200 font-bold">⛔ <b>ห้ามสับสวิตช์พ่วงติดโซนชำรุดโดยตรง:</b> ${plan.adjacentFaultTieSwitches.map((x) => `${escHtml(x.name)} (ชนไฟ ${escHtml(x.backupFeeder)})`).join(', ')}</div>`
            : '';

        const altSelectorsHtml = plan.restorableIslands.map((isl, islIdx) => {
            if (isl.tieOptions.length <= 1) return '';
            const curOpt = selectedOptionByIsland[islIdx] || 0;
            const btns = isl.tieOptions.map((opt, oIdx) => {
                const active = oIdx === curOpt;
                const cls = active
                    ? 'bg-emerald-600 text-white border-emerald-300'
                    : 'bg-slate-800 text-slate-300 border-slate-600 hover:bg-slate-700';
                return `<button type="button" onclick="selectTieAdvisorAltOption(${islIdx},${oIdx})" class="px-2 py-0.5 rounded-lg border text-[10px] font-bold whitespace-nowrap ${cls}">${oIdx === 0 ? '⭐ แผน #1' : `สำรอง #${oIdx + 1}`}: ${escHtml(opt.tieName)} (${escHtml(opt.backupFeeder)} • ${opt.backupDistKm} กม.)</button>`;
            }).join('');
            return `<div class="p-1.5 rounded-lg bg-slate-950/80 border border-emerald-500/30 space-y-1"><div class="text-[10px] text-emerald-300 font-bold">🔀 เลือกทางเลือกสับพ่วงสำหรับ ${escHtml(isl.zoneLabel)} (⚠️ เลือกสับพ่วงเพียง 1 จุด ห้ามสับชนกัน):</div><div class="flex flex-wrap gap-1">${btns}</div></div>`;
        }).filter(Boolean).join('');

        const noTieNotice = plan.restorableIslands.length === 0
            ? `<div class="px-2.5 py-1.5 rounded-lg bg-amber-950/80 border border-amber-400/40 text-[10.5px] text-amber-200">ℹ️ <b>ไม่มีสวิตช์พ่วง (Tie) ที่สับได้ฝั่งท้ายน้ำของจุดนี้:</b> สามารถปลดกั้นต้นทางเพื่อจ่ายไฟคืนช่วงต้นสายหลักได้ทันที ส่วนปลายสายต้องรอซ่อมจุดชำรุด${plan.deadEndSpurSummary.txCount > 0 ? ` (กระทบหม้อแปลง ${plan.deadEndSpurSummary.txCount} เครื่อง / ${plan.deadEndSpurSummary.kva.toLocaleString()} kVA)` : ''}</div>`
            : '';

        const faultTxNotice = plan.faultZoneTxCount > 0
            ? `<div class="text-[10px] text-rose-200/90 px-1">⚡ หม้อแปลงที่ติดอยู่ในช่วงสายชำรุดโดยตรง: <b>${plan.faultZoneTxCount} เครื่อง (${plan.faultZoneKva.toLocaleString()} kVA)</b></div>`
            : '';

        const stepsHtml = steps.length > 0
            ? `<div class="space-y-1 max-h-44 overflow-y-auto pr-0.5">` + steps.map((s) => {
                const rowBorder = s.action.startsWith('CLOSE') ? 'border-emerald-400/60 bg-emerald-950/40' : 'border-rose-400/50 bg-slate-950/90';
                const badgeCol = s.action.startsWith('CLOSE') ? 'text-emerald-300' : 'text-rose-300';
                const lkSpan = s.interlock ? `<div class="text-[10px] text-amber-300 font-bold truncate">⚠️ Interlock: ${escHtml(s.interlock)}</div>` : '';
                return `<div class="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border ${rowBorder} text-[10.5px] text-white">` +
                    `<button type="button" onclick="zoomToTieAdvisorStepPin(${Number(s.lat)},${Number(s.lon)})" class="flex-1 min-w-0 text-left"><div class="truncate"><b class="${badgeCol}">ขั้นที่ ${s.no} • ${escHtml(s.badge)}:</b> <b>${escHtml(s.name)}</b> <span class="text-slate-300">(${escHtml(s.note)})</span></div>${lkSpan}</button>` +
                    `<a href="https://www.google.com/maps/dir/?api=1&destination=${Number(s.lat)},${Number(s.lon)}&travelmode=driving" target="_blank" rel="noopener" class="shrink-0 bg-blue-600 hover:bg-blue-500 text-white px-2 py-0.5 rounded text-[9.5px] font-bold whitespace-nowrap">🚗 ไปจุดนี้</a>` +
                    `</div>`;
            }).join('') + `</div>`
            : `<div class="p-2 rounded-lg bg-amber-950/80 border border-amber-400/40 text-[11px] text-amber-200">⚠️ ไม่พบสวิตช์ปลดกั้นรอบจุดที่เลือก กรุณาตรวจสอบการเชื่อมสายหรือประเภทหมุดสวิตช์ในผัง</div>`;

        const simActiveCls = preSimBackupJson ? '' : 'hidden';

        box.innerHTML =
            `<div class="flex flex-wrap items-center justify-between gap-1.5 pt-1">` +
            `<span class="text-[11px] font-extrabold text-teal-200">⚡ แผนสับ-ปลดแก้เหตุ: ${escHtml(plan.targetTitle)}</span>` +
            `<div class="flex flex-wrap items-center gap-1 ml-auto">` +
            `<button type="button" onclick="previewTieAdvisorInSim()" class="bg-purple-600 hover:bg-purple-500 text-white px-2.5 py-1 rounded-lg text-[10px] font-extrabold whitespace-nowrap shadow">🧪 จำลองสับบนผัง</button>` +
            `<button type="button" id="btnRestoreTieSim" onclick="restoreTieAdvisorSimPreview()" class="${simActiveCls} bg-amber-500 hover:bg-amber-400 text-slate-950 px-2 py-1 rounded-lg text-[10px] font-extrabold whitespace-nowrap shadow">↩️ คืนค่าผังปกติ</button>` +
            `<button type="button" onclick="copyTieAdvisorOrder(this)" class="bg-slate-700 hover:bg-slate-600 text-amber-300 border border-amber-400/50 px-2.5 py-1 rounded-lg text-[10px] font-extrabold whitespace-nowrap">📋 คัดลอก</button>` +
            `<button type="button" onclick="shareTieAdvisorOrderToLine()" class="bg-[#00B900] hover:bg-[#009900] text-white px-2.5 py-1 rounded-lg text-[10px] font-extrabold whitespace-nowrap">💬 ส่งเข้า LINE</button>` +
            `</div></div>` +
            lotoWarnHtml +
            damagedWarnHtml +
            adjTieWarnHtml +
            altSelectorsHtml +
            noTieNotice +
            stepsHtml +
            faultTxNotice;
    }

    // ========================================================================
    // 6. การโต้ตอบผู้ใช้, สลับพับแผงอัตโนมัติ (Accordion) & ปุ่มลัดเชื่อมผลฟอลต์
    // ========================================================================
    function populateTieTargetDropdowns() {
        const fdSel = document.getElementById('scadaTieFeederFilter');
        const pinSel = document.getElementById('scadaTieFaultPinSelect');
        if (!pinSel) return;

        const scopeKey = getCurrentScopeKey();
        const isGlobal = scopeKey === '__ADMIN_ALL__';
        const { pins, pinMap, adj, edgesMap, rootSourceIds } = buildNetworkTopology(preSimBackupJson);
        const baseEnergized = computeEnergizedStateMap(pins, pinMap, adj, edgesMap, rootSourceIds, new Set(), new Set(), new Set());
        const nominalTree = computeNominalFeederTree(pins, pinMap, adj, edgesMap, rootSourceIds);
        const wiredPins = pins.filter((p) => (adj.get(p.id) || []).length > 0 && getPinEquipType(p) !== 'GEN');

        const getPinFeedersSet = (p) => {
            const s = new Set();
            const own = extractPinFeederCode(p);
            if (own) s.add(own);
            const liveFd = normalizeFeederCode(baseEnergized.get(p.id)?.feeder);
            if (liveFd) s.add(liveFd);
            const nomFd = normalizeFeederCode(nominalTree.get(p.id)?.feeder);
            if (nomFd) s.add(nomFd);
            (adj.get(p.id) || []).forEach((nb) => {
                const eFd = normalizeFeederCode(edgesMap.get(nb.edgeKey)?.fd);
                if (eFd) s.add(eFd);
            });
            return s;
        };

        const pinFeederMap = new Map();
        const allFeedersSet = new Set();
        wiredPins.forEach((p) => {
            const fds = getPinFeedersSet(p);
            pinFeederMap.set(p.id, fds);
            fds.forEach((f) => { if (/^[A-Z]{2,4}\d{1,2}$/.test(f)) allFeedersSet.add(f); });
        });
        if (allFeedersSet.size === 0) {
            wiredPins.forEach((p) => (pinFeederMap.get(p.id) || []).forEach((f) => { if (f) allFeedersSet.add(f); }));
        }

        if (fdSel && document.activeElement !== fdSel) {
            const prevFd = fdSel.value || 'ALL';
            const feeders = Array.from(allFeedersSet).sort();
            const fdHtml = `<option value="ALL">ทุกวงจร (${wiredPins.length})</option>` +
                feeders.map((f) => `<option value="${escHtml(f)}">วงจร ${escHtml(f)}</option>`).join('');
            if (fdSel.__lastHtml !== fdHtml) {
                fdSel.innerHTML = fdHtml;
                fdSel.__lastHtml = fdHtml;
                if (feeders.includes(prevFd)) fdSel.value = prevFd;
            }
        }

        const activeFd = fdSel?.value || 'ALL';
        const prevPin = pinSel.value;
        const filtered = wiredPins.filter((p) => activeFd === 'ALL' || pinFeederMap.get(p.id)?.has(activeFd))
            .sort((a, b) => (isPinIsolatingSwitch(b) ? 1 : 0) - (isPinIsolatingSwitch(a) ? 1 : 0) || String(a.name || '').localeCompare(String(b.name || ''), 'th'));

        const pinHtml = `<option value="">-- เลือกสวิตช์/หมุดใกล้จุดชำรุด หรือกด 👆 แตะบนแผนที่ --</option>` +
            filtered.map((p) => {
                const t = getPinEquipType(p);
                const st = getPinSwitchState(p);
                const stTag = st === 'F' ? ' [ทริป!]' : (st === 'O' ? ' [ปลด]' : '');
                const grpPrefix = isGlobal ? `(${getPinOwnerGroup(p)}) ` : '';
                const icon = SOURCE_PIN_TYPES.has(t) ? '■' : (ISOLATING_SW_TYPES.has(t) ? '⚡' : '📍');
                return `<option value="${escHtml(p.id)}">${icon} ${escHtml(grpPrefix)}[${escHtml(t)}] ${escHtml(p.name)}${stTag}</option>`;
            }).join('');

        if (pinSel.__lastHtml !== pinHtml) {
            pinSel.innerHTML = pinHtml;
            pinSel.__lastHtml = pinHtml;
            if (prevPin && filtered.some((p) => p.id === prevPin)) pinSel.value = prevPin;
        }
    }

    function stopMapPickMode() {
        isPickingOnMap = false;
        if (mapPickCleanupFn) { mapPickCleanupFn(); mapPickCleanupFn = null; }
        document.getElementById('labeledInteractiveMap')?.classList.remove('pea-tie-pick-cursor');
        const btn = document.getElementById('btnTiePickOnMap');
        if (btn) {
            btn.textContent = '👆 แตะจุดเสียบนแผนที่';
            btn.className = 'flex-1 bg-amber-600 hover:bg-amber-500 text-white py-1.5 px-2 rounded-lg text-[11px] font-extrabold whitespace-nowrap shadow';
        }
    }

    // ดักกลืน Event click ที่เบราว์เซอร์ยิงตามหลัง pointerup ทันที ไม่ให้ไปเปิดบอลลูนแก้ไขสายหรือหมุดของ scada-engine ซ้อน
    function suppressNextMapClickOnce(mapEl) {
        if (!mapEl) return;
        let cleanupTimer = null;
        const blocker = (ev) => {
            if (cleanupTimer) clearTimeout(cleanupTimer);
            window.removeEventListener('click', blocker, true);
            if (!mapEl.contains(ev.target)) return;
            ev.stopPropagation();
            if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
            ev.preventDefault();
        };
        window.addEventListener('click', blocker, true);
        cleanupTimer = setTimeout(() => {
            window.removeEventListener('click', blocker, true);
        }, 450);
    }

    function getActiveTieFeederPreference() {
        const tieFd = document.getElementById('scadaTieFeederFilter')?.value || 'ALL';
        if (tieFd && tieFd !== 'ALL') return normalizeFeederCode(tieFd);
        const toolbarFd = document.getElementById('scadaFeederFilterSelect')?.value || 'ALL';
        if (toolbarFd && toolbarFd !== 'ALL') return normalizeFeederCode(toolbarFd);
        return '';
    }

    function hitTestMapWireForTieAdvisor(lat, lon, topo, maxDistKm = 0.35) {
        const { pins, pinMap, adj, edges, edgesMap, rootSourceIds } = topo;
        const baseEnergized = computeEnergizedStateMap(pins, pinMap, adj, edgesMap, rootSourceIds, new Set(), new Set(), new Set());
        const nominalTree = computeNominalFeederTree(pins, pinMap, adj, edgesMap, rootSourceIds);
        const wantFd = getActiveTieFeederPreference();

        // 1) ทดสอบกับเส้นสายที่เยื้องกันสายทับจริงบนหน้าจอ (renderedEdgePathsMap ของ scada-engine.js) ก่อน เพื่อให้สายคู่ขนานตรงเส้นที่แตะเป๊ะ
        const snap = typeof window.__peaScadaGetRenderedEdgesSnapshot === 'function'
            ? window.__peaScadaGetRenderedEdgesSnapshot()
            : null;
        if (snap?.showLines && Array.isArray(snap.edges) && snap.edges.length > 0) {
            let bestVis = null, bestVisScore = Infinity, bestVisPt = null;
            snap.edges.forEach((it) => {
                if (!Array.isArray(it?.pts) || it.pts.length < 2) return;
                const itFd = normalizeFeederCode(it.liveFeeder || it.fd);
                if (wantFd && itFd && itFd !== wantFd && normalizeFeederCode(it.fd) !== wantFd) return;
                const openPenalty = it.off ? 0.06 : 0;
                for (let i = 0; i < it.pts.length - 1; i++) {
                    const h = pointToSegmentDistKm(lat, lon, it.pts[i][0], it.pts[i][1], it.pts[i + 1][0], it.pts[i + 1][1]);
                    if (h.distKm <= maxDistKm) {
                        const sc = h.distKm + openPenalty;
                        if (sc < bestVisScore - 1e-9) {
                            bestVisScore = sc;
                            bestVis = it;
                            bestVisPt = [Number(h.lat.toFixed(6)), Number(h.lon.toFixed(6))];
                        }
                    }
                }
            });
            if (bestVis) {
                const resolved = resolveFaultEdgeFromTopo(
                    {
                        faultOwnerLine: { ownerId: bestVis.fromId, lineIdx: bestVis.edgeIdx },
                        faultFromId: bestVis.fromId,
                        faultToId: bestVis.toId,
                        faultFeeder: bestVis.liveFeeder || bestVis.fd || wantFd,
                        faultPoint: [lat, lon]
                    },
                    edgesMap,
                    edges,
                    baseEnergized,
                    nominalTree
                );
                if (resolved) {
                    const snapOnRaw = findClosestEdgeToCoord(lat, lon, [resolved], 2.0);
                    return {
                        edge: resolved,
                        point: snapOnRaw?.point || bestVisPt || [Number(lat.toFixed(6)), Number(lon.toFixed(6))],
                        meta: {
                            faultOwnerLine: { ownerId: bestVis.fromId, lineIdx: bestVis.edgeIdx },
                            faultFromId: bestVis.fromId,
                            faultToId: bestVis.toId,
                            faultFeeder: resolved.fd || wantFd
                        }
                    };
                }
            }
        }

        // 2) Fallback บนพิกัดสายจริง พร้อมกรองวงจรที่เลือก
        const pool = wantFd
            ? edges.filter((e) => getEdgeEffectiveFeeders(e, baseEnergized, nominalTree).has(wantFd))
            : edges;
        const rawHit = findClosestEdgeToCoord(lat, lon, pool.length > 0 ? pool : edges, maxDistKm, wantFd, baseEnergized, nominalTree);
        if (!rawHit) return null;
        return {
            edge: rawHit.edge,
            point: rawHit.point,
            meta: {
                faultFromId: rawHit.edge.uId,
                faultToId: rawHit.edge.vId,
                faultFeeder: rawHit.edge.fd || wantFd
            }
        };
    }

    function startTieAdvisorMapPickMode() {
        tryDiscoverMap();
        syncSimSandboxResetIfExited();
        const mapEl = document.getElementById('labeledInteractiveMap');
        if (!capturedMap || !mapEl) return window.showToast?.('⚠️ แผนที่ยังไม่พร้อมใช้งาน');

        if (isPickingOnMap) { stopMapPickMode(); return; }
        window.toggleScadaDrawMode?.(false);
        window.toggleScadaWireMoveMode?.(false);
        window.toggleScadaPinMoveMode?.(false);
        window.cancelPmMapInteractiveModes?.();
        capturedMap.closePopup?.();

        isPickingOnMap = true;
        mapEl.classList.add('pea-tie-pick-cursor');
        const btn = document.getElementById('btnTiePickOnMap');
        if (btn) {
            btn.textContent = '🎯 แตะบนเส้นสายไฟ... (กดซ้ำยกเลิก)';
            btn.className = 'flex-1 bg-emerald-600 text-white border border-amber-300 py-1.5 px-2 rounded-lg text-[11px] font-extrabold whitespace-nowrap shadow';
        }
        window.showToast?.('👆 แตะลงบนเส้นสายไฟ 22kV ช่วงที่ชำรุดบนแผนที่ได้เลยครับ');

        let downPt = null;
        const onDown = (ev) => { downPt = { x: ev.clientX, y: ev.clientY }; };
        const onUp = (ev) => {
            if (mapEl.classList.contains('scada-draw-cursor') ||
                mapEl.classList.contains('scada-move-wire-active') ||
                mapEl.classList.contains('scada-move-pin-active') ||
                mapEl.classList.contains('pm-pin-drop-active-map')) {
                stopMapPickMode();
                return;
            }
            if (!downPt || Math.hypot(ev.clientX - downPt.x, ev.clientY - downPt.y) > 8) return;
            if (ev.target.closest?.('.leaflet-control-container, .leaflet-popup-pane, #scadaTieSimFloatingBadge')) return;

            suppressNextMapClickOnce(mapEl);
            capturedMap.closePopup?.();

            const ll = capturedMap.mouseEventToLatLng(ev);
            if (!ll) return;
            const topo = buildNetworkTopology(preSimBackupJson);
            const hit = hitTestMapWireForTieAdvisor(ll.lat, ll.lng, topo, 0.35);
            if (!hit) {
                window.showToast?.('⚠️ แตะห่างแนวสายไฟเกินไป กรุณาแตะให้ชิดเส้นสาย 22kV');
                return;
            }
            stopMapPickMode();
            selectedFaultEdgeKey = hit.edge.edgeKey;
            selectedFaultPoint = hit.point;
            selectedFaultMeta = hit.meta || null;
            const pinSel = document.getElementById('scadaTieFaultPinSelect');
            if (pinSel) pinSel.value = '';
            selectedOptionByIsland = {};
            const res = analyzeSwitchingPlanForTarget(Object.assign({}, selectedFaultMeta || {}, {
                faultEdgeKey: hit.edge.edgeKey,
                faultPoint: hit.point
            }));
            if (res.error) return window.showToast?.('⚠️ ' + res.error);
            lastAdvisorPlan = res;
            renderAdvisorMapOverlay(res, true);
            renderAdvisorResultPanel(res);
            if (preSimBackupJson) previewTieAdvisorInSim(true);
        };

        mapEl.addEventListener('pointerdown', onDown, true);
        mapEl.addEventListener('pointerup', onUp, true);
        mapPickCleanupFn = () => {
            mapEl.removeEventListener('pointerdown', onDown, true);
            mapEl.removeEventListener('pointerup', onUp, true);
        };
    }

    function parseStreetViewCoordAttr(attrStr) {
        const m = String(attrStr || '').match(/openFaultStreetView\(\s*['"]?(-?\d+(?:\.\d+)?)['"]?\s*,\s*['"]?(-?\d+(?:\.\d+)?)['"]?\s*\)/);
        return m ? [parseFloat(m[1]), parseFloat(m[2])] : null;
    }

    async function openTieAdvisorForScadaEdge(fromId, edgeIdx, toId = '', feederCode = '', clickLat = null, clickLon = null) {
        syncSimSandboxResetIfExited();
        await toggleScadaTieAdvisorPanel(true);
        tryDiscoverMap();
        capturedMap?.closePopup?.();

        const hasClickCoord = clickLat != null && clickLon != null && !isNaN(Number(clickLat)) && !isNaN(Number(clickLon));
        const pt = hasClickCoord ? [Number(clickLat), Number(clickLon)] : null;
        selectedFaultMeta = {
            faultOwnerLine: (fromId && typeof edgeIdx === 'number') ? { ownerId: String(fromId), lineIdx: Number(edgeIdx) } : null,
            faultFromId: String(fromId || ''),
            faultToId: String(toId || ''),
            faultFeeder: String(feederCode || '')
        };
        selectedFaultPoint = pt;
        const pinSel = document.getElementById('scadaTieFaultPinSelect');
        if (pinSel) pinSel.value = '';
        selectedOptionByIsland = {};
        const res = analyzeSwitchingPlanForTarget(Object.assign({}, selectedFaultMeta, { faultPoint: pt }));
        if (res.error) return window.showToast?.('⚠️ ' + res.error);
        lastAdvisorPlan = res;
        renderAdvisorMapOverlay(res, true);
        renderAdvisorResultPanel(res);
        if (preSimBackupJson) previewTieAdvisorInSim(true);
        window.showToast?.('🔀 วางแผนปลดกั้นและสับพ่วงสำหรับช่วงสายที่เลือกเรียบร้อย!');
    }

    async function importFaultToTieAdvisor(candLat = null, candLon = null, candIdxOpt = null) {
        syncSimSandboxResetIfExited();
        const candMeta = typeof window.__peaGetFaultLocatorTarget === 'function'
            ? window.__peaGetFaultLocatorTarget(candIdxOpt, candLat, candLon)
            : null;

        let targetLat = Number(candLat), targetLon = Number(candLon);
        if ((candLat == null || isNaN(targetLat) || isNaN(targetLon)) && candMeta) {
            targetLat = Number(candMeta.lat);
            targetLon = Number(candMeta.lon);
        }
        if (isNaN(targetLat) || isNaN(targetLon)) {
            const svBtn = document.querySelector('#scadaFaultResultBox button[onclick*="openFaultStreetView"]');
            const pair = parseStreetViewCoordAttr(svBtn?.getAttribute('onclick'));
            if (pair) {
                targetLat = pair[0];
                targetLon = pair[1];
            }
        }

        await toggleScadaTieAdvisorPanel(true);
        tryDiscoverMap();
        capturedMap?.closePopup?.();

        if ((isNaN(targetLat) || isNaN(targetLon)) && !(candMeta?.fromId && candMeta?.toId)) {
            return window.showToast?.('ℹ️ ยังไม่มีจุดคาดการณ์จากตัวคำนวณฟอลต์ (กด 👆 แตะจุดเสียบนแผนที่ได้โดยตรง)');
        }

        const topo = buildNetworkTopology(preSimBackupJson);
        const baseEnergized = computeEnergizedStateMap(topo.pins, topo.pinMap, topo.adj, topo.edgesMap, topo.rootSourceIds, new Set(), new Set(), new Set());
        const nominalTree = computeNominalFeederTree(topo.pins, topo.pinMap, topo.adj, topo.edgesMap, topo.rootSourceIds);
        const faultPt = (!isNaN(targetLat) && !isNaN(targetLon)) ? [targetLat, targetLon] : null;

        const exactEdge = resolveFaultEdgeFromTopo(
            {
                faultFromId: candMeta?.fromId || '',
                faultToId: candMeta?.toId || '',
                faultFeeder: candMeta?.feederCode || '',
                faultPoint: faultPt
            },
            topo.edgesMap,
            topo.edges,
            baseEnergized,
            nominalTree
        );
        if (!exactEdge) return window.showToast?.('⚠️ ไม่พบเส้นสายไฟบริเวณจุดคาดการณ์ฟอลต์');

        const snapPt = faultPt ? (findClosestEdgeToCoord(faultPt[0], faultPt[1], [exactEdge], 5.0)?.point || faultPt) : null;
        selectedFaultEdgeKey = exactEdge.edgeKey;
        selectedFaultPoint = snapPt;
        selectedFaultMeta = {
            faultFromId: candMeta?.fromId || exactEdge.uId,
            faultToId: candMeta?.toId || exactEdge.vId,
            faultFeeder: candMeta?.feederCode || exactEdge.fd || ''
        };
        const pinSel = document.getElementById('scadaTieFaultPinSelect');
        if (pinSel) pinSel.value = '';
        selectedOptionByIsland = {};
        const res = analyzeSwitchingPlanForTarget(Object.assign({}, selectedFaultMeta, {
            faultEdgeKey: exactEdge.edgeKey,
            faultPoint: snapPt
        }));
        if (res.error) return window.showToast?.('⚠️ ' + res.error);
        lastAdvisorPlan = res;
        renderAdvisorMapOverlay(res, true);
        renderAdvisorResultPanel(res);
        if (preSimBackupJson) previewTieAdvisorInSim(true);
        window.showToast?.('🔀 สร้างแผนปลดกั้นและสับพ่วงจากจุดคาดการณ์ฟอลต์เรียบร้อย!');
    }

    function runScadaTieAdvisorAnalysis() {
        tryDiscoverMap();
        syncSimSandboxResetIfExited();
        const pinId = document.getElementById('scadaTieFaultPinSelect')?.value || '';
        const faultAtPole = document.getElementById('scadaTieFaultScopeSelect')?.value === 'AT_PIN';
        if (!pinId && !selectedFaultEdgeKey && !selectedFaultPoint && !selectedFaultMeta) {
            return window.showToast?.('⚠️ กรุณาเลือกสวิตช์/หมุดจากรายการ หรือกด "👆 แตะจุดเสียบนแผนที่" ก่อนครับ');
        }
        selectedOptionByIsland = {};
        const res = pinId
            ? analyzeSwitchingPlanForTarget({ faultPinId: pinId, faultAtSwitchPole: faultAtPole })
            : analyzeSwitchingPlanForTarget(Object.assign({}, selectedFaultMeta || {}, {
                faultEdgeKey: selectedFaultEdgeKey,
                faultPoint: selectedFaultPoint
            }));
        if (res.error) return window.showToast?.('⚠️ ' + res.error);
        lastAdvisorPlan = res;
        renderAdvisorMapOverlay(res, true);
        renderAdvisorResultPanel(res);
        if (preSimBackupJson) previewTieAdvisorInSim(true);
    }

    function selectTieAdvisorAltOption(islandIdx, optionIdx) {
        selectedOptionByIsland[islandIdx] = optionIdx;
        if (lastAdvisorPlan) {
            renderAdvisorMapOverlay(lastAdvisorPlan, true);
            renderAdvisorResultPanel(lastAdvisorPlan);
            if (preSimBackupJson) previewTieAdvisorInSim(true);
        }
    }

    function zoomToTieAdvisorStepPin(lat, lon) {
        if (capturedMap && !isNaN(lat) && !isNaN(lon)) capturedMap.setView([lat, lon], 17);
    }

    function copyTieAdvisorOrder(btnEl = null) {
        const msg = buildSwitchingOrderReportText();
        if (!msg) return window.showToast?.('⚠️ ยังไม่มีแผนลำดับสับ-ปลดสำหรับคัดลอก');
        copyTextWithBtnFeedback(msg, '📋 คัดลอกแผนสับ-ปลดสวิตช์แล้ว! (กดวางใน LINE PC ได้เลย)', btnEl);
    }

    function shareTieAdvisorOrderToLine() {
        const msg = buildSwitchingOrderReportText();
        if (!msg) return window.showToast?.('⚠️ ยังไม่มีแผนลำดับสับ-ปลดสำหรับส่ง LINE');
        copyTextWithBtnFeedback(msg, '💬 คัดลอกแผนสับ-ปลดแล้ว กำลังเปิด LINE...');
        const lineUrl = 'https://line.me/R/share?text=' + encodeURIComponent(msg);
        const win = window.open(lineUrl, '_blank');
        if (!win && !window.PeaCore?.isEmbeddedIframe) window.location.href = lineUrl;
    }

    function clearTieAdvisorOverlay(silent = false) {
        stopMapPickMode();
        syncSimSandboxResetIfExited();
        if (preSimBackupJson) restoreTieAdvisorSimPreview(true);
        updateFloatingTieSimBadge();
        tieLayerGroup?.clearLayers();
        lastAdvisorPlan = null;
        selectedFaultEdgeKey = '';
        selectedFaultPoint = null;
        selectedFaultMeta = null;
        selectedOptionByIsland = {};
        const pinSel = document.getElementById('scadaTieFaultPinSelect');
        if (pinSel) pinSel.value = '';
        renderAdvisorResultPanel(null);
        if (!silent) window.showToast?.('🧹 ล้างแผนแนะนำสับพ่วงเรียบร้อยแล้ว');
    }

    function onTieAdvisorFeederFilterChange() {
        populateTieTargetDropdowns();
    }

    function onTieAdvisorTargetSelectChange() {
        selectedFaultEdgeKey = '';
        selectedFaultPoint = null;
        selectedFaultMeta = null;
        if (document.getElementById('scadaTieFaultPinSelect')?.value) {
            runScadaTieAdvisorAnalysis();
        }
    }

    function onTieAdvisorScopeChange() {
        if (document.getElementById('scadaTieFaultPinSelect')?.value) {
            runScadaTieAdvisorAnalysis();
        }
    }

    function hookFaultPanelAccordion() {
        if (typeof window.toggleScadaFaultLocatorPanel === 'function' && !window.toggleScadaFaultLocatorPanel.__isPeaFaultLazyStub && !window.toggleScadaFaultLocatorPanel.__tieAccordionHooked) {
            const origToggleFault = window.toggleScadaFaultLocatorPanel;
            window.toggleScadaFaultLocatorPanel = Object.assign(async function (forceOpen) {
                const faultEl = document.getElementById('scadaFaultLocatorPanel');
                const willOpen = typeof forceOpen === 'boolean'
                    ? forceOpen
                    : Boolean(!faultEl || faultEl.classList.contains('hidden'));
                if (willOpen && panelOpen) await toggleScadaTieAdvisorPanel(false);
                return origToggleFault.apply(this, arguments);
            }, { __tieAccordionHooked: true });
        }
    }

    async function toggleScadaTieAdvisorPanel(forceOpen) {
        if (!document.getElementById('scadaTieAdvisorPanel')) injectTieAdvisorToolbarUI();
        syncSimSandboxResetIfExited();
        hookFaultPanelAccordion();
        panelOpen = typeof forceOpen === 'boolean' ? forceOpen : !panelOpen;
        if (!panelOpen) stopMapPickMode();
        const faultPanelEl = document.getElementById('scadaFaultLocatorPanel');
        if (panelOpen && faultPanelEl && !faultPanelEl.classList.contains('hidden') && typeof window.toggleScadaFaultLocatorPanel === 'function' && !window.toggleScadaFaultLocatorPanel.__isPeaFaultLazyStub) {
            await window.toggleScadaFaultLocatorPanel(false);
        }
        document.getElementById('scadaTieAdvisorPanel')?.classList.toggle('hidden', !panelOpen);
        const btn = document.getElementById('btnToggleTieAdvisor');
        if (btn) {
            btn.className = panelOpen
                ? 'bg-teal-600 text-white border border-amber-300 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow'
                : 'bg-teal-900/90 hover:bg-teal-800 text-teal-100 border border-teal-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow';
        }
        if (panelOpen) {
            if (window.PeaIdbStore?.isHydrating?.()) await window.PeaIdbStore.ready;
            populateTieTargetDropdowns();
        }
        updateFloatingTieSimBadge();
        setTimeout(() => capturedMap?.invalidateSize?.(), 60);
    }

    function injectTieAdvisorToolbarUI() {
        const tb = document.getElementById('scadaControlToolbar');
        if (!tb) return false;
        if (document.getElementById('scadaTieAdvisorPanel')) return true;

        const existingBtn = document.getElementById('btnToggleTieAdvisor');
        if (existingBtn) {
            existingBtn.onclick = () => toggleScadaTieAdvisorPanel();
        } else {
            const simBtn = document.getElementById('btnToggleScadaSimMode');
            if (simBtn?.parentElement) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.id = 'btnToggleTieAdvisor';
                btn.onclick = () => toggleScadaTieAdvisorPanel();
                btn.className = 'bg-teal-900/90 hover:bg-teal-800 text-teal-100 border border-teal-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow';
                btn.innerHTML = '🔀 แนะนำสับพ่วง (Tie)';
                simBtn.parentElement.insertBefore(btn, simBtn);
            }
        }

        ['btnToggleScadaDrawMode', 'btnToggleWireMoveMode', 'btnTogglePinMoveMode', 'btnDropNewPmPinOnScada'].forEach((id) => {
            const b = document.getElementById(id);
            if (b && !b.__tieCancelBound) {
                b.__tieCancelBound = true;
                b.addEventListener('click', () => { if (isPickingOnMap) stopMapPickMode(); });
            }
        });

        const pnl = document.createElement('div');
        pnl.id = 'scadaTieAdvisorPanel';
        pnl.className = 'hidden pt-2 border-t border-teal-500/40 space-y-2 text-xs';
        pnl.innerHTML =
            `<div class="p-2.5 rounded-xl bg-gradient-to-r from-teal-950/90 via-slate-900 to-slate-900 border border-teal-400/40 space-y-2">` +
            `<div class="flex flex-wrap items-center justify-between gap-1.5">` +
            `<span class="text-[11.5px] font-extrabold text-teal-300">🔀 วางแผนปลดกั้นโซนชำรุด &amp; แนะนำสวิตช์พ่วงจ่ายไฟคืน (FLISR)</span>` +
            `<button type="button" onclick="importFaultToTieAdvisor()" class="bg-indigo-600 hover:bg-indigo-500 text-white px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold shadow whitespace-nowrap">🎯 ดึงจุดเสียจากผลคำนวณฟอลต์</button>` +
            `</div>` +
            `<div class="grid grid-cols-2 sm:grid-cols-12 gap-1.5 items-center">` +
            `<select id="scadaTieFeederFilter" onchange="onTieAdvisorFeederFilterChange()" class="col-span-1 sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-800 text-teal-200 border border-slate-600 text-[11px] font-bold"><option value="ALL">ทุกวงจร</option></select>` +
            `<select id="scadaTieFaultPinSelect" onchange="onTieAdvisorTargetSelectChange()" class="col-span-1 sm:col-span-4 px-2 py-1.5 rounded-lg bg-slate-800 text-amber-300 border border-slate-600 text-[11px] font-bold"></select>` +
            `<select id="scadaTieFaultScopeSelect" onchange="onTieAdvisorScopeChange()" class="col-span-2 sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-800 text-slate-200 border border-slate-600 text-[10.5px] font-bold">` +
            `<option value="AFTER_PIN">⚡ สายช่วงหลังหมุดนี้</option>` +
            `<option value="AT_PIN">💥 ชำรุดที่ตัวหมุดนี้เอง</option></select>` +
            `<div class="col-span-2 sm:col-span-4 flex gap-1">` +
            `<button type="button" id="btnTiePickOnMap" onclick="startTieAdvisorMapPickMode()" class="flex-1 bg-amber-600 hover:bg-amber-500 text-white py-1.5 px-2 rounded-lg text-[11px] font-extrabold whitespace-nowrap shadow">👆 แตะจุดเสียบนแผนที่</button>` +
            `<button type="button" onclick="runScadaTieAdvisorAnalysis()" class="bg-teal-600 hover:bg-teal-500 text-white py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold whitespace-nowrap shadow">🔍 วิเคราะห์</button>` +
            `<button type="button" onclick="clearTieAdvisorOverlay(false)" class="bg-slate-700 hover:bg-slate-600 text-amber-300 border border-slate-500/60 py-1.5 px-2 rounded-lg text-[11px] font-extrabold whitespace-nowrap" title="ล้างแผนสับพ่วง">🧹</button>` +
            `</div></div>` +
            `<div id="scadaTieAdvisorResultBox" class="hidden space-y-1.5 pt-1 border-t border-slate-700/80"></div>` +
            `</div>`;
        tb.appendChild(pnl);
        return true;
    }

    function observeFaultLocatorResultBox() {
        const faultBox = document.getElementById('scadaFaultResultBox');
        if (!faultBox || faultBox.__tieObserverAttached) return;
        faultBox.__tieObserverAttached = true;

        const injectQuickTieBtns = () => {
            const svBtns = faultBox.querySelectorAll('button[onclick*="openFaultStreetView"]');
            svBtns.forEach((svBtn, domIdx) => {
                if (svBtn.parentElement?.querySelector('.pea-quick-tie-btn')) return;
                const pair = parseStreetViewCoordAttr(svBtn.getAttribute('onclick'));
                if (!pair) return;
                const attrCandIdx = parseInt(svBtn.getAttribute('data-fault-cand-idx') || '-1', 10);
                const candIdx = !isNaN(attrCandIdx) && attrCandIdx >= 0 ? attrCandIdx : domIdx;
                const tieBtn = document.createElement('button');
                tieBtn.type = 'button';
                tieBtn.className = 'pea-quick-tie-btn shrink-0 bg-teal-600 hover:bg-teal-500 text-white px-1.5 py-1 rounded text-[9.5px] font-extrabold whitespace-nowrap';
                tieBtn.title = 'วางแผนปลดกั้นและสับสวิตช์พ่วงสำหรับจุดนี้';
                tieBtn.textContent = '🔀 พ่วงไฟ';
                tieBtn.onclick = () => importFaultToTieAdvisor(pair[0], pair[1], candIdx);
                svBtn.parentElement?.appendChild(tieBtn);
            });
        };

        const obs = new MutationObserver(injectQuickTieBtns);
        obs.observe(faultBox, { childList: true, subtree: true });
        injectQuickTieBtns();
    }

    function hookRoleChangeCleanup() {
        if (typeof window.__onScadaRoleUpdated === 'function' && !window.__onScadaRoleUpdated.__tieAdvisorHooked) {
            const origRoleUpd = window.__onScadaRoleUpdated;
            window.__onScadaRoleUpdated = Object.assign(function () {
                const ret = origRoleUpd.apply(this, arguments);
                const curScope = getCurrentScopeKey();
                if (lastActiveScopeKey && curScope !== lastActiveScopeKey) {
                    clearTieAdvisorOverlay(true);
                    if (panelOpen) populateTieTargetDropdowns();
                }
                lastActiveScopeKey = curScope;
                return ret;
            }, { __tieAdvisorHooked: true });
        }
    }

    document.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape' && isPickingOnMap) stopMapPickMode();
    });

    window.PeaCore?.onRealtimeChange?.((keys) => {
        if (isApplyingSimPreview) return;
        syncSimSandboxResetIfExited();
        if (!Array.isArray(keys)) return;
        if (keys.includes('elec_app_current_group') || keys.includes('elec_app_current_role')) {
            const curScope = getCurrentScopeKey();
            if (lastActiveScopeKey && curScope !== lastActiveScopeKey) {
                clearTieAdvisorOverlay(true);
                if (panelOpen) populateTieTargetDropdowns();
                lastActiveScopeKey = curScope;
                return;
            }
        }
        if (keys.includes(STORAGE_KEY_LABELS) || keys.includes(STORAGE_KEY_DELETED) || keys.includes(TX_STORAGE_KEY)) {
            if (checkLiveLotoChangesAndRefresh()) return;
            if (panelOpen && !preSimBackupJson) populateTieTargetDropdowns();
            if (lastAdvisorPlan && !preSimBackupJson) {
                const pinId = document.getElementById('scadaTieFaultPinSelect')?.value || '';
                const faultAtPole = document.getElementById('scadaTieFaultScopeSelect')?.value === 'AT_PIN';
                if (pinId || selectedFaultEdgeKey || selectedFaultPoint || selectedFaultMeta) {
                    const updated = pinId
                        ? analyzeSwitchingPlanForTarget({ faultPinId: pinId, faultAtSwitchPole: faultAtPole })
                        : analyzeSwitchingPlanForTarget(Object.assign({}, selectedFaultMeta || {}, {
                            faultEdgeKey: selectedFaultEdgeKey,
                            faultPoint: selectedFaultPoint || lastAdvisorPlan.markerCoord
                        }));
                    if (!updated.error) {
                        lastAdvisorPlan = updated;
                        renderAdvisorMapOverlay(updated, false);
                        renderAdvisorResultPanel(updated);
                    }
                }
            }
        }
    });

    Object.assign(window, {
        toggleScadaTieAdvisorPanel,
        onTieAdvisorFeederFilterChange,
        onTieAdvisorTargetSelectChange,
        onTieAdvisorScopeChange,
        startTieAdvisorMapPickMode,
        openTieAdvisorForScadaEdge,
        importFaultToTieAdvisor,
        runScadaTieAdvisorAnalysis,
        selectTieAdvisorAltOption,
        previewTieAdvisorInSim,
        restoreTieAdvisorSimPreview,
        zoomToTieAdvisorStepPin,
        copyTieAdvisorOrder,
        shareTieAdvisorOrderToLine,
        clearTieAdvisorOverlay,
        __peaTieAdvisorTestHooks: {
            buildNetworkTopology,
            computeEnergizedStateMap,
            computeNominalFeederTree,
            analyzeSwitchingPlanForTarget,
            buildSwitchingOrderSteps,
            resolveFaultEdgeFromTopo,
            hitTestMapWireForTieAdvisor,
            getLastPlan: () => lastAdvisorPlan
        }
    });

    function initTieAdvisorModule() {
        if (!document.getElementById('techMainApp')) return;
        lastActiveScopeKey = getCurrentScopeKey();
        lastKnownLiveLotoSig = buildLiveLotoSignature();
        injectTieAdvisorStyles();
        hookLeafletMap();
        hookFaultPanelAccordion();
        hookRoleChangeCleanup();
        if (!injectTieAdvisorToolbarUI()) {
            const obs = new MutationObserver(() => {
                hookLeafletMap();
                hookFaultPanelAccordion();
                hookRoleChangeCleanup();
                if (injectTieAdvisorToolbarUI()) obs.disconnect();
            });
            obs.observe(document.getElementById('techMainApp'), { childList: true, subtree: true });
        }
        setInterval(() => {
            hookLeafletMap();
            hookFaultPanelAccordion();
            hookRoleChangeCleanup();
            syncSimSandboxResetIfExited();
            observeFaultLocatorResultBox();
            checkLiveLotoChangesAndRefresh();
            const curScope = getCurrentScopeKey();
            let isLogged = false;
            try { isLogged = localStorage.getItem('elec_app_logged_in') === 'true'; } catch (e) {}
            if (!isLogged || (lastActiveScopeKey && curScope !== lastActiveScopeKey)) {
                clearTieAdvisorOverlay(true);
                if (!isLogged && panelOpen) toggleScadaTieAdvisorPanel(false);
                if (isLogged && panelOpen) populateTieTargetDropdowns();
            }
            lastActiveScopeKey = curScope;
        }, 2000);
    }

    if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', initTieAdvisorModule);
    else initTieAdvisorModule();
})();
// ==================== จบไฟล์ scada-tie-advisor.js (v1.4.1) ====================
