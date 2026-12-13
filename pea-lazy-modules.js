// ============================================================================
// ⚡🚀 PEA SMART GRID — SMART LAZY LOADER FOR HEAVY SECONDARY MODULES (pea-lazy-modules.js)
// ลดขนาดดาวน์โหลดและการแปลโค้ดช่วงเปิดแอปครั้งแรก ~844 KB (pm-calendar.js ~662 KB + pea-group-call.js ~182 KB)
// • หน้าล็อกอิน (#loginScreen / #techLoginScreen): ไม่โหลดทั้ง 2 โมดูล (0 KB overhead)
// • หน้าใช้งานจริงหลังล็อกอิน: วาดปุ่มเมนูทันที (Zero Layout Shift) + โหลดทันทีเมื่อกดปุ่ม
//   และทยอย Hydrate แบบไม่บล็อกเฟรมหลัก (Idle Sequential Hydration) เพื่อให้หมุดแผน PM,
//   นาฬิกาเตือนแผนงาน และสายเรียกเข้าโทรกลุ่มทำงานเบื้องหลังครบ 100%
// ============================================================================
(function () {
    'use strict';

    const pathLower = String(window.location?.pathname || '').toLowerCase();
    if (/(?:outage-map|meter-form|tx-load-form)\.html$/i.test(pathLower)) return;

    const PM_CALENDAR_SCRIPT_URL = 'pm-calendar.js?v=271';
    const GROUP_CALL_SCRIPT_URL = 'pea-group-call.js?v=271';
    const APPS_SCRIPT_STUDIO_URL = 'apps-script-sync.js?v=271';
    const PENDING_OPEN_PM_SESSION_KEY = 'elec_pm_pending_open_after_login_v1';
    const AUTO_ONLINE_GC_SESSION_KEY = 'elec_pea_gc_auto_online_v1';

    let pmLoadPromise = null;
    let isPmLoaded = false;
    let gcLoadPromise = null;
    let isGcLoaded = false;
    let gasLoadPromise = null;
    let isGasStudioLoaded = false;
    let idleHydrationScheduled = false;
    let idleHydrationTimer = null;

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

    function safeSessionGet(key) {
        try {
            return sessionStorage.getItem(key);
        } catch (e) {
            return null;
        }
    }

    function isLoginOverlayBlocking() {
        const mainLogin = document.getElementById('loginScreen');
        if (mainLogin && !mainLogin.classList.contains('hidden')) return true;
        const techLogin = document.getElementById('techLoginScreen');
        if (techLogin && !techLogin.classList.contains('hidden')) return true;
        return false;
    }

    function isLoggedIn() {
        return rawGet('elec_app_logged_in') === 'true' && !isLoginOverlayBlocking();
    }

    function isViewerRole() {
        const role = String(rawGet('elec_app_current_role') || '').split('::')[0].trim().toLowerCase();
        return role === 'viewer';
    }

    function isAdminRole() {
        const role = String(rawGet('elec_app_current_role') || '').split('::')[0].trim().toLowerCase();
        return role === 'admin';
    }

    function isCurrentAdminUser() {
        return isLoggedIn() && isAdminRole();
    }

    function isNestedAppSubframe() {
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
            if (pDoc && (pDoc.getElementById('mainAppContent') || pDoc.getElementById('leftBrowserIframe'))) {
                return true;
            }
        } catch (e) {
            return false;
        }
        return false;
    }

    function notifyToast(msg) {
        if (typeof window.showToast === 'function') {
            window.showToast(msg);
        }
    }

    function runWhenIdle(fn, timeoutMs) {
        if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(() => fn(), { timeout: timeoutMs || 2200 });
        } else {
            setTimeout(fn, 120);
        }
    }

    function ensurePmCalendarLoaded(showLoadingHint = false) {
        if (isPmLoaded) return Promise.resolve(true);
        if (pmLoadPromise) return pmLoadPromise;

        window.__peaLazyModulesState.pmLoading = true;
        if (showLoadingHint) {
            notifyToast('⏳ กำลังเปิดระบบปฏิทินแผนงาน PM...');
        }

        pmLoadPromise = new Promise((resolve) => {
            const script = document.createElement('script');
            script.src = PM_CALENDAR_SCRIPT_URL;
            script.async = true;
            script.onload = () => {
                isPmLoaded = true;
                window.__peaLazyModulesState.pmLoaded = true;
                window.__peaLazyModulesState.pmLoading = false;
                // คืนค่าปุ่มเปิดแจ้งเตือน Web Push หลัง pm-calendar.js สร้าง DOM เสร็จ
                if (typeof window.updatePmPushButtonUI === 'function') {
                    try { window.updatePmPushButtonUI(); } catch (e) {}
                }
                resolve(true);
            };
            script.onerror = () => {
                pmLoadPromise = null;
                window.__peaLazyModulesState.pmLoading = false;
                if (showLoadingHint) {
                    notifyToast('⚠️ โหลดระบบปฏิทินแผนงาน PM ไม่สำเร็จ กรุณาตรวจสอบสัญญาณอินเทอร์เน็ต');
                }
                resolve(false);
            };
            (document.head || document.documentElement).appendChild(script);
        });

        return pmLoadPromise;
    }

    function ensurePeaGroupCallLoaded(showLoadingHint = false) {
        if (isGcLoaded || window.__peaGroupCallState) {
            isGcLoaded = true;
            window.__peaLazyModulesState.groupCallLoaded = true;
            window.__peaLazyModulesState.groupCallLoading = false;
            return Promise.resolve(true);
        }
        if (gcLoadPromise) return gcLoadPromise;

        window.__peaLazyModulesState.groupCallLoading = true;
        if (showLoadingHint) {
            notifyToast('⏳ กำลังเปิดระบบโทรกลุ่มออนไลน์...');
        }

        gcLoadPromise = new Promise((resolve) => {
            const script = document.createElement('script');
            script.src = GROUP_CALL_SCRIPT_URL;
            script.async = true;
            script.onload = () => {
                isGcLoaded = true;
                window.__peaLazyModulesState.groupCallLoaded = true;
                window.__peaLazyModulesState.groupCallLoading = false;
                resolve(true);
            };
            script.onerror = () => {
                gcLoadPromise = null;
                window.__peaLazyModulesState.groupCallLoading = false;
                if (showLoadingHint) {
                    notifyToast('⚠️ โหลดระบบโทรกลุ่มไม่สำเร็จ กรุณาตรวจสอบสัญญาณอินเทอร์เน็ต');
                }
                resolve(false);
            };
            (document.head || document.documentElement).appendChild(script);
        });

        return gcLoadPromise;
    }

    function ensureAppsScriptStudioLoaded(showLoadingHint = true) {
        if (!isCurrentAdminUser()) {
            if (typeof window.showCustomAlert === 'function') {
                window.showCustomAlert('⛔ เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถจัดการโค้ด Google Apps Script ได้', '🔒 จำกัดสิทธิ์การเข้าถึง');
            }
            return Promise.resolve(false);
        }
        if (isGasStudioLoaded || (window.PeaAppsScriptSync && !window.PeaAppsScriptSync.__isPeaGasLazyStub)) {
            isGasStudioLoaded = true;
            window.__peaLazyModulesState.gasStudioLoaded = true;
            window.__peaLazyModulesState.gasStudioLoading = false;
            return Promise.resolve(true);
        }
        if (gasLoadPromise) return gasLoadPromise;

        window.__peaLazyModulesState.gasStudioLoading = true;
        if (showLoadingHint) {
            notifyToast('⏳ กำลังเปิดศูนย์จัดการโค้ด Google Apps Script...');
        }

        gasLoadPromise = new Promise((resolve) => {
            const script = document.createElement('script');
            script.src = APPS_SCRIPT_STUDIO_URL;
            script.async = true;
            script.onload = () => {
                isGasStudioLoaded = true;
                window.__peaLazyModulesState.gasStudioLoaded = true;
                window.__peaLazyModulesState.gasStudioLoading = false;
                resolve(true);
            };
            script.onerror = () => {
                gasLoadPromise = null;
                window.__peaLazyModulesState.gasStudioLoading = false;
                if (showLoadingHint) {
                    notifyToast('⚠️ โหลดโมดูลจัดการ Apps Script ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ต');
                }
                resolve(false);
            };
            (document.head || document.documentElement).appendChild(script);
        });

        return gasLoadPromise;
    }

    window.__peaLazyModulesState = {
        pmLoaded: false,
        pmLoading: false,
        pmScriptUrl: PM_CALENDAR_SCRIPT_URL,
        groupCallLoaded: false,
        groupCallLoading: false,
        groupCallScriptUrl: GROUP_CALL_SCRIPT_URL,
        gasStudioLoaded: false,
        gasStudioLoading: false,
        gasStudioScriptUrl: APPS_SCRIPT_STUDIO_URL,
        ensurePmCalendarLoaded,
        ensurePeaGroupCallLoaded,
        ensureAppsScriptStudioLoaded
    };
    window.ensurePmCalendarLoaded = ensurePmCalendarLoaded;
    window.ensurePeaGroupCallLoaded = ensurePeaGroupCallLoaded;
    window.ensureAppsScriptStudioLoaded = ensureAppsScriptStudioLoaded;

    // ========================================================================
    // 1. ติดตั้ง Proxy Stubs สำหรับฟังก์ชันทั้งหมดของ pm-calendar.js และ pea-group-call.js
    // ========================================================================
    function createPmLazyActionStub(methodName, showHintOnLoad = false) {
        const stubFn = function (...args) {
            return ensurePmCalendarLoaded(showHintOnLoad).then((ok) => {
                if (!ok) return false;
                const realFn = window[methodName];
                if (typeof realFn === 'function' && !realFn.__isPeaPmLazyStub) {
                    return realFn.apply(window, args);
                }
                return undefined;
            });
        };
        stubFn.__isPeaPmLazyStub = true;
        return stubFn;
    }

    function createGcLazyActionStub(methodName, showHintOnLoad = false) {
        const stubFn = function (...args) {
            if (methodName === 'openPeaGroupCallModal' && isNestedAppSubframe()) {
                try {
                    if (window.parent && typeof window.parent.openPeaGroupCallModal === 'function') {
                        return window.parent.openPeaGroupCallModal(...args);
                    }
                } catch (e) {}
            }
            return ensurePeaGroupCallLoaded(showHintOnLoad).then((ok) => {
                if (!ok) return false;
                const realFn = window[methodName];
                if (typeof realFn === 'function' && !realFn.__isPeaGcLazyStub) {
                    return realFn.apply(window, args);
                }
                return undefined;
            });
        };
        stubFn.__isPeaGcLazyStub = true;
        return stubFn;
    }

    // ฟังก์ชันอ่านค่าหรือปิดหน้าต่างแบบ Passive: ไม่ต้องดึงไฟล์ 662 KB หากโมดูลยังไม่เคยถูกเปิด
    const PM_PASSIVE_ARRAY_METHODS = ['getActiveCalendarMapPinItems', 'getPlottablePmMapPins'];
    const PM_PASSIVE_NOOP_METHODS = [
        'closePmCalendarModal', 'cancelPmMapInteractiveModes', 'closePmPlanFormModal',
        'closePmLineSummaryModal', 'closePmPhotoLightbox', 'closePmLineShareReadyModal',
        'closePmPublicAnnounceModal', 'closePmAiKeyModal', 'closePmLiveRadarStatusModal'
    ];
    const PM_ACTIVE_ENTRY_METHODS = [
        'openPmCalendarModal', 'onPmModalAdminBranchChange',
        'setPmDesktopModalWidth', 'changePmCalendarMonth', 'jumpPmCalendarToday',
        'selectPmCalendarDate', 'setPmListStatusFilter', 'toggleShowScadaDueOnCalendar', 'togglePmTechStripCollapse',
        'switchCalendarLeftViewMode', 'fitCalendarEmbeddedMapPins', 'toggleShowPmPinsOnMaps', 'cyclePmMapFilterMode',
        'togglePmPinDropMode', 'startMovePmPlanPinOnMap', 'focusPmPlanPinOnMap',
        'togglePmQuickInlineBox', 'focusQuickInlineInputForDate', 'startPmQuickVoiceInput', 'expandQuickInputToFullModal',
        'submitQuickInlinePmPlan', 'quickEditPmPlanTitle', 'syncQuickAlertTimeLabel', 'clearQuickAlertTimeInput',
        'onPmAlertModeChange', 'addPmCustomTimeChip', 'removePmCustomTimeChip',
        'selectPmFormPinColor', 'selectPmSwitchingStatus', 'selectPmSiteNotifyStatus', 'quickCyclePmPrepStatus',
        'setFormMiniMapPickTarget', 'activatePmMiniMapEquipPick',
        'addPmEquipCircuitGroup', 'removePmEquipCircuitGroup', 'onPmEquipCircuitInput',
        'addPmEquipChainSlot', 'removePmEquipChainSlot',
        'clearPmEquipChainSlots', 'onPmEquipSlotInput', 'onPmScadaChainDropdownPick',
        'onLegacyPmEquipCodeInputSync', 'onLegacyPmFeederInputSync',
        'onFormMiniMapScadaPinClick', 'openPmPlanInScadaSimulation', 'returnFromScadaSimToPmModal',
        'togglePmFormMiniMap', 'onPmCoordTextManualInput', 'onPmScadaEquipPick', 'fillPmCurrentMobileGps',
        'openPmPlanFormModal', 'savePmPlanFromModal', 'deletePmPlanFromModal', 'quickDeletePmPlanCard',
        'autoResizePmNoteInput', 'ensurePmNoteVisibleOnFocus', 'startPmNoteVoiceInput',
        'togglePmPlanCompleteStatus', 'navigatePmPlanGps', 'shareSinglePmPlanToLine', 'shareDailyOrAlertSummaryToLine',
        'openPmLineSummaryModal', 'setPmLineSummaryMode', 'setPmLineSummaryIncludeDone',
        'onPmLineSummaryDayInputChange', 'stepPmLineSummaryDay', 'setPmLineSummaryDayPreset',
        'onPmLineSummaryWeekStartChange', 'stepPmLineSummaryWeek', 'setPmLineSummaryWeekPreset',
        'stepPmLineSummaryMonth', 'resetPmLineSummaryMonthPreset', 'copyPmLineSummaryTextOnly', 'confirmSendPmLineSummaryToLine',
        'buildPmLineSummaryPayload', 'buildSinglePmPlanShareTexts', 'resolvePmSummaryLocationUrl',
        'exportPmPlansToExcel', 'togglePmSoundSetting', 'togglePmRepeatEveryMinSetting', 'acknowledgeCurrentPmAlertRound',
        'triggerPmPhotoInput', 'handlePmModalPhotoSelect', 'removePmModalPhotoAt', 'handlePmQuickPhotoSelect', 'removePmQuickPhotoAt',
        'openPmPhotoLightbox', 'openPmRawPhotoLightbox', 'stepPmPhotoLightbox', 'shareFromPmPhotoLightbox',
        'confirmPendingPmLineFileShare', 'sendPendingPmLineStep2Text', 'copyPendingPmLineTextOnly',
        'copyPendingPmCombinedImageToClipboard', 'copySinglePendingPmPhotoToClipboard', 'copyPendingPmLineTextForPc',
        'downloadPendingPmSharePhotos', 'fallbackPendingPmLineTextOnly', 'rememberPmPhotoBlob',
        'onTogglePmPublicOutage', 'setPmZoneDrawSubMode', 'onPmCircleRadiusInput',
        'undoLastPmZonePolyPoint', 'clearPmZonePolygon', 'togglePmMiniMapFullscreen',
        'openPublicOutageMapPage', 'copyPublicOutageMapLink',
        'extractPlacesInCurrentOutageZone', 'addManualTempPubPlace', 'removeTempPubPlaceAt',
        'clearAllTempPubPlaces', 'onPubPlacesTextareaInput', 'startPmZonePlaceVoiceInput',
        'openPmPublicAnnounceModal', 'switchPmAnnounceStyle',
        'copyPmPublicAnnounceText', 'sharePmPublicAnnounceToLine',
        'saveDraftFromAnnounceModalOnly', 'enableRadarAndSaveDraftFromAnnounce',
        'openPmAiKeyModal', 'savePmGroupAiKeyFromModal',
        'clearPmGroupAiKeyFromModal', 'skipAiAndExtractBasicZonePlaces',
        'openPmLiveRadarStatusModal',
        'selectQuickLiveRadarState', 'saveQuickPmLiveRadarStatus',
        'onFormLiveRadarStateChange', 'applyQuickLiveEtaPreset',
        'appendCriticalPlacesNoteToPmForm', 'focusConflictPmPlanFromAlert',
        'analyzeCurrentDraftZoneConflictsPm', 'updatePmZoneConflictAlertUI',
        'createPmPlanFromLinePatrol', 'openScadaEquipOperateFromPm'
    ];

    const PM_HINT_METHODS = new Set([
        'openPmCalendarModal', 'openPmPlanFormModal', 'openPmLineSummaryModal',
        'openPmPublicAnnounceModal', 'openPmLiveRadarStatusModal',
        'toggleShowPmPinsOnMaps', 'togglePmPinDropMode'
    ]);

    if (typeof window.__peaPmGetCurrentDraftOutageZone !== 'function') {
        const draftStub = function () { return null; };
        draftStub.__isPeaPmLazyStub = true;
        window.__peaPmGetCurrentDraftOutageZone = draftStub;
    }
    PM_PASSIVE_ARRAY_METHODS.forEach((fnName) => {
        if (typeof window[fnName] !== 'function') {
            const s = function () { return []; };
            s.__isPeaPmLazyStub = true;
            window[fnName] = s;
        }
    });
    PM_PASSIVE_NOOP_METHODS.forEach((fnName) => {
        if (typeof window[fnName] !== 'function') {
            const s = function () { return undefined; };
            s.__isPeaPmLazyStub = true;
            window[fnName] = s;
        }
    });
    PM_ACTIVE_ENTRY_METHODS.forEach((fnName) => {
        if (typeof window[fnName] !== 'function') {
            window[fnName] = createPmLazyActionStub(fnName, PM_HINT_METHODS.has(fnName));
        }
    });

    const GC_PASSIVE_NOOP_METHODS = [
        'closePeaGroupCallModal', 'goOfflinePeaGroupCall', 'leavePeaGroupCall', 'stopPeaGroupCallRinging'
    ];
    const GC_ACTIVE_ENTRY_METHODS = [
        'openPeaGroupCallModal', 'togglePeaGroupCallOnline', 'goOnlinePeaGroupCall',
        'startOrJoinPeaGroupCall', 'joinPeaGroupCall', 'togglePeaGroupCallMute',
        'selectPeaGroupCallPresetRoom', 'getPeaGroupCallSecurityStatus'
    ];
    GC_PASSIVE_NOOP_METHODS.forEach((fnName) => {
        if (typeof window[fnName] !== 'function') {
            const s = function () { return undefined; };
            s.__isPeaGcLazyStub = true;
            window[fnName] = s;
        }
    });
    GC_ACTIVE_ENTRY_METHODS.forEach((fnName) => {
        if (typeof window[fnName] !== 'function') {
            window[fnName] = createGcLazyActionStub(fnName, fnName === 'openPeaGroupCallModal');
        }
    });

    function syncPlaceholderAdminGasBtn() {
        if (isGasStudioLoaded) return;
        const hdr = document.getElementById('mainHeaderActionBtns');
        if (!hdr) return;
        const adminOk = isCurrentAdminUser();
        let btn = document.getElementById('adminGasSyncBtn');
        if (!btn && adminOk) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'adminGasSyncBtn';
            btn.setAttribute('aria-label', 'จัดการและตรวจสอบโค้ด Google Apps Script');
            btn.onclick = () => window.openAppsScriptStudioModal();
            btn.className = 'hidden bg-violet-600/95 hover:bg-violet-500 text-white px-2.5 py-1.5 rounded-xl text-xs transition shadow-sm items-center gap-1 font-semibold border border-violet-300/45';
            btn.innerHTML = '🔧 <span>Apps Script</span>';
            const userBtn = document.getElementById('adminUserManageBtn');
            if (userBtn && userBtn.nextSibling) {
                hdr.insertBefore(btn, userBtn.nextSibling);
            } else if (userBtn) {
                hdr.appendChild(btn);
            } else {
                hdr.insertBefore(btn, hdr.firstChild);
            }
        }
        if (btn) {
            btn.classList.toggle('hidden', !adminOk);
            btn.classList.toggle('flex', adminOk);
        }
    }

    if (typeof window.openAppsScriptStudioModal !== 'function') {
        const gasOpenStub = function (...args) {
            return ensureAppsScriptStudioLoaded(true).then((ok) => {
                if (!ok) return false;
                const realFn = window.openAppsScriptStudioModal;
                if (typeof realFn === 'function' && !realFn.__isPeaGasLazyStub) {
                    return realFn.apply(window, args);
                }
                return false;
            });
        };
        gasOpenStub.__isPeaGasLazyStub = true;
        window.openAppsScriptStudioModal = gasOpenStub;
    }

    if (!window.PeaAppsScriptSync) {
        window.PeaAppsScriptSync = {
            __isPeaGasLazyStub: true,
            openModal: (...args) => window.openAppsScriptStudioModal(...args),
            syncAdminButton: syncPlaceholderAdminGasBtn
        };
    }

    // ========================================================================
    // 2. วาดปุ่มทางลัดบนเฮดเดอร์และแถบเครื่องมือ SCADA ทันที (Zero Layout Shift)
    // ========================================================================
    function injectInstantPlaceholderButtons() {
        syncPlaceholderAdminGasBtn();
        let scadaTouched = false;

        if (!isGcLoaded) {
            const defaultBtnClass = 'bg-sky-600/95 hover:bg-sky-500 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-sky-300/45 whitespace-nowrap shrink-0';
            const compactBtnClass = 'bg-slate-700 hover:bg-slate-600 text-slate-100 border border-slate-500 px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-sm transition flex items-center gap-1 whitespace-nowrap shrink-0';

            const mainHeaderBar = document.getElementById('mainHeaderActionBtns');
            if (mainHeaderBar && !document.getElementById('peaGroupCallMainBtn')) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.id = 'peaGroupCallMainBtn';
                btn.className = defaultBtnClass;
                btn.innerHTML = '📞 <span>โทรกลุ่ม</span>';
                btn.onclick = () => window.openPeaGroupCallModal();
                const pmBtn = document.getElementById('pmMainHeaderBtn');
                if (pmBtn && pmBtn.parentNode === mainHeaderBar) {
                    mainHeaderBar.insertBefore(btn, pmBtn);
                } else {
                    mainHeaderBar.insertBefore(btn, mainHeaderBar.firstChild);
                }
            }

            const leftHeroQuickWrap = document.querySelector('#leftLogoPanel .flex.flex-wrap.gap-2\\.5');
            if (leftHeroQuickWrap && !document.getElementById('peaGroupCallLeftHeroBtn')) {
                const heroBtn = document.createElement('button');
                heroBtn.type = 'button';
                heroBtn.id = 'peaGroupCallLeftHeroBtn';
                heroBtn.className = defaultBtnClass;
                heroBtn.innerHTML = '📞 <span>โทรกลุ่ม</span>';
                heroBtn.onclick = () => window.openPeaGroupCallModal();
                leftHeroQuickWrap.appendChild(heroBtn);
            }

            const gpsBtn = document.getElementById('gpsToggleBtn');
            const techHeaderBar = gpsBtn ? gpsBtn.parentElement : null;
            if (techHeaderBar && !document.getElementById('peaGroupCallTechBtn') && !isNestedAppSubframe()) {
                const tBtn = document.createElement('button');
                tBtn.type = 'button';
                tBtn.id = 'peaGroupCallTechBtn';
                tBtn.className = defaultBtnClass;
                tBtn.innerHTML = '📞 <span>โทรกลุ่ม</span>';
                tBtn.onclick = () => window.openPeaGroupCallModal();
                techHeaderBar.insertBefore(tBtn, gpsBtn);
            }

            const scadaSafetySlot = document.getElementById('scadaCatSafetySlot') ||
                document.querySelector('#scadaControlToolbar .flex.items-center.gap-1\\.5.flex-wrap:last-child');
            if (scadaSafetySlot && !document.getElementById('btnScadaToolbarGroupCall')) {
                const sBtn = document.createElement('button');
                sBtn.type = 'button';
                sBtn.id = 'btnScadaToolbarGroupCall';
                sBtn.className = compactBtnClass;
                sBtn.innerHTML = '📞 <span>โทรกลุ่ม</span>';
                sBtn.onclick = () => window.openPeaGroupCallModal();
                scadaSafetySlot.appendChild(sBtn);
                scadaTouched = true;
            }
        }

        if (!isPmLoaded) {
            const techHeaderGrp = document.querySelector('#techMainApp .bg-gradient-to-r .flex.flex-wrap.items-center.gap-1\\.5');
            if (techHeaderGrp && !document.getElementById('pmTechHeaderBtn')) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.id = 'pmTechHeaderBtn';
                btn.onclick = () => window.openPmCalendarModal();
                btn.className = 'bg-indigo-500/90 hover:bg-indigo-600 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-indigo-300/40';
                btn.innerHTML = '📅 <span>แผน PM</span><span id="pmTechAlertCountBadge" class="hidden bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-full">0</span>';
                techHeaderGrp.insertBefore(btn, techHeaderGrp.firstChild);
            }

            const scadaOpsSlot = document.getElementById('scadaCatOpsSlot') ||
                document.querySelector('#scadaControlToolbar .flex.items-center.gap-1\\.5.flex-wrap:last-child');
            if (scadaOpsSlot && !document.getElementById('btnTogglePmMapPins')) {
                const toggleBtn = document.createElement('button');
                toggleBtn.type = 'button';
                toggleBtn.id = 'btnTogglePmMapPins';
                toggleBtn.className = 'bg-indigo-700 hover:bg-indigo-600 text-indigo-100 border border-indigo-400/60 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition';
                toggleBtn.textContent = '📅 หมุดแผน';
                toggleBtn.onclick = () => window.toggleShowPmPinsOnMaps();
                scadaOpsSlot.appendChild(toggleBtn);
                scadaTouched = true;
            }
            if (scadaOpsSlot && !document.getElementById('btnDropNewPmPinOnScada')) {
                const dropBtn = document.createElement('button');
                dropBtn.type = 'button';
                dropBtn.id = 'btnDropNewPmPinOnScada';
                dropBtn.className = 'pm-edit-only bg-indigo-500 hover:bg-indigo-400 text-white px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition';
                dropBtn.textContent = '📍 ปักหมุดแผน';
                if (isViewerRole()) dropBtn.style.display = 'none';
                dropBtn.onclick = () => window.togglePmPinDropMode(undefined, 'scada');
                scadaOpsSlot.appendChild(dropBtn);
                scadaTouched = true;
            }
        }

        if (scadaTouched && typeof window.organizeScadaToolbarCategories === 'function') {
            try { window.organizeScadaToolbarCategories(); } catch (e) {}
        }
    }

    // ========================================================================
    // 3. ระบบ Hydrate เบื้องหลังแบบไม่บล็อกหน้าแรก (เฉพาะเมื่อล็อกอินแล้วเท่านั้น)
    // ========================================================================
    function scheduleLoggedInBackgroundHydration() {
        if (!isLoggedIn()) return;
        injectInstantPlaceholderButtons();

        // กรณีเปิดจากลิงก์แจ้งเตือน ?openPm=1 หรือค้างสถานะออนไลน์โทรกลุ่มจากหน้าก่อนหน้า ให้โหลดทันที
        let hasOpenPmUrl = false;
        try {
            hasOpenPmUrl = new URLSearchParams(window.location.search || '').get('openPm') === '1';
        } catch (e) {}
        const hasPendingOpenPm = Number(safeSessionGet(PENDING_OPEN_PM_SESSION_KEY) || 0) > 0;
        if ((hasOpenPmUrl || hasPendingOpenPm) && !isPmLoaded) {
            ensurePmCalendarLoaded(false);
        }

        if (safeSessionGet(AUTO_ONLINE_GC_SESSION_KEY) === '1' && !isGcLoaded && !isNestedAppSubframe()) {
            ensurePeaGroupCallLoaded(false);
        }

        if (idleHydrationScheduled || (isPmLoaded && isGcLoaded)) return;
        idleHydrationScheduled = true;

        const startSequentialIdleLoad = () => {
            if (!isLoggedIn()) {
                idleHydrationScheduled = false;
                return;
            }
            runWhenIdle(() => {
                if (!isLoggedIn()) {
                    idleHydrationScheduled = false;
                    return;
                }
                const p1 = isPmLoaded ? Promise.resolve(true) : ensurePmCalendarLoaded(false);
                p1.finally(() => {
                    if (!isLoggedIn() || isGcLoaded) return;
                    setTimeout(() => {
                        if (isLoggedIn() && !isGcLoaded) {
                            runWhenIdle(() => ensurePeaGroupCallLoaded(false), 2500);
                        }
                    }, 260);
                });
            }, 2200);
        };

        idleHydrationTimer = setTimeout(startSequentialIdleLoad, 1650);
    }

    function bootPeaLazyModules() {
        injectInstantPlaceholderButtons();
        if (isLoggedIn()) {
            scheduleLoggedInBackgroundHydration();
        }

        if (window.PeaCore && typeof window.PeaCore.onRealtimeChange === 'function') {
            window.PeaCore.onRealtimeChange((keys) => {
                if (!Array.isArray(keys)) return;
                if (keys.includes('elec_app_logged_in') || keys.includes('elec_app_current_role')) {
                    syncPlaceholderAdminGasBtn();
                    if (isLoggedIn()) scheduleLoggedInBackgroundHydration();
                }
            });
        }

        window.addEventListener('storage', (ev) => {
            if (!ev || !ev.key || ev.key === 'elec_app_logged_in' || ev.key === 'elec_app_current_role') {
                syncPlaceholderAdminGasBtn();
                if (isLoggedIn()) scheduleLoggedInBackgroundHydration();
            }
        }, { passive: true });

        // เฝ้าดูการเปลี่ยนสถานะเข้าสู่ระบบในแท็บเดียวกัน และซิงก์ปุ่ม Admin จนกว่าโมดูลจะโหลดครบ
        const watchTimer = setInterval(() => {
            syncPlaceholderAdminGasBtn();
            const hasMainHeader = Boolean(document.getElementById('mainHeaderActionBtns'));
            if (isPmLoaded && isGcLoaded && (isGasStudioLoaded || !hasMainHeader)) {
                clearInterval(watchTimer);
                if (idleHydrationTimer) {
                    clearTimeout(idleHydrationTimer);
                    idleHydrationTimer = null;
                }
                return;
            }
            if (!isPmLoaded || !isGcLoaded) {
                injectInstantPlaceholderButtons();
                if (isLoggedIn()) {
                    scheduleLoggedInBackgroundHydration();
                }
            }
        }, 1000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootPeaLazyModules);
    } else {
        bootPeaLazyModules();
    }
})();
