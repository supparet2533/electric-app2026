// ============================================================================
// 🎙️⚡ PEA SMART GRID — LAZY LOADER FOR GEMINI LIVE VOICE ASSISTANT (pea-live-voice-loader.js)
// แสดงปุ่มลอยผู้ช่วยเสียงทันทีโดยไม่ต้องโหลดและแปลโค้ด pea-live-voice.js (~662 KB) ตอนเปิดแอป
// พร้อมระบบหลบปุ่มบันทึกของหน้าต่าง Modal อัตโนมัติ, ป้องกันกดย้ำซ้อนขณะโหลด 4G และส่งมอบตำแหน่งไร้รอยต่อ
// ============================================================================
(function () {
    'use strict';

    function shouldSuppressNestedVoiceDock() {
        const pathLower = String(window.location?.pathname || '').toLowerCase();
        if (/(?:outage-map|meter-form|tx-load-form)\.html$/i.test(pathLower)) return true;
        if (window.self === window.top) return false;
        try {
            const fe = window.frameElement;
            if (fe) {
                const fid = String(fe.id || '').trim().toLowerCase();
                if (
                    fid === 'leftbrowseriframe' ||
                    fid === 'peavoicesubtooliframe' ||
                    fid === 'pealivepublicradariframe' ||
                    fe.hasAttribute('data-pea-subframe')
                ) {
                    return true;
                }
            }
        } catch (e) {
            return false;
        }
        try {
            const pDoc = window.parent && window.parent !== window.self ? window.parent.document : null;
            if (pDoc && (pDoc.getElementById('mainAppContent') || pDoc.getElementById('peaLiveVoiceDock') || pDoc.getElementById('leftBrowserIframe'))) {
                return true;
            }
        } catch (e) {
            return false;
        }
        return false;
    }

    if (shouldSuppressNestedVoiceDock()) return;

    const FULL_VOICE_SCRIPT_URL = 'pea-live-voice.js?v=290';
    const VOICE_DOCK_POS_STORAGE_KEY = 'elec_pea_voice_dock_pos_v1';
    let fullModuleLoadPromise = null;
    let isFullModuleLoaded = false;
    let teardownStubRuntime = null;
    const inFlightActionPromises = new Map();

    const STUB_MODAL_CLEARANCE_SELECTORS = [
        '#peaGpsMapPickerModal', '#peaUniversalGpsPickerModal', '#peaBarcodeScannerModal.pea-scan-open',
        '#peaPinMainlineFuseModal', '#peaSystemManageDrawer', '#pmFormMiniMapWrap.fixed', '#peaGlobalOmniboxModal', '#techTxLoadDrawerModal',
        '#pmPlanFormModal', '#inspectModal', '#pmAlertPopupModal', '#pmLineSummaryModal',
        '#pmPublicAnnounceModal', '#pmLiveRadarStatusModal', '#pmLineShareReadyModal',
        '#pmAiKeyConfigModal', '#pmPhotoLightboxModal', '#equipPinModal', '#scadaNodeConfigModal',
        '#scadaLotoPromptModal', '#scadaSimPlanModal', '#scadaColorPaletteModal', '#stationModal',
        '#issueModal', '#tambonModal', '#apiKeyModal', '#meterLinkModal', '#backupModal',
        '#caModal', '#stripWordsModal', '#scadaCadImportModal', '#userManageModal',
        '#onlineUsersModal', '#peaGroupCallModal', '#peaGridSafetyModal', '#peaCriticalImpactAlertModal',
        '#peaKytModal', '#peaDutyRosterModal', '#peaGasStudioModal', '#peaGasConfirmModal',
        '#peaScadaEngAuditModal', '#peaLinePatrolModal', '#peaShiftHandoverModal',
        '#customAlertModal', '#customConfirmModal', '#customPromptModal'
    ];

    window.__peaVoiceLazyState = {
        loaded: false,
        loading: false,
        scriptUrl: FULL_VOICE_SCRIPT_URL
    };

    function rawGet(key) {
        try {
            if (window.PeaCore && typeof window.PeaCore.rawStorageGet === 'function') {
                return window.PeaCore.rawStorageGet(key);
            }
            return localStorage.getItem(key);
        } catch (e) {
            return null;
        }
    }

    function rawSet(key, val) {
        try {
            if (window.PeaCore && typeof window.PeaCore.rawStorageSet === 'function') {
                window.PeaCore.rawStorageSet(key, val);
                return;
            }
            localStorage.setItem(key, val);
        } catch (e) {}
    }

    function loadSavedVoiceDockPos() {
        try {
            const raw = rawGet(VOICE_DOCK_POS_STORAGE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            const rightPx = Number(parsed?.rightPx);
            const bottomPx = Number(parsed?.bottomPx);
            if (!Number.isFinite(rightPx) || !Number.isFinite(bottomPx)) return null;
            return {
                rightPx: Math.max(8, Math.round(rightPx)),
                bottomPx: Math.max(12, Math.round(bottomPx))
            };
        } catch (e) {
            return null;
        }
    }

    function saveVoiceDockPos(pos) {
        if (!pos || !Number.isFinite(pos.rightPx) || !Number.isFinite(pos.bottomPx)) return;
        rawSet(VOICE_DOCK_POS_STORAGE_KEY, JSON.stringify({
            rightPx: Math.max(8, Math.round(pos.rightPx)),
            bottomPx: Math.max(12, Math.round(pos.bottomPx)),
            updatedAt: Date.now()
        }));
    }

    function isLoginOverlayBlocking() {
        const mainLogin = document.getElementById('loginScreen');
        if (mainLogin && !mainLogin.classList.contains('hidden')) return true;
        const techLogin = document.getElementById('techLoginScreen');
        if (techLogin && !techLogin.classList.contains('hidden')) return true;
        return false;
    }

    function isBootSplashBlocking() {
        const splash = document.getElementById('peaBootSplash');
        return Boolean(splash && !splash.classList.contains('splash-hide') && !splash.classList.contains('hidden'));
    }

    function isLoggedIn() {
        return rawGet('elec_app_logged_in') === 'true' && !isLoginOverlayBlocking();
    }

    function isTechPage() {
        const pathLower = String(window.location?.pathname || '').toLowerCase();
        return /page2(?:\.html)?$/i.test(pathLower) || Boolean(document.getElementById('techMainApp'));
    }

    function canAccessCurrentPage() {
        const role = String(rawGet('elec_app_current_role') || '').split('::')[0].trim().toLowerCase();
        return !(!isTechPage() && role === 'tech');
    }

    function isBlockingSystemModalOpen() {
        return isElementVisible(document.getElementById('peaGasStudioModal')) ||
            isElementVisible(document.getElementById('peaGasConfirmModal'));
    }

    function shouldHideStubDock() {
        return !isLoggedIn() || !canAccessCurrentPage() || isBootSplashBlocking() || isBlockingSystemModalOpen();
    }

    function notifyToast(msg) {
        if (typeof window.showToast === 'function') {
            window.showToast(msg);
        }
    }

    function isElementVisible(el) {
        if (!el || el.classList.contains('hidden')) return false;
        const st = window.getComputedStyle ? window.getComputedStyle(el) : null;
        if (st && (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0)) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
    }

    function disposeStubRuntimeCleanly() {
        if (typeof teardownStubRuntime === 'function') {
            const fn = teardownStubRuntime;
            teardownStubRuntime = null;
            try { fn(); } catch (e) {}
        }
    }

    function ensureFullVoiceModuleLoaded() {
        if (isFullModuleLoaded || window.__peaVoiceInternals) {
            isFullModuleLoaded = true;
            window.__peaVoiceLazyState.loaded = true;
            window.__peaVoiceLazyState.loading = false;
            disposeStubRuntimeCleanly();
            return Promise.resolve(true);
        }
        if (fullModuleLoadPromise) return fullModuleLoadPromise;

        window.__peaVoiceLazyState.loading = true;
        const miniTxt = document.getElementById('peaVoiceMiniStatusText');
        const prevTxt = miniTxt ? miniTxt.textContent : '';
        if (miniTxt) miniTxt.textContent = '⏳ กำลังเปิดผู้ช่วย AI...';

        // หยุดตัวสังเกตการณ์ของปุ่มชั่วคราวก่อนที่ pea-live-voice.js จะถอด stub ออกและสร้างตัวเต็มแทน
        disposeStubRuntimeCleanly();

        fullModuleLoadPromise = new Promise((resolve) => {
            const script = document.createElement('script');
            script.src = FULL_VOICE_SCRIPT_URL;
            script.async = true;
            script.onload = () => {
                isFullModuleLoaded = true;
                window.__peaVoiceLazyState.loaded = true;
                window.__peaVoiceLazyState.loading = false;
                resolve(true);
            };
            script.onerror = () => {
                fullModuleLoadPromise = null;
                window.__peaVoiceLazyState.loading = false;
                if (miniTxt && document.body.contains(miniTxt)) {
                    miniTxt.textContent = prevTxt || (isTechPage() ? '🎙️ ผู้ช่วย AI หน้าช่าง' : '🎙️ ผู้ช่วย AI พรีเซนต์');
                }
                notifyToast('⚠️ โหลดโมดูลผู้ช่วยเสียงไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
                resolve(false);
            };
            (document.head || document.documentElement).appendChild(script);
        });

        return fullModuleLoadPromise;
    }

    function createLazyVoiceAction(methodName, requireAuth = true, dedupeWhileLoading = false) {
        const stubFn = function (...args) {
            if (requireAuth) {
                if (!isLoggedIn()) {
                    notifyToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานผู้ช่วยเสียงสดค่ะ');
                    return Promise.resolve(false);
                }
                if (!canAccessCurrentPage()) {
                    notifyToast('🔒 บัญชีช่างภาคสนามใช้งานผู้ช่วยเสียงได้เฉพาะหน้าปฏิบัติงานช่างค่ะ');
                    return Promise.resolve(false);
                }
            }
            if (!isFullModuleLoaded && dedupeWhileLoading && inFlightActionPromises.has(methodName)) {
                return inFlightActionPromises.get(methodName);
            }
            const p = ensureFullVoiceModuleLoaded().then((ok) => {
                if (!ok) return false;
                const realFn = window[methodName];
                if (typeof realFn === 'function' && realFn !== stubFn) {
                    return realFn.apply(window, args);
                }
                return false;
            }).finally(() => {
                inFlightActionPromises.delete(methodName);
            });
            if (!isFullModuleLoaded && dedupeWhileLoading) {
                inFlightActionPromises.set(methodName, p);
            }
            return p;
        };
        stubFn.__isPeaVoiceLazyStub = true;
        return stubFn;
    }

    function bindStubLifecycleAndClearance(dock) {
        if (!dock || dock._peaStubDragBound) return;
        dock._peaStubDragBound = true;

        let dragState = null;
        let suppressNextClick = false;
        let manualPos = loadSavedVoiceDockPos();
        let clearanceTimer = null;
        if (manualPos) {
            dock.setAttribute('data-pea-manual-pos', '1');
        }

        function syncStubModalClearance() {
            if (!dock.isConnected || isFullModuleLoaded) return;
            const hideNow = shouldHideStubDock();
            if (dock.classList.contains('hidden') !== hideNow) {
                dock.classList.toggle('hidden', hideNow);
            }
            if (hideNow) return;
            const vw = window.innerWidth || document.documentElement.clientWidth || 0;
            const vh = window.innerHeight || document.documentElement.clientHeight || 0;
            if (!(vw > 0 && vh > 0)) return;

            const obstacleRects = [];
            const activeIds = [];
            for (let i = 0; i < STUB_MODAL_CLEARANCE_SELECTORS.length; i++) {
                const sel = STUB_MODAL_CLEARANCE_SELECTORS[i];
                const modalEl = document.querySelector(sel);
                if (!isElementVisible(modalEl)) continue;
                activeIds.push(sel);
                const dialogEl = modalEl.firstElementChild || modalEl;
                const dRect = dialogEl.getBoundingClientRect();
                if (dRect.width <= 0 || dRect.height <= 0) continue;
                const lastChild = dialogEl.lastElementChild;
                if (lastChild && lastChild !== dialogEl.firstElementChild) {
                    const fRect = lastChild.getBoundingClientRect();
                    if (fRect.width > 0 && fRect.height > 0 && fRect.height <= 130 && fRect.bottom >= dRect.bottom - 30) {
                        obstacleRects.push(fRect);
                        continue;
                    }
                }
                obstacleRects.push({
                    left: dRect.left,
                    top: Math.max(dRect.top, dRect.bottom - 72),
                    right: dRect.right,
                    bottom: dRect.bottom
                });
            }

            const extraSelectors = [
                '#pmCalendarModal:not(.hidden) #pmCalendarMapPanel:not(.hidden) #btnCalMapDropPin',
                '.pm-pin-drop-banner',
                '#mobileScadaReturnBar:not(.hidden)',
                '#scadaDrawActivePanel:not(.hidden)',
                '#scadaMoveWirePanel:not(.hidden)',
                '#scadaMovePinPanel:not(.hidden)',
                '#scadaFaultLocatorPanel:not(.hidden)',
                '#scadaTieAdvisorPanel:not(.hidden)',
                '#peaWeatherRadarHudBar:not(.hidden)',
                '#peaPatrolMapPickBanner'
            ];
            for (let j = 0; j < extraSelectors.length; j++) {
                const el = document.querySelector(extraSelectors[j]);
                if (!isElementVisible(el)) continue;
                activeIds.push(extraSelectors[j]);
                obstacleRects.push(el.getBoundingClientRect());
            }

            const fabEl = document.getElementById('peaVoiceFloatingBar') || dock;
            const fabRect = fabEl.getBoundingClientRect();
            const dockW = Math.max(175, Math.round(fabRect.width || 215));
            const dockH = Math.max(38, Math.round(fabRect.height || 42));

            if (manualPos) {
                const cRight = Math.max(8, Math.min(Math.max(8, vw - dockW - 8), manualPos.rightPx));
                const cBottom = Math.max(12, Math.min(Math.max(12, vh - dockH - 12), manualPos.bottomPx));
                dock.style.right = `${cRight}px`;
                dock.style.bottom = `${cBottom}px`;
                return;
            }

            dock.style.right = '12px';
            if (!obstacleRects.length) {
                dock.style.bottom = '12px';
                return;
            }

            const clearance = 10;
            let candidateBottom = 12;
            const dockLeft = vw - 12 - dockW;
            const dockRight = vw - 12;
            for (let pass = 0; pass < 4; pass++) {
                const dockBottomY = vh - candidateBottom;
                const dockTopY = dockBottomY - dockH;
                let highestTop = null;
                for (let k = 0; k < obstacleRects.length; k++) {
                    const r = obstacleRects[k];
                    if (!r || r.right <= r.left || r.bottom <= r.top) continue;
                    if (dockLeft < r.right + clearance && dockRight > r.left - clearance &&
                        dockTopY < r.bottom + clearance && dockBottomY > r.top - clearance) {
                        if (highestTop === null || r.top < highestTop) highestTop = r.top;
                    }
                }
                if (highestTop === null) break;
                const nextB = Math.ceil(vh - highestTop + clearance);
                if (nextB <= candidateBottom) break;
                candidateBottom = nextB;
            }
            dock.style.bottom = `${Math.min(Math.max(12, vh - dockH - 12), Math.max(12, candidateBottom))}px`;
        }

        function scheduleClearance() {
            if (clearanceTimer || isFullModuleLoaded) return;
            clearanceTimer = setTimeout(() => {
                clearanceTimer = null;
                syncStubModalClearance();
            }, 60);
        }

        const onClickCapture = (ev) => {
            if (suppressNextClick) {
                suppressNextClick = false;
                ev.preventDefault();
                ev.stopPropagation();
            }
        };

        const onPointerDown = (ev) => {
            if (ev.button !== undefined && ev.button !== 0) return;
            const rect = dock.getBoundingClientRect();
            const vw = window.innerWidth || document.documentElement.clientWidth || 0;
            const vh = window.innerHeight || document.documentElement.clientHeight || 0;
            dragState = {
                pointerId: ev.pointerId,
                startX: ev.clientX,
                startY: ev.clientY,
                startRight: Math.max(8, vw - rect.right),
                startBottom: Math.max(12, vh - rect.bottom),
                width: rect.width || 215,
                height: rect.height || 42,
                moved: false
            };
        };

        const onPointerMove = (ev) => {
            if (!dragState || ev.pointerId !== dragState.pointerId) return;
            const dx = ev.clientX - dragState.startX;
            const dy = ev.clientY - dragState.startY;
            if (!dragState.moved && Math.hypot(dx, dy) < 6) return;
            const firstMove = !dragState.moved;
            if (firstMove) {
                dragState.moved = true;
                try { dock.setPointerCapture?.(dragState.pointerId); } catch (e) {}
            }
            const vw = window.innerWidth || document.documentElement.clientWidth || 0;
            const vh = window.innerHeight || document.documentElement.clientHeight || 0;
            const nextRight = Math.max(8, Math.min(Math.max(8, vw - dragState.width - 8), Math.round(dragState.startRight - dx)));
            const nextBottom = Math.max(12, Math.min(Math.max(12, vh - dragState.height - 12), Math.round(dragState.startBottom - dy)));
            manualPos = {
                rightPx: nextRight,
                bottomPx: nextBottom
            };
            dock.setAttribute('data-pea-manual-pos', '1');
            dock.style.transition = 'none';
            dock.style.right = `${nextRight}px`;
            dock.style.bottom = `${nextBottom}px`;
            if (firstMove) saveVoiceDockPos(manualPos);
        };

        const clearDrag = (ev) => {
            if (!dragState || (ev && ev.pointerId !== undefined && ev.pointerId !== dragState.pointerId)) return;
            const ptrId = dragState.pointerId;
            const didMove = dragState.moved;
            dragState = null;
            try {
                if (dock.hasPointerCapture?.(ptrId)) dock.releasePointerCapture(ptrId);
            } catch (e) {}
            if (didMove) {
                if (manualPos) saveVoiceDockPos(manualPos);
                suppressNextClick = true;
                setTimeout(() => { suppressNextClick = false; }, 240);
            }
            dock.style.transition = '';
        };

        const onStorageSync = (ev) => {
            if (!ev || !ev.key || ev.key === VOICE_DOCK_POS_STORAGE_KEY) {
                const latest = loadSavedVoiceDockPos();
                if (latest) {
                    manualPos = latest;
                    dock.setAttribute('data-pea-manual-pos', '1');
                }
            }
            scheduleClearance();
        };

        dock.addEventListener('click', onClickCapture, true);
        dock.addEventListener('pointerdown', onPointerDown, { passive: true });
        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerup', clearDrag, { passive: true });
        window.addEventListener('pointercancel', clearDrag, { passive: true });
        window.addEventListener('resize', scheduleClearance, { passive: true });
        window.addEventListener('storage', onStorageSync, { passive: true });

        if (window.PeaCore && typeof window.PeaCore.onRealtimeChange === 'function') {
            window.PeaCore.onRealtimeChange((keys) => {
                if (isFullModuleLoaded || !Array.isArray(keys)) return;
                if (keys.some(k => k === 'elec_app_logged_in' || k === 'elec_app_current_role' || k === 'elec_app_current_group')) {
                    scheduleClearance();
                }
            });
        }

        let domObserver = null;
        if (typeof MutationObserver !== 'undefined' && document.body) {
            domObserver = new MutationObserver(scheduleClearance);
            domObserver.observe(document.body, {
                attributes: true,
                attributeFilter: ['class', 'style'],
                childList: true,
                subtree: true
            });
        }

        syncStubModalClearance();

        teardownStubRuntime = () => {
            if (clearanceTimer) {
                clearTimeout(clearanceTimer);
                clearanceTimer = null;
            }
            if (domObserver) {
                try { domObserver.disconnect(); } catch (e) {}
                domObserver = null;
            }
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', clearDrag);
            window.removeEventListener('pointercancel', clearDrag);
            window.removeEventListener('resize', scheduleClearance);
            window.removeEventListener('storage', onStorageSync);
        };
    }

    function injectLightweightVoiceStubDock() {
        if (isFullModuleLoaded || document.getElementById('peaLiveVoiceDock')) return;

        if (!document.getElementById('peaLiveVoiceGuardStyle')) {
            const st = document.createElement('style');
            st.id = 'peaLiveVoiceGuardStyle';
            st.textContent = `
                body:has(#loginScreen:not(.hidden)) #peaLiveVoiceDock,
                body:has(#techLoginScreen:not(.hidden)) #peaLiveVoiceDock,
                body:has(#peaBootSplash:not(.splash-hide)) #peaLiveVoiceDock,
                body:has(#peaGasStudioModal:not(.hidden), #peaGasConfirmModal:not(.hidden), #peaDutyRosterModal:not(.hidden), #inspectModal:not(.hidden), #techMaterialSummaryModal:not(.hidden), #techMaterialCatalogModal:not(.hidden), #pmPlanFormModal:not(.hidden), #peaUniversalGpsPickerModal:not(.hidden), #peaPinMainlineFuseModal:not(.hidden), #peaSystemManageDrawer:not(.hidden), #pmFormMiniMapWrap.fixed) #peaLiveVoiceDock:not([data-pea-voice-session-active="1"]) {
                    display: none !important;
                }
            `;
            document.head.appendChild(st);
        }

        const techMode = isTechPage();
        const initSavedPos = loadSavedVoiceDockPos();
        const dock = document.createElement('div');
        dock.id = 'peaLiveVoiceDock';
        dock.setAttribute('data-pea-voice-stub', '1');
        dock.className = `${shouldHideStubDock() ? 'hidden ' : ''}fixed bottom-3 right-3 z-[1490] max-w-[calc(100vw-1.25rem)] select-none transition-[bottom,right] duration-150 ease-out touch-none`;
        if (initSavedPos) {
            const vw = window.innerWidth || document.documentElement.clientWidth || 0;
            const vh = window.innerHeight || document.documentElement.clientHeight || 0;
            const cRight = vw > 0 ? Math.max(8, Math.min(Math.max(8, vw - 215 - 8), initSavedPos.rightPx)) : initSavedPos.rightPx;
            const cBottom = vh > 0 ? Math.max(12, Math.min(Math.max(12, vh - 42 - 12), initSavedPos.bottomPx)) : initSavedPos.bottomPx;
            dock.style.right = `${cRight}px`;
            dock.style.bottom = `${cBottom}px`;
            dock.setAttribute('data-pea-manual-pos', '1');
        }
        dock.innerHTML = `
            <div id="peaVoiceFloatingBar" class="cursor-grab flex items-center gap-1.5 bg-gradient-to-r from-fuchsia-700 via-rose-600 to-indigo-800 text-white px-3 py-2 rounded-full shadow-2xl border-2 border-white/40 backdrop-blur-md">
                <button type="button" onclick="togglePeaLiveVoiceDock()" class="flex items-center gap-2 text-left min-w-0">
                    <span id="peaVoiceLiveDot" class="w-2.5 h-2.5 rounded-full bg-rose-200 shrink-0"></span>
                    <span id="peaVoiceMiniStatusText" class="text-xs font-extrabold truncate max-w-[155px]">${techMode ? '🎙️ ผู้ช่วย AI หน้าช่าง' : '🎙️ ผู้ช่วย AI พรีเซนต์'}</span>
                    <span class="flex items-end gap-0.5 h-4 px-0.5">
                        <span class="pea-voice-wave-bar w-1 bg-amber-300 rounded-full transition-all" style="height:5px"></span>
                        <span class="pea-voice-wave-bar w-1 bg-pink-200 rounded-full transition-all" style="height:8px"></span>
                        <span class="pea-voice-wave-bar w-1 bg-amber-300 rounded-full transition-all" style="height:5px"></span>
                    </span>
                </button>
                <button id="peaVoiceMiniScreenShareBtn" type="button" onclick="togglePeaLiveScreenShare()" aria-label="แชร์หน้าจอสดให้ AI" aria-pressed="false" title="แชร์จอสดให้ AI มองเห็นหน้าจอ" class="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 text-white text-xs font-extrabold flex items-center justify-center">🖥️</button>
            </div>
        `;
        document.body.appendChild(dock);
        bindStubLifecycleAndClearance(dock);
    }

    window.ensurePeaLiveVoiceLoaded = ensureFullVoiceModuleLoaded;
    window.togglePeaLiveVoiceDock = createLazyVoiceAction('togglePeaLiveVoiceDock', true, true);
    window.togglePeaLiveScreenShare = createLazyVoiceAction('togglePeaLiveScreenShare', true, true);
    window.startPeaLiveVoiceSession = createLazyVoiceAction('startPeaLiveVoiceSession', true, true);
    window.startPeaAutoFullPresentation = createLazyVoiceAction('startPeaAutoFullPresentation', true, true);
    window.presentCurrentDetectedScreen = createLazyVoiceAction('presentCurrentDetectedScreen', true, true);
    window.sendPeaVoiceQuickTopic = createLazyVoiceAction('sendPeaVoiceQuickTopic', true, false);

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', injectLightweightVoiceStubDock);
    } else {
        injectLightweightVoiceStubDock();
    }
})();
