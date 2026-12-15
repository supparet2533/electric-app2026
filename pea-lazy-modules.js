// ============================================================================
// ⚡🚀 PEA SMART GRID — SMART LAZY LOADER FOR HEAVY SECONDARY MODULES (pea-lazy-modules.js)
// ลดขนาดดาวน์โหลดและการแปลโค้ดช่วงเปิดแอปครั้งแรก:
// • หน้าล็อกอิน (#loginScreen / #techLoginScreen): ไม่โหลดโมดูลรองทั้งหมด (~1.8 MB saved บน index.html)
//   (pm-calendar.js + pea-group-call.js + ชุด SCADA/Safety/KYT/Ops บนหน้าหลัก index.html)
// • หน้าใช้งานจริงหลังล็อกอิน: วาดปุ่มเมนูทันที (Zero Layout Shift) + โหลดทันทีเมื่อกดปุ่ม
//   และทยอย Hydrate แบบไม่บล็อกเฟรมหลัก (Idle Sequential Hydration) พร้อมสั่งอุ่นแคชชั้นที่ 2
//   ใน Service Worker เบื้องหลังอย่างนุ่มนวลเมื่อเน็ตพร้อม
// ============================================================================
(function () {
    'use strict';

    const pathLower = String(window.location?.pathname || '').toLowerCase();
    if (/(?:outage-map|meter-form|tx-load-form)\.html$/i.test(pathLower)) return;

    const ASSET_VER = 'v=290';
    const PM_CALENDAR_SCRIPT_URL = `pm-calendar.js?${ASSET_VER}`;
    const GROUP_CALL_SCRIPT_URL = `pea-group-call.js?${ASSET_VER}`;
    const APPS_SCRIPT_STUDIO_URL = `apps-script-sync.js?${ASSET_VER}`;
    const DUTY_ROSTER_SCRIPT_URL = `duty-roster.js?${ASSET_VER}`;

    const SCADA_PHASE_FILTER_URL = `scada-phase-filter.js?${ASSET_VER}`;
    const SCADA_GRID_OPS_CORE_URL = `scada-grid-ops-core.js?${ASSET_VER}`;
    const SCADA_ENGINE_URL = `scada-engine.js?${ASSET_VER}`;
    const SCADA_FAULT_LOCATOR_URL = `scada-fault-locator.js?${ASSET_VER}`;
    const SCADA_TIE_ADVISOR_URL = `scada-tie-advisor.js?${ASSET_VER}`;
    const SCADA_SAFETY_GUARD_URL = `scada-safety-guard.js?${ASSET_VER}`;
    const SCADA_KYT_GUARD_URL = `scada-kyt-guard.js?${ASSET_VER}`;
    const SCADA_OPS_SUITE_URL = `scada-ops-suite.js?${ASSET_VER}`;

    const PENDING_OPEN_PM_SESSION_KEY = 'elec_pm_pending_open_after_login_v1';
    const AUTO_ONLINE_GC_SESSION_KEY = 'pea_group_call_auto_online_v1';
    const LEGACY_AUTO_ONLINE_GC_SESSION_KEY = 'elec_pea_gc_auto_online_v1';

    // รองรับการแยกโหลดชุดเครื่องมือ SCADA รองทั้งบนหน้าศูนย์สั่งการ (index.html) และหน้าช่างภาคสนาม (page2.html)
    const isIndexMainPage = Boolean(document.getElementById('mainAppContent')) && !document.getElementById('techMainApp');
    const isTechMainPage = Boolean(document.getElementById('techMainApp')) && !document.getElementById('mainAppContent');
    const hasDeferredScadaSuite = isIndexMainPage || isTechMainPage;

    let pmLoadPromise = null;
    let isPmLoaded = false;
    let gcLoadPromise = null;
    let isGcLoaded = false;
    let gasLoadPromise = null;
    let isGasStudioLoaded = false;
    let dutyRosterLoadPromise = null;
    let isDutyRosterLoaded = typeof window.openPeaDutyRosterModal === 'function' && !window.openPeaDutyRosterModal.__isPeaDutyLazyStub;

    let techScadaCoreLoadPromise = null;
    let isTechScadaCoreLoaded = !isTechMainPage || Boolean(window.__peascadaTestHooks);
    let pendingCloudEquipRegistry = null;

    let isIndexFaultLoaded = !hasDeferredScadaSuite;
    let isTechTieLoaded = !isTechMainPage;
    let isIndexSafetyLoaded = !hasDeferredScadaSuite;
    let isIndexKytLoaded = !hasDeferredScadaSuite;
    let isIndexOpsLoaded = !hasDeferredScadaSuite;

    const sharedScriptPromises = new Map();

    let idleHydrationScheduled = false;
    let idleHydrationTimer = null;
    let deferredSwWarmTriggered = false;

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

    function loadScriptUrlOnce(scriptUrl) {
        if (sharedScriptPromises.has(scriptUrl)) {
            return sharedScriptPromises.get(scriptUrl);
        }
        const p = new Promise((resolve) => {
            const script = document.createElement('script');
            script.src = scriptUrl;
            script.async = true;
            script.onload = () => resolve(true);
            script.onerror = () => {
                sharedScriptPromises.delete(scriptUrl);
                resolve(false);
            };
            (document.head || document.documentElement).appendChild(script);
        });
        sharedScriptPromises.set(scriptUrl, p);
        return p;
    }

    function ensurePmCalendarLoaded(showLoadingHint = false) {
        if (isPmLoaded) return Promise.resolve(true);
        if (pmLoadPromise) return pmLoadPromise;

        window.__peaLazyModulesState.pmLoading = true;
        if (showLoadingHint) {
            notifyToast('⏳ กำลังเปิดระบบปฏิทินแผนงาน PM...');
        }

        pmLoadPromise = loadScriptUrlOnce(PM_CALENDAR_SCRIPT_URL).then((ok) => {
            window.__peaLazyModulesState.pmLoading = false;
            if (!ok) {
                pmLoadPromise = null;
                if (showLoadingHint) {
                    notifyToast('⚠️ โหลดระบบปฏิทินแผนงาน PM ไม่สำเร็จ กรุณาตรวจสอบสัญญาณอินเทอร์เน็ต');
                }
                return false;
            }
            isPmLoaded = true;
            window.__peaLazyModulesState.pmLoaded = true;
            if (typeof window.updatePmPushButtonUI === 'function') {
                try { window.updatePmPushButtonUI(); } catch (e) {}
            }
            return true;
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

        gcLoadPromise = loadScriptUrlOnce(GROUP_CALL_SCRIPT_URL).then((ok) => {
            window.__peaLazyModulesState.groupCallLoading = false;
            if (!ok) {
                gcLoadPromise = null;
                if (showLoadingHint) {
                    notifyToast('⚠️ โหลดระบบโทรกลุ่มไม่สำเร็จ กรุณาตรวจสอบสัญญาณอินเทอร์เน็ต');
                }
                return false;
            }
            isGcLoaded = true;
            window.__peaLazyModulesState.groupCallLoaded = true;
            return true;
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

        gasLoadPromise = loadScriptUrlOnce(APPS_SCRIPT_STUDIO_URL).then((ok) => {
            window.__peaLazyModulesState.gasStudioLoading = false;
            if (!ok) {
                gasLoadPromise = null;
                if (showLoadingHint) {
                    notifyToast('⚠️ โหลดโมดูลจัดการ Apps Script ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ต');
                }
                return false;
            }
            isGasStudioLoaded = true;
            window.__peaLazyModulesState.gasStudioLoaded = true;
            return true;
        });

        return gasLoadPromise;
    }

    function ensureDutyRosterLoaded(showLoadingHint = true) {
        if (isDutyRosterLoaded || (typeof window.openPeaDutyRosterModal === 'function' && !window.openPeaDutyRosterModal.__isPeaDutyLazyStub)) {
            isDutyRosterLoaded = true;
            if (window.__peaLazyModulesState) {
                window.__peaLazyModulesState.dutyRosterLoaded = true;
                window.__peaLazyModulesState.dutyRosterLoading = false;
            }
            return Promise.resolve(true);
        }
        if (dutyRosterLoadPromise) return dutyRosterLoadPromise;

        if (window.__peaLazyModulesState) {
            window.__peaLazyModulesState.dutyRosterLoading = true;
        }
        if (showLoadingHint) {
            notifyToast('⏳ กำลังเปิดตารางเวรปฏิบัติงาน...');
        }

        dutyRosterLoadPromise = loadScriptUrlOnce(DUTY_ROSTER_SCRIPT_URL).then((ok) => {
            if (window.__peaLazyModulesState) {
                window.__peaLazyModulesState.dutyRosterLoading = false;
            }
            if (!ok) {
                dutyRosterLoadPromise = null;
                if (showLoadingHint) {
                    notifyToast('⚠️ โหลดโมดูลตารางเวรไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ต');
                }
                return false;
            }
            isDutyRosterLoaded = true;
            if (window.__peaLazyModulesState) {
                window.__peaLazyModulesState.dutyRosterLoaded = true;
            }
            return true;
        });

        return dutyRosterLoadPromise;
    }

    // ========================================================================
    // โหลดชุด SCADA / Safety / KYT / Ops บน index.html แบบแยกตามโมดูลหลังล็อกอิน
    // ========================================================================
    function ensureIndexPhaseFilterLoaded() {
        if (!hasDeferredScadaSuite || window.PeaScadaPhase) return Promise.resolve(true);
        return loadScriptUrlOnce(SCADA_PHASE_FILTER_URL);
    }

    function ensureIndexGridOpsCoreLoaded() {
        if (!hasDeferredScadaSuite || window.PeaGridOpsCore) return Promise.resolve(true);
        return ensureIndexPhaseFilterLoaded().then((ok) => (ok ? loadScriptUrlOnce(SCADA_GRID_OPS_CORE_URL) : false));
    }

    function ensureTechScadaCoreLoaded(showLoadingHint = false) {
        if (!isTechMainPage || isTechScadaCoreLoaded || window.__peascadaTestHooks) {
            isTechScadaCoreLoaded = true;
            if (window.__peaLazyModulesState) {
                window.__peaLazyModulesState.techScadaCoreLoaded = true;
                window.__peaLazyModulesState.techScadaCoreLoading = false;
            }
            return Promise.resolve(true);
        }
        if (techScadaCoreLoadPromise) return techScadaCoreLoadPromise;

        if (window.__peaLazyModulesState) window.__peaLazyModulesState.techScadaCoreLoading = true;
        if (showLoadingHint) notifyToast('⏳ กำลังเปิดแผนที่อุปกรณ์ไฟฟ้าและผังวงจร SCADA...');

        techScadaCoreLoadPromise = ensureIndexGridOpsCoreLoaded()
            .then((ok) => (ok ? loadScriptUrlOnce(SCADA_ENGINE_URL) : false))
            .then((ok) => {
                if (window.__peaLazyModulesState) window.__peaLazyModulesState.techScadaCoreLoading = false;
                if (!ok) {
                    techScadaCoreLoadPromise = null;
                    if (showLoadingHint) notifyToast('⚠️ โหลดแผนที่อุปกรณ์ไฟฟ้าไม่สำเร็จ กรุณาลองใหม่');
                    return false;
                }
                isTechScadaCoreLoaded = true;
                if (window.__peaLazyModulesState) window.__peaLazyModulesState.techScadaCoreLoaded = true;
                if (pendingCloudEquipRegistry && typeof window.__mergeCloudEquipRegistry === 'function' && !window.__mergeCloudEquipRegistry.__isPeaScadaCoreStub) {
                    try { window.__mergeCloudEquipRegistry(pendingCloudEquipRegistry); } catch (e) {}
                    pendingCloudEquipRegistry = null;
                }
                injectInstantPlaceholderButtons();
                return true;
            });

        return techScadaCoreLoadPromise;
    }

    function ensureIndexFaultLocatorLoaded(showLoadingHint = false) {
        if (isIndexFaultLoaded) return Promise.resolve(true);
        if (showLoadingHint) notifyToast('⏳ กำลังเตรียมระบบชี้จุดฟอลต์บนผัง SCADA...');
        const preReq = isTechMainPage ? ensureTechScadaCoreLoaded(false) : ensureIndexPhaseFilterLoaded();
        return preReq
            .then((ok) => (ok ? loadScriptUrlOnce(SCADA_FAULT_LOCATOR_URL) : false))
            .then((ok) => {
                if (ok) {
                    isIndexFaultLoaded = true;
                    window.__peaLazyModulesState.indexFaultLoaded = true;
                } else if (showLoadingHint) {
                    notifyToast('⚠️ โหลดโมดูลคำนวณจุดฟอลต์ไม่สำเร็จ กรุณาลองใหม่');
                }
                return ok;
            });
    }

    function ensureIndexSafetyGuardLoaded(showLoadingHint = false) {
        if (isIndexSafetyLoaded) return Promise.resolve(true);
        if (showLoadingHint) notifyToast('⏳ กำลังเปิดฐานข้อมูลโซลาร์ / ผู้ใช้ไฟวิกฤต...');
        const preReq = isTechMainPage ? ensureTechScadaCoreLoaded(false) : Promise.resolve(true);
        return preReq
            .then((ok) => (ok ? loadScriptUrlOnce(SCADA_SAFETY_GUARD_URL) : false))
            .then((ok) => {
                if (ok) {
                    isIndexSafetyLoaded = true;
                    window.__peaLazyModulesState.indexSafetyLoaded = true;
                } else if (showLoadingHint) {
                    notifyToast('⚠️ โหลดระบบความปลอดภัยโครงข่ายไม่สำเร็จ กรุณาลองใหม่');
                }
                return ok;
            });
    }

    function ensureIndexKytGuardLoaded(showLoadingHint = false) {
        if (isIndexKytLoaded) return Promise.resolve(true);
        if (showLoadingHint) notifyToast('⏳ กำลังเปิดเช็กลิสต์ความปลอดภัย Digital KYT...');
        return loadScriptUrlOnce(SCADA_KYT_GUARD_URL).then((ok) => {
            if (ok) {
                isIndexKytLoaded = true;
                window.__peaLazyModulesState.indexKytLoaded = true;
            } else if (showLoadingHint) {
                notifyToast('⚠️ โหลดระบบเช็กลิสต์ KYT ไม่สำเร็จ กรุณาลองใหม่');
            }
            return ok;
        });
    }

    function ensureIndexOpsSuiteLoaded(showLoadingHint = false) {
        if (isIndexOpsLoaded) return Promise.resolve(true);
        if (showLoadingHint) notifyToast('⏳ กำลังเปิดระบบส่งมอบกะและจุดเสี่ยงลาดตระเวน...');
        const preReq = isTechMainPage ? ensureTechScadaCoreLoaded(false) : ensureIndexGridOpsCoreLoaded();
        return preReq
            .then((ok) => (ok ? loadScriptUrlOnce(SCADA_OPS_SUITE_URL) : false))
            .then((ok) => {
                if (ok) {
                    isIndexOpsLoaded = true;
                    window.__peaLazyModulesState.indexOpsLoaded = true;
                } else if (showLoadingHint) {
                    notifyToast('⚠️ โหลดระบบปฏิบัติการภาคสนามไม่สำเร็จ กรุณาลองใหม่');
                }
                return ok;
            });
    }

    function ensureTechTieAdvisorLoaded(showLoadingHint = false) {
        if (isTechTieLoaded) return Promise.resolve(true);
        if (showLoadingHint) notifyToast('⏳ กำลังเปิดระบบวิเคราะห์สับพ่วง (Tie Advisor)...');
        return ensureTechScadaCoreLoaded(false)
            .then((ok) => (ok ? loadScriptUrlOnce(SCADA_TIE_ADVISOR_URL) : false))
            .then((ok) => {
                if (ok) {
                    isTechTieLoaded = true;
                    window.__peaLazyModulesState.techTieLoaded = true;
                } else if (showLoadingHint) {
                    notifyToast('⚠️ โหลดระบบแนะนำสับพ่วงไม่สำเร็จ กรุณาลองใหม่');
                }
                return ok;
            });
    }

    function isAllIndexScadaHydrated() {
        return isTechScadaCoreLoaded && isIndexFaultLoaded && isTechTieLoaded && isIndexSafetyLoaded && isIndexKytLoaded && isIndexOpsLoaded;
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
        techScadaCoreLoaded: isTechScadaCoreLoaded,
        techScadaCoreLoading: false,
        techScadaCoreScriptUrl: SCADA_ENGINE_URL,
        indexFaultLoaded: isIndexFaultLoaded,
        techTieLoaded: isTechTieLoaded,
        indexSafetyLoaded: isIndexSafetyLoaded,
        indexKytLoaded: isIndexKytLoaded,
        indexOpsLoaded: isIndexOpsLoaded,
        ensurePmCalendarLoaded,
        ensurePeaGroupCallLoaded,
        ensureAppsScriptStudioLoaded,
        ensureTechScadaCoreLoaded,
        ensureIndexFaultLocatorLoaded,
        ensureTechTieAdvisorLoaded,
        ensureIndexSafetyGuardLoaded,
        ensureIndexKytGuardLoaded,
        ensureIndexOpsSuiteLoaded
    };
    window.ensurePmCalendarLoaded = ensurePmCalendarLoaded;
    window.ensurePeaGroupCallLoaded = ensurePeaGroupCallLoaded;
    window.ensureAppsScriptStudioLoaded = ensureAppsScriptStudioLoaded;
    window.ensureTechScadaCoreLoaded = ensureTechScadaCoreLoaded;
    window.ensureIndexFaultLocatorLoaded = ensureIndexFaultLocatorLoaded;
    window.ensureTechTieAdvisorLoaded = ensureTechTieAdvisorLoaded;
    window.ensureIndexSafetyGuardLoaded = ensureIndexSafetyGuardLoaded;
    window.ensureIndexKytGuardLoaded = ensureIndexKytGuardLoaded;
    window.ensureIndexOpsSuiteLoaded = ensureIndexOpsSuiteLoaded;

    // ========================================================================
    // 1. ติดตั้ง Proxy Stubs สำหรับฟังก์ชันทั้งหมดของโมดูลแบบ Lazy
    // ========================================================================
    function createGenericLazyStub(loaderFn, methodName, flagProp, showHintOnLoad = false) {
        const stubFn = function (...args) {
            return loaderFn(showHintOnLoad).then((ok) => {
                if (!ok) return false;
                const realFn = window[methodName];
                if (typeof realFn === 'function' && !realFn[flagProp]) {
                    return realFn.apply(window, args);
                }
                return undefined;
            });
        };
        stubFn[flagProp] = true;
        return stubFn;
    }

    function createPmLazyActionStub(methodName, showHintOnLoad = false) {
        return createGenericLazyStub(ensurePmCalendarLoaded, methodName, '__isPeaPmLazyStub', showHintOnLoad);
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

    // ติดตั้ง Proxy Stubs สำหรับชุด SCADA / Tie / Safety / KYT / Ops ทั้งบน index.html และ page2.html
    if (hasDeferredScadaSuite) {
        [
            ['triggerFaultLocatorFromMainForm', true],
            ['openScadaFaultLocatorFromTab1', true],
            ['toggleScadaFaultLocatorPanel', true],
            ['openScadaFaultLocatorPanel', true],
            ['runScadaFaultLocatorSearch', true],
            ['clearQuickFaultLocatorFromMainForm', false],
            ['syncMainFormFaultCurrentsToQuickBar', false]
        ].forEach(([fnName, hint]) => {
            if (typeof window[fnName] !== 'function') {
                window[fnName] = createGenericLazyStub(ensureIndexFaultLocatorLoaded, fnName, '__isPeaFaultLazyStub', hint);
            }
        });
        ['clearFaultLocatorOverlay'].forEach((fnName) => {
            if (typeof window[fnName] !== 'function') {
                const s = function () { return undefined; };
                s.__isPeaFaultLazyStub = true;
                window[fnName] = s;
            }
        });

        if (isTechMainPage) {
            if (!isTechScadaCoreLoaded) {
                if (typeof window.__mergeCloudEquipRegistry !== 'function') {
                    const mergeStub = function (locReg) { pendingCloudEquipRegistry = locReg; };
                    mergeStub.__isPeaScadaCoreStub = true;
                    window.__mergeCloudEquipRegistry = mergeStub;
                }
                if (typeof window.switchTechMainTab !== 'function') {
                    const tabStub = function (tabName) {
                        if (tabName !== 'map') return;
                        ensureTechScadaCoreLoaded(true).then((ok) => {
                            if (ok && typeof window.switchTechMainTab === 'function' && !window.switchTechMainTab.__isPeaScadaCoreStub) {
                                window.switchTechMainTab('map');
                            }
                        });
                    };
                    tabStub.__isPeaScadaCoreStub = true;
                    window.switchTechMainTab = tabStub;
                }
                ['openEquipPinModal', 'startLabeledPlaceNavigation', 'focusSinglePinOnMap'].forEach((fnName) => {
                    if (typeof window[fnName] !== 'function') {
                        window[fnName] = createGenericLazyStub(ensureTechScadaCoreLoaded, fnName, '__isPeaScadaCoreStub', true);
                    }
                });
            }
            [
                ['toggleScadaTieAdvisorPanel', true],
                ['openTieAdvisorForScadaEdge', true],
                ['importFaultToTieAdvisor', true],
                ['runScadaTieAdvisorAnalysis', true],
                ['startTieAdvisorMapPickMode', true]
            ].forEach(([fnName, hint]) => {
                if (typeof window[fnName] !== 'function') {
                    window[fnName] = createGenericLazyStub(ensureTechTieAdvisorLoaded, fnName, '__isPeaTieLazyStub', hint);
                }
            });
            ['clearTieAdvisorOverlay', 'restoreTieAdvisorSimPreview'].forEach((fnName) => {
                if (typeof window[fnName] !== 'function') {
                    const s = function () { return undefined; };
                    s.__isPeaTieLazyStub = true;
                    window[fnName] = s;
                }
            });
        }

        [
            ['openPeaGridSafetyModal', true],
            ['openCriticalImpactAlertModal', false],
            ['evaluatePmDraftSafetyImpact', false],
            ['evaluateTab1FaultFormSafetyImpact', false]
        ].forEach(([fnName, hint]) => {
            if (typeof window[fnName] !== 'function') {
                window[fnName] = createGenericLazyStub(ensureIndexSafetyGuardLoaded, fnName, '__isPeaSafetyLazyStub', hint);
            }
        });
        ['closePeaGridSafetyModal', 'refreshPeaGridSafetyMapLayer'].forEach((fnName) => {
            if (typeof window[fnName] !== 'function') {
                const s = function () { return undefined; };
                s.__isPeaSafetyLazyStub = true;
                window[fnName] = s;
            }
        });

        [
            ['openPeaKytModal', true],
            ['openPeaKytForPmPlan', true],
            ['openPeaKytForPmPlanById', true],
            ['openPeaKytForScadaPin', true],
            ['openPeaKytForScadaPinById', true]
        ].forEach(([fnName, hint]) => {
            if (typeof window[fnName] !== 'function') {
                window[fnName] = createGenericLazyStub(ensureIndexKytGuardLoaded, fnName, '__isPeaKytLazyStub', hint);
            }
        });
        ['closePeaKytModal', 'refreshPeaKytBadges'].forEach((fnName) => {
            if (typeof window[fnName] !== 'function') {
                const s = function () { return undefined; };
                s.__isPeaKytLazyStub = true;
                window[fnName] = s;
            }
        });

        [
            ['openShiftHandoverModal', true],
            ['openLinePatrolModal', true],
            ['openScadaEngAuditModal', true],
            ['openPinMainlineFuseCalcModal', true],
            ['createPmPlanFromTxAlertKey', true],
            ['openLinePatrolForScadaPin', true],
            ['openLinePatrolAndSelect', true],
            ['toggleWeatherRadarLayer', true]
        ].forEach(([fnName, hint]) => {
            if (typeof window[fnName] !== 'function') {
                window[fnName] = createGenericLazyStub(ensureIndexOpsSuiteLoaded, fnName, '__isPeaOpsLazyStub', hint);
            }
        });
        ['closeShiftHandoverModal', 'closeLinePatrolModal', 'closeScadaEngAuditModal'].forEach((fnName) => {
            if (typeof window[fnName] !== 'function') {
                const s = function () { return undefined; };
                s.__isPeaOpsLazyStub = true;
                window[fnName] = s;
            }
        });
    }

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

    if (typeof window.openPeaDutyRosterModal !== 'function') {
        const dutyOpenStub = function (...args) {
            return ensureDutyRosterLoaded(true).then((ok) => {
                if (!ok) return false;
                const toastEl = document.getElementById('toast');
                if (toastEl && String(toastEl.textContent || '').includes('กำลังเปิดตารางเวร')) {
                    clearTimeout(toastEl.__hideTimer);
                    toastEl.classList.remove('opacity-100');
                    toastEl.classList.add('opacity-0', 'pointer-events-none');
                }
                const realFn = window.openPeaDutyRosterModal;
                if (typeof realFn === 'function' && !realFn.__isPeaDutyLazyStub) {
                    return realFn.apply(window, args);
                }
                return false;
            });
        };
        dutyOpenStub.__isPeaDutyLazyStub = true;
        window.openPeaDutyRosterModal = dutyOpenStub;
    }

    // ========================================================================
    // 2. วาดปุ่มทางลัดบนเฮดเดอร์และแถบเครื่องมือทันที (Zero Layout Shift)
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

        // วาดปุ่มทางลัดชุด SCADA / Safety / KYT / Ops บน index.html ทันที (Zero Layout Shift)
        if (isIndexMainPage) {
            const mainHeaderBar = document.getElementById('mainHeaderActionBtns');
            if (mainHeaderBar && !isIndexOpsLoaded) {
                if (!document.getElementById('indexHeaderShiftHandoverBtn')) {
                    const btnShift = document.createElement('button');
                    btnShift.type = 'button';
                    btnShift.id = 'indexHeaderShiftHandoverBtn';
                    btnShift.className = 'bg-teal-600/95 hover:bg-teal-700 text-white px-2.5 py-1.5 rounded-xl text-xs transition shadow-sm flex items-center gap-1 font-semibold border border-teal-300/50 whitespace-nowrap shrink-0';
                    btnShift.innerHTML = '<span>📋 ส่งมอบกะ</span><span id="indexShiftAlertCountBadge" class="hidden pea-ops-num bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
                    btnShift.onclick = () => window.openShiftHandoverModal();
                    const pmBtn = document.getElementById('pmMainHeaderBtn');
                    if (pmBtn && pmBtn.parentElement === mainHeaderBar) {
                        mainHeaderBar.insertBefore(btnShift, pmBtn.nextSibling);
                    } else {
                        mainHeaderBar.appendChild(btnShift);
                    }
                }
                if (!document.getElementById('indexHeaderLinePatrolBtn')) {
                    const btnPatrol = document.createElement('button');
                    btnPatrol.type = 'button';
                    btnPatrol.id = 'indexHeaderLinePatrolBtn';
                    btnPatrol.className = 'bg-amber-600/95 hover:bg-amber-700 text-white px-2.5 py-1.5 rounded-xl text-xs transition shadow-sm flex items-center gap-1 font-semibold border border-amber-300/50 whitespace-nowrap shrink-0';
                    btnPatrol.innerHTML = '<span>🚧 จุดเสี่ยงลาดตระเวน</span><span id="indexPatrolOpenCountBadge" class="hidden pea-ops-num bg-slate-900 text-amber-300 text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
                    btnPatrol.onclick = () => window.openLinePatrolModal();
                    const shiftBtn = document.getElementById('indexHeaderShiftHandoverBtn');
                    if (shiftBtn && shiftBtn.parentElement === mainHeaderBar) {
                        mainHeaderBar.insertBefore(btnPatrol, shiftBtn.nextSibling);
                    } else {
                        mainHeaderBar.appendChild(btnPatrol);
                    }
                }
            }

            const heroCallBtn = document.getElementById('peaGroupCallLeftHeroBtn');
            const tab1ActionBar = document.getElementById('tab1ScadaActionBtns');

            if (!isIndexSafetyLoaded) {
                if (tab1ActionBar && !document.getElementById('btnOpenPeaGridSafetyTab1')) {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.id = 'btnOpenPeaGridSafetyTab1';
                    btn.className = 'bg-rose-700 hover:bg-rose-800 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-sm transition whitespace-nowrap shrink-0 pea-safety-tabular';
                    btn.textContent = 'โซลาร์ / ผู้ใช้ไฟวิกฤต (0)';
                    btn.onclick = () => window.openPeaGridSafetyModal();
                    tab1ActionBar.appendChild(btn);
                }
                if (heroCallBtn?.parentElement && !document.getElementById('btnOpenPeaGridSafetyHero')) {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.id = 'btnOpenPeaGridSafetyHero';
                    btn.className = 'flex items-center gap-1 bg-rose-700 hover:bg-rose-800 text-white px-3 py-1.5 rounded-lg shadow-sm transition whitespace-nowrap shrink-0 pea-safety-tabular';
                    btn.textContent = 'โซลาร์ / ผู้ใช้ไฟวิกฤต (0)';
                    btn.onclick = () => window.openPeaGridSafetyModal();
                    heroCallBtn.parentElement.appendChild(btn);
                }
            }

            if (!isIndexKytLoaded) {
                if (heroCallBtn?.parentElement && !document.getElementById('btnOpenPeaKytHero')) {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.id = 'btnOpenPeaKytHero';
                    btn.className = 'flex items-center gap-1 bg-teal-700 hover:bg-teal-800 text-white px-3 py-1.5 rounded-lg shadow-sm transition whitespace-nowrap shrink-0 pea-kyt-tabular';
                    btn.textContent = 'เช็กลิสต์ KYT (0)';
                    btn.onclick = () => window.openPeaKytModal({ tab: 'checklist' });
                    heroCallBtn.parentElement.appendChild(btn);
                }
                if (tab1ActionBar && !document.getElementById('btnOpenPeaKytTab1')) {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.id = 'btnOpenPeaKytTab1';
                    btn.className = 'bg-teal-700 hover:bg-teal-800 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-sm transition whitespace-nowrap shrink-0 pea-kyt-tabular';
                    btn.textContent = 'เช็กลิสต์ KYT (0)';
                    btn.onclick = () => {
                        const feeder = (document.getElementById('circuitSelect')?.value || '').trim();
                        const dev = (document.getElementById('deviceInput')?.value || '').trim();
                        window.openPeaKytModal({
                            tab: 'checklist',
                            prefill: {
                                workType: 'hv_line',
                                jobRef: feeder ? `งานแก้ไขเหตุวงจร ${feeder}${dev ? ` (${dev})` : ''}` : (dev || ''),
                                feeder,
                                sourceType: 'tab1_fault'
                            }
                        });
                    };
                    tab1ActionBar.appendChild(btn);
                }
            }

            if (!isIndexFaultLoaded) {
                const currBox = document.getElementById('currentsField');
                if (currBox && !document.getElementById('tab1FaultLocatorQuickBox')) {
                    const bar = document.createElement('div');
                    bar.id = 'tab1FaultLocatorQuickBox';
                    bar.className = 'mx-2 mt-2 px-2.5 py-2 rounded-xl bg-gradient-to-r from-emerald-50 via-slate-50 to-rose-50 border border-emerald-200/80 flex flex-wrap items-center justify-between gap-2';
                    bar.innerHTML =
                        '<div id="tab1QuickFaultPhaseSummary" class="text-[11px] font-medium text-slate-600 min-w-0 truncate">🌿 กรอกกระแส A, B, C, G + โชว์เฟส เพื่อชี้จุดและตัดกิ่งสายแยกคนละเฟสบนผัง SCADA</div>' +
                        '<button type="button" id="btnTab1LocateFaultOnScada" onclick="triggerFaultLocatorFromMainForm()" class="shrink-0 bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 rounded-lg text-[11px] font-extrabold shadow-sm transition whitespace-nowrap">🎯 ชี้จุดฟอลต์บนผัง SCADA</button>';
                    currBox.appendChild(bar);
                }
            }
        }

        // วาดปุ่มทางลัดชุด SCADA / Tie / Safety / KYT / Ops บน page2.html ทันที (Zero Layout Shift)
        if (isTechMainPage) {
            if (!isTechScadaCoreLoaded && !document.getElementById('mainViewSwitcher') && !document.getElementById('mainViewSwitcherPlaceholder')) {
                const techApp = document.getElementById('techMainApp');
                const headerEl = techApp?.querySelector('.bg-gradient-to-r');
                if (techApp && headerEl) {
                    let estPinCount = 0;
                    try {
                        const rawPins = JSON.parse(rawGet('elec_labeled_places_list') || '[]');
                        const curGrp = window.PeaCore?.normalizePeaGroupName?.(window.PeaCore?.getCurrentUserGroup?.() || '') || '';
                        const adminAll = isAdminRole() && !curGrp;
                        if (Array.isArray(rawPins)) {
                            estPinCount = adminAll
                                ? rawPins.length
                                : rawPins.filter(p => p && (window.PeaCore?.normalizePeaGroupName?.(p.ownerGroup || 'กฟส.บึง') || 'กฟส.บึง') === (curGrp || 'กฟส.บึง')).length;
                        }
                    } catch (e) {}
                    const phBar = document.createElement('div');
                    phBar.id = 'mainViewSwitcherPlaceholder';
                    phBar.className = 'grid grid-cols-2 gap-2 p-2.5 bg-slate-100 border-b border-slate-200';
                    phBar.innerHTML =
                        '<button type="button" onclick="switchTechMainTab(\'jobs\')" class="py-2.5 px-3 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 bg-gradient-to-r from-teal-700 to-emerald-600 text-white border-2 border-amber-300 shadow-md ring-2 ring-teal-500/25"><span>📋 รายการใบงานซ่อม</span></button>' +
                        `<button type="button" onclick="switchTechMainTab('map')" class="py-2.5 px-3 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 bg-teal-50/90 text-teal-900 border-2 border-teal-500 shadow-sm hover:bg-teal-100"><span>⚡ แผนที่ อุปกรณ์ ไฟฟ้า</span><span class="bg-teal-700 text-white text-[10px] px-2 py-0.5 rounded-full font-extrabold shadow-sm">${estPinCount}</span></button>`;
                    techApp.insertBefore(phBar, headerEl.nextSibling);
                }
            }

            if (!isIndexKytLoaded) {
                const matTopBtn = document.getElementById('openMatSummaryTopBtn');
                if (matTopBtn?.parentElement && !document.getElementById('btnOpenPeaKytTechHeader')) {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.id = 'btnOpenPeaKytTechHeader';
                    btn.className = 'bg-teal-900/90 hover:bg-teal-950 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-teal-200/40 whitespace-nowrap shrink-0 pea-kyt-tabular';
                    btn.textContent = 'เช็กลิสต์ KYT (0)';
                    btn.onclick = () => window.openPeaKytModal({ tab: 'checklist' });
                    matTopBtn.parentElement.appendChild(btn);
                }
            }

            const scadaTb = document.getElementById('scadaControlToolbar');
            if (scadaTb) {
                const opsSlot = document.getElementById('scadaCatOpsSlot') || scadaTb;
                const safetySlot = document.getElementById('scadaCatSafetySlot') || scadaTb;
                const displaySlot = document.getElementById('scadaCatDisplaySlot') || scadaTb;
                const simBtn = document.getElementById('btnToggleScadaSimMode');

                if (!isIndexFaultLoaded && !document.getElementById('btnToggleFaultLocator')) {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.id = 'btnToggleFaultLocator';
                    btn.className = 'bg-rose-900/90 hover:bg-rose-800 text-rose-100 border border-rose-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow';
                    btn.innerHTML = '🎯 วัดระยะ/กระแสฟอลต์';
                    btn.onclick = () => window.toggleScadaFaultLocatorPanel();
                    if (simBtn?.parentElement) simBtn.parentElement.insertBefore(btn, simBtn);
                    else opsSlot.appendChild(btn);
                    scadaTouched = true;
                }

                if (!isTechTieLoaded && !document.getElementById('btnToggleTieAdvisor')) {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.id = 'btnToggleTieAdvisor';
                    btn.className = 'bg-teal-900/90 hover:bg-teal-800 text-teal-100 border border-teal-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow';
                    btn.innerHTML = '🔀 แนะนำสับพ่วง (Tie)';
                    btn.onclick = () => window.toggleScadaTieAdvisorPanel();
                    if (simBtn?.parentElement) simBtn.parentElement.insertBefore(btn, simBtn);
                    else opsSlot.appendChild(btn);
                    scadaTouched = true;
                }

                if (!isIndexOpsLoaded) {
                    if (!document.getElementById('btnOpenScadaPhaseFuseAudit')) {
                        const btnAudit = document.createElement('button');
                        btnAudit.type = 'button';
                        btnAudit.id = 'btnOpenScadaPhaseFuseAudit';
                        btnAudit.className = 'bg-indigo-700 hover:bg-indigo-600 text-white border border-indigo-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0 inline-flex items-center gap-1';
                        btnAudit.innerHTML = '<span>🔍 ตรวจเฟส &amp; ฟิวส์</span><span id="scadaAuditAlertCountBadge" class="hidden pea-ops-num bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
                        btnAudit.onclick = () => window.openScadaEngAuditModal('phase');
                        opsSlot.appendChild(btnAudit);
                        scadaTouched = true;
                    }
                    if (!document.getElementById('btnOpenLinePatrolModal')) {
                        const btnPatrol = document.createElement('button');
                        btnPatrol.type = 'button';
                        btnPatrol.id = 'btnOpenLinePatrolModal';
                        btnPatrol.className = 'bg-amber-600 hover:bg-amber-500 text-white border border-amber-300/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0 inline-flex items-center gap-1';
                        btnPatrol.innerHTML = '<span>🚧 จุดเสี่ยงลาดตระเวน</span><span id="scadaPatrolOpenCountBadge" class="hidden pea-ops-num bg-slate-950 text-amber-300 text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
                        btnPatrol.onclick = () => window.openLinePatrolModal();
                        opsSlot.appendChild(btnPatrol);
                        scadaTouched = true;
                    }
                    if (!document.getElementById('btnOpenShiftHandoverModal')) {
                        const btnShift = document.createElement('button');
                        btnShift.type = 'button';
                        btnShift.id = 'btnOpenShiftHandoverModal';
                        btnShift.className = 'bg-teal-700 hover:bg-teal-600 text-white border border-teal-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0 inline-flex items-center gap-1';
                        btnShift.innerHTML = '<span>📋 ส่งมอบกะ</span><span id="scadaShiftAlertCountBadge" class="hidden pea-ops-num bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
                        btnShift.onclick = () => window.openShiftHandoverModal();
                        safetySlot.appendChild(btnShift);
                        scadaTouched = true;
                    }
                    if (!document.getElementById('btnToggleWeatherRadarLayer')) {
                        const btnRadar = document.createElement('button');
                        btnRadar.type = 'button';
                        btnRadar.id = 'btnToggleWeatherRadarLayer';
                        btnRadar.className = 'bg-slate-800 hover:bg-slate-700 text-sky-200 border border-slate-600 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0';
                        btnRadar.textContent = '🌧️ เรดาร์ฝนสด: ปิด';
                        btnRadar.onclick = () => window.toggleWeatherRadarLayer();
                        displaySlot.appendChild(btnRadar);
                        scadaTouched = true;
                    }
                }

                if (!isIndexKytLoaded && !document.getElementById('btnOpenPeaKytScadaToolbar')) {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.id = 'btnOpenPeaKytScadaToolbar';
                    btn.className = 'bg-teal-700 hover:bg-teal-600 text-white border border-teal-300/50 px-2.5 py-1 rounded-xl text-[11px] font-bold shadow transition whitespace-nowrap shrink-0 pea-kyt-tabular';
                    btn.textContent = 'เช็กลิสต์ KYT (0)';
                    btn.onclick = () => window.openPeaKytModal({ tab: 'checklist' });
                    safetySlot.appendChild(btn);
                    scadaTouched = true;
                }

                if (!isIndexSafetyLoaded && !document.getElementById('btnOpenPeaGridSafetyScada')) {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.id = 'btnOpenPeaGridSafetyScada';
                    btn.className = 'bg-rose-700 hover:bg-rose-600 text-white border border-rose-400/50 px-2.5 py-1 rounded-xl text-[11px] font-bold shadow transition whitespace-nowrap shrink-0 pea-safety-tabular';
                    btn.textContent = 'โซลาร์ / ผู้ใช้ไฟวิกฤต (0)';
                    btn.onclick = () => window.openPeaGridSafetyModal();
                    safetySlot.appendChild(btn);
                    scadaTouched = true;
                }
            }
        }

        if (scadaTouched && typeof window.organizeScadaToolbarCategories === 'function') {
            try { window.organizeScadaToolbarCategories(); } catch (e) {}
        }
    }

    function wireIndexFormEarlyPrewarmHooks() {
        if (!isIndexMainPage) return;
        const currField = document.getElementById('currentsField');
        if (currField && !currField.__peaLazyFaultPrewarmed) {
            currField.__peaLazyFaultPrewarmed = true;
            currField.addEventListener('focusin', () => {
                if (isLoggedIn()) ensureIndexFaultLocatorLoaded(false);
            }, { once: true, passive: true });
        }
        ['circuitSelect', 'deviceInput', 'disconnectDeviceInput'].forEach((id) => {
            const el = document.getElementById(id);
            if (el && !el.__peaLazySafetyPrewarmed) {
                el.__peaLazySafetyPrewarmed = true;
                el.addEventListener('focus', () => {
                    if (isLoggedIn()) ensureIndexSafetyGuardLoaded(false);
                }, { once: true, passive: true });
            }
        });
    }

    // สั่งให้ Service Worker ทยอยอุ่นแคชชั้นที่ 2 เบื้องหลังเมื่อผู้ใช้ล็อกอินแล้วและไม่ได้เปิดโหมดประหยัดดาต้า
    function scheduleServiceWorkerDeferredCacheWarm() {
        if (deferredSwWarmTriggered || isNestedAppSubframe()) return;
        if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
        if (navigator.onLine === false || navigator.connection?.saveData) return;
        deferredSwWarmTriggered = true;

        setTimeout(() => {
            runWhenIdle(() => {
                if (navigator.onLine === false || navigator.connection?.saveData) return;
                try {
                    const postWarm = (sw) => {
                        try { sw?.postMessage({ type: 'WARM_DEFERRED_CACHE' }); } catch (e) {}
                    };
                    if (navigator.serviceWorker.controller) {
                        postWarm(navigator.serviceWorker.controller);
                    } else {
                        navigator.serviceWorker.ready
                            .then((reg) => postWarm(reg?.active))
                            .catch(() => {});
                    }
                } catch (e) {}
            }, 4000);
        }, 6500);
    }

    window.__peaOnScadaToolbarMounted = function () {
        injectInstantPlaceholderButtons();
    };

    // ========================================================================
    // 3. ระบบ Hydrate เบื้องหลังแบบไม่บล็อกหน้าแรก (เฉพาะเมื่อล็อกอินแล้วเท่านั้น)
    // ========================================================================
    function hydrateIndexScadaSuiteSequentially() {
        if (!hasDeferredScadaSuite || !isLoggedIn() || isAllIndexScadaHydrated()) return;
        const steps = [
            () => (isTechScadaCoreLoaded ? Promise.resolve(true) : ensureTechScadaCoreLoaded(false)),
            () => (isIndexSafetyLoaded ? Promise.resolve(true) : ensureIndexSafetyGuardLoaded(false)),
            () => (isIndexKytLoaded ? Promise.resolve(true) : ensureIndexKytGuardLoaded(false)),
            () => (isIndexFaultLoaded ? Promise.resolve(true) : ensureIndexFaultLocatorLoaded(false)),
            () => (isTechTieLoaded ? Promise.resolve(true) : ensureTechTieAdvisorLoaded(false)),
            () => (isIndexOpsLoaded ? Promise.resolve(true) : ensureIndexOpsSuiteLoaded(false))
        ];

        let idx = 0;
        const runNext = () => {
            if (!isLoggedIn() || idx >= steps.length) {
                if (isLoggedIn()) scheduleServiceWorkerDeferredCacheWarm();
                return;
            }
            const task = steps[idx++];
            runWhenIdle(() => {
                if (!isLoggedIn()) return;
                task().finally(() => {
                    setTimeout(runNext, 60);
                });
            }, 400);
        };
        setTimeout(runNext, 60);
    }

    function scheduleLoggedInBackgroundHydration() {
        if (!isLoggedIn()) return;
        injectInstantPlaceholderButtons();
        wireIndexFormEarlyPrewarmHooks();

        if (isTechMainPage && !isTechScadaCoreLoaded) {
            let wantsMapNow = false;
            try {
                wantsMapNow = new URLSearchParams(window.location.search || '').get('tab') === 'map';
            } catch (e) {}
            if (wantsMapNow) {
                ensureTechScadaCoreLoaded(false);
            }
        }

        if (isTechMainPage && !isIndexFaultLoaded && rawGet('elec_scada_pending_fault_locator_pkt')) {
            ensureIndexFaultLocatorLoaded(false);
        }

        let hasOpenPmUrl = false;
        try {
            hasOpenPmUrl = new URLSearchParams(window.location.search || '').get('openPm') === '1';
        } catch (e) {}
        const hasPendingOpenPm = Number(safeSessionGet(PENDING_OPEN_PM_SESSION_KEY) || 0) > 0;
        if ((hasOpenPmUrl || hasPendingOpenPm) && !isPmLoaded) {
            ensurePmCalendarLoaded(false);
        }

        const hasAutoOnlineGc = safeSessionGet(AUTO_ONLINE_GC_SESSION_KEY) === '1' || safeSessionGet(LEGACY_AUTO_ONLINE_GC_SESSION_KEY) === '1';
        if (hasAutoOnlineGc && !isGcLoaded && !isNestedAppSubframe()) {
            ensurePeaGroupCallLoaded(false);
        }

        const nestedSubframe = isNestedAppSubframe();
        if (idleHydrationScheduled || (isPmLoaded && (isGcLoaded || nestedSubframe) && isAllIndexScadaHydrated())) return;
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
                    if (!isLoggedIn()) return;
                    if (isGcLoaded || isNestedAppSubframe()) {
                        hydrateIndexScadaSuiteSequentially();
                        if (!hasDeferredScadaSuite) scheduleServiceWorkerDeferredCacheWarm();
                        return;
                    }
                    setTimeout(() => {
                        if (!isLoggedIn()) return;
                        runWhenIdle(() => {
                            ensurePeaGroupCallLoaded(false).finally(() => {
                                hydrateIndexScadaSuiteSequentially();
                                if (!hasDeferredScadaSuite) scheduleServiceWorkerDeferredCacheWarm();
                            });
                        }, 450);
                    }, 80);
                });
            }, 450);
        };

        idleHydrationTimer = setTimeout(startSequentialIdleLoad, 650);
    }

    function bootPeaLazyModules() {
        const nestedSubframe = isNestedAppSubframe();
        injectInstantPlaceholderButtons();
        wireIndexFormEarlyPrewarmHooks();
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

        const watchTimer = setInterval(() => {
            syncPlaceholderAdminGasBtn();
            const gcReady = isGcLoaded || nestedSubframe;
            if (isPmLoaded && gcReady && isAllIndexScadaHydrated()) {
                clearInterval(watchTimer);
                if (idleHydrationTimer) {
                    clearTimeout(idleHydrationTimer);
                    idleHydrationTimer = null;
                }
                return;
            }
            injectInstantPlaceholderButtons();
            if (isLoggedIn()) {
                scheduleLoggedInBackgroundHydration();
            }
        }, 1000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootPeaLazyModules);
    } else {
        bootPeaLazyModules();
    }
})();
