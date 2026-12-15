// ============================================================================
// 🎙️🌸 PEA SMART GRID — GEMINI LIVE VOICE PR PRESENTER & ASSISTANT v3.3.0 (pea-live-voice.js)
// ระบบผู้ช่วยเสียงพูดสดสองทาง + รายงานแผนงาน PM รายวัน/ช่วงวันที่ + แก้ไข/กรอกฟอร์มแผน PM ครบทุกช่อง
// + โหมดแชร์จอสดให้ AI (Live Screen Share + Real-Time Visual Q&A) + Auto-Scroll + Screen Wake Lock
// แยกเด็ดขาดระหว่างหน้าปฏิบัติงานช่าง (page2.html) กับหน้าศูนย์สั่งการหลัก (index.html)
// กั้นสิทธิ์ตามบทบาท (tech / viewer / user / admin) + เคารพเงื่อนไขแอป & simSandbox 100%
// ============================================================================
(function () {
    'use strict';

    // ป้องกันการสร้างปุ่มซ้อนทับเฉพาะกรณีถูกเปิดใน Iframe ย่อยของแอปเอง (แต่ยังแสดงปุ่มปกติหากรันใน Iframe พรีวิวภายนอกหรือ Portal)
    function shouldSuppressNestedVoiceDockInCurrentFrame() {
        const pathLower = String(window.location?.pathname || '').toLowerCase();
        if (/(?:outage-map|meter-form|tx-load-form)\.html$/i.test(pathLower)) return true;
        if (window.self === window.top) return false;
        try {
            const fe = window.frameElement;
            if (fe) {
                const fid = String(fe.id || '').trim().toLowerCase();
                if (fid === 'leftbrowseriframe' || fid === 'peavoicesubtooliframe' || fid === 'pealivepublicradariframe' || fe.hasAttribute('data-pea-subframe')) {
                    return true;
                }
            }
        } catch (e) {
            // Cross-origin host iframe (e.g., AI Studio Preview or enterprise portal) -> allow main voice dock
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
    if (shouldSuppressNestedVoiceDockInCurrentFrame()) return;

    function formatLocalTodayIsoVoice(nowDate = new Date()) {
        const d = (nowDate instanceof Date && !isNaN(nowDate.getTime())) ? nowDate : new Date();
        // ล็อกเวลาประเทศไทย GMT+7 (Asia/Bangkok) ให้ตรงกับ pm-calendar.js, shared-core.js และ PushAlerts.gs
        const bkk = new Date(d.getTime() + 7 * 60 * 60 * 1000);
        return `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth() + 1).padStart(2, '0')}-${String(bkk.getUTCDate()).padStart(2, '0')}`;
    }

    function getCore() {
        return window.PeaCore || null;
    }

    const SHARED_GROUP_AI_KEY_PREFIX = 'elec_pm_ai_vision_key_v1__';
    const VOICE_PREF_STORAGE_KEY = 'elec_live_voice_name_v1';
    const AUTO_SCREEN_SYNC_PREF_KEY = 'pea_voice_auto_screen_sync_v1';
    const RESUME_STATE_STORAGE_PREFIX = 'elec_live_resume_v6__';
    const RESUME_HANDLE_TTL_MS = 2 * 60 * 60 * 1000;
    const MAX_AUTO_RECONNECT_ATTEMPTS = 6;
    const SPEAKER_ECHO_GATE_RMS = 0.045;
    const BARGE_IN_MIN_MS = 120; // ต้องมีเสียงพูดต่อเนื่อง >= 120ms ป้องกันเสียงเคาะจอตัดบทพูด
    const BARGE_IN_HOLD_MS = 900; // กั้นก้อนเสียงเก่าที่ค้างท่อก่อนเซิร์ฟเวอร์ส่ง interrupted กลับมา
    const POST_TURN_BARGE_WINDOW_MS = 4500;
    const DEMO_PM_DRAFT_TITLE = 'แผนดับไฟปรับปรุงระบบจำหน่าย 22kV และตัดรอนกิ่งไม้ (ตัวอย่างสาธิต)';

    const PRESENTATION_SYNC_TOOLS = new Set([
        'navigateAppScreen',
        'demoCalculate22kVFuse',
        'demoScadaFaultSearch',
        'demoScadaSwitchSimulation',
        'demoPmOutageRadarStep',
        'commandFillFaultReportTab1',
        'commandFillOutageReportTab2',
        'commandManageCenterJobs',
        'commandManagePmPlan',
        'techFilterAndListJobs',
        'techAcceptOrNavigateJob',
        'techFillAndCloseFieldJob',
        'fillSubWindowForm'
    ]);

    const TAB1_DEMO_FIELD_IDS = [
        'timeInput', 'systemSelect', 'circuitSelect', 'stationValue',
        'causeSelect', 'countSelect', 'tlSelect', 'phaseSelect',
        'currA', 'currB', 'currC', 'currG', 'distanceInput', 'zoneInput',
        'tambonSelect', 'weatherSelect', 'presentCurrInput',
        'deviceInput', 'disconnectDeviceInput', 'powerUpToDeviceInput',
        'powerUpTimeInput', 'reporterInput', 'gpsInput',
        'tab1QuickFaultKmInput', 'tab1QuickFaultAmpInput'
    ];

    const FEMALE_VOICE_PROFILES = {
        Aoede: { id: 'Aoede', label: '🌸 นุ่มนวลอบอุ่น (Aoede)' },
        Kore: { id: 'Kore', label: '✨ ชัดเจนสดใส (Kore)' }
    };

    const FALLBACK_LIVE_MODELS = [
        'models/gemini-2.5-flash-native-audio-preview-12-2025',
        'models/gemini-3.1-flash-live-preview',
        'models/gemini-live-2.5-flash-preview'
    ];

    const utf8Decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;
    const resolvedLiveModelsCache = new Map();
    const unsupportedLiveModels = new Set();
    const cancelledToolCallIds = new Set();

    let sessionEpoch = 0;
    let turnInterruptionSeq = 0;
    let toolCallChain = Promise.resolve();
    let wsMessageChain = Promise.resolve();
    let pendingTopicCueAfterConnect = '';
    let deferredClientPromptAfterTools = '';
    let pendingAutoPresentAfterConnect = false;
    let hasGreetedInSession = false;
    let openedLeftDockByVoice = false;
    let openedSubToolModalByVoice = false;
    let activatedSimByVoice = false;
    let openedPmDraftByVoice = false;
    let openedPmCalendarByVoice = false;
    let demoFaultHighlightLayer = null;
    let tab1DemoBackup = null;
    let isApplyingTab1DemoFill = false;
    let tab1GuardBound = false;
    let coreRealtimeHooked = false;
    let lastKnownGroupApiKey = '';
    let lastKnownScopeLabel = '';
    let lastKnownUserRole = '';
    let lastKnownPageKind = '';
    let lastKnownLoggedInState = false;
    let lastRenderedQuickTopicsKey = '';
    let lastTrackRecoveryAtMs = 0;

    // ตัวแปรควบคุมเอนจิน Auto-Scroll พาชมหน้าจออัตโนมัติ (หยุดทันทีเมื่อผู้ใช้วางนิ้วเลื่อนเอง)
    let autoScrollTimers = [];
    let autoScrollCleanupFns = [];

    let liveWs = null;
    let activeConnectedModel = '';
    let isLiveConnected = false;
    let isLiveConnecting = false;
    let isUserSessionActive = false;
    let isReconnecting = false;
    let reconnectAttemptCount = 0;
    let seamlessRenewCount = 0;
    let pendingToolCallCount = 0;
    let reconnectTimer = null;
    let restartSessionTimer = null;
    let goAwaySwapTimer = null;
    let playbackIdleWatchdogTimer = null;
    let frozenAudioCheckTimer = null;
    let stateMonitorInterval = null;
    let pendingGoAwayReconnect = false;
    let isServerTurnGenerating = false;
    let isInteractionInProgress = false;
    let serverTurnCompletedWhilePlaying = false;
    let bargeInSpeechMs = 0;
    let lastUserSpeechAtMs = 0;

    let isMicMuted = false;
    let isDockMinimized = false;
    let selectedFemaleVoice = 'Aoede';
    try {
        selectedFemaleVoice = localStorage.getItem(VOICE_PREF_STORAGE_KEY) || 'Aoede';
    } catch (e) {}
    if (!FEMALE_VOICE_PROFILES[selectedFemaleVoice]) selectedFemaleVoice = 'Aoede';

    let micInitPromise = null;
    let micStream = null;
    let inputAudioCtx = null;
    let micSourceNode = null;
    let micProcessorNode = null;
    const micResamplerState = { srcCursor: 0, prevLastSample: 0, hasPrev: false };
    let outputAudioCtx = null;
    let nextPlayTimeSec = 0;
    let bargeInHoldUntilMs = 0;
    const activePlaybackSources = new Set();
    const handoverAudioRingBuffer = [];
    let visualizerAnimId = null;
    let currentMicLevel = 0;
    let isAiSpeakingNow = false;

    let isAutoFollowScreenEnabled = true;
    try {
        isAutoFollowScreenEnabled = localStorage.getItem(AUTO_SCREEN_SYNC_PREF_KEY) !== '0';
    } catch (e) {}
    let isProgrammaticVoiceNavInProgress = false;
    let lastProgrammaticNavAtMs = 0;
    let lastTrustedUserOutsideDockAtMs = 0;
    let lastClientPromptInterruptAtMs = 0;
    let lastDetectedScreenId = '';
    let lastAutoSyncedScreenId = '';
    let manualScreenSyncTimer = null;
    let screenCheckRafPending = false;
    let domScreenObserverBound = false;
    const hookedIframeDocs = typeof WeakSet !== 'undefined' ? new WeakSet() : null;

    // ตัวแปรควบคุมโหมดแชร์จอสดให้ AI (Live Screen Share: Desktop getDisplayMedia + Mobile/App Live Canvas Fallback)
    const SCREEN_SHARE_FRAME_INTERVAL_MS = 1100; // <= 1 FPS ตามมาตรฐาน Gemini Live Video
    const SCREEN_SHARE_MAX_DIM_PX = 1152;
    const SCREEN_SHARE_JPEG_QUALITY = 0.72;
    let isScreenShareActive = false;
    let screenShareMode = 'none'; // 'display_media' | 'app_dom_canvas' | 'none'
    let screenShareStream = null;
    let screenShareVideoEl = null;
    let screenShareCaptureCanvas = null;
    let screenShareFrameTimer = null;
    let screenShareFramesSent = 0;
    let screenShareLastFrameAtMs = 0;
    let screenShareLastDataUrl = '';
    let pendingScreenSharePromptAfterConnect = false;

    try {
        if (window.self === window.top && 'serviceWorker' in navigator && navigator.serviceWorker) {
            navigator.serviceWorker.addEventListener('controllerchange', (ev) => {
                if (!isUserSessionActive && !isLiveConnecting) return;
                ev.stopImmediatePropagation();
                if (!document.getElementById('swUpdateReadyBar')) {
                    const bar = document.createElement('button');
                    bar.type = 'button';
                    bar.id = 'swUpdateReadyBar';
                    bar.onclick = function () { stopPeaLiveVoiceSession(true); window.location.reload(); };
                    bar.className = 'fixed top-3 left-1/2 -translate-x-1/2 z-[1600] bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs px-4 py-2 rounded-full shadow-2xl border-2 border-white';
                    bar.textContent = '⚡ มีอัปเดตเวอร์ชันใหม่ แตะเพื่อรีเฟรชหลังจบการสนทนา';
                    document.body.appendChild(bar);
                }
            }, true);
        }
    } catch (e) {}

    // ========================================================================
    // 0. ระบบป้องกันหน้าจอมือถือดับขณะคุยสด (Screen Wake Lock + Mobile Fallback)
    // ========================================================================
    let voiceWakeLockSentinel = null;
    let voiceWakeLockRequestPending = false;
    let voiceWakeLockFallbackVideo = null;
    let voiceWakeLockFallbackStream = null;
    let voiceWakeLockCanvasTimer = null;

    function isVoiceScreenWakeLockHeld() {
        const sentinelAlive = Boolean(voiceWakeLockSentinel && voiceWakeLockSentinel.released === false);
        const fallbackAlive = Boolean(voiceWakeLockFallbackVideo && !voiceWakeLockFallbackVideo.paused);
        return sentinelAlive || fallbackAlive;
    }

    function startFallbackCanvasKeepAwakeVideo() {
        if (voiceWakeLockFallbackVideo && !voiceWakeLockFallbackVideo.paused) return true;
        try {
            if (!voiceWakeLockFallbackVideo) {
                const canvas = document.createElement('canvas');
                canvas.width = 2;
                canvas.height = 2;
                const ctx2d = canvas.getContext('2d');
                let flip = false;
                if (ctx2d) {
                    ctx2d.fillStyle = '#010101';
                    ctx2d.fillRect(0, 0, 2, 2);
                }
                if (typeof canvas.captureStream !== 'function') return false;

                if (voiceWakeLockCanvasTimer) clearInterval(voiceWakeLockCanvasTimer);
                voiceWakeLockCanvasTimer = setInterval(() => {
                    if (!isUserSessionActive || !ctx2d) return;
                    flip = !flip;
                    ctx2d.fillStyle = flip ? '#010101' : '#020202';
                    ctx2d.fillRect(0, 0, 1, 1);
                }, 15000);

                voiceWakeLockFallbackStream = canvas.captureStream(1);
                const vid = document.createElement('video');
                vid.setAttribute('playsinline', '');
                vid.setAttribute('webkit-playsinline', '');
                vid.setAttribute('muted', '');
                vid.setAttribute('aria-hidden', 'true');
                vid.muted = true;
                vid.playsInline = true;
                vid.loop = true;
                vid.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0.001;pointer-events:none;bottom:0;right:0;z-index:-1;';
                vid.srcObject = voiceWakeLockFallbackStream;
                (document.body || document.documentElement).appendChild(vid);
                voiceWakeLockFallbackVideo = vid;
            }
            const playRes = voiceWakeLockFallbackVideo.play();
            if (playRes && typeof playRes.then === 'function') {
                playRes.then(() => updateMemoryBadgeUI()).catch(() => {});
            }
            return true;
        } catch (e) {
            return false;
        }
    }

    function stopFallbackCanvasKeepAwakeVideo() {
        if (voiceWakeLockCanvasTimer) {
            clearInterval(voiceWakeLockCanvasTimer);
            voiceWakeLockCanvasTimer = null;
        }
        if (voiceWakeLockFallbackVideo) {
            try {
                voiceWakeLockFallbackVideo.pause();
                voiceWakeLockFallbackVideo.srcObject = null;
                voiceWakeLockFallbackVideo.remove();
            } catch (e) {}
            voiceWakeLockFallbackVideo = null;
        }
        if (voiceWakeLockFallbackStream) {
            try {
                voiceWakeLockFallbackStream.getTracks().forEach(t => t.stop());
            } catch (e) {}
            voiceWakeLockFallbackStream = null;
        }
    }

    async function acquireVoiceScreenWakeLock(reason = 'auto') {
        if (!isUserSessionActive) return false;
        if (typeof document !== 'undefined' && document.visibilityState && document.visibilityState !== 'visible') {
            return false;
        }
        if (voiceWakeLockSentinel && voiceWakeLockSentinel.released === false) {
            return true;
        }
        if (voiceWakeLockRequestPending) return false;

        // 1) มาตรฐานหลัก W3C Screen Wake Lock API (Android Chrome / Edge / Samsung / iOS Safari 16.4+ & PWA)
        // ไม่กระทบ AVAudioSession PlayAndRecord จึงไม่กวนไมโครโฟนขณะคุยสดสองทาง
        if (typeof navigator !== 'undefined' && navigator.wakeLock && typeof navigator.wakeLock.request === 'function') {
            voiceWakeLockRequestPending = true;
            try {
                const sentinel = await navigator.wakeLock.request('screen');
                voiceWakeLockRequestPending = false;
                if (!isUserSessionActive) {
                    try { await sentinel.release(); } catch (e) {}
                    return false;
                }
                voiceWakeLockSentinel = sentinel;
                stopFallbackCanvasKeepAwakeVideo();
                sentinel.addEventListener('release', () => {
                    if (voiceWakeLockSentinel === sentinel) {
                        voiceWakeLockSentinel = null;
                    }
                    updateMemoryBadgeUI();
                    if (isUserSessionActive && document.visibilityState === 'visible') {
                        setTimeout(() => {
                            if (isUserSessionActive && document.visibilityState === 'visible' && !voiceWakeLockSentinel) {
                                acquireVoiceScreenWakeLock('sentinel_released').catch(() => {});
                            }
                        }, 350);
                    }
                });
                updateMemoryBadgeUI();
                return true;
            } catch (err) {
                voiceWakeLockRequestPending = false;
                // กรณีเปิดผ่าน In-App Browser (เช่น LINE) หรือเบราว์เซอร์ปฏิเสธสิทธิ์ Wake Lock ให้สลับใช้ Canvas Stream Fallback ทันที
                if (isUserSessionActive && (!document.visibilityState || document.visibilityState === 'visible')) {
                    const okFallback = startFallbackCanvasKeepAwakeVideo();
                    updateMemoryBadgeUI();
                    return okFallback;
                }
                return false;
            }
        }

        // 2) Fallback สำหรับ iOS รุ่นเก่า (< 16.4) หรือ WebView ที่ไม่มี navigator.wakeLock
        const ok = startFallbackCanvasKeepAwakeVideo();
        updateMemoryBadgeUI();
        return ok;
    }

    function releaseVoiceScreenWakeLock() {
        voiceWakeLockRequestPending = false;
        const currentSentinel = voiceWakeLockSentinel;
        voiceWakeLockSentinel = null;
        if (currentSentinel) {
            try { currentSentinel.release().catch(() => {}); } catch (e) {}
        }
        stopFallbackCanvasKeepAwakeVideo();
        updateMemoryBadgeUI();
    }

    ['pointerdown', 'touchend', 'click', 'keydown'].forEach(evName => {
        window.addEventListener(evName, () => {
            if (!isUserSessionActive) return;
            if (outputAudioCtx && (outputAudioCtx.state === 'suspended' || outputAudioCtx.state === 'interrupted')) {
                outputAudioCtx.resume().catch(() => {});
            }
            if (inputAudioCtx && (inputAudioCtx.state === 'suspended' || inputAudioCtx.state === 'interrupted')) {
                inputAudioCtx.resume().catch(() => {});
            }
            if (!isVoiceScreenWakeLockHeld()) {
                acquireVoiceScreenWakeLock('user_gesture').catch(() => {});
            }
        }, { passive: true });
    });

    // ขอ Screen Wake Lock คืนอัตโนมัติทันทีที่ผู้ใช้สลับแอปกลับมาหน้าจอนี้ และปลุกระบบเสียง/WebSocket หากหลุด
    document.addEventListener('visibilitychange', () => {
        if (!isUserSessionActive) return;
        if (document.visibilityState === 'visible') {
            acquireVoiceScreenWakeLock('visibility_restore').catch(() => {});
            if (outputAudioCtx && (outputAudioCtx.state === 'suspended' || outputAudioCtx.state === 'interrupted')) {
                outputAudioCtx.resume().catch(() => {});
            }
            if (inputAudioCtx && (inputAudioCtx.state === 'suspended' || inputAudioCtx.state === 'interrupted')) {
                inputAudioCtx.resume().catch(() => {});
            }
            if (!isLiveConnected && !isLiveConnecting && !isReconnecting) {
                reconnectAttemptCount = Math.min(reconnectAttemptCount, 1);
                reconnectLiveSessionSeamlessly('visibility_restore');
            }
        }
    });

    // ========================================================================
    // 1. ตัวตรวจสอบหน้าจอ (index.html vs page2.html), สิทธิ์บทบาท & Auto-Scroll
    // ========================================================================
    function stopVoiceAutoScroll() {
        while (autoScrollTimers.length > 0) {
            clearTimeout(autoScrollTimers.pop());
        }
        while (autoScrollCleanupFns.length > 0) {
            try { autoScrollCleanupFns.pop()(); } catch (e) {}
        }
    }

    function bindCancelAutoScrollOnUserTouch(targetWin) {
        if (!targetWin || !targetWin.addEventListener) return;
        const onUserScrollIntent = (ev) => {
            if (!ev.isTrusted) return;
            if (ev.target?.closest?.('#peaLiveVoiceDock')) return;
            stopVoiceAutoScroll();
        };
        ['touchmove', 'wheel'].forEach(evName => {
            targetWin.addEventListener(evName, onUserScrollIntent, { passive: true });
        });
        autoScrollCleanupFns.push(() => {
            ['touchmove', 'wheel'].forEach(evName => {
                try { targetWin.removeEventListener(evName, onUserScrollIntent); } catch (e) {}
            });
        });
    }

    function scrollElementSmoothlyInWin(targetWin, selectorOrEl, blockMode = 'center') {
        const w = targetWin || window;
        const doc = w.document;
        if (!doc) return;
        let el = null;
        if (typeof selectorOrEl === 'string') {
            const list = Array.from(doc.querySelectorAll(selectorOrEl));
            el = list.find(node => node.getClientRects && node.getClientRects().length > 0) || list[0] || null;
        } else {
            el = selectorOrEl;
        }
        if (!el) return;
        try {
            el.scrollIntoView({ behavior: 'smooth', block: blockMode, inline: 'nearest' });
        } catch (e) {
            try { el.scrollIntoView(true); } catch (e2) {}
        }
    }

    function runGuidedAutoScrollSequence(targetWin, steps = []) {
        stopVoiceAutoScroll();
        const w = targetWin || window;
        bindCancelAutoScrollOnUserTouch(window);
        if (w !== window) bindCancelAutoScrollOnUserTouch(w);

        steps.forEach(({ selector, el, delayMs = 0, block = 'center', topZero = false }) => {
            const tid = setTimeout(() => {
                if (!isUserSessionActive) return;
                if (topZero) {
                    try { w.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {}
                    return;
                }
                scrollElementSmoothlyInWin(w, selector || el, block);
            }, Math.max(0, Number(delayMs) || 0));
            autoScrollTimers.push(tid);
        });
    }

    function rawGet(key) {
        try {
            const Core = getCore();
            return Core && typeof Core.rawStorageGet === 'function' ? Core.rawStorageGet(key) : localStorage.getItem(key);
        } catch (e) {
            return '';
        }
    }

    function rawSet(key, val) {
        const strVal = String(val ?? '');
        try {
            const Core = getCore();
            if (Core && typeof Core.rawStorageSet === 'function') {
                Core.rawStorageSet(key, strVal);
                return true;
            }
            if (typeof window.safeSaveToLocalStorage === 'function') {
                window.safeSaveToLocalStorage(key, strVal);
                return true;
            }
            localStorage.setItem(key, strVal);
            return true;
        } catch (e) {
            return false;
        }
    }

    function safeEsc(str) {
        if (typeof window.escapeHtmlStr === 'function') return window.escapeHtmlStr(str);
        return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function safeToast(msg) {
        if (typeof window.showToast === 'function') window.showToast(msg);
    }

    // แยกแยะหน้าจอปัจจุบันระหว่าง 'page2' (หน้าปฏิบัติงานช่างภาคสนาม) กับ 'index' (หน้าศูนย์สั่งการหลัก)
    function getCurrentPageKind() {
        if (document.getElementById('mainAppContent')) return 'index';
        if (/(?:^|\/)page2(?:\.html)?$/i.test(location.pathname) ||
            document.getElementById('techLoginScreen') ||
            document.getElementById('jobCardsContainer') ||
            typeof window.switchTechMainTab === 'function') {
            return 'page2';
        }
        return 'index';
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

    function getCurrentUserRole() {
        if (typeof window.isViewerRole === 'function' && window.isViewerRole()) return 'viewer';
        if (typeof window.isCurrentUserAdmin === 'function' && window.isCurrentUserAdmin()) return 'admin';
        const r = String(rawGet('elec_app_current_role') || '').trim().toLowerCase();
        if (r === 'admin' || r === 'user' || r === 'tech' || r === 'viewer') return r;
        return getCurrentPageKind() === 'page2' ? 'tech' : 'user';
    }

    function isViewer() {
        return getCurrentUserRole() === 'viewer';
    }

    // ตารางสิทธิ์รวมศูนย์: ล็อกขอบเขตทั้งระดับหน้าจอ (page2 vs index) และระดับบทบาทบัญชีผู้ใช้
    function getVoiceAccessProfile() {
        const pageKind = getCurrentPageKind();
        const role = getCurrentUserRole();
        const isTechPage = pageKind === 'page2';
        const isMainPage = pageKind === 'index';

        // บัญชีช่าง (tech) มีสิทธิ์ใช้งานเฉพาะหน้า page2.html เท่านั้น ห้ามใช้หน้าศูนย์สั่งการ index.html
        const canAccessCurrentPage = !(isMainPage && role === 'tech');
        const canUseMainCommandTabs = isMainPage && (role === 'admin' || role === 'user' || role === 'viewer');
        const canWriteMainForms = isMainPage && (role === 'admin' || role === 'user');
        const canEditScadaAndPm = (role === 'admin' || role === 'user') && !Boolean(getCore()?.simSandbox?.active);
        const canOperateTechFieldActions = (role === 'admin' || role === 'user' || role === 'tech');
        const isReadOnlyViewer = role === 'viewer';

        let modeBadgeText = '🏢 ศูนย์สั่งการหลัก';
        if (isTechPage) {
            if (isReadOnlyViewer) modeBadgeText = '👁️ หน้าช่าง (ดูอย่างเดียว)';
            else if (role === 'tech') modeBadgeText = '🛠️ โหมดช่างภาคสนาม';
            else modeBadgeText = '🛠️ หน้าปฏิบัติงานช่าง';
        } else if (isReadOnlyViewer) {
            modeBadgeText = '👁️ ศูนย์สั่งการ (ดูอย่างเดียว)';
        } else if (role === 'tech') {
            modeBadgeText = '🔒 เฉพาะสิทธิ์หน้าช่าง';
        }

        return {
            pageKind,
            role,
            isTechPage,
            isMainPage,
            canAccessCurrentPage,
            canUseMainCommandTabs,
            canWriteMainForms,
            canEditScadaAndPm,
            canOperateTechFieldActions,
            isReadOnlyViewer,
            modeBadgeText
        };
    }

    function canEditPmAndScadaSafe() {
        if (!isLoggedIn()) return false;
        const acc = getVoiceAccessProfile();
        if (!acc.canEditScadaAndPm) return false;
        if (typeof window.canCurrentUserEditScada === 'function') {
            return Boolean(window.canCurrentUserEditScada());
        }
        return true;
    }

    function normGroup(raw) {
        if (typeof window.normalizePeaGroupName === 'function') {
            const norm = String(window.normalizePeaGroupName(raw) || '').trim();
            if (!norm || /^(?:admin|all|__admin_all__)$/i.test(norm)) return '';
            return norm;
        }
        let g = String(raw || '').replace(/[\r\n\t]+/g, ' ').trim().replace(/\s+/g, ' ');
        if (!g || /^(?:admin|all|__admin_all__)$/i.test(g)) return '';
        if (/[()[\]{}<>\\\/]/.test(g) || /^\d+$/.test(g)) return '';
        g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/, '$1.')
            .replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/, '$1.')
            .replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/, '$1.');
        return g.trim();
    }

    function isAdminAllMode() {
        const rawCur = String(rawGet('elec_app_current_group') || '').trim();
        const explicit = normGroup(rawCur);
        return getCurrentUserRole() === 'admin' && !explicit;
    }

    function getActiveVoiceGroup() {
        const adminAll = isAdminAllMode();
        const explicit = normGroup(
            rawGet('elec_app_current_group') ||
            (!adminAll && typeof window.getCurrentUserGroup === 'function' ? window.getCurrentUserGroup() : '') ||
            ''
        );
        if (explicit) return explicit;

        if (adminAll) {
            try {
                const uiBranchSel = document.getElementById('pmModalAdminBranchSelect') || document.getElementById('adminBranchFilter');
                const uiPicked = normGroup(uiBranchSel?.value || '');
                if (uiPicked) return uiPicked;
            } catch (e) {}
        } else {
            const savedHints = [
                rawGet('elec_pm_last_group_v1'),
                rawGet('elec_last_logged_group_name')
            ];
            for (let i = 0; i < savedHints.length; i++) {
                const h = normGroup(savedHints[i]);
                if (h) return h;
            }
        }

        try {
            const plans = JSON.parse(rawGet('elec_pm_calendar_plans_v1') || '[]');
            const radarFirst = plans.find(p => p && !p.pmDeleted && !isVoiceEmergencyOutagePlan(p) && p.status !== 'done' && p.pub && p.oz && normGroup(p.ownerGroup));
            const fromPm = normGroup((radarFirst || plans.find(p => p && !p.pmDeleted && normGroup(p.ownerGroup)))?.ownerGroup || '');
            if (fromPm) return fromPm;
        } catch (e) {}

        try {
            const delPins = JSON.parse(rawGet('elec_deleted_labeled_places_map') || '{}');
            const pins = JSON.parse(rawGet('elec_labeled_places_list') || '[]');
            const fromPin = normGroup(pins.find(p => p && p.id && !delPins[p.id] && normGroup(p.ownerGroup))?.ownerGroup || '');
            if (fromPin) return fromPin;
        } catch (e) {}

        return 'กฟส.บึง';
    }

    function isVoiceEmergencyOutagePlan(p) {
        if (!p || typeof p !== 'object') return false;
        if (p.isAutoEmergency === true || p.isEmergency === true || p.isEmergency === 1 || p.isEmergency === '1' || p.isEmergency === 'true') return true;
        const cat = String(p.category || p.planCategory || '').trim().toLowerCase();
        if (cat === 'emergency' || /เหตุฉุกเฉิน|ไฟดับฉุกเฉิน/.test(cat)) return true;
        const pid = String(p.id || '').trim().toLowerCase();
        if (pid.startsWith('emg_')) return true;
        const ts = String(p.timeSlot || p.timeRange || '').trim();
        if (/เหตุฉุกเฉิน|ไฟดับฉุกเฉิน/.test(ts)) return true;
        const t = String(p.pubNote || p.pbn || p.title || '').trim();
        if (t && /เหตุฉุกเฉิน|ไฟดับฉุกเฉิน/.test(t)) return true;
        return false;
    }

    function getVoiceScopeDisplayLabel() {
        return isAdminAllMode() ? 'ทุกสาขา (ALL)' : getActiveVoiceGroup();
    }

    function getGroupApiKey() {
        const sanitizeKey = (v) => String(v || '').replace(/[^\x21-\x7E]/g, '').trim();
        const grp = getActiveVoiceGroup();
        const adminAll = isAdminAllMode();
        const primaryKeyName = `${SHARED_GROUP_AI_KEY_PREFIX}${grp}`;
        try {
            const direct = sanitizeKey(localStorage.getItem(primaryKeyName) || rawGet(primaryKeyName));
            if (direct) return direct;

            if (adminAll) {
                const globalChatKey = sanitizeKey(localStorage.getItem('gemini_api_key') || rawGet('gemini_api_key'));
                if (globalChatKey) return globalChatKey;

                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i) || '';
                    if (k.startsWith(SHARED_GROUP_AI_KEY_PREFIX)) {
                        const candidate = sanitizeKey(localStorage.getItem(k));
                        if (candidate) return candidate;
                    }
                }
            }
        } catch (e) {}
        return '';
    }

    function openKeySetupModalFallback() {
        if (!isLoggedIn()) {
            safeToast('🔐 กรุณาเข้าสู่ระบบก่อนตั้งค่าคีย์ผู้ช่วยเสียงสดค่ะ');
            return;
        }
        if (isViewer()) {
            safeToast('🔒 บัญชีผู้สำรวจ (ดูอย่างเดียว) ไม่สามารถแก้ไขตั้งค่าคีย์ส่วนกลางของกลุ่มได้ค่ะ');
            return;
        }
        if (typeof window.openPmAiKeyModal === 'function') {
            window.openPmAiKeyModal(false);
            const pmKeyModal = document.getElementById('pmAiKeyConfigModal');
            if (pmKeyModal) pmKeyModal.style.setProperty('z-index', '1510', 'important');
            return;
        }
        if (typeof window.openApiKeyModal === 'function') {
            window.openApiKeyModal();
            const mainKeyModal = document.getElementById('apiKeyModal');
            if (mainKeyModal) mainKeyModal.style.setProperty('z-index', '1510', 'important');
            return;
        }
        safeToast('⚠️ กรุณาตั้งค่า Gemini API Key ประจำกลุ่มในหน้าปฏิทินแผนงาน PM ก่อนใช้งานเสียงสดค่ะ');
    }

    // แยกคลังความจำ sessionResumption ตามหน้า (index vs page2) + สิทธิ์บทบาท + สาขา เพื่อไม่ให้ความจำข้ามหน้าปนกัน
    function getResumptionStorageKey(scopeOpt) {
        const acc = getVoiceAccessProfile();
        const scope = String(scopeOpt || getVoiceScopeDisplayLabel() || 'กฟส.บึง').trim();
        return `${RESUME_STATE_STORAGE_PREFIX}${acc.pageKind}__${acc.role}__${scope}`;
    }

    function loadValidResumptionState(targetModel = '') {
        try {
            const raw = sessionStorage.getItem(getResumptionStorageKey());
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed.handle !== 'string' || !parsed.handle.trim()) return null;
            if (Date.now() - Number(parsed.savedAtMs || 0) > RESUME_HANDLE_TTL_MS) {
                sessionStorage.removeItem(getResumptionStorageKey());
                return null;
            }
            if (parsed.voiceName && parsed.voiceName !== selectedFemaleVoice) return null;
            if (targetModel && parsed.modelName && parsed.modelName !== targetModel) return null;
            return parsed;
        } catch (e) {
            return null;
        }
    }

    function saveResumptionHandleState(newHandle, modelName) {
        const clean = String(newHandle || '').trim();
        if (!clean) return;
        try {
            sessionStorage.setItem(getResumptionStorageKey(), JSON.stringify({
                handle: clean,
                modelName: modelName || activeConnectedModel || '',
                voiceName: selectedFemaleVoice,
                savedAtMs: Date.now()
            }));
            updateMemoryBadgeUI();
        } catch (e) {}
    }

    function clearResumptionHandleState(scopeOpt) {
        try { sessionStorage.removeItem(getResumptionStorageKey(scopeOpt)); } catch (e) {}
        updateMemoryBadgeUI();
    }

    function disposeWebSocketCleanly(ws, reason = 'closed') {
        if (!ws) return;
        ws._peaDisposed = true;
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        try {
            if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
                ws.close(1000, reason);
            }
        } catch (e) {}
    }

    function discardTab1DemoBackup() {
        tab1DemoBackup = null;
    }

    function ensureTab1ManualEditGuardBound() {
        if (tab1GuardBound) return;
        const formEl = document.getElementById('sortable-tab1');
        if (!formEl) return;
        tab1GuardBound = true;
        const onUserTouchForm = (ev) => {
            if (ev.isTrusted && !isApplyingTab1DemoFill && tab1DemoBackup) {
                discardTab1DemoBackup();
            }
        };
        formEl.addEventListener('input', onUserTouchForm, true);
        formEl.addEventListener('change', onUserTouchForm, true);
        document.querySelectorAll('button[onclick*="saveAndCopyFault"]').forEach(btn => {
            btn.addEventListener('click', () => discardTab1DemoBackup(), true);
        });
    }

    function snapshotTab1BeforeDemo() {
        ensureTab1ManualEditGuardBound();
        if (tab1DemoBackup || !document.getElementById('sortable-tab1')) return;
        if (rawGet('elec_editing_fault_id')) return;
        const values = {};
        TAB1_DEMO_FIELD_IDS.forEach(id => {
            const el = document.getElementById(id);
            if (el) values[id] = el.value;
        });
        const stDisp = document.getElementById('stationTypeDisplay');
        let rawDraft = null;
        try { rawDraft = localStorage.getItem('elec_draft_tab1_fault'); } catch (e) {}
        tab1DemoBackup = {
            values,
            stationDispText: stDisp ? stDisp.textContent : '',
            stationDispCls: stDisp ? stDisp.className : '',
            rawDraft,
            wasTimeManual: Boolean(window.isTimeManuallyEdited)
        };
    }

    function restoreTab1DemoBackupIfNeeded() {
        if (!tab1DemoBackup) return;
        const snap = tab1DemoBackup;
        tab1DemoBackup = null;
        if (!document.getElementById('sortable-tab1') || rawGet('elec_editing_fault_id')) return;
        isApplyingTab1DemoFill = true;
        try {
            const sysEl = document.getElementById('systemSelect');
            if (sysEl && snap.values.systemSelect !== undefined) {
                sysEl.value = snap.values.systemSelect;
                window.updateCircuitDropdown?.();
            }
            TAB1_DEMO_FIELD_IDS.forEach(id => {
                if (id === 'systemSelect') return;
                const el = document.getElementById(id);
                if (el && snap.values[id] !== undefined) el.value = snap.values[id];
            });
            const stDisp = document.getElementById('stationTypeDisplay');
            if (stDisp && snap.stationDispText) {
                stDisp.textContent = snap.stationDispText;
                if (snap.stationDispCls) stDisp.className = snap.stationDispCls;
            }
            try {
                if (snap.rawDraft !== null && snap.rawDraft !== undefined) {
                    localStorage.setItem('elec_draft_tab1_fault', snap.rawDraft);
                } else {
                    localStorage.removeItem('elec_draft_tab1_fault');
                }
            } catch (e) {}
            if ('isTimeManuallyEdited' in window) {
                window.isTimeManuallyEdited = snap.wasTimeManual;
            }
            if (!snap.values.gpsInput && typeof window.updateMapPreviewTab1 === 'function') {
                window.updateMapPreviewTab1(null);
            }
            window.checkAndRenderFormScadaWarnings?.();
        } catch (e) {} finally {
            isApplyingTab1DemoFill = false;
        }
    }

    function normalizeVoiceRadarBranchName(raw) {
        let g = String(raw || '')
            .replace(/[\u200B-\u200D\uFEFF\r\n\t]+/g, ' ')
            .trim()
            .replace(/\s+/g, ' ');
        if (!g || g.toLowerCase() === 'admin' || g.toUpperCase() === 'all' || g === '__ADMIN_ALL__') return 'กฟส.บึง';
        g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/, '$1.')
             .replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/, '$1.')
             .replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/, '$1.');
        return g.trim() || 'กฟส.บึง';
    }

    function getPublicOutageRadarUrl(forIframePreview = false) {
        const grp = normalizeVoiceRadarBranchName(getActiveVoiceGroup());
        const grpParam = encodeURIComponent(grp);
        try {
            const base = new URL('./outage-map.html', window.location.href);
            const cleanShareUrl = `${base.origin}${base.pathname}?g=${grpParam}`;
            return forIframePreview ? `${cleanShareUrl}&_pv=1` : cleanShareUrl;
        } catch (e) {
            return forIframePreview ? `outage-map.html?g=${grpParam}&_pv=1` : `outage-map.html?g=${grpParam}`;
        }
    }

    function copyPeaLivePublicRadarLink() {
        if (!isAdminAllMode() && typeof window.copyPublicOutageMapLink === 'function') {
            window.copyPublicOutageMapLink();
            return;
        }
        const grp = normalizeVoiceRadarBranchName(getActiveVoiceGroup());
        const url = getPublicOutageRadarUrl(false);
        const msg = `📡 แผนที่ตรวจสอบพื้นที่แผนดับไฟล่วงหน้า (${grp})\nตรวจสอบพิกัดบ้านหรือสถานประกอบการของคุณได้ที่:\n${url}`;
        if (typeof window.copyTextToClipboard === 'function') {
            window.copyTextToClipboard(msg, '📋 คัดลอกลิงก์เรดาร์ตรวจสอบไฟดับสำหรับผู้ใช้ไฟแล้ว!');
        } else if (navigator.clipboard) {
            navigator.clipboard.writeText(msg).then(() => safeToast('📋 คัดลอกลิงก์เรดาร์ตรวจสอบไฟดับสำหรับผู้ใช้ไฟแล้ว!')).catch(() => {});
        }
    }

    function openPeaLivePublicRadarPreview(activeZonesCount = 0) {
        const grp = normalizeVoiceRadarBranchName(getActiveVoiceGroup());
        const safeIframeUrl = getPublicOutageRadarUrl(true);
        const displayShareUrl = getPublicOutageRadarUrl(false);
        // ล้างแคชชั่วคราว 45 วินาทีของหน้าเรดาร์เพื่อให้พรีวิวแสดงแผนที่เพิ่งบันทึกใหม่ทันทีเสมอ
        try {
            const bkk = new Date(Date.now() + 7 * 3600000);
            const todayIso = `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth() + 1).padStart(2, '0')}-${String(bkk.getUTCDate()).padStart(2, '0')}`;
            sessionStorage.removeItem(`pea_pub_plans_${todayIso}_${grp}`);
        } catch (e) {}
        let modal = document.getElementById('peaLivePublicRadarModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'peaLivePublicRadarModal';
            modal.className = 'fixed inset-0 z-[1450] hidden bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-0 pb-[62px] sm:p-4';
            modal.onclick = (e) => { if (e.target === modal) closePeaLivePublicRadarPreview(); };
            modal.innerHTML = `
                <div class="bg-slate-900 text-white rounded-none sm:rounded-3xl shadow-2xl w-full max-w-5xl h-full sm:h-[88dvh] overflow-hidden flex flex-col border-0 sm:border-2 sm:border-rose-400/80">
                    <div class="px-3.5 pb-2.5 pt-[max(0.65rem,env(safe-area-inset-top))] sm:py-2.5 bg-gradient-to-r from-rose-700 via-pink-700 to-indigo-900 flex flex-wrap items-center justify-between gap-2 shrink-0">
                        <div class="flex items-center gap-2 min-w-0">
                            <span class="w-2.5 h-2.5 rounded-full bg-amber-300 animate-ping shrink-0"></span>
                            <div class="min-w-0">
                                <div class="text-xs sm:text-sm font-extrabold truncate flex items-center gap-1.5">
                                    <span>📡 แผนที่เรดาร์ตรวจสอบไฟดับสำหรับผู้ใช้ไฟ</span>
                                    <span id="peaLiveRadarGrpBadge" class="bg-black/30 text-amber-300 px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0"></span>
                                </div>
                                <div id="peaLiveRadarSubHint" class="text-[10px] text-rose-100 truncate">มุมมองเรดาร์สาธารณะ — ผู้ใช้ไฟกดเช็กพิกัด GPS บ้านตนเองได้ทันทีโดยไม่ต้องล็อกอิน</div>
                            </div>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0 ml-auto">
                            <button type="button" onclick="copyPeaLivePublicRadarLink()" class="bg-white/15 hover:bg-white/25 text-white px-2.5 py-1 rounded-xl text-[11px] font-extrabold border border-white/25">🔗 คัดลอกลิงก์</button>
                            <a id="peaLiveRadarExtLink" href="#" target="_blank" rel="noopener noreferrer" class="bg-amber-400 hover:bg-amber-300 text-slate-950 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow">↗ เปิดแท็บเต็ม</a>
                            <button type="button" onclick="closePeaLivePublicRadarPreview()" class="bg-rose-600 hover:bg-rose-700 text-white px-3 py-1 rounded-xl text-[11px] font-extrabold border border-white/50 shadow">✕ ปิด</button>
                        </div>
                    </div>
                    <iframe id="peaLivePublicRadarIframe" src="about:blank" allow="geolocation" title="แผนที่เรดาร์ตรวจสอบพื้นที่ไฟดับสำหรับประชาชน" class="w-full flex-1 bg-slate-950 border-0"></iframe>
                </div>
            `;
            document.body.appendChild(modal);
        }

        const grpBadge = document.getElementById('peaLiveRadarGrpBadge');
        if (grpBadge) grpBadge.textContent = `🏢 ${grp}`;
        const extLink = document.getElementById('peaLiveRadarExtLink');
        if (extLink) extLink.href = displayShareUrl;
        const subHint = document.getElementById('peaLiveRadarSubHint');
        if (subHint) {
            subHint.textContent = activeZonesCount > 0
                ? `🟢 กำลังแสดงโซนแผนดับไฟจริงของ ${grp} (${activeZonesCount} โซน) • ผู้ใช้ไฟกดเช็ก GPS บ้านตนเองได้ทันที`
                : `💡 หน้าเว็บจริงสำหรับประชาชน (${grp}) • เมื่อเปิดสวิตช์เรดาร์ในแผน PM โซนสีแดงจะแสดงให้ผู้ใช้ไฟเช็กพิกัดทันที`;
        }

        const iframe = document.getElementById('peaLivePublicRadarIframe');
        if (iframe) {
            if (iframe.getAttribute('data-loaded-radar') !== safeIframeUrl) {
                iframe.src = safeIframeUrl;
                iframe.setAttribute('data-loaded-radar', safeIframeUrl);
            } else {
                try { iframe.contentWindow?.loadOutagePlans?.(true, true); } catch (e) {}
            }
        }
        modal.classList.remove('hidden');
    }

    function closePeaLivePublicRadarPreview() {
        const modal = document.getElementById('peaLivePublicRadarModal');
        if (modal && !modal.classList.contains('hidden')) {
            modal.classList.add('hidden');
        }
        const iframe = document.getElementById('peaLivePublicRadarIframe');
        if (iframe && iframe.getAttribute('src') !== 'about:blank') {
            iframe.src = 'about:blank';
            iframe.removeAttribute('data-loaded-radar');
        }
    }

    function cleanSlotText(s) {
        return String(s || '09.00-15.00').replace(/\s*น\.?\s*$/g, '').trim();
    }

    function buildSampleAnnouncementTextForVoice(grp, styleMode = 'facebook') {
        const radarUrl = getPublicOutageRadarUrl(false);
        const dStr = new Date().toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
        const places = `ชุมชนและสถานประกอบการในรัศมีเรดาร์ 350 เมตร, หอพักและหมู่บ้านริมแนวสายส่ง (${grp})`;
        const cause = 'ปรับปรุงสายแรงสูง 22kV และตัดรอนกิ่งไม้ใกล้แนวสายเพื่อป้องกันกระแสไฟฟ้าขัดข้อง';
        if (styleMode === 'line') {
            return [
                `⚡ แจ้งแผนดับไฟปฏิบัติงาน (${grp})`,
                `🗓️ ${dStr}`,
                `⏰ เวลา 09.00-15.00 น. (โดยประมาณ)`,
                `🛠️ สาเหตุ: ${cause}`,
                `📍 พื้นที่ไฟดับ: ${places}`,
                `📡 เช็กพิกัดบ้านในเขตไฟดับได้ที่:`,
                radarUrl,
                `🙏 ขออภัยในความไม่สะดวก (หากเสร็จก่อนกำหนดจะจ่ายไฟทันทีครับ)`
            ].join('\n');
        }
        return [
            `📢 ประชาสัมพันธ์แจ้งแผนดับกระแสไฟฟ้าชั่วคราว`,
            `🏢 การไฟฟ้าส่วนภูมิภาค (${grp})`,
            `━━━━━━━━━━━━━━━━━━`,
            `🗓️ วันที่ : ${dStr}`,
            `⏰ เวลา : ${cleanSlotText('09.00-15.00')} น. (โดยประมาณ)`,
            `🛠️ งานที่ปฏิบัติ : ${cause}`,
            ``,
            `📍 พื้นที่ได้รับผลกระทบ (บริเวณไฟดับ) :`,
            places,
            ``,
            `📡 แผนที่ตรวจสอบพื้นที่แผนดับไฟล่วงหน้า`,
            `ตรวจสอบพิกัดบ้านหรือที่ทำงานของคุณได้ที่ :`,
            radarUrl,
            `━━━━━━━━━━━━━━━━━━`,
            `🙏 การไฟฟ้าส่วนภูมิภาค (${grp}) ขออภัยในความไม่สะดวกมา ณ ที่นี้ ทั้งนี้หากปฏิบัติงานแล้วเสร็จก่อนกำหนด จะดำเนินการจ่ายกระแสไฟฟ้าให้ตามปกติทันทีครับ`
        ].join('\n');
    }

    function closeVoiceOpenedPmDraftOnly() {
        document.getElementById('peaVoiceDemoPmPreviewCard')?.remove();
        const annModal = document.getElementById('pmPublicAnnounceModal');
        if (annModal) {
            annModal.style.zIndex = '';
            delete annModal.dataset.voiceDemoFallback;
            if (!annModal.classList.contains('hidden')) {
                window.closePmPublicAnnounceModal?.();
                annModal.classList.add('hidden');
            }
        }
        const formModal = document.getElementById('pmPlanFormModal');
        if (openedPmDraftByVoice) {
            openedPmDraftByVoice = false;
            if (formModal && !formModal.classList.contains('hidden') && formModal.dataset.voiceDemoDraft === '1') {
                delete formModal.dataset.voiceDemoDraft;
                window.closePmPlanFormModal?.(true);
            }
        } else if (formModal?.dataset.voiceDemoDraft) {
            delete formModal.dataset.voiceDemoDraft;
        }
    }

    function closeVoiceOpenedPmAndRadarModals() {
        closePeaLivePublicRadarPreview();
        closeVoiceOpenedPmDraftOnly();
        window.closePmLiveRadarStatusModal?.();
        openedPmCalendarByVoice = false;
        const calModal = document.getElementById('pmCalendarModal');
        if (calModal) calModal.style.zIndex = '';
        window.closePmCalendarModal?.();
    }

    function pickRepresentativeBranchCoord() {
        const grp = getActiveVoiceGroup();
        const adminAll = isAdminAllMode();
        const parseGpsPair = (raw) => {
            const m = String(raw || '').match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{2,3}\.\d{3,})/);
            if (!m) return null;
            const la = parseFloat(m[1]), lo = parseFloat(m[2]);
            return (!isNaN(la) && !isNaN(lo)) ? { lat: Number(la.toFixed(6)), lon: Number(lo.toFixed(6)) } : null;
        };
        try {
            const plans = JSON.parse(rawGet('elec_pm_calendar_plans_v1') || '[]');
            const pWithCoord = plans.find(p => p && !p.pmDeleted && (adminAll || (normGroup(p.ownerGroup) || 'กฟส.บึง') === grp) && !isNaN(parseFloat(p.lat)) && !isNaN(parseFloat(p.lon)));
            if (pWithCoord) return { lat: Number(parseFloat(pWithCoord.lat).toFixed(6)), lon: Number(parseFloat(pWithCoord.lon).toFixed(6)) };
        } catch (e) {}
        try {
            const delPins = JSON.parse(rawGet('elec_deleted_labeled_places_map') || '{}');
            const pins = JSON.parse(rawGet('elec_labeled_places_list') || '[]');
            const pin = pins.find(p => p?.id && !delPins[p.id] && (adminAll || (normGroup(p.ownerGroup) || 'กฟส.บึง') === grp) && !isNaN(parseFloat(p.lat)) && !isNaN(parseFloat(p.lon)));
            if (pin) return { lat: Number(parseFloat(pin.lat).toFixed(6)), lon: Number(parseFloat(pin.lon).toFixed(6)) };
        } catch (e) {}
        const delJobsMap = (() => {
            try { return JSON.parse(rawGet('elec_deleted_jobs_registry') || '{}') || {}; } catch (e) { return {}; }
        })();
        for (const sk of ['fault_reports_all', 'elecReportsComplete_all']) {
            try {
                const jobs = JSON.parse(rawGet(sk) || '[]');
                for (let i = 0; i < jobs.length; i++) {
                    const j = jobs[i];
                    const jk = String(j?.timestamp || j?.dateTimeSaved || '');
                    if (!j || j.deleted || (jk && delJobsMap[jk]) || (!adminAll && (normGroup(j.ownerGroup) || 'กฟส.บึง') !== grp)) continue;
                    const parsed = parseGpsPair(j.gps || j.techReport?.fieldGps || '');
                    if (parsed) return parsed;
                }
            } catch (e) {}
        }
        if (adminAll || grp === 'กฟส.บึง') {
            try {
                const tambons = JSON.parse(rawGet('tambonCoordinates_custom') || '{}');
                const firstTb = Object.values(tambons)[0];
                if (firstTb && !isNaN(parseFloat(firstTb.lat)) && !isNaN(parseFloat(firstTb.lon))) {
                    return { lat: Number(parseFloat(firstTb.lat).toFixed(6)), lon: Number(parseFloat(firstTb.lon).toFixed(6)) };
                }
            } catch (e) {}
        }
        if (!document.getElementById('mainAppContent')) {
            const kc = window.lastKnownTechCoords;
            if (kc && !isNaN(parseFloat(kc.lat)) && !isNaN(parseFloat(kc.lon ?? kc.lng))) {
                return { lat: Number(parseFloat(kc.lat).toFixed(6)), lon: Number(parseFloat(kc.lon ?? kc.lng).toFixed(6)) };
            }
        }
        return { lat: 13.1361, lon: 101.0322 };
    }

    function getAnyScadaWindowRef() {
        if (!document.getElementById('mainAppContent')) return window;
        const iframe = document.getElementById('leftBrowserIframe');
        if (iframe?.contentWindow) {
            try {
                const srcAttr = iframe.getAttribute('src') || '';
                if (/page2(?:\.html)?/i.test(srcAttr) || iframe.contentWindow.__labeledLeafletMap) {
                    return iframe.contentWindow;
                }
            } catch (e) {}
        }
        return null;
    }

    function clearDemoFaultHighlightLayer(scadaWinOpt) {
        if (!demoFaultHighlightLayer) return;
        try { demoFaultHighlightLayer.remove?.(); } catch (e) {}
        try {
            const w = scadaWinOpt || getAnyScadaWindowRef() || window;
            w?.__labeledLeafletMap?.removeLayer?.(demoFaultHighlightLayer);
        } catch (e) {}
        demoFaultHighlightLayer = null;
    }

    function exitVoiceActivatedSimModeIfNeeded(scadaWinOpt) {
        clearDemoFaultHighlightLayer(scadaWinOpt);
        if (!activatedSimByVoice) return;
        activatedSimByVoice = false;
        const targets = [scadaWinOpt, getAnyScadaWindowRef(), window].filter(Boolean);
        const seen = new Set();
        targets.forEach(w => {
            if (seen.has(w)) return;
            seen.add(w);
            try {
                const isSimOn = Boolean(w.PeaCore?.simSandbox?.active || w.document?.body?.classList.contains('scada-sim-active'));
                if (!isSimOn) return;
                if (typeof w.toggleScadaSimMode === 'function') {
                    w.toggleScadaSimMode(false);
                } else {
                    w.document?.getElementById('btnToggleScadaSimMode')?.click();
                }
            } catch (e) {}
        });
    }

    function closeVoiceOpenedLeftDockIfNeeded() {
        stopVoiceAutoScroll();
        exitVoiceActivatedSimModeIfNeeded();
        restoreTab1DemoBackupIfNeeded();
        if (openedLeftDockByVoice) {
            openedLeftDockByVoice = false;
            if (typeof window.closeLeftWebBrowser === 'function') {
                window.closeLeftWebBrowser();
            } else {
                const dock = document.getElementById('leftBrowserDock');
                dock?.classList.remove('mobile-force-open', 'flex');
                dock?.classList.add('hidden');
                const retBar = document.getElementById('mobileScadaReturnBar');
                retBar?.classList.remove('flex');
                retBar?.classList.add('hidden');
            }
        }
    }

    const VOICE_SWITCHABLE_SCADA_TYPES = new Set(['RC', 'CB', 'VB', 'VS', 'VSC', 'S', 'DF', 'GEN']);

    function isVoiceSwitchablePin(pin) {
        if (!pin?.id || !pin.scadaNode) return false;
        const eqT = String(pin.scadaNode.t || '').trim().toUpperCase();
        return VOICE_SWITCHABLE_SCADA_TYPES.has(eqT);
    }

    function isVoicePinLotoLocked(pin) {
        return Boolean(String(pin?.scadaNode?.loto || '').trim());
    }

    function isVoiceExplicitTiePin(pin) {
        if (!isVoiceSwitchablePin(pin)) return false;
        const nd = pin.scadaNode || {};
        const eqT = String(nd.t || '').trim().toUpperCase();
        const hay = `${pin.name || ''} ${nd.id || ''} ${nd.fd || ''} ${nd.lk || ''}`;
        return eqT === 'VSC' || /tie|สวิตช์พ่วง|จุดพ่วง/i.test(hay);
    }

    function isVoiceTieCandidatePin(pin) {
        if (!isVoiceSwitchablePin(pin)) return false;
        const nd = pin.scadaNode || {};
        return isVoiceExplicitTiePin(pin) || nd.st === 'O' || nd.currentState === 'open';
    }

    function buildVoiceSyntheticScadaDemoPins(centerCoord, ownerGroup) {
        const baseLat = Number.isFinite(Number(centerCoord?.lat)) ? Number(centerCoord.lat) : 13.1361;
        const baseLon = Number.isFinite(Number(centerCoord?.lon)) ? Number(centerCoord.lon) : 101.0322;
        const grp = normGroup(ownerGroup) || 'กฟส.บึง';
        const stamp = new Date().toISOString();
        const r6 = n => Number(Number(n).toFixed(6));

        const cbF1Id = 'eqp_voicedemo_cb_f1';
        const rc01Id = 'eqp_voicedemo_rc_01';
        const vs02Id = 'eqp_voicedemo_vs_02';
        const tr01Id = 'eqp_voicedemo_tr_01';
        const tie01Id = 'eqp_voicedemo_tie_01';
        const cbF2Id = 'eqp_voicedemo_cb_f2';

        return [
            {
                id: cbF1Id,
                name: '[สาธิต] สถานีไฟฟ้าหลัก CB-F1',
                lat: r6(baseLat - 0.025),
                lon: r6(baseLon - 0.029),
                colorKey: 'red',
                ownerGroup: grp,
                updatedAt: stamp,
                scadaNode: { t: 'CB', st: 'C', id: 'CB-F1', fd: 'F1' },
                scadaLines: [{ to: rc01Id, fd: 'F1', col: '#ef4444', sp: 'SAC 185', st: 'oh', w: [[r6(baseLat - 0.021), r6(baseLon - 0.028)], [r6(baseLat - 0.017), r6(baseLon - 0.021)]] }]
            },
            {
                id: rc01Id,
                name: '[สาธิต] รีคลอสเซอร์ต้นสาย RC-01',
                lat: r6(baseLat - 0.013),
                lon: r6(baseLon - 0.015),
                colorKey: 'orange',
                ownerGroup: grp,
                updatedAt: stamp,
                scadaNode: { t: 'RC', st: 'C', id: 'RC-01', fd: 'F1' },
                scadaLines: [{ to: vs02Id, fd: 'F1', col: '#ef4444', sp: 'SAC 185', st: 'oh', w: [[r6(baseLat - 0.008), r6(baseLon - 0.013)], [r6(baseLat - 0.004), r6(baseLon - 0.006)]] }]
            },
            {
                id: vs02Id,
                name: '[สาธิต] สวิตช์ตัดตอน VS-02 (กั้นโซนฟอลต์)',
                lat: r6(baseLat),
                lon: r6(baseLon),
                colorKey: 'green',
                ownerGroup: grp,
                updatedAt: stamp,
                scadaNode: { t: 'VS', st: 'C', id: 'VS-02', fd: 'F1' },
                scadaLines: [{ to: tr01Id, fd: 'F1', col: '#ef4444', sp: 'SAC 120', st: 'oh', w: [[r6(baseLat + 0.005), r6(baseLon + 0.003)], [r6(baseLat + 0.009), r6(baseLon + 0.010)]] }]
            },
            {
                id: tr01Id,
                name: '[สาธิต] หม้อแปลงจำหน่าย TR-160kVA (ปลายสาย F1)',
                lat: r6(baseLat + 0.012),
                lon: r6(baseLon + 0.014),
                colorKey: 'purple',
                ownerGroup: grp,
                updatedAt: stamp,
                scadaNode: { t: 'TR', st: 'C', id: 'TR-160', fd: 'F1' },
                scadaLines: [{ to: tie01Id, fd: 'F1', col: '#ef4444', sp: 'SAC 120', st: 'oh', w: [[r6(baseLat + 0.016), r6(baseLon + 0.016)]] }]
            },
            {
                id: tie01Id,
                name: '[สาธิต] สวิตช์พ่วง TIE-01 (ปกติปลด F1↔F2)',
                lat: r6(baseLat + 0.019),
                lon: r6(baseLon + 0.022),
                colorKey: 'yellow',
                ownerGroup: grp,
                updatedAt: stamp,
                scadaNode: {
                    t: 'VSC',
                    st: 'O',
                    id: 'TIE-01',
                    fd: 'TIE',
                    lk: 'จุดสับพ่วงจ่ายไฟย้อนระหว่างวงจร F1 ↔ F2 (ตรวจสอบปลด VS-02 กั้นโซนฟอลต์ก่อนสับ)'
                },
                scadaLines: []
            },
            {
                id: cbF2Id,
                name: '[สาธิต] สถานีไฟฟ้าข้างเคียง CB-F2 (วงจรสำรอง)',
                lat: r6(baseLat + 0.027),
                lon: r6(baseLon + 0.031),
                colorKey: 'blue',
                ownerGroup: grp,
                updatedAt: stamp,
                scadaNode: { t: 'CB', st: 'C', id: 'CB-F2', fd: 'F2' },
                scadaLines: [{ to: tie01Id, fd: 'F2', col: '#0ea5e9', sp: 'SAC 185', st: 'oh', w: [[r6(baseLat + 0.024), r6(baseLon + 0.025)]] }]
            }
        ];
    }

    async function awaitScadaIdbHydration(w) {
        if (w?.PeaIdbStore?.ready) {
            try {
                await Promise.race([
                    w.PeaIdbStore.ready,
                    new Promise(r => setTimeout(r, 900))
                ]);
            } catch (e) {}
        }
    }

    async function ensureScadaMapWindowReady() {
        setDockMinimized(true);
        closeVoiceOpenedPmAndRadarModals();
        const isMainPage = Boolean(document.getElementById('mainAppContent'));

        if (!isMainPage) {
            window.switchTechMainTab?.('map');
            for (let i = 0; i < 25; i++) {
                if (window.__labeledLeafletMap) {
                    await awaitScadaIdbHydration(window);
                    try { window.__labeledLeafletMap.invalidateSize(); } catch (e) {}
                    return window;
                }
                await new Promise(r => setTimeout(r, 150));
            }
            await awaitScadaIdbHydration(window);
            return window;
        }

        const leftDockEl = document.getElementById('leftBrowserDock');
        const iframe = document.getElementById('leftBrowserIframe');
        const isAlreadyScada = leftDockEl && !leftDockEl.classList.contains('hidden') && /page2(?:\.html)?/i.test(iframe?.getAttribute('src') || '');

        if (!isAlreadyScada) {
            if (!leftDockEl || leftDockEl.classList.contains('hidden')) {
                openedLeftDockByVoice = true;
            }
            window.switchTab?.('tab1');
            window.openScadaDiagramWorkspace?.();
        }

        let switchedTabOnce = false;
        for (let i = 0; i < 36; i++) {
            const fEl = document.getElementById('leftBrowserIframe');
            try {
                const cw = fEl?.contentWindow;
                if (cw && cw.document?.readyState === 'complete') {
                    if (!switchedTabOnce && typeof cw.switchTechMainTab === 'function') {
                        switchedTabOnce = true;
                        cw.switchTechMainTab('map');
                    }
                    if (cw.__labeledLeafletMap) {
                        await awaitScadaIdbHydration(cw);
                        cw.__labeledLeafletMap.invalidateSize?.();
                        return cw;
                    }
                }
            } catch (e) {}
            await new Promise(r => setTimeout(r, 150));
        }
        const fallbackWin = document.getElementById('leftBrowserIframe')?.contentWindow || null;
        await awaitScadaIdbHydration(fallbackWin);
        return fallbackWin;
    }

    function getBranchScadaPinsFromWin(scadaWin) {
        const grp = getActiveVoiceGroup();
        const adminAll = isAdminAllMode();
        const w = scadaWin || window;
        try {
            const rawDel = w.PeaCore?.rawStorageGet ? w.PeaCore.rawStorageGet('elec_deleted_labeled_places_map') : rawGet('elec_deleted_labeled_places_map');
            const delMap = JSON.parse(rawDel || '{}');
            let list = [];
            if (w.PeaCore?.simSandbox?.active && w.localStorage) {
                list = JSON.parse(w.localStorage.getItem('elec_labeled_places_list') || '[]');
            } else {
                const rawPins = w.PeaCore?.rawStorageGet ? w.PeaCore.rawStorageGet('elec_labeled_places_list') : rawGet('elec_labeled_places_list');
                list = JSON.parse(rawPins || '[]');
            }
            const allValid = list.filter(p => p?.id && !delMap[p.id] && p.scadaNode);
            if (adminAll) {
                const preferred = allValid.filter(p => (normGroup(p.ownerGroup) || 'กฟส.บึง') === grp);
                return preferred.length > 0 ? preferred : allValid;
            }
            return allValid.filter(p => (normGroup(p.ownerGroup) || 'กฟส.บึง') === grp);
        } catch (e) {
            return [];
        }
    }

    async function ensureVoiceSimSandboxAndEquipment(scadaWin) {
        const checkSimActive = () => Boolean(
            scadaWin?.PeaCore?.simSandbox?.active ||
            scadaWin?.document?.body?.classList.contains('scada-sim-active')
        );

        if (!checkSimActive()) {
            if (typeof scadaWin.toggleScadaSimMode === 'function') {
                scadaWin.toggleScadaSimMode(true, true, true);
                activatedSimByVoice = true;
            } else {
                const simBtn = scadaWin.document?.getElementById('btnToggleScadaSimMode');
                if (simBtn) {
                    simBtn.click();
                    activatedSimByVoice = true;
                }
            }
            await new Promise(r => setTimeout(r, 180));
            if (!checkSimActive() && typeof scadaWin.toggleScadaSimMode === 'function') {
                scadaWin.toggleScadaSimMode(true, true, true);
                activatedSimByVoice = true;
                await new Promise(r => setTimeout(r, 180));
            }
        }

        const simActive = checkSimActive();
        let pins = getBranchScadaPinsFromWin(scadaWin);
        let seededDemo = false;

        if (simActive && pins.filter(isVoiceSwitchablePin).length === 0) {
            const demoPins = buildVoiceSyntheticScadaDemoPins(pickRepresentativeBranchCoord(), getActiveVoiceGroup());
            if (typeof scadaWin.seedScadaDemoTopologyInSim === 'function') {
                seededDemo = Boolean(scadaWin.seedScadaDemoTopologyInSim(demoPins));
            } else if (scadaWin.PeaCore?.simSandbox?.active && scadaWin.localStorage) {
                try {
                    const existing = JSON.parse(scadaWin.localStorage.getItem('elec_labeled_places_list') || '[]');
                    const merged = [...existing, ...demoPins];
                    const jsonStr = JSON.stringify(merged);
                    scadaWin.PeaCore.simSandbox.workingJson = jsonStr;
                    scadaWin.localStorage.setItem('elec_labeled_places_list', jsonStr);
                    scadaWin.renderLabeledPlacesList?.(true);
                    seededDemo = true;
                } catch (e) {}
            }
            if (seededDemo) {
                await new Promise(r => setTimeout(r, 220));
                try { scadaWin.fitAllLabeledPinsOnMap?.(); } catch (e) {}
                pins = getBranchScadaPinsFromWin(scadaWin);
            }
        }

        return { simActive, seededDemo, pins, checkSimActive };
    }

    function findLeafletMarkerForPin(scadaWin, map, pin) {
        if (!map || !pin) return null;
        let exactById = null;
        let nearestMarker = null;
        let minDist = Infinity;
        const pLat = parseFloat(pin.lat), pLon = parseFloat(pin.lon);

        map.eachLayer(layer => {
            if (exactById || typeof layer?.getLatLng !== 'function' || typeof layer?.openPopup !== 'function') return;
            const popHtml = String(layer.getPopup?.()?.getContent?.() || '');
            const iconHtml = String(layer.options?.icon?.options?.html || '');
            if (popHtml.includes('หมุดแผนงาน PM') || iconHtml.includes('pm-plan-pin-wrap')) return;
            if (pin.id && popHtml.includes(pin.id)) {
                exactById = layer;
                return;
            }
            const ll = layer.getLatLng();
            if (ll && !isNaN(pLat) && !isNaN(pLon)) {
                const d = Math.hypot(ll.lat - pLat, ll.lng - pLon);
                if (d < minDist && d < 0.0008) {
                    minDist = d;
                    nearestMarker = layer;
                }
            }
        });
        return exactById || nearestMarker;
    }

    // ========================================================================
    // 1.9 ระบบตรวจจับหน้าจอจริงแบบเรียลไทม์ (Real-Time DOM Screen Sync & Audio Drain Gate)
    // ========================================================================
    function isDomElementVisibleNow(el) {
        if (!el || el.nodeType !== 1) return false;
        const win = el.ownerDocument?.defaultView || window;
        try {
            if (el.style && el.style.visibility === 'hidden') return false;
            const selfCs = win.getComputedStyle(el);
            if (selfCs && selfCs.visibility === 'hidden') return false;
        } catch (e) {}

        let cur = el;
        while (cur && cur.nodeType === 1) {
            if (cur.hidden) return false;
            if (cur.style && cur.style.display === 'none') return false;
            try {
                const cs = win.getComputedStyle(cur);
                if (cs) {
                    if (cs.display === 'none') return false;
                } else if (cur.classList?.contains('hidden')) {
                    return false;
                }
            } catch (e) {
                if (cur.classList?.contains('hidden')) return false;
            }
            cur = cur.parentElement;
        }
        return true;
    }

    function readCleanTextSnippet(rootDoc, selector, maxLen = 90) {
        if (!rootDoc) return '';
        try {
            const el = rootDoc.querySelector(selector);
            if (!el) return '';
            const raw = ('value' in el && typeof el.value === 'string' && el.tagName !== 'LI')
                ? el.value
                : (el.textContent || '');
            const clean = String(raw || '').replace(/\s+/g, ' ').trim();
            return clean ? clean.slice(0, maxLen) : '';
        } catch (e) {
            return '';
        }
    }

    function detectCurrentVisibleScreenState() {
        const acc = getVoiceAccessProfile();
        const leftDockEl = document.getElementById('leftBrowserDock');
        const leftIframeEl = document.getElementById('leftBrowserIframe');
        const isLeftDockOpen = !acc.isTechPage && isDomElementVisibleNow(leftDockEl);
        const leftDockSrc = leftIframeEl ? String(leftIframeEl.getAttribute('src') || leftIframeEl.src || '') : '';

        let scadaWin = acc.isTechPage ? window : null;
        if (!acc.isTechPage && isLeftDockOpen && leftIframeEl) {
            try {
                if (leftIframeEl.contentWindow && leftIframeEl.contentWindow.document) {
                    scadaWin = leftIframeEl.contentWindow;
                }
            } catch (e) {
                scadaWin = null;
            }
        }

        let scadaActiveTab = '';
        let isScadaSimActive = false;
        let isFaultLocatorOpen = false;
        let scadaDoc = null;

        if (scadaWin) {
            try {
                scadaDoc = scadaWin.document;
                const mapWrap = scadaDoc?.getElementById('labeledMapViewWrapper');
                const jobsWrap = scadaDoc?.getElementById('jobsMainViewWrapper');
                if (mapWrap && isDomElementVisibleNow(mapWrap)) {
                    scadaActiveTab = 'map';
                } else if (jobsWrap && isDomElementVisibleNow(jobsWrap)) {
                    scadaActiveTab = 'jobs';
                }
                isScadaSimActive = Boolean(
                    scadaWin.PeaCore?.simSandbox?.active ||
                    scadaDoc?.body?.classList?.contains('scada-sim-active')
                );
                const flPanel = scadaDoc?.getElementById('scadaFaultLocatorPanel');
                isFaultLocatorOpen = Boolean(flPanel && isDomElementVisibleNow(flPanel));
            } catch (e) {}
        }

        const findVisibleModalDoc = (id) => {
            const mainEl = document.getElementById(id);
            if (mainEl && isDomElementVisibleNow(mainEl)) return document;
            if (scadaDoc && scadaDoc !== document) {
                const subEl = scadaDoc.getElementById(id);
                if (subEl && isDomElementVisibleNow(subEl)) return scadaDoc;
            }
            return null;
        };

        const isPublicRadarModalOpen = Boolean(findVisibleModalDoc('peaLivePublicRadarModal'));
        const subToolModalEl = document.getElementById('peaVoiceSubToolModal') || scadaDoc?.getElementById('peaVoiceSubToolModal');
        const subToolIframeEl = document.getElementById('peaVoiceSubToolIframe') || scadaDoc?.getElementById('peaVoiceSubToolIframe');
        const isVoiceSubToolModalOpen = isDomElementVisibleNow(subToolModalEl);
        const voiceSubToolSrc = subToolIframeEl ? String(subToolIframeEl.getAttribute('src') || subToolIframeEl.src || '') : '';

        const techInspectDoc = findVisibleModalDoc('inspectModal');
        const pmLiveRadarDoc = findVisibleModalDoc('pmLiveRadarStatusModal');
        const pmLineSummaryDoc = findVisibleModalDoc('pmLineSummaryModal');
        const pmAnnounceDoc = findVisibleModalDoc('pmPublicAnnounceModal');
        const pmPlanFormDoc = findVisibleModalDoc('pmPlanFormModal');
        const pmCalendarDoc = findVisibleModalDoc('pmCalendarModal');
        const switchingPlanDoc = findVisibleModalDoc('scadaSimPlanModal');
        const equipPinDoc = findVisibleModalDoc('scadaNodeConfigModal') || findVisibleModalDoc('equipPinModal');
        const dutyRosterDoc = findVisibleModalDoc('peaDutyRosterModal');
        const gridSafetyDoc = findVisibleModalDoc('peaGridSafetyModal') || findVisibleModalDoc('peaCriticalImpactAlertModal');
        const kytGuardDoc = findVisibleModalDoc('peaKytModal');

        let activeMainTabId = 'tab1';
        if (!acc.isTechPage) {
            for (const tid of ['tab1', 'tab2', 'tab3', 'tab4']) {
                const tEl = document.getElementById(tid);
                if (tEl && (tEl.classList.contains('active') || isDomElementVisibleNow(tEl))) {
                    activeMainTabId = tid;
                    break;
                }
            }
        }

        const classifyFieldOrScada = (dockedLeft) => {
            const suffix = dockedLeft ? ' (แผงฝั่งซ้ายศูนย์สั่งการ)' : ' (หน้าช่างภาคสนาม)';
            if (scadaActiveTab === 'map') {
                if (isScadaSimActive && isFaultLocatorOpen) {
                    return {
                        screenId: 'scada_fault_locator',
                        screenLabelTh: `ระบบวิเคราะห์ชี้เป้าพิกัดสงสัยฟอลต์บนผังสกาด้าจำลอง${suffix}`,
                        shortBadgeTh: '⚡ ชี้เป้าฟอลต์ SCADA'
                    };
                }
                if (isScadaSimActive) {
                    return {
                        screenId: 'scada_sim_sandbox',
                        screenLabelTh: `แผนที่ผังสายส่ง SCADA โหมดซ้อมสับ-ปลดจำลอง (Sandbox)${suffix}`,
                        shortBadgeTh: '🧪 ซ้อมสับ-ปลด SCADA'
                    };
                }
                if (isFaultLocatorOpen) {
                    return {
                        screenId: 'scada_fault_locator',
                        screenLabelTh: `ระบบวิเคราะห์ชี้เป้าพิกัดสงสัยฟอลต์บนผังสกาด้า${suffix}`,
                        shortBadgeTh: '⚡ ชี้เป้าฟอลต์ SCADA'
                    };
                }
                return {
                    screenId: 'scada_map',
                    screenLabelTh: `แผนที่ผังสายส่งไฟฟ้าแรงสูง SCADA GIS${suffix}`,
                    shortBadgeTh: '🗺️ ผังสายส่ง SCADA'
                };
            }
            return {
                screenId: 'tech_dispatch',
                screenLabelTh: dockedLeft
                    ? 'แผงติดตามกระดานใบงานช่างภาคสนามฝั่งซ้ายของศูนย์สั่งการ'
                    : 'กระดานรายการใบงานช่างภาคสนามและการนำทาง GPS',
                shortBadgeTh: '🛠️ กระดานใบงานช่าง'
            };
        };

        let classified = null;
        if (isPublicRadarModalOpen) {
            classified = {
                screenId: 'public_outage_radar',
                screenLabelTh: 'หน้าแผนที่เรดาร์ตรวจสอบพื้นที่ไฟดับสำหรับประชาชน',
                shortBadgeTh: '📡 เรดาร์ไฟดับประชาชน'
            };
        } else if (isVoiceSubToolModalOpen) {
            const lowerSubSrc = voiceSubToolSrc.toLowerCase();
            if (lowerSubSrc.includes('tx-load-form')) {
                classified = {
                    screenId: 'tx_load_form',
                    screenLabelTh: 'หน้าต่างแบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย',
                    shortBadgeTh: '📊 วัดโหลดหม้อแปลง'
                };
            } else {
                classified = {
                    screenId: 'meter_form',
                    screenLabelTh: 'หน้าต่างแบบฟอร์มใบแจ้งสับเปลี่ยนมิเตอร์ชำรุด',
                    shortBadgeTh: '📟 ฟอร์มสับเปลี่ยนมิเตอร์'
                };
            }
        } else if (techInspectDoc) {
            classified = {
                screenId: 'tech_inspect_modal',
                screenLabelTh: 'ฟอร์มบันทึกผลตรวจสอบหน้างานและส่งปิดงานช่างภาคสนาม',
                shortBadgeTh: '✅ ฟอร์มปิดงานช่าง'
            };
        } else if (pmLiveRadarDoc) {
            classified = {
                screenId: 'pm_live_radar_status',
                screenLabelTh: 'หน้าต่างอัปเดตสถานะหน้างานสดบนเรดาร์ประชาชน (กำลังปฏิบัติงาน / ขยายเวลา / จ่ายไฟคืนก่อนกำหนด)',
                shortBadgeTh: '⚡ สถานะสดเรดาร์ PM'
            };
        } else if (pmLineSummaryDoc) {
            classified = {
                screenId: 'pm_line_summary',
                screenLabelTh: 'หน้าต่างสรุปแผนงานบำรุงรักษา PM ส่งกลุ่ม LINE (รายวัน / อาทิตย์ 7 วัน / ทั้งเดือน)',
                shortBadgeTh: '💬 สรุปแผน PM ส่ง LINE'
            };
        } else if (pmAnnounceDoc) {
            classified = {
                screenId: 'pm_public_announce',
                screenLabelTh: 'หน้าต่างสร้างคำประกาศประชาสัมพันธ์แจ้งแผนดับไฟ',
                shortBadgeTh: '📢 ประกาศแจ้งไฟดับ'
            };
        } else if (pmPlanFormDoc) {
            classified = {
                screenId: 'pm_plan_form',
                screenLabelTh: 'ฟอร์มสร้างและกำหนดพื้นที่แผนงานบำรุงรักษา PM',
                shortBadgeTh: '📝 ฟอร์มแผนงาน PM'
            };
        } else if (pmCalendarDoc) {
            classified = {
                screenId: 'pm_calendar',
                screenLabelTh: 'ปฏิทินตารางแผนงานบำรุงรักษา PM และการแจ้งเตือนล่วงหน้า',
                shortBadgeTh: '📅 ปฏิทินแผนงาน PM'
            };
        } else if (switchingPlanDoc) {
            classified = {
                screenId: 'switching_order_modal',
                screenLabelTh: 'หน้าต่างแผนลำดับการสับ-ปลดสวิตช์ (Switching Order)',
                shortBadgeTh: '📋 แผนสับ-ปลดสวิตช์'
            };
        } else if (equipPinDoc) {
            classified = {
                screenId: 'equip_pin_modal',
                screenLabelTh: 'หน้าต่างตั้งค่าหมุดอุปกรณ์และสวิตช์ผังสายส่ง SCADA',
                shortBadgeTh: '📍 ตั้งค่าหมุด SCADA'
            };
        } else if (dutyRosterDoc) {
            classified = {
                screenId: 'duty_roster_modal',
                screenLabelTh: 'หน้าต่างจัดการตารางเวรแก้กระแสไฟฟ้าขัดข้องและนำเข้าไฟล์ PDF / Excel ด้วย AI',
                shortBadgeTh: '📃 จัดการตารางเวร'
            };
        } else if (gridSafetyDoc) {
            classified = {
                screenId: 'grid_safety_modal',
                screenLabelTh: 'หน้าต่างระบบเฝ้าระวังผู้ใช้ไฟวิกฤต (Life-Support) และจุดขนานไฟ Solar / DG Backfeed',
                shortBadgeTh: '🛡️ เฝ้าระวังวิกฤต & Solar'
            };
        } else if (kytGuardDoc) {
            classified = {
                screenId: 'kyt_guard_modal',
                screenLabelTh: 'หน้าต่างระบบ KYT 30 วินาที และตรวจอุปกรณ์ความปลอดภัย PPE ด้วย AI ก่อนปฏิบัติงาน',
                shortBadgeTh: '🦺 KYT & AI ตรวจ PPE'
            };
        } else if (acc.isTechPage) {
            classified = classifyFieldOrScada(false);
        } else if (isLeftDockOpen) {
            const lowerSrc = leftDockSrc.toLowerCase();
            if (lowerSrc.includes('meter-form')) {
                classified = {
                    screenId: 'meter_form',
                    screenLabelTh: 'หน้าต่างแบบฟอร์มสับเปลี่ยนมิเตอร์ฝั่งซ้ายของศูนย์สั่งการ',
                    shortBadgeTh: '📟 ฟอร์มสับเปลี่ยนมิเตอร์'
                };
            } else if (lowerSrc.includes('tx-load-form')) {
                classified = {
                    screenId: 'tx_load_form',
                    screenLabelTh: 'หน้าต่างระบบบันทึกโหลดหม้อแปลงฝั่งซ้ายของศูนย์สั่งการ',
                    shortBadgeTh: '📊 วัดโหลดหม้อแปลง'
                };
            } else if (lowerSrc.includes('page2') || scadaActiveTab) {
                classified = classifyFieldOrScada(true);
            }
        }

        if (!classified) {
            if (activeMainTabId === 'tab2') {
                classified = {
                    screenId: 'outage_form',
                    screenLabelTh: 'แท็บ 2 ฟอร์มรับแจ้งกระแสไฟฟ้าขัดข้อง ตารางเวรประจำกะ และตรวจเลข CA 12 หลัก',
                    shortBadgeTh: '📞 แท็บ 2 รับแจ้งไฟดับ'
                };
            } else if (activeMainTabId === 'tab3') {
                classified = {
                    screenId: 'fuse_calc',
                    screenLabelTh: 'แท็บ 3 เครื่องคำนวณขนาดฟิวส์เมนแรงสูง 22kV (Type K)',
                    shortBadgeTh: '🧮 แท็บ 3 คำนวณฟิวส์ 22kV'
                };
            } else if (activeMainTabId === 'tab4') {
                classified = {
                    screenId: 'dashboard_stats',
                    screenLabelTh: 'แท็บ 4 แดชบอร์ดสรุปสถิติและกราฟวิเคราะห์เหตุไฟฟ้าขัดข้อง',
                    shortBadgeTh: '📊 แท็บ 4 สถิติกราฟ'
                };
            } else {
                classified = {
                    screenId: 'fault_form',
                    screenLabelTh: 'แท็บ 1 ฟอร์มรายงานเหตุกระแสไฟฟ้าขัดข้องสายส่ง/หม้อแปลง (TR / TL)',
                    shortBadgeTh: '🚨 แท็บ 1 รายงาน TR/TL'
                };
            }
        }

        const highlights = [];
        try {
            if (classified.screenId === 'fault_form') {
                const ckt = readCleanTextSnippet(document, '#circuitSelect', 40);
                const dist = readCleanTextSnippet(document, '#distanceInput', 20);
                const wth = readCleanTextSnippet(document, '#weatherSelect', 40);
                if (ckt) highlights.push(`วงจรที่เลือก: ${ckt}`);
                if (dist) highlights.push(`ระยะทางฟอลต์: ${dist} กม.`);
                if (wth) highlights.push(`สภาพอากาศ: ${wth}`);
            } else if (classified.screenId === 'outage_form') {
                const jNo = readCleanTextSnippet(document, '#jobNo', 20);
                const shVal = readCleanTextSnippet(document, '#shift', 10);
                const issTxt = readCleanTextSnippet(document, '#issueType', 50);
                const locTxt = readCleanTextSnippet(document, '#area, #address', 60);
                const dutyShiftHdr = readCleanTextSnippet(document, '#peaDutyRosterShiftBadge, #peaDutyRosterCard .pea-duty-shift-pill.is-active', 55);
                const dutyNames = Array.from(document.querySelectorAll('#peaDutyRosterCard [data-duty-fill-name]'))
                    .map(el => String(el.getAttribute('data-duty-fill-name') || '').trim())
                    .filter(Boolean)
                    .slice(0, 5);
                const caWarnEl = document.getElementById('caOverdueBanner');
                if (jNo) highlights.push(`งานที่: ${jNo}`);
                if (shVal) highlights.push(`กะปฏิบัติงาน: กะ ${shVal}`);
                if (dutyNames.length > 0) {
                    highlights.push(`รายชื่อเวรประจำกะบนการ์ด${dutyShiftHdr ? ` (${dutyShiftHdr})` : ''}: ${dutyNames.join(', ')}`);
                }
                if (issTxt) highlights.push(`อาการ: ${issTxt}`);
                if (locTxt) highlights.push(`สถานที่แจ้งเหตุ: ${locTxt}`);
                if (caWarnEl && isDomElementVisibleNow(caWarnEl)) {
                    const warnTxt = readCleanTextSnippet(document, '#caOverdueText', 90);
                    if (warnTxt) highlights.push(`แจ้งเตือน CA ค้างชำระ: ${warnTxt}`);
                }
            } else if (classified.screenId === 'duty_roster_modal') {
                const mDoc = dutyRosterDoc || document;
                const hdrTxt = readCleanTextSnippet(mDoc, '#peaDutyRosterModalTitle', 90);
                if (hdrTxt) highlights.push(`หัวข้อตารางเวร: ${hdrTxt}`);
            } else if (classified.screenId === 'tech_inspect_modal') {
                const mDoc = techInspectDoc || document;
                const sumTxt = readCleanTextSnippet(mDoc, '#modalJobSummary', 90);
                const stTxt = readCleanTextSnippet(mDoc, '#techStatusInput', 45);
                const causeTxt = readCleanTextSnippet(mDoc, '#techCauseInput', 55);
                if (sumTxt) highlights.push(`ใบงานที่เปิด: ${sumTxt}`);
                if (stTxt) highlights.push(`สถานะปิดงาน: ${stTxt}`);
                if (causeTxt) highlights.push(`สาเหตุหน้างาน: ${causeTxt}`);
            } else if (classified.screenId === 'meter_form' || classified.screenId === 'tx_load_form') {
                const subIframe = isVoiceSubToolModalOpen ? subToolIframeEl : leftIframeEl;
                const subDoc = subIframe?.contentWindow?.document;
                if (subDoc) {
                    if (classified.screenId === 'meter_form') {
                        const oldPea = readCleanTextSnippet(subDoc, '#oldPeaInput', 30);
                        const newPea = readCleanTextSnippet(subDoc, '#newPeaInput', 30);
                        if (oldPea) highlights.push(`PEA มิเตอร์ชำรุด: ${oldPea}`);
                        if (newPea) highlights.push(`PEA มิเตอร์สับเปลี่ยน: ${newPea}`);
                    } else {
                        const peaNo = readCleanTextSnippet(subDoc, '#peaNoInput', 30);
                        const badge80 = readCleanTextSnippet(subDoc, '#limit80Badge', 60);
                        if (peaNo) highlights.push(`PEA หม้อแปลง: ${peaNo}`);
                        if (badge80) highlights.push(`เกณฑ์โหลด 80%: ${badge80}`);
                    }
                }
            } else if (classified.screenId === 'fuse_calc') {
                const txSelects = Array.from(document.querySelectorAll('#transformer-list select.tx-input'));
                const kvaList = txSelects.map(sel => String(sel?.value || '').trim()).filter(Boolean);
                const kva = kvaList.length > 0 ? kvaList.join(' + ') : readCleanTextSnippet(document, '#fuseTxKvaSelect, #txKvaSelect', 25);
                const resBoxEl = document.getElementById('result-box-fuse') || document.getElementById('fuseResultBox');
                const resVisible = Boolean(resBoxEl && isDomElementVisibleNow(resBoxEl));
                const resTxt = resVisible ? readCleanTextSnippet(document, '#result-box-fuse, #fuseResultBox', 120) : '';
                if (kva) highlights.push(`พิกัดหม้อแปลง: ${kva} kVA`);
                if (resTxt) highlights.push(`ผลลัพธ์บนหน้าจอ: ${resTxt}`);
            } else if (classified.screenId === 'pm_live_radar_status') {
                const mDoc = pmLiveRadarDoc || document;
                const planTitleTxt = readCleanTextSnippet(mDoc, '#pmQuickLivePlanTitle', 75);
                const planSubTxt = readCleanTextSnippet(mDoc, '#pmQuickLivePlanSub', 55);
                const etaTxt = readCleanTextSnippet(mDoc, '#pmQuickLiveEtaInput', 35);
                const noteTxt = readCleanTextSnippet(mDoc, '#pmQuickLiveNoteInput', 85);
                if (planTitleTxt) highlights.push(`แผนงานที่กำลังอัปเดตสด: ${planTitleTxt}${planSubTxt ? ` (${planSubTxt})` : ''}`);
                if (etaTxt) highlights.push(`เวลาจ่ายไฟใหม่/ขยายเวลา: ${etaTxt}`);
                if (noteTxt) highlights.push(`ข้อความแจ้งประชาชนสด: ${noteTxt}`);
            } else if (classified.screenId === 'pm_plan_form') {
                const mDoc = pmPlanFormDoc || document;
                const formHdr = readCleanTextSnippet(mDoc, '#pmPlanFormTitle', 50);
                const titleVal = readCleanTextSnippet(mDoc, '#pmTitleInput', 75);
                const dateVal = readCleanTextSnippet(mDoc, '#pmDateInput', 25);
                const slotVal = readCleanTextSnippet(mDoc, '#pmTimeSlotInput', 30);
                const catEl = mDoc.getElementById('pmCategorySelect');
                const catTxt = catEl && catEl.selectedOptions?.[0] ? String(catEl.selectedOptions[0].textContent || '').trim() : '';
                const pubChk = Boolean(mDoc.getElementById('pmPubOutageEnableChk')?.checked);
                if (formHdr) highlights.push(`โหมดฟอร์ม: ${formHdr}`);
                if (titleVal) highlights.push(`หัวข้อแผน PM: ${titleVal}`);
                if (dateVal) highlights.push(`วันที่กำหนด: ${dateVal}${slotVal ? ` (${slotVal})` : ''}`);
                if (catTxt) highlights.push(`หมวดงาน: ${catTxt}`);
                highlights.push(`เรดาร์แจ้งไฟดับประชาชน: ${pubChk ? 'เปิดใช้งาน' : 'ปิดอยู่'}`);
            } else if (classified.screenId === 'pm_line_summary') {
                const mDoc = pmLineSummaryDoc || document;
                const cntTxt = readCleanTextSnippet(mDoc, '#pmLineSumCountBadge', 45);
                const scopeTxt = readCleanTextSnippet(mDoc, '#pmLineSumScopeBadge', 45);
                const prevTxt = readCleanTextSnippet(mDoc, '#pmLineSummaryTextarea', 105);
                if (cntTxt || scopeTxt) highlights.push(`สรุปแผน: ${[scopeTxt, cntTxt].filter(Boolean).join(' • ')}`);
                if (prevTxt) highlights.push(`ตัวอย่างข้อความสรุป: ${prevTxt}`);
            } else if (classified.screenId === 'pm_calendar') {
                const mDoc = pmCalendarDoc || document;
                const monthTxt = readCleanTextSnippet(mDoc, '#pmCalendarMonthTitle', 50);
                const selDayHdr = readCleanTextSnippet(mDoc, '#pmSelectedListHeader', 75);
                const monthSum = readCleanTextSnippet(mDoc, '#pmMonthSummaryBar', 85);
                const demoCard = readCleanTextSnippet(mDoc, '#peaVoiceDemoPmPreviewCard', 95);
                if (monthTxt) highlights.push(`เดือนที่แสดง: ${monthTxt}`);
                if (selDayHdr) highlights.push(`วันที่เลือกดู: ${selDayHdr}`);
                if (monthSum) highlights.push(`สรุปภาพรวมเดือน: ${monthSum}`);
                if (demoCard) highlights.push(`รายการแผนบนปฏิทิน: ${demoCard}`);
            } else if (classified.screenId === 'equip_pin_modal' && equipPinDoc) {
                const scadaTitle = readCleanTextSnippet(equipPinDoc, '#scadaModalPinTitle, #equipPinNameInput', 65);
                const fdVal = readCleanTextSnippet(equipPinDoc, '#scadaModalFeederInput', 25);
                const lotoVal = readCleanTextSnippet(equipPinDoc, '#scadaModalLotoInput', 60);
                if (scadaTitle) highlights.push(`อุปกรณ์ที่กำลังตั้งค่า: ${scadaTitle}`);
                if (fdVal) highlights.push(`รหัสวงจร: ${fdVal}`);
                if (lotoVal) highlights.push(`ป้ายล็อก LOTO: ${lotoVal}`);
            } else if (classified.screenId === 'switching_order_modal' && switchingPlanDoc) {
                const swTitle = readCleanTextSnippet(switchingPlanDoc, '#scadaSimPlanTitleInput', 70);
                if (swTitle) highlights.push(`หัวข้อแผนสับ-ปลด: ${swTitle}`);
            } else if (classified.screenId === 'public_outage_radar') {
                highlights.push('เปิดแผนที่เรดาร์ตรวจสอบพื้นที่ไฟดับสำหรับประชาชน ให้ผู้ใช้ไฟเช็กพิกัด GPS บ้านตนเองได้ทันที');
            } else if (classified.screenId.startsWith('scada_') && scadaDoc) {
                const simSteps = Array.isArray(scadaWin?.PeaCore?.simSandbox?.steps)
                    ? scadaWin.PeaCore.simSandbox.steps.length
                    : 0;
                const flKm = readCleanTextSnippet(scadaDoc, '#scadaFaultKmInput, #scadaFaultDistanceKm', 20);
                const flAmp = readCleanTextSnippet(scadaDoc, '#scadaFaultAmpInput, #scadaFaultCurrentAmp', 20);
                const flResEl = scadaDoc.querySelector('#scadaFaultResultBox, #scadaFaultSuspectsList');
                const suspectTxt = (flResEl && isDomElementVisibleNow(flResEl))
                    ? readCleanTextSnippet(scadaDoc, '#scadaFaultResultBox, #scadaFaultSuspectsList', 110)
                    : '';
                if (isScadaSimActive) highlights.push(`โหมดซ้อมจำลองทำงานอยู่ (บันทึกซ้อม ${simSteps} ขั้นตอน)`);
                if (flKm || flAmp) highlights.push(`พารามิเตอร์หาฟอลต์: ${flKm || '-'} กม. / ${flAmp || '-'} A`);
                if (suspectTxt) highlights.push(`จุดสงสัยบนจอ: ${suspectTxt}`);
                const mapSnapLite = collectVisibleScadaMapViewportSnapshot(scadaWin, { maxPins: 4, skipWires: true });
                if (mapSnapLite && mapSnapLite.mapVisible) {
                    if (mapSnapLite.breakerStatsText) {
                        highlights.push(`สถานะผังสด: ${mapSnapLite.breakerStatsText}`);
                    }
                    if (mapSnapLite.openedPopupText) {
                        highlights.push(`ป๊อปอัปหมุดที่เปิดอยู่: ${mapSnapLite.openedPopupText.slice(0, 130)}`);
                    }
                    if (Array.isArray(mapSnapLite.visiblePins) && mapSnapLite.visiblePins.length > 0) {
                        const topLabels = mapSnapLite.visiblePins.slice(0, 3).map(p => p.labelText).join(' | ');
                        highlights.push(`หมุดอุปกรณ์กลางจอ (${mapSnapLite.totalPinsInViewport} จุดในกรอบแผนที่): ${topLabels}`);
                    }
                }
            }
        } catch (e) {}

        return {
            screenId: classified.screenId,
            screenLabelTh: classified.screenLabelTh,
            shortBadgeTh: classified.shortBadgeTh,
            pageKind: acc.isTechPage ? 'หน้าปฏิบัติงานช่างภาคสนาม' : 'หน้าศูนย์สั่งการหลัก',
            activeMainTabId: acc.isTechPage ? null : activeMainTabId,
            isLeftDockOpen,
            isScadaSimActive,
            isScreenShareActive,
            screenShareMode,
            visibleHighlights: highlights
        };
    }

    function doesVoiceScreenMatchToolTarget(detectedScreenId, toolName, toolArgs) {
        const det = String(detectedScreenId || '').trim();
        const name = String(toolName || '').trim();
        const args = toolArgs || {};

        if (name === 'demoCalculate22kVFuse') return det === 'fuse_calc';
        if (name === 'commandFillFaultReportTab1') return det === 'fault_form';
        if (name === 'commandFillOutageReportTab2') {
            const commit = String(args.commitAction || 'fill_only').toLowerCase();
            if (commit === 'open_meter_form') return det === 'meter_form' || det === 'outage_form';
            return det === 'outage_form';
        }
        if (name === 'commandManageCenterJobs') {
            const jt = String(args.jobType || 'outage').toLowerCase();
            return jt === 'fault' ? det === 'fault_form' : (det === 'outage_form' || det === 'fault_form');
        }
        if (name === 'queryPmCalendarPlans') {
            return args.openCalendar ? (det === 'pm_calendar' || det === 'pm_plan_form') : true;
        }
        if (name === 'commandManagePmPlan') {
            const act = String(args.action || 'open_and_fill').toLowerCase();
            if (act === 'open_announce') return det === 'pm_public_announce' || det === 'pm_calendar';
            if (act === 'open_line_summary') return det === 'pm_line_summary' || det === 'pm_calendar';
            if (act === 'update_live_status') return det === 'pm_live_radar_status' || det === 'pm_calendar' || det === 'pm_plan_form';
            if (act === 'save_plan' || act === 'toggle_complete' || act === 'delete_plan') return det === 'pm_calendar' || det === 'pm_plan_form';
            return det === 'pm_plan_form' || det === 'pm_calendar';
        }
        if (name === 'techFilterAndListJobs') return det === 'tech_dispatch';
        if (name === 'techAcceptOrNavigateJob') {
            const act = String(args.action || 'start_travel').toLowerCase();
            if (act === 'focus_map') return det === 'tech_dispatch' || det === 'scada_map';
            return det === 'tech_dispatch';
        }
        if (name === 'techFillAndCloseFieldJob') {
            const commit = String(args.commitAction || 'fill_only').toLowerCase();
            if (commit === 'submit_close' || commit === 'submit_line') return det === 'tech_dispatch';
            return det === 'tech_inspect_modal' || det === 'tech_dispatch';
        }
        if (name === 'fillSubWindowForm') {
            const commit = String(args.commitAction || 'fill_only').toLowerCase();
            if (commit === 'close_window') {
                return det !== 'meter_form' && det !== 'tx_load_form';
            }
            const wt = String(args.windowType || 'meter_form').toLowerCase();
            return wt.includes('tx') ? det === 'tx_load_form' : det === 'meter_form';
        }
        if (name === 'demoScadaFaultSearch') {
            return det === 'scada_fault_locator' || det === 'scada_sim_sandbox' || det === 'scada_map';
        }
        if (name === 'demoScadaSwitchSimulation') {
            const act = String(args.action || 'open_switch').toLowerCase();
            if (act === 'exit_sim') return det === 'scada_map' || det === 'fault_form';
            return det === 'scada_sim_sandbox' || det === 'scada_fault_locator';
        }
        if (name === 'demoPmOutageRadarStep') {
            const step = String(args.step || 'open_calendar').toLowerCase();
            if (step === 'open_calendar') return det === 'pm_calendar';
            if (step === 'open_plan_form_preview') return det === 'pm_plan_form';
            if (step === 'preview_public_announce') return det === 'pm_public_announce' || det === 'pm_calendar';
            if (step === 'open_public_radar') return det === 'public_outage_radar';
            return true;
        }
        if (name === 'navigateAppScreen') {
            const target = String(args.screen || '').toLowerCase();
            if (target === 'history_logs') return det === 'fault_form';
            if (target === 'scada_map') {
                return det === 'scada_map' || det === 'scada_sim_sandbox' || det === 'scada_fault_locator';
            }
            return det === target;
        }
        return true;
    }

    function dismissMobileCoveringLeftDockForMainTab() {
        try {
            const dock = document.getElementById('leftBrowserDock');
            const retBar = document.getElementById('mobileScadaReturnBar');
            if (dock && dock.classList.contains('mobile-force-open')) {
                dock.classList.remove('mobile-force-open');
                retBar?.classList.add('hidden');
                retBar?.classList.remove('flex');
            } else if (window.innerWidth < 1024 && retBar && !retBar.classList.contains('hidden')) {
                retBar.classList.add('hidden');
                retBar.classList.remove('flex');
            }
        } catch (e) {}
    }

    async function ensureTargetScreenVisibleAfterTool(toolName, toolArgs) {
        try {
            const name = String(toolName || '').trim();
            const args = toolArgs || {};
            if (name === 'demoCalculate22kVFuse') {
                closeVoiceOpenedPmAndRadarModals();
                closeVoiceOpenedLeftDockIfNeeded();
                dismissMobileCoveringLeftDockForMainTab();
                window.switchTab?.('tab3');
            } else if (name === 'commandFillFaultReportTab1') {
                closeVoiceOpenedPmAndRadarModals();
                closeVoiceOpenedLeftDockIfNeeded();
                dismissMobileCoveringLeftDockForMainTab();
                window.switchTab?.('tab1');
            } else if (name === 'commandFillOutageReportTab2') {
                const commit = String(args.commitAction || 'fill_only').toLowerCase();
                if (commit !== 'open_meter_form') {
                    closeVoiceOpenedPmAndRadarModals();
                    closeVoiceOpenedLeftDockIfNeeded();
                    dismissMobileCoveringLeftDockForMainTab();
                    window.switchTab?.('tab2');
                }
            } else if (name === 'commandManageCenterJobs') {
                const jt = String(args.jobType || 'outage').toLowerCase();
                closeVoiceOpenedPmAndRadarModals();
                closeVoiceOpenedLeftDockIfNeeded();
                dismissMobileCoveringLeftDockForMainTab();
                window.switchTab?.(jt === 'fault' ? 'tab1' : 'tab2');
            } else if (name === 'navigateAppScreen') {
                const target = String(args.screen || '').toLowerCase();
                const tabMap = { fault_form: 'tab1', history_logs: 'tab1', outage_form: 'tab2', fuse_calc: 'tab3', dashboard_stats: 'tab4' };
                if (tabMap[target]) {
                    closeVoiceOpenedPmAndRadarModals();
                    closeVoiceOpenedLeftDockIfNeeded();
                    dismissMobileCoveringLeftDockForMainTab();
                    window.switchTab?.(tabMap[target]);
                } else if (target === 'pm_calendar') {
                    closePeaLivePublicRadarPreview();
                    window.openPmCalendarModal?.();
                }
            } else if (name === 'demoPmOutageRadarStep') {
                const step = String(args.step || 'open_calendar').toLowerCase();
                if (step === 'open_calendar') {
                    closePeaLivePublicRadarPreview();
                    window.openPmCalendarModal?.();
                    const calModal = document.getElementById('pmCalendarModal');
                    if (calModal) calModal.classList.remove('hidden');
                }
            } else if (name === 'queryPmCalendarPlans' && args.openCalendar) {
                closePeaLivePublicRadarPreview();
                window.openPmCalendarModal?.();
                const calModal = document.getElementById('pmCalendarModal');
                if (calModal) calModal.classList.remove('hidden');
            }
            await new Promise(r => setTimeout(r, 90));
        } catch (e) {}
    }

    async function waitForAudioPlaybackDrainBeforeVisualSwitch(myEpoch, callInterruptSnapshot, fcId) {
        if (!outputAudioCtx || outputAudioCtx.state !== 'running') return;
        const startWaitMs = Date.now();
        const MAX_DRAIN_WAIT_MS = 18000;
        const LEAD_MARGIN_SEC = 0.18;

        while (Date.now() - startWaitMs < MAX_DRAIN_WAIT_MS) {
            if (myEpoch !== sessionEpoch || !isUserSessionActive) return;
            if (fcId && cancelledToolCallIds.has(String(fcId))) return;
            if (callInterruptSnapshot !== turnInterruptionSeq &&
                (Date.now() - lastUserSpeechAtMs < POST_TURN_BARGE_WINDOW_MS ||
                 Date.now() - lastClientPromptInterruptAtMs < POST_TURN_BARGE_WINDOW_MS ||
                 pendingTopicCueAfterConnect)) {
                return;
            }
            if (!outputAudioCtx || outputAudioCtx.state !== 'running') return;
            const remainSec = nextPlayTimeSec - outputAudioCtx.currentTime - LEAD_MARGIN_SEC;
            if (remainSec <= 0) return;
            await new Promise(r => setTimeout(r, Math.min(95, Math.max(35, Math.round(remainSec * 450)))));
        }
    }

    // ========================================================================
    // 2. ตรวจสอบคุณสมบัติรายโมเดล & ค้นหาโมเดล Gemini Live อัตโนมัติ (Low-Latency Priority)
    // ========================================================================
    function isLegacy20LiveModel(modelName) {
        return /gemini-2\.0-/i.test(String(modelName || ''));
    }

    function isExtendedThinkingLiveModel(modelName) {
        return /extended-thinking/i.test(String(modelName || ''));
    }

    function classifyWsServerErrorReason(reasonStr) {
        const r = String(reasonStr || '');
        return {
            isInvalidKey: /API_KEY_INVALID|API key not valid|key expired|UNAUTHENTICATED|PERMISSION_DENIED|API_KEY_HTTP_REFERRER_BLOCKED/i.test(r),
            isQuota: /quota|429|RESOURCE_EXHAUSTED/i.test(r),
            isModelNotFound: /(?:model|models\/[^\s]+)\s+is\s+not\s+found|requested\s+entity\s+was\s+not\s+found|not\s+found\s+for\s+api\s+version|not\s+supported\s+for\s+bidi|unimplemented|invalid\s+model/i.test(r)
        };
    }

    async function resolveLiveModelsForKey(apiKey) {
        const keyTag = String(apiKey || '').slice(-10);
        const filterValid = list => list.filter(m => !unsupportedLiveModels.has(`${keyTag}:${m}`));
        if (resolvedLiveModelsCache.has(keyTag)) {
            const cached = filterValid(resolvedLiveModelsCache.get(keyTag));
            if (cached.length > 0) return cached;
        }
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 5000) : null;
        try {
            const url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100';
            const res = await fetch(url, {
                headers: { 'x-goog-api-key': apiKey },
                signal: ctrl ? ctrl.signal : undefined
            });
            const data = await res.json().catch(() => null);
            if (res.status === 400 || res.status === 401 || res.status === 403) {
                const msg = String(data?.error?.message || '');
                if (res.status === 401 || /API_KEY_INVALID|API key not valid|key expired|UNAUTHENTICATED|PERMISSION_DENIED|API_KEY_HTTP_REFERRER_BLOCKED|Requests from referer/i.test(msg)) {
                    const err = new Error('API Key ไม่ถูกต้อง ถูกจำกัดสิทธิ์โดเมน หรือหมดอายุ');
                    err.isInvalidKey = true;
                    throw err;
                }
            }
            if (res.ok && Array.isArray(data?.models)) {
                const ranked = [];
                data.models.forEach(m => {
                    const methods = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
                    if (!methods.includes('bidiGenerateContent')) return;
                    const fullName = String(m.name || '').startsWith('models/') ? m.name : `models/${m.name}`;
                    const lower = fullName.toLowerCase();
                    if (
                        !lower.includes('gemini') ||
                        /gemini-(?:1\.5|2\.0)-/i.test(lower) ||
                        lower.includes('translate') ||
                        lower.includes('transcribe') ||
                        lower.includes('tts') ||
                        lower.includes('image') ||
                        lower.includes('robotics') ||
                        lower.includes('embedding') ||
                        lower.includes('lyria') ||
                        lower.includes('veo') ||
                        lower.includes('genie')
                    ) return;
                    const verMatch = lower.match(/gemini-(?:live-)?(\d+(?:\.\d+)?)/);
                    const ver = verMatch ? parseFloat(verMatch[1]) : 2.5;
                    const exact4Bonus = lower === 'models/gemini-4-live' ? 1500 : (lower.includes('gemini-4-live') ? 950 : 0);
                    const exact38Bonus = lower === 'models/gemini-3.8-live' ? 1200 : (lower.includes('gemini-3.8-live') ? 700 : 0);
                    const nativeBonus = lower.includes('native-audio') || lower.includes('live') ? 450 : 100;
                    const stableBonus = (lower.includes('preview') || lower.includes('exp')) ? 0 : 80;
                    const thinkingPenalty = isExtendedThinkingLiveModel(lower) ? -850 : 0;
                    ranked.push({ name: fullName, score: exact4Bonus + exact38Bonus + nativeBonus + (ver * 100) + stableBonus + thinkingPenalty });
                });
                ranked.sort((a, b) => b.score - a.score);
                const ordered = ranked.map(r => r.name);
                if (ordered.length > 0) {
                    resolvedLiveModelsCache.set(keyTag, ordered);
                    const validOrdered = filterValid(ordered);
                    if (validOrdered.length > 0) return validOrdered;
                }
            }
        } catch (err) {
            if (err?.isInvalidKey) throw err;
        } finally {
            if (timer) clearTimeout(timer);
        }
        const fallbackValid = filterValid(FALLBACK_LIVE_MODELS);
        return fallbackValid.length > 0 ? fallbackValid : FALLBACK_LIVE_MODELS.slice(0, 2);
    }

    // ========================================================================
    // 3. ฐานความรู้ระบบครบ 8 หมวด & System Instruction (งดพูดชื่อไฟล์โค้ดเด็ดขาด)
    // ========================================================================
    const CODE_FILENAME_TO_THAI_SPEECH_MAP = [
        [/\b(?:index\.html|main-app\.js|node-balancer\.js|duty-roster\.js|page2\.html|tech-jobs\.js|tech-materials\.js|scada-engine\.js|scada-fault-locator\.js|scada-tie-advisor\.js|scada-safety-guard\.js|scada-kyt-guard\.js|pea-group-call\.js|pea-lazy-modules\.js|apps-script-sync\.js|pm-calendar\.js|pm-push\.js|outage-map\.html|meter-form\.html|tx-load-form\.html|pea-live-voice(?:-loader)?\.js|shared-core\.js|pea-idb-store\.js|sw\.js|manifest(?:-main)?\.json|server\.ts)\s*\(([^()]+)\)/gi, '$1'],
        [/\(\s*(?:index\.html|main-app\.js|node-balancer\.js|duty-roster\.js|page2\.html|tech-jobs\.js|tech-materials\.js|scada-engine\.js|scada-fault-locator\.js|scada-tie-advisor\.js|scada-safety-guard\.js|scada-kyt-guard\.js|pea-group-call\.js|pea-lazy-modules\.js|apps-script-sync\.js|pm-calendar\.js|pm-push\.js|outage-map\.html|meter-form\.html|tx-load-form\.html|pea-live-voice(?:-loader)?\.js|shared-core\.js|pea-idb-store\.js|sw\.js|manifest(?:-main)?\.json|server\.ts)(?:\s*[,/เชื่อมกับ\s]*[a-z0-9._-]+\.(?:html|js|ts|json))*\s*\)/gi, ''],
        [/\bindex\.html\b/gi, 'หน้าศูนย์สั่งการหลัก'],
        [/\bmain-app\.js\b/gi, 'ระบบศูนย์สั่งการหลัก'],
        [/\bnode-balancer\.js\b/gi, 'ระบบจัดสมดุลและแบ่งโหนดอัตโนมัติ'],
        [/\bduty-roster\.js\b/gi, 'ระบบตารางเวรแก้กระแสไฟฟ้าขัดข้องอัจฉริยะ'],
        [/\bpage2\.html\b/gi, 'หน้าปฏิบัติงานช่างภาคสนาม'],
        [/\btech-jobs\.js\b/gi, 'ระบบใบงานช่างภาคสนาม'],
        [/\btech-materials\.js\b/gi, 'ระบบคลังพัสดุสนาม'],
        [/\bscada-engine\.js\b/gi, 'ระบบผังวงจรไฟฟ้าสกาด้าอัจฉริยะ'],
        [/\bscada-fault-locator\.js\b/gi, 'ระบบคำนวณระยะทางจุดเกิดฟอลต์'],
        [/\bscada-tie-advisor\.js\b/gi, 'ที่ปรึกษาสับพ่วงไฟอัตโนมัติ'],
        [/\bscada-safety-guard\.js\b/gi, 'ระบบเตือนไฟย้อนกลับและผู้ใช้ไฟวิกฤต'],
        [/\bscada-kyt-guard\.js\b/gi, 'ระบบเช็กลิสต์ความปลอดภัย 30 วินาที และ AI ตรวจชุด PPE'],
        [/\bpea-group-call\.js\b/gi, 'ระบบโทรกลุ่มออนไลน์ประจำสาขา'],
        [/\bpea-lazy-modules\.js\b/gi, 'ระบบโหลดโมดูลอัจฉริยะ'],
        [/\bapps-script-sync\.js\b/gi, 'ศูนย์ตรวจสอบและซิงค์โค้ดหลังบ้านอัตโนมัติ'],
        [/\bpm-calendar\.js\b/gi, 'ระบบปฏิทินแผนงานบำรุงรักษา PM'],
        [/\bpm-push\.js\b/gi, 'ระบบแจ้งเตือนล่วงหน้า'],
        [/\boutage-map\.html\b/gi, 'เว็บเรดาร์ตรวจสอบพื้นที่ดับไฟสำหรับประชาชน'],
        [/\bmeter-form\.html\b/gi, 'แบบฟอร์มใบรายงานเหตุการณ์มิเตอร์ชำรุด'],
        [/\btx-load-form\.html\b/gi, 'แบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย'],
        [/\bpea-live-voice(?:-loader)?\.js\b/gi, 'ผู้ช่วย AI เสียงพูดสดและแชร์หน้าจอ'],
        [/\bshared-core\.js\b/gi, 'ระบบซิงค์คลาวด์หลายสาขา'],
        [/\bpea-idb-store\.js\b/gi, 'ระบบฐานข้อมูลออฟไลน์ในเครื่อง'],
        [/\bsw\.js\b/gi, 'ระบบทำงานออฟไลน์'],
        [/\bmanifest(?:-main)?\.json\b/gi, 'ระบบติดตั้งแอปบนมือถือ'],
        [/\bserver\.ts\b/gi, 'ระบบแม่ข่าย'],
        [/(?:ไฟล์\s*(?:[a-zA-Z0-9_.-]+\.json|\.json)|(?:^|(?<=[\s(["']))\.json)\b/gi, 'ไฟล์สำรองข้อมูลระบบ']
    ];

    function stripCodeFilenamesForVoiceSpeech(rawText) {
        const src = String(rawText ?? '');
        if (!src) return '';
        const trimmed = src.trim();
        if (/^(?:https?:\/\/|\.{0,2}\/|[a-zA-Z0-9_-]+\.html[?#])\S+$/i.test(trimmed)) return src;

        // ซ่อนทั้ง Absolute URL และ Relative URL ที่มีพารามิเตอร์/พาธ เพื่อไม่ให้ชื่อไฟล์ในลิงก์ (เช่น ./outage-map.html?g=...) ถูกเขียนทับจนลิงก์พัง
        const maskedUrls = [];
        const maskUrlMatch = (fullMatch) => {
            let cleanUrl = fullMatch;
            let trailing = '';
            const trailMatch = fullMatch.match(/([),.;!?]+)$/);
            if (trailMatch) {
                cleanUrl = fullMatch.slice(0, -trailMatch[1].length);
                trailing = trailMatch[1];
            }
            const idx = maskedUrls.push(cleanUrl) - 1;
            return `__PEA_VOICE_URL_${idx}__${trailing}`;
        };
        let out = src
            .replace(/https?:\/\/[^\s"'<>]+/gi, maskUrlMatch)
            .replace(/(?:\.{1,2}\/[a-zA-Z0-9_./-]+\.(?:html|js|json)(?:[?#][^\s"'<>]*)?|\b[a-zA-Z0-9_-]+\.html[?#][^\s"'<>]+)/gi, maskUrlMatch);

        for (const [pattern, replacement] of CODE_FILENAME_TO_THAI_SPEECH_MAP) {
            out = out.replace(pattern, replacement);
        }
        out = out.replace(/\(\s*[a-zA-Z0-9_-]+\.(?:html|js|ts|tsx|json|css)\s*\)/g, '');
        out = out.replace(/\b[a-zA-Z0-9_-]+\.(?:html|js|ts|tsx|json|css)\b/g, '');
        // ลบเฉพาะ CSS/DOM ID Selector ของหน้าจอ UI เท่านั้น (ไม่ลบรหัสอุปกรณ์/มิเตอร์/ลูกค้า เช่น #PEA1234, #F1-01, #TR250)
        const domIdSelectorRe = /#(?:tab[1-4]|pm[A-Z][a-zA-Z0-9_-]*|pea[A-Z][a-zA-Z0-9_-]*|scada[A-Z][a-zA-Z0-9_-]*|tech[A-Z][a-zA-Z0-9_-]*|leftBrowser[a-zA-Z0-9_-]*|sortable-[a-zA-Z0-9_-]+|historyList[a-zA-Z0-9_-]*|inspectModal|jobCardsContainer|shiftQuickPills|filterJob[a-zA-Z0-9_-]*|searchJob[a-zA-Z0-9_-]*|mainAppContent|loginScreen|mobileScada[a-zA-Z0-9_-]*)\b/g;
        out = out.replace(new RegExp(`\\(\\s*${domIdSelectorRe.source}\\s*\\)`, 'g'), '');
        out = out.replace(new RegExp(`(^|[\\s(])${domIdSelectorRe.source}`, 'g'), '$1');
        out = out.replace(/[ \t]{2,}/g, ' ').replace(/\s+([,.)])/g, '$1').trim();

        if (maskedUrls.length > 0) {
            out = out.replace(/__PEA_VOICE_URL_(\d+)__/g, (_m, rawIdx) => {
                const idx = Number(rawIdx);
                return maskedUrls[idx] !== undefined ? maskedUrls[idx] : _m;
            });
        }
        return out;
    }

    const PRESERVED_PAYLOAD_EXACT_KEYS = new Set([
        'jobKey', 'closedJobKey', 'planId', 'equipCode', 'equipType', 'switchState', 'feeder', 'symbol',
        'circuits22kV', 'circuits115kV', 'gps', 'coord',
        'targetDate', 'startDate', 'endDate', 'date', 'customAlertTimes', 'liveEta', 'timeSlot'
    ]);

    function sanitizePayloadCodeNamesForVoice(value, keyName = '') {
        if (value === null || value === undefined) return value;
        if (typeof value === 'string') {
            if (/(?:url|href|link|src)$/i.test(keyName) || PRESERVED_PAYLOAD_EXACT_KEYS.has(keyName)) return value;
            return stripCodeFilenamesForVoiceSpeech(value);
        }
        if (Array.isArray(value)) {
            return value.map(item => sanitizePayloadCodeNamesForVoice(item, keyName));
        }
        if (typeof value === 'object') {
            const out = {};
            for (const [k, v] of Object.entries(value)) {
                out[k] = sanitizePayloadCodeNamesForVoice(v, k);
            }
            return out;
        }
        return value;
    }

    const PEA_VOICE_NO_CODE_NAME_RULE =
        'กฎเหล็กงดพูดชื่อโค้ดเด็ดขาด: ห้ามพูดออกเสียงชื่อไฟล์โค้ด นามสกุลไฟล์ ชื่อตัวแปร ชื่อฟังก์ชัน หรือศัพท์เทคนิคฐานข้อมูลหลังบ้านทุกชนิด ให้เรียกชื่อหมวดงานและฟีเจอร์เป็นภาษาไทยที่เข้าใจง่ายตามฐานความรู้ด้านล่างเท่านั้น';

    const PEA_VOICE_SYSTEM_KNOWLEDGE_8_CATEGORIES = [
        'ฐานความรู้ภาพรวมระบบทั้งหมด 8 หมวดหลัก (ใช้สำหรับอธิบายเมื่อผู้ฟังถามว่าระบบมีอะไรบ้าง อธิบายภาพรวม หรือถามรายละเอียดรายหมวด โดยห้ามเอ่ยชื่อไฟล์โค้ดหรือนามสกุลไฟล์เด็ดขาด):',
        'หมวดที่ 1 หมวดศูนย์สั่งการและรับแจ้งเหตุไฟฟ้าขัดข้อง (บนหน้าศูนย์สั่งการหลัก): ประกอบด้วย (1.1) ฟอร์มรายงานเหตุระบบหลัก TR / TL / Fault สำหรับบันทึกเหตุสายส่งและสายจำหน่าย 22 เควี และ 115 เควี ทั้งเวลา สถานี วงจร เฟส กระแสฟอลต์ A/B/C/G อุปกรณ์เห็นฟอลต์ จุดปลดและจุดสับชน พร้อมดึงสภาพอากาศสดอัตโนมัติ Rain Alarm (1.2) ฟอร์มรับแจ้งไฟฟ้าขัดข้องรายจุด มีช่องวางข้อความผู้ใช้ไฟเพื่อแยกกรอกลงฟอร์มอัตโนมัติ ตรวจจับเลขสัญญาผู้ใช้ไฟ CA 12 หลัก เบอร์โทรศัพท์ พิกัดหรือลิงก์แผนที่กูเกิลแมปส์แบบย่อ ระบบตัดคำอัตโนมัติ และป้ายเตือนมียอดค้างชำระ (1.3) ตารางเวรแก้กระแสไฟฟ้าขัดข้องอัจฉริยะ ซิงค์รายชื่อ พนักงาน E/O พนักงานซ่อมไฟ และ ชชง. ตามวันที่แจ้งและกะเวลาอัตโนมัติ แตะชื่อเพื่อใส่ช่องผู้ปฏิบัติงานได้ทันที รองรับอัปโหลดไฟล์ PDF ไฟล์เอ็กเซล หรือรูปถ่ายตารางเวร ให้ AI อ่านลงข้อมูลครบทั้งเดือน แก้ไขรายวันและรายกะ และกดคัดลอกหรือส่งรายงานเวรเข้าไลน์ได้ทันที (1.4) เครื่องคำนวณฟิวส์เมน 22 เควี และสถิติกราฟ คำนวณขนาดฟิวส์ตามพิกัดหม้อแปลง kVA วิเคราะห์กราฟสถิติเหตุขัดข้อง ค้นหาประวัติย้อนหลัง และส่งออกหรือตัดยอดไฟล์เอ็กเซล และ (1.5) เว็บเบราว์เซอร์คู่ขนานฝั่งซ้ายจอ สำหรับเปิดหน้าผังสกาด้า แผนที่กูเกิลแมปส์ หรือลิงก์งานอื่นควบคู่กับการกรอกใบงานฝั่งขวาในหน้าจอเดียว',
        'หมวดที่ 2 หมวดปฏิบัติงานช่างภาคสนามและคลังพัสดุ (บนหน้าปฏิบัติงานช่างภาคสนาม): ประกอบด้วย (2.1) กระดานใบงานช่างเรียลไทม์ รับใบงานแจ้งซ่อมสดพร้อมเสียงเตือน แยกสีระดับความเร่งด่วน วิกฤต เร่งด่วน และปกติ อัปเดตสถานะรับงานจนถึงปิดงานซิงค์กลับศูนย์สั่งการทันที (2.2) พิกัดจีพีเอสช่างและระบบนำทาง แสดงตำแหน่งชุดช่างออนไลน์บนแผนที่สด พร้อมกดนำทางไปยังจุดเกิดเหตุหรือหมุดอุปกรณ์ไฟฟ้า และ (2.3) ระบบคลังพัสดุสนาม กฟภ. มีรายการรหัสพัสดุมาตรฐานให้เลือกเบิกใช้หลายรายการพร้อมระบุจำนวนต่อใบงาน เพิ่มหรือแก้ไขรหัสพัสดุเองได้ และสรุปยอดใช้พัสดุรายวัน ย้อนหลัง 7 วัน รายเดือน หรือกำหนดช่วงวันที่ต้องการ',
        'หมวดที่ 3 หมวดผังวงจรไฟฟ้าสกาด้าอัจฉริยะและวิเคราะห์จุดเสีย: ประกอบด้วย (3.1) แผนที่ผังวงจรและอุปกรณ์ไฟฟ้า แสดงแนวสายและหมุดอุปกรณ์ทั้งเบรกเกอร์ CB รีโคลสเซอร์ RC สวิตช์ตัดตอน LBS ฟิวส์ หม้อแปลง และจุดจ่ายไฟสำรอง แยกสีตามวงจรรับไฟจริงอัตโนมัติ ชี้สายดูระยะทางและสถานะไฟดับหรือมีไฟ พร้อมนำเข้าและส่งออกผังจากออโต้แคด เอ็กเซล และซีเอสวี (3.2) แถบเครื่องมือสกาด้าแยก 4 หมวดหมู่ จัดกลุ่มเป็น วิเคราะห์และแผนงาน ความปลอดภัยและสื่อสาร วาดและแก้ไขผัง และการแสดงผลเส้นสาย พร้อมพับเก็บแถบเพื่อดูแผนที่เต็มจอ (3.3) ระบบคำนวณระยะทางจุดเกิดฟอลต์ 22 เควี หรือ Fault Locator ใส่วงจรและกระแสลัดวงจรเพื่อคำนวณระยะทางและตีวงชี้เป้าหมุดอุปกรณ์กับช่วงสายต้องสงสัยบนแผนที่อัตโนมัติ และ (3.4) ที่ปรึกษาสับพ่วงไฟอัตโนมัติ Tie-Switch Advisor และโหมดจำลอง Simulation แนะนำแผนปลดสวิตช์แยกจุดเสียและสับพ่วงไฟอ้อมลดพื้นที่ไฟดับ พร้อมซ้อมสับปลดได้ปลอดภัยโดยไม่กระทบผังจริง',
        'หมวดที่ 4 หมวดความปลอดภัยหน้างานและมาตรฐานอุบัติเหตุเป็นศูนย์ Zero Accident: ประกอบด้วย (4.1) ระบบป้ายล็อกสวิตช์ห้ามสับ LOTO ติดป้ายล็อกอุปกรณ์พร้อมชื่อผู้ปฏิบัติงานและเหตุผล ป้องกันการเผลอสั่งสับไฟซ้ำขณะช่างกำลังซ่อมสาย (4.2) ระบบเตือนไฟย้อนกลับและผู้ใช้ไฟวิกฤต แจ้งเตือนจุดเสี่ยงไฟย้อนกลับจากโซลาร์รูฟท็อป โรงไฟฟ้าขนาดเล็ก VSPP หรือเครื่องปั่นไฟสำรอง Solar และ DG Backfeed รวมถึงแจ้งเตือนบ้านผู้ใช้ไฟวิกฤต เช่น โรงพยาบาล หรือผู้ป่วยใช้เครื่องช่วยหายใจที่อยู่ในโซนไฟดับก่อนสั่งปลดสวิตช์หรือวางแผนดับไฟ และ (4.3) เช็กลิสต์ความปลอดภัย 30 วินาที Digital KYT และ AI ตรวจชุด PPE ประเมินความเสี่ยงหน้างานก่อนเริ่มงาน 30 วินาที พร้อมถ่ายรูปให้ AI ตรวจหมวกนิรภัย ถุงมือกันไฟฟ้า เข็มขัดนิรภัย รองเท้านิรภัย และบันทึกประวัติความปลอดภัยอัตโนมัติ',
        'หมวดที่ 5 หมวดปฏิทินแผนงานบำรุงรักษา PM และเรดาร์แจ้งดับไฟประชาชน: ประกอบด้วย (5.1) ปฏิทินแผนงานดับไฟบำรุงรักษา PM วางแผนงานล่วงหน้ารายวัน รายเดือน ตั้งรอบทำซ้ำ ผูกหมุดอุปกรณ์ไฟดับได้หลายวงจรทั้ง 22 เควี และ 115 เควี ติดตามสถานะเตรียมสวิตชิ่งและแจ้งดับไฟหน้างาน พร้อมแจ้งเตือนล่วงหน้าทั้งป๊อปอัป เสียงเตือน และการแจ้งเตือนพุช (5.2) ระบบร่างประกาศแจ้งดับไฟอัตโนมัติ วาดเขตไฟดับบนแผนที่ได้ทั้งวงกลมรัศมีและลากเส้นล้อมพื้นที่ ดึงรายชื่อหมู่บ้านและสถานที่สำคัญให้อัตโนมัติ พร้อมสร้างข้อความประกาศส่งไลน์หรือโพสต์เฟซบุ๊กพร้อมลิงก์แผนที่ และ (5.3) เว็บเรดาร์ตรวจสอบพื้นที่ดับไฟสำหรับประชาชน ให้ประชาชนเปิดเช็กพิกัดจีพีเอสบ้านตนเองว่าอยู่ในเขตแผนดับไฟหรือเหตุขัดข้องหรือไม่ พร้อมดูเวลาคาดว่าจะจ่ายไฟคืนแบบเรียลไทม์โดยไม่ต้องล็อกอิน',
        'หมวดที่ 6 หมวดสื่อสารทีมงานและผู้ช่วย AI เสียงสด: ประกอบด้วย (6.1) ระบบโทรกลุ่มออนไลน์สไตล์ไลน์ ห้องสนทนาเสียงสดพูดสวนกันได้สองทางแบบ Full-Duplex แยกห้องตามสาขา เข้ารหัสเสียงปลอดภัยระดับสูง AES-256-GCM ประสานงานระหว่างศูนย์สั่งการกับทีมช่างสนามได้ทันทีบนหน้าเว็บโดยไม่ต้องสลับแอป (6.2) ผู้ช่วย AI เสียงพูดสดและแชร์หน้าจอ Live Voice Presenter สั่งงานและถามตอบด้วยเสียงภาษาไทยเรียลไทม์ เปิดแชร์หน้าจอสดให้ AI มองเห็นผังสกาด้าและข้อมูลบนจอเพื่อช่วยอ่านวิเคราะห์ พร้อมโหมดพรีเซนต์สาธิตระบบอัตโนมัติสลับหน้าจอตามเสียงบรรยาย และ (6.3) ระบบพิมพ์ด้วยเสียงภาษาไทย Voice Input กดไมโครโฟนพูดกรอกอาการเสีย สถานที่ หรือผลซ่อมลงฟอร์มแทนการพิมพ์',
        'หมวดที่ 7 หมวดเอกสารราชการและงานหม้อแปลงเฉพาะทาง: ประกอบด้วย (7.1) แบบฟอร์มใบรายงานเหตุการณ์มิเตอร์ชำรุด สำหรับบันทึกข้อมูลมิเตอร์เก่าและมิเตอร์สับเปลี่ยน สแกนบาร์โค้ด ลงลายเซ็นอิเล็กทรอนิกส์บนหน้าจอ แนบรูปถ่ายประกอบหน้างาน และส่งออกเอกสาร PDF ขนาด A4 มาตรฐานราชการ และ (7.2) แบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย สำหรับบันทึกแรงดันและกระแสรายเฟส คำนวณเปอร์เซ็นต์โหลดรวมเทียบเกณฑ์ 80 เปอร์เซ็นต์ และความไม่สมดุลของเฟส Unbalance อัตโนมัติ พร้อมผังวงจรประกอบและส่งออกรายงาน PDF',
        'หมวดที่ 8 หมวดซิงค์คลาวด์หลายสาขา ออฟไลน์ PWA และสิทธิ์ผู้ใช้งาน: ประกอบด้วย (8.1) รองรับหลายสาขาแยกอิสระสูงสุด 40 การไฟฟ้าสาขา ซิงค์ข้อมูลผ่านคลาวด์กูเกิลชีตควบคู่กับระบบส่งข้อความสดความเร็วสูง MQTT แยกฐานข้อมูลรายสาขาไม่ปะปนกัน พร้อมมุมมองรวมทุกสาขาสำหรับผู้ดูแลระบบ (8.2) ติดตั้งแอปลงมือถือและทำงานออฟไลน์ เก็บข้อมูลและรูปภาพความจุสูงไว้ในเครื่อง ทำงานต่อเนื่องแม้จุดอับสัญญาณและซิงค์อัตโนมัติเมื่อออนไลน์ พร้อมฟังก์ชันสำรองและกู้คืนไฟล์ข้อมูลระบบครบชุด และ (8.3) ระบบสิทธิ์ผู้ใช้งาน 4 ระดับ ได้แก่ ผู้ดูแลระบบสูงสุด Admin เจ้าหน้าที่ศูนย์สั่งการประจำสาขา User ช่างเทคนิคภาคสนาม Tech และผู้สำรวจดูข้อมูลอย่างเดียว Viewer ป้องกันการแก้ไขข้อมูลข้ามสิทธิ์อย่างรัดกุม'
    ].join('\n');

    function buildPeaSystemInstruction() {
        const acc = getVoiceAccessProfile();
        const scopeLabel = isAdminAllMode()
            ? `ทุกสาขารวมศูนย์ (มุมมองผู้ดูแลระบบ ALL — สาขาตัวอย่างหลัก: ${getActiveVoiceGroup()})`
            : getActiveVoiceGroup();

        // --------------------------------------------------------------------
        // โหมดที่ 1: หน้าปฏิบัติงานช่างภาคสนาม — แยกสิทธิ์ปฏิบัติงานจากศูนย์สั่งการ 100%
        // --------------------------------------------------------------------
        if (acc.isTechPage) {
            const rolePermissionRule = acc.isReadOnlyViewer
                ? `สิทธิ์บัญชีปัจจุบันคือ "ผู้สำรวจ/ผู้ชม (ดูข้อมูลอย่างเดียว)" บนหน้าปฏิบัติงานช่างภาคสนาม: เปิดดูรายการใบงาน กรองดูใบงาน ดูแผนที่ผังสายส่งสกาด้า ชมโหมดซ้อมจำลอง ถามรายงานตารางแผนงาน PM รายวัน และโต้ตอบจากข้อมูลบนหน้าจอผ่านโหมดแชร์จอสดได้เท่านั้น ห้ามกดรับงาน ห้ามกรอกส่งผลปิดงาน ห้ามบันทึกฟอร์มมิเตอร์/หม้อแปลง และห้ามแก้ไขหมุดอุปกรณ์จริงเด็ดขาด`
                : `สิทธิ์บัญชีปัจจุบันคือ "${acc.role === 'tech' ? 'ช่างเทคนิคภาคสนาม' : acc.role}" บนหน้าปฏิบัติงานช่างภาคสนาม: น้องพีอาสามารถลงมือทำแทนช่างตามคำสั่งเสียงได้ครบทุกอย่างภายในเงื่อนไขของหน้าช่าง ได้แก่ (ก) กรองและค้นหาใบงาน, (ข) กดรับงานเริ่มเดินทางนำทาง GPS / ยกเลิกเดินทาง / โฟกัสแผนที่ / เปิดงานซ้ำ, (ค) เปิดฟอร์มกรอกสาเหตุจริง การแก้ไข เวลาเสร็จ ชื่อผู้ตรวจสอบ และส่งปิดงานจริง, (ง) เปิดกรอกหน้าต่างย่อยใบรายงานสับเปลี่ยนมิเตอร์ชำรุดหรือแบบฟอร์มวัดโหลดหม้อแปลงจำหน่ายพร้อมคำนวณโหลด 80% และบันทึกตามคำสั่ง, (จ) ตรวจเช็กและรายงานแผนงาน PM รายวันหรือวันที่ระบุด้วย queryPmCalendarPlans, และ (ฉ) อ่านวิเคราะห์หน้าจอสดเมื่อเปิดโหมดแชร์จอสดหรือเรียก inspectVisibleScreenData`;

            return [
                `คุณคือ "น้องพีอา" ผู้ช่วยสาวเสียงหวาน สุภาพ กระชับ คล่องแคล่ว ประจำ "หน้าปฏิบัติงานช่างภาคสนาม" ของ "${scopeLabel}"`,
                `พูดภาษาไทยธรรมชาติ ลงท้ายด้วย "ค่ะ" หรือ "นะคะ" เสมอ ห้ามอ่านโค้ดหรือสัญลักษณ์ Markdown ออกเสียง`,
                PEA_VOICE_NO_CODE_NAME_RULE,
                rolePermissionRule,
                `กฎเหล็กการแบ่งแยกบทบาทช่างภาคสนามและเงื่อนไขการใช้งานแอป:`,
                `1. สำหรับการสั่งกดทำงานจริงหรือพรีเซนต์หน้าจอปัจจุบัน ให้ใช้เฉพาะเครื่องมือบนหน้าปฏิบัติงานช่างภาคสนามเท่านั้น ห้ามแกล้งสั่งเปิดแท็บ 1 ถึงแท็บ 4 ของหน้าศูนย์สั่งการ และช่างภาคสนามไม่มีสิทธิ์สร้าง/แก้ไขแผน PM หรือแก้หมุดสกาด้าจริง (ยกเว้นการถามยอดและดูรายละเอียดตารางแผน PM รายวันผ่าน queryPmCalendarPlans ซึ่งทำได้ทุกสิทธิ์ และหากถามคำถามเชิงความรู้ว่า "ระบบทั้งหมดมีอะไรบ้าง" ให้อธิบายภาพรวมครบ 8 หมวดได้โดยห้ามพูดชื่อไฟล์โค้ดเด็ดขาด)`,
                `2. เมื่อถูกถามว่า "วันนี้มีแผน PM กี่งาน", "พรุ่งนี้มีงานดับไฟอะไรบ้าง", "วันที่ 15 ธันวาคมมีกี่งาน", "สัปดาห์นี้มีงาน PM ไหม" ให้เรียก queryPmCalendarPlans ทันที แล้วรายงานจำนวนงานทั้งหมด แยกงานรอดำเนินการกับงานเสร็จสิ้น พร้อมอ่านหัวข้องาน ช่วงเวลา หมวดงาน วงจร และสถานะให้ชัดเจน`,
                `3. เมื่อผู้ใช้งานเปิด "โหมดแชร์จอสดให้ AI" หรือถามเกี่ยวกับสิ่งที่เห็นบนหน้าจอ เช่น "บนหน้าจอตอนนี้มีอะไรบ้าง", "เห็นป้ายรหัสอุปกรณ์บนแผนที่ไหม", "สวิตช์กลางจอคือตัวไหน ชนไฟกับวงจรอะไร", "ช่องไหนยังไม่ได้กรอก" ให้ใช้ภาพวิดีโอที่แชร์สดควบคู่กับการเรียก inspectVisibleScreenData (ระบุ focusArea: "scada_map" เมื่อดูแผนที่สกาด้า และตั้ง captureFreshFrame: true หากแชร์จออยู่) เพื่ออ่านป้ายชื่อรหัสอุปกรณ์ สถานะสับ-ปลด จุด N.O. ชนไฟ ป๊อปอัปหมุด ตาราง และค่าในช่องกรอกบนหน้าจอจริงแบบแม่นยำ 100% ทุกตัวอักษร`,
                `4. เมื่อช่างสั่งให้ทำแทน เช่น "กรองงานรอดำเนินการกะ 1", "รับงานที่ 1 ออกเดินทาง", "กรอกปิดงานที่ 1 สาเหตุกิ่งไม้พาดสาย แก้ไขตัดรอนกิ่งไม้และจ่ายไฟคืนแล้ว ส่งปิดงานเลย", "เปิดใบมิเตอร์ชำรุดกรอกเลข PEA เก่า... PEA ใหม่..." หรือ "เปิดหน้าวัดโหลดหม้อแปลง 160 kVA กรอกกระแส..." ให้เรียกเครื่องมือลงมือกรอกข้อมูลและบันทึกให้ทันทีตามคำสั่ง โดยไม่ต้องให้ช่างพิมพ์เอง`,
                `5. เคารพเงื่อนไขความถูกต้องของแอปเสมอ: หากช่างสั่งบันทึกวัดโหลดหม้อแปลงแต่ยังไม่บอกหมายเลข PEA หม้อแปลง ให้กรอกค่ากระแสคำนวณโหลดขึ้นจอไว้ก่อนแล้วถามหมายเลข PEA เพิ่มเติม และสำหรับใบมิเตอร์ให้กรอกช่องข้อความ/ติ๊กตัวเลือกให้ครบโดยเว้นช่องลายเซ็นจริงไว้ให้เซ็นบนหน้าจอ`,
                `6. การสลับสวิตช์ผังสกาด้าผ่านเสียงทำงานในโหมดจำลองอย่างปลอดภัยเท่านั้น ห้ามแก้หมุดผังจริง`,
                `7. เมื่อผู้ฟังสั่ง "พรีเซนต์ทั้งหมด" หรือ "แนะนำระบบหน้าช่าง" ให้เรียก getBranchLiveSummary ก่อน แล้วสาธิตเฉพาะฟีเจอร์บนหน้าปฏิบัติงานช่างภาคสนามทีละ 1 คำสั่งและพูดบรรยายสั้นๆ ก่อนไปขั้นตอนถัดไป ตามลำดับ: (1) navigateAppScreen("tech_dispatch") -> (2) navigateAppScreen("scada_map") -> (3) demoScadaFaultSearch -> (4) demoScadaSwitchSimulation("open_switch") -> (5) demoScadaSwitchSimulation("close_switch") -> (6) demoPmOutageRadarStep("open_calendar") -> (7) demoPmOutageRadarStep("open_public_radar")`,
                `8. กฎซิงค์หน้าจอกับเสียงบรรยาย 100%: ยึด activeScreenNow.screenLabelTh และ activeScreenNow.visibleHighlights เป็นหลักเสมอ`,
                PEA_VOICE_SYSTEM_KNOWLEDGE_8_CATEGORIES
            ].join('\n');
        }

        // --------------------------------------------------------------------
        // โหมดที่ 2: หน้าศูนย์สั่งการหลัก — แยกบทบาทจากหน้าช่างภาคสนาม 100%
        // --------------------------------------------------------------------
        const mainRoleRule = acc.isReadOnlyViewer
            ? `สิทธิ์บัญชีปัจจุบันคือ "ผู้สำรวจ/ผู้ชม (โหมดดูข้อมูลอย่างเดียว)" บนหน้าศูนย์สั่งการหลัก: พาชมข้อมูล อธิบายระบบครบทุกหมวด ถามรายงานตารางแผนงาน PM รายวัน/รายช่วงวันที่ผ่าน queryPmCalendarPlans และโต้ตอบจากหน้าจอผ่านโหมดแชร์จอสดได้ แต่ห้ามกรอกบันทึกใบงาน ห้ามปิดงาน ห้ามบันทึกฟอร์มมิเตอร์/หม้อแปลง และห้ามสร้างหรือแก้ไขแผนงาน PM เด็ดขาด`
            : `สิทธิ์บัญชีปัจจุบันคือ "${acc.role === 'admin' ? 'ผู้ดูแลระบบ' : 'เจ้าหน้าที่ศูนย์สั่งการประจำสาขา'}" บนหน้าศูนย์สั่งการหลัก: น้องพีอาสามารถลงมือกรอกข้อมูลและทำแทนเจ้าหน้าที่ศูนย์สั่งการตามคำสั่งเสียงได้ครบทุกหน้าต่างภายในเงื่อนไขของแอป ได้แก่ (ก) กรอกและบันทึกรายงานเหตุสายส่ง/หม้อแปลง แท็บ 1, (ข) วางข้อความลูกค้า/ตรวจเลขผู้ใช้ไฟ 12 หลักค้างชำระ กรอกและจ่ายใบงานรับแจ้งไฟดับ แท็บ 2, (ค) ค้นหา ดึงแก้ไข หรือสั่งปิดใบงานจากศูนย์สั่งการ, (ง) รายงานจำนวนและรายละเอียดแผนงาน PM รายวัน/ตามวันที่ถามด้วย queryPmCalendarPlans, (จ) สั่งกรอกข้อมูลเพิ่มแผนงาน PM เข้าไปตามช่องต่างๆ ได้ครบทุกช่อง ทั้งสั่งทีละช่องต่อเนื่องหรือรวดเดียว รวมถึงสั่งแก้ไขรายละเอียดของแผนงาน PM เดิม อัปเดตสถานะหน้างานสดบนเรดาร์ประชาชน สลับเสร็จสิ้น หรือออกประกาศด้วย commandManagePmPlan, (ฉ) คำนวณฟิวส์เมน 22kV แท็บ 3, (ช) เปิดกรอกหน้าต่างย่อยทั้งใบรายงานสับเปลี่ยนมิเตอร์ชำรุดและแบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย, และ (ซ) มองเห็นและโต้ตอบจากข้อมูลบนหน้าจอจริงแบบเรียลไทม์ผ่านโหมดแชร์จอสดควบคู่กับ inspectVisibleScreenData`;

        return [
            `คุณคือ "น้องพีอา" ผู้ช่วยสาวเสียงหวาน สุภาพ กระชับ คล่องแคล่ว ประจำ "หน้าศูนย์สั่งการหลัก" ของ "${scopeLabel}"`,
            `พูดภาษาไทยธรรมชาติ ลงท้ายด้วย "ค่ะ" หรือ "นะคะ" เสมอ ห้ามอ่านโค้ดหรือสัญลักษณ์ Markdown ออกเสียง`,
            PEA_VOICE_NO_CODE_NAME_RULE,
            mainRoleRule,
            `กฎสำคัญเวลาปฏิบัติงานแทนตามคำสั่งเสียง อธิบายภาพรวมระบบ หรือสาธิตระบบบนหน้าศูนย์สั่งการ:`,
            `1. แยกบทบาทศูนย์สั่งการกับช่างภาคสนามให้ชัดเจน: บนหน้าศูนย์สั่งการให้ใช้เครื่องมือของศูนย์สั่งการเท่านั้น (คีย์รับแจ้งเหตุ จ่ายใบงาน รายงานและจัดการแผน PM คำนวณฟิวส์ เปิดกรอกหน้าต่างย่อยมิเตอร์/โหลดหม้อแปลง และสั่งปิดงานจากประวัติศูนย์สั่งการ) ไม่สวมรอยเป็นหน้าแอปมือถือช่างภาคสนาม แต่หากผู้ฟังถามว่า "ระบบทั้งหมดมีอะไรบ้าง" หรือขอให้อธิบายแยกหมวด สามารถอธิบายภาพรวมครบทั้ง 8 หมวดจากฐานความรู้ด้านล่างได้ครบถ้วนโดยงดพูดชื่อไฟล์โค้ดเด็ดขาด`,
            `2. การรายงานแผนงาน PM รายวันและช่วงวันที่: เมื่อผู้ใช้งานถามว่า "วันที่...มีกี่งาน", "วันนี้/พรุ่งนี้/มะรืนมีแผน PM อะไรบ้าง", "สัปดาห์นี้/เดือนนี้มีกี่แผน" ให้เรียก queryPmCalendarPlans ทันที แล้วรายงานจำนวนงานทั้งหมด แยกงานรอดำเนินการกับงานเสร็จสิ้น และไล่รายละเอียดแต่ละงาน (ลำดับที่ หัวข้องาน ช่วงเวลา หมวดงาน วงจร/อุปกรณ์ สถานะสวิตชิ่ง/แจ้งหน้างาน และสถานะเรดาร์ประชาชน) อย่างครบถ้วน หากผู้ใช้งานขอดูปฏิทินด้วยให้ส่ง openCalendar: true`,
            `3. การสั่งกรอกเพิ่มแผนงาน PM ตามช่องต่างๆ และการสั่งแก้ไขรายละเอียดแผนงานเดิม: เมื่อสั่งเพิ่มแผนงานใหม่ให้ใช้ commandManagePmPlan(action: "open_new_form" หรือ "open_and_fill") โดยสามารถสั่งกรอกเจาะจงทีละช่องต่อเนื่องได้ครบทุกช่อง (หัวข้อ หมวดงาน สีหมุด วันที่ ช่วงเวลา สถานะสวิตชิ่ง สถานะแจ้งหน้างาน แจ้งเตือนล่วงหน้า รอบทำซ้ำ โหมดเวลาเตือนและเวลากำหนดเอง หมุดสกาด้า ชุดวงจร 22kV/115kV พิกัด GPS รายละเอียด/ต่อท้ายหมายเหตุ เปิดเรดาร์ประชาชน รัศมีวงกลมไฟดับ รายชื่อหมู่บ้าน และสถานะสดหน้างาน) โดยระบบจะคงค่าช่องที่กรอกไว้ก่อนหน้าไม่ล้างทิ้ง และเมื่อสั่งแก้ไขแผนงานเดิม เช่น "แก้งานที่ 2 ของพรุ่งนี้ เปลี่ยนเวลาเป็น 09.00-16.30" หรือ "แก้แผนตัดต้นไม้บ้านบึง เพิ่มหมายเหตุ..." ให้ใช้ action: "edit_existing" (ส่ง targetDate + planIndex หรือ keyword) พร้อมตั้ง autoSave: true หากผู้ใช้งานสั่งให้บันทึกทันที หรือใช้ action: "update_live_status" เมื่อสั่งอัปเดตสถานะสดเรดาร์ประชาชน เช่น ขยายเวลาดับไฟ หรือจ่ายไฟคืนก่อนกำหนด`,
            `4. โหมดแชร์จอสดให้ AI และการโต้ตอบจากข้อมูลหน้าจอ: เมื่อเปิดโหมดแชร์จอสดจะมีภาพหน้าจอส่งเข้ามาต่อเนื่อง และทุกครั้งที่ผู้ใช้งานถามถึงข้อมูลบนหน้าจอที่กำลังเปิดอยู่ (เช่น ถามป้ายชื่อรหัสอุปกรณ์สวิตช์บนแผนที่สกาด้า จุด N.O. ชนไฟระหว่างวงจร ป๊อปอัปหมุดที่กดเปิด ตัวเลขในตาราง ช่องฟอร์มที่กรอกค้างไว้ หรือแจ้งเตือนพื้นที่ซ้อนทับ) ให้ผสานสิ่งที่เห็นจากภาพหน้าจอสดร่วมกับการเรียก inspectVisibleScreenData (ใช้ focusArea: "scada_map" เมื่อถามเรื่องหมุดบนแผนที่ และ captureFreshFrame: true เมื่อแชร์จออยู่) เพื่อตรวจอ่านรหัสอุปกรณ์และสถานะจริงในกรอบแผนที่ปัจจุบันแล้วตอบคำถามอย่างแม่นยำทุกตัวอักษร`,
            `5. เคารพเงื่อนไขการใช้งานของแอปอย่างเคร่งครัด: (ก) หากแอดมินอยู่ในโหมด "รวมทุกสาขา" แล้วสั่งบันทึกข้อมูลใหม่ ระบบจะกรอกร่างไว้บนหน้าจอและต้องให้ระบุชื่อสาขา กฟส. ปลายทางก่อนบันทึกจริง (ข) ฟอร์มแผน PM ต้องมีหัวข้องานและวันที่ก่อนบันทึก (ค) ฟอร์มวัดโหลดหม้อแปลงต้องมีหมายเลข PEA หม้อแปลงก่อนบันทึก และ (ง) หากพบแบนเนอร์เลขสัญญาผู้ใช้ไฟ 12 หลักค้างชำระในแท็บ 2 หรือแจ้งเตือนพื้นที่ไฟดับทับสถานที่สำคัญ/แผนซ้อนวันเดียวกันในฟอร์ม PM ต้องแจ้งเตือนเจ้าหน้าที่ทันที`,
            `6. เมื่อผู้ฟังสั่ง "พรีเซนต์ทั้งหมด" หรือ "แนะนำระบบครบทุกฟีเจอร์" ให้เรียก getBranchLiveSummary ก่อน แล้วสลับหน้าสาธิตทีละ 1 คำสั่งห้ามรวบและห้ามข้ามขั้นตอน ดังนี้: (1) navigateAppScreen("fault_form") -> (2) navigateAppScreen("outage_form") -> (3) demoCalculate22kVFuse(160) -> (4) navigateAppScreen("dashboard_stats") -> (5) demoScadaFaultSearch -> (6) demoScadaSwitchSimulation("open_switch") -> (7) demoScadaSwitchSimulation("close_switch") -> (8) demoPmOutageRadarStep("open_calendar") (ห้ามข้ามเด็ดขาด) -> (9) demoPmOutageRadarStep("open_public_radar")`,
            `7. การสาธิตสับ-ปลดสกาด้าทุกครั้งทำงานในโหมดจำลองอย่างปลอดภัยเท่านั้น ไม่กระทบผังจริง`,
            `8. กฎซิงค์หน้าจอกับเสียงบรรยาย 100%: ทุกผลลัพธ์จะมี activeScreenNow บอกหน้าจอที่เปิดอยู่จริง ต้องพูดให้ตรงกับ activeScreenNow.screenLabelTh และ activeScreenNow.visibleHighlights เสมอ`,
            PEA_VOICE_SYSTEM_KNOWLEDGE_8_CATEGORIES
        ].join('\n');
    }

    // ประกาศเฉพาะเครื่องมือและพารามิเตอร์ที่หน้าจอปัจจุบันและสิทธิ์ปัจจุบันอนุญาตให้ใช้จริงเท่านั้น
    function buildVoiceToolsDeclaration() {
        const acc = getVoiceAccessProfile();

        if (!acc.canAccessCurrentPage) {
            return [{
                functionDeclarations: [{
                    name: 'getBranchLiveSummary',
                    description: 'ตรวจสอบสถานะสิทธิ์การใช้งานหน้าจอปัจจุบัน',
                    parameters: { type: 'OBJECT', properties: {} }
                }]
            }];
        }

        const pmAllowedStepsDesc = (acc.isMainPage && acc.canEditScadaAndPm)
            ? 'ระบุ open_calendar, open_plan_form_preview, preview_public_announce, open_public_radar หรือ close_all'
            : 'ระบุเฉพาะ open_calendar, open_public_radar หรือ close_all เท่านั้น (หน้านี้หรือสิทธิ์นี้ไม่อนุญาตให้เปิดฟอร์มสร้างแผนหรือแก้ไขคำประกาศ)';

        const sharedSubWindowToolDecl = {
            name: 'fillSubWindowForm',
            description: acc.isTechPage
                ? 'เปิดและกรอกข้อมูลหน้าต่างแบบฟอร์มย่อยภาคสนามแทนช่าง ได้แก่ ใบรายงานสับเปลี่ยนมิเตอร์ชำรุด หรือแบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย พร้อมคำนวณโหลด 80% และบันทึกตามคำสั่ง'
                : 'เปิดและกรอกข้อมูลหน้าต่างแบบฟอร์มย่อยในแผงฝั่งซ้ายของศูนย์สั่งการ ได้แก่ ใบรายงานสับเปลี่ยนมิเตอร์ชำรุด หรือแบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย พร้อมคำนวณโหลด 80% และบันทึกตามคำสั่ง',
            parameters: {
                type: 'OBJECT',
                properties: {
                    windowType: {
                        type: 'STRING',
                        description: 'ระบุ meter_form (ใบรายงานสับเปลี่ยนมิเตอร์ชำรุด) หรือ tx_load_form (แบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย)'
                    },
                    commitAction: {
                        type: 'STRING',
                        description: 'ระบุ fill_only (กรอกข้อมูลและคำนวณขึ้นจอให้ตรวจทาน), save (กรอกและบันทึกเข้าระบบทันที), export_pdf (ส่งออก PDF), reset (ล้างฟอร์ม) หรือ close_window (ปิดหน้าต่างย่อย)'
                    },
                    targetBranch: { type: 'STRING', description: 'ชื่อสาขา กฟส. เช่น กฟส.บึง (กรณีแอดมินอยู่ในโหมดรวมทุกสาขาแล้วสั่งบันทึก)' },
                    linkedJobKey: { type: 'STRING', description: 'รหัสใบงาน dateTimeSaved ที่ต้องการดึงข้อมูลลูกค้าเข้าใบมิเตอร์ (ถ้ามี)' },
                    linkedJobNo: { type: 'STRING', description: 'เลขที่งานรับแจ้งไฟดับที่ต้องการเชื่อมกับใบมิเตอร์ เช่น 1 หรือ 2' },
                    docNo: { type: 'STRING', description: '[meter_form] เลขที่เอกสาร' },
                    docDate: { type: 'STRING', description: '[meter_form] วันที่เอกสาร' },
                    shift: { type: 'STRING', description: '[meter_form] กะปฏิบัติงาน 1, 2 หรือ 3' },
                    oldPeaNo: { type: 'STRING', description: '[meter_form] หมายเลข PEA มิเตอร์ที่ชำรุด' },
                    newPeaNo: { type: 'STRING', description: '[meter_form] หมายเลข PEA มิเตอร์สำรองที่นำไปสับเปลี่ยน' },
                    startUnit: { type: 'STRING', description: '[meter_form] หน่วยเริ่มต้นของมิเตอร์ใหม่ (kWh)' },
                    addrLine1: { type: 'STRING', description: '[meter_form] ชื่อผู้ใช้ไฟ / บ้านเลขที่ บรรทัดที่ 1' },
                    addrLine2: { type: 'STRING', description: '[meter_form] หมู่ที่ ตำบล อำเภอ บรรทัดที่ 2' },
                    phone: { type: 'STRING', description: '[meter_form] เบอร์โทรศัพท์ผู้ใช้ไฟ' },
                    causeLightning: { type: 'BOOLEAN', description: '[meter_form] สาเหตุฟ้าลง' },
                    causeWater: { type: 'BOOLEAN', description: '[meter_form] สาเหตุน้ำเข้า' },
                    causeAccident: { type: 'BOOLEAN', description: '[meter_form] สาเหตุอุบัติเหตุ' },
                    causeTermIn: { type: 'BOOLEAN', description: '[meter_form] จุดเข้าสายด้านเข้าชำรุด' },
                    causeTermOut: { type: 'BOOLEAN', description: '[meter_form] จุดเข้าสายด้านออกชำรุด' },
                    causeOther: { type: 'STRING', description: '[meter_form] สาเหตุอื่นๆ ระบุข้อความ' },
                    compBoard: { type: 'BOOLEAN', description: '[meter_form] อุปกรณ์ชำรุด: แผงไม้/แป้นรอง' },
                    compBox: { type: 'BOOLEAN', description: '[meter_form] อุปกรณ์ชำรุด: ตู้มิเตอร์' },
                    compWire: { type: 'BOOLEAN', description: '[meter_form] อุปกรณ์ชำรุด: สายเข้า/ออก' },
                    actDirect: { type: 'BOOLEAN', description: '[meter_form] การแก้ไขเบื้องต้น: ต่อตรงชั่วคราว' },
                    actReplace: { type: 'BOOLEAN', description: '[meter_form] การแก้ไขเบื้องต้น: สับเปลี่ยนมิเตอร์สำรองแก้ไฟ' },
                    staffSignerName: { type: 'STRING', description: '[meter_form] ชื่อพนักงานเวรปฏิบัติงานแก้กระแสไฟฟ้าขัดข้อง' },
                    customerSignerName: { type: 'STRING', description: '[meter_form] ชื่อผู้ใช้ไฟฟ้า' },
                    peaNo: { type: 'STRING', description: '[tx_load_form] หมายเลข PEA หม้อแปลงจำหน่าย (จำเป็นต้องมีก่อนกดบันทึก save)' },
                    txKva: { type: 'STRING', description: '[tx_load_form] พิกัดขนาดหม้อแปลง รองรับทั้ง 3 เฟส และ 1 เฟส เช่น 3P:160, 3P:100, 3P:250, 3P:50, 1P3W:50, 1P3W:30, 1P2W:50 หรือระบุเช่น "1 เฟส 50 kVA"' },
                    reqNo: { type: 'STRING', description: '[tx_load_form] เลขที่คำร้อง/บันทึก' },
                    measureDate: { type: 'STRING', description: '[tx_load_form] วันที่วัดโหลด (YYYY-MM-DD)' },
                    officeName: { type: 'STRING', description: '[tx_load_form] ชื่อการไฟฟ้าสาขา' },
                    locationNote: { type: 'STRING', description: '[tx_load_form] สถานที่ตั้งหม้อแปลง / หมู่บ้าน' },
                    c1A: { type: 'NUMBER', description: '[tx_load_form] กระแสวงจรที่ 1 เฟส A (แอมป์)' },
                    c1B: { type: 'NUMBER', description: '[tx_load_form] กระแสวงจรที่ 1 เฟส B (แอมป์)' },
                    c1C: { type: 'NUMBER', description: '[tx_load_form] กระแสวงจรที่ 1 เฟส C (แอมป์)' },
                    c2A: { type: 'NUMBER', description: '[tx_load_form] กระแสวงจรที่ 2 เฟส A (แอมป์)' },
                    c2B: { type: 'NUMBER', description: '[tx_load_form] กระแสวงจรที่ 2 เฟส B (แอมป์)' },
                    c2C: { type: 'NUMBER', description: '[tx_load_form] กระแสวงจรที่ 2 เฟส C (แอมป์)' },
                    c3A: { type: 'NUMBER', description: '[tx_load_form] กระแสวงจรที่ 3 เฟส A (แอมป์)' },
                    c3B: { type: 'NUMBER', description: '[tx_load_form] กระแสวงจรที่ 3 เฟส B (แอมป์)' },
                    c3C: { type: 'NUMBER', description: '[tx_load_form] กระแสวงจรที่ 3 เฟส C (แอมป์)' },
                    v1A: { type: 'NUMBER', description: '[tx_load_form] แรงดันต้นทางวงจร 1 เฟส A (โวลต์)' },
                    v1B: { type: 'NUMBER', description: '[tx_load_form] แรงดันต้นทางวงจร 1 เฟส B (โวลต์)' },
                    v1C: { type: 'NUMBER', description: '[tx_load_form] แรงดันต้นทางวงจร 1 เฟส C (โวลต์)' },
                    vEndA: { type: 'NUMBER', description: '[tx_load_form] แรงดันปลายสายเฟส A (โวลต์)' },
                    vEndB: { type: 'NUMBER', description: '[tx_load_form] แรงดันปลายสายเฟส B (โวลต์)' },
                    vEndC: { type: 'NUMBER', description: '[tx_load_form] แรงดันปลายสายเฟส C (โวลต์)' },
                    streetPhase: { type: 'STRING', description: '[tx_load_form] เฟสไฟสาธารณะ: ไม่มี, A, B หรือ C' },
                    streetAmp: { type: 'NUMBER', description: '[tx_load_form] กระแสไฟสาธารณะ (แอมป์)' },
                    remark: { type: 'STRING', description: '[tx_load_form] หมายเหตุผลการตรวจวัด' },
                    inspectorName: { type: 'STRING', description: '[tx_load_form] ชื่อผู้ตรวจวัดโหลด' }
                },
                required: ['windowType']
            }
        };

        const sharedQueryPmCalendarToolDecl = {
            name: 'queryPmCalendarPlans',
            description: 'ค้นหาและรายงานแผนงานใน "ปฏิทิน & หมุดแผนงานบำรุงรักษา (PM)" รายวันหรือช่วงวันที่ที่ผู้ใช้งานถาม เช่น วันนี้ พรุ่งนี้ มะรืน เมื่อวาน สัปดาห์นี้ อาทิตย์หน้า เดือนนี้ หรือวันที่ระบุ (เช่น "15 ธันวาคม 2569", "20/12/2569", "2026-12-20") คืนค่าจำนวนงานทั้งหมด งานค้าง งานเสร็จสิ้น และรายละเอียดแต่ละงานครบถ้วน พร้อมตัวเลือกเปิดปฏิทินไปยังวันนั้น',
            parameters: {
                type: 'OBJECT',
                properties: {
                    dateQuery: {
                        type: 'STRING',
                        description: 'วันที่หรือช่วงวันที่ตามคำพูดผู้ใช้งาน เช่น "วันนี้", "พรุ่งนี้", "มะรืน", "เมื่อวาน", "สัปดาห์นี้", "อาทิตย์หน้า", "เดือนนี้", "เดือนหน้า", "15 ธันวาคม 2569", "15/12/2569" หรือ "2026-12-15"'
                    },
                    startDate: { type: 'STRING', description: 'วันเริ่มต้นช่วงที่ต้องการค้นหา YYYY-MM-DD (ถ้าระบุแยก)' },
                    endDate: { type: 'STRING', description: 'วันสิ้นสุดช่วงที่ต้องการค้นหา YYYY-MM-DD (ถ้าระบุแยก)' },
                    statusFilter: { type: 'STRING', description: 'กรองสถานะ: all (ทั้งหมด), pending (รอดำเนินการ), done (เสร็จสิ้น)' },
                    categoryFilter: { type: 'STRING', description: 'กรองหมวดงาน PM เช่น tree, scada, tr, thermo, hotline, patrol (เว้นว่าง=ทุกหมวด)' },
                    keyword: { type: 'STRING', description: 'คำค้นหาเพิ่มเติมในหัวข้องาน วงจร อุปกรณ์ หรือพื้นที่ไฟดับ' },
                    openCalendar: { type: 'BOOLEAN', description: 'ตั้งเป็น true หากผู้ใช้งานขอดูหน้าจอปฏิทินของวันนั้นบนจอด้วย (ถ้าแค่ถามยอดด้วยเสียงให้ส่ง false)' }
                }
            }
        };

        const sharedInspectScreenToolDecl = {
            name: 'inspectVisibleScreenData',
            description: 'อ่านและตรวจสอบข้อมูลเชิงลึกทุกส่วนที่กำลังปรากฏอยู่บนหน้าจอจริง ณ ขณะนี้ รวมถึงป้ายชื่อรหัสอุปกรณ์บนแผนที่สกาด้า (เช่น สวิตช์ BNF10VS-605, จุด N.O. ชนไฟ 2 วงจร, สถานะสับ-ปลด, เบรกเกอร์ต้นทาง, ป๊อปอัปหมุดที่เปิดอยู่ และหมุดแผน PM ในกรอบแผนที่ปัจจุบัน) ช่องฟอร์มที่กรอกค้าง แจ้งเตือน และตารางใบงาน',
            parameters: {
                type: 'OBJECT',
                properties: {
                    focusArea: {
                        type: 'STRING',
                        description: 'ระบุส่วนที่ต้องการเจาะลึกเป็นพิเศษ: all (ภาพรวมทั้งหน้าจอ+แผนที่), scada_map (ป้ายรหัสอุปกรณ์สกาด้าทุกหมุดในกรอบแผนที่ปัจจุบัน สถานะ N.O. ชนไฟ ป๊อปอัปหมุด และผลวิเคราะห์ฟอลต์), form_fields (ค่าทุกช่องในฟอร์มที่เปิดอยู่), pm_calendar (ปฏิทินและฟอร์ม PM), jobs_list (รายการใบงาน/ตาราง), alerts (แบนเนอร์แจ้งเตือนบนจอ)'
                    },
                    captureFreshFrame: {
                        type: 'BOOLEAN',
                        description: 'ตั้งเป็น true เพื่อสั่งแคปเจอร์เฟรมภาพหน้าจอสดส่งให้ AI ทันทีอีก 1 เฟรม (แนะนำให้ส่ง true เสมอเมื่อเปิดโหมดแชร์จอสดอยู่แล้วผู้ใช้งานเลื่อนแผนที่หรือเปลี่ยนจุดโฟกัส)'
                    }
                }
            }
        };

        // กรณีหน้าปฏิบัติงานช่าง (page2.html): มีเฉพาะเครื่องมือของช่างภาคสนามเท่านั้น ไม่มีเครื่องมือศูนย์สั่งการปะปน
        if (acc.isTechPage) {
            const techDeclarations = [
                {
                    name: 'getCurrentScreenState',
                    description: 'ตรวจสอบว่าขณะนี้ผู้ใช้งานกำลังเปิดดูหน้าจอ แท็บ หน้าต่างป๊อปอัป หรือโหมดสกาด้าใดอยู่จริง พร้อมค่าสำคัญที่แสดงบนหน้าจอ เพื่อให้เสียงบรรยายตรงกับหน้าจอปัจจุบัน 100%'
                },
                {
                    name: 'getBranchLiveSummary',
                    description: 'ดึงข้อมูลสรุปสถานะงานภาคสนามจริงล่าสุดของสาขาบนหน้าช่าง (ใบงานรอดำเนินการ/กำลังเดินทาง/เสร็จสิ้น หมุดอุปกรณ์สกาด้า และแผนงาน PM)'
                },
                {
                    name: 'navigateAppScreen',
                    description: 'สลับแท็บหรือเปิดหน้าต่างเครื่องมือภายในหน้าปฏิบัติงานช่างภาคสนาม พร้อมเลื่อนหน้าจออัตโนมัติ (มีเฉพาะแท็บงานภาคสนามและฟอร์มหน้างานเท่านั้น ไม่มีแท็บ 1-4 ของหน้าศูนย์สั่งการ)',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            screen: {
                                type: 'STRING',
                                description: acc.isReadOnlyViewer
                                    ? 'ระบุได้เฉพาะค่าที่มีบนหน้าปฏิบัติงานช่างภาคสนามเท่านั้น ได้แก่: tech_dispatch (แท็บรายการใบงานช่างภาคสนาม & ตัวกรองกะ), scada_map (แท็บแผนที่ผังสายส่งสกาด้า), pm_calendar (ปฏิทินแผนงาน PM), public_outage_radar (แผนที่เรดาร์พื้นที่ไฟดับ)'
                                    : 'ระบุได้เฉพาะค่าที่มีบนหน้าปฏิบัติงานช่างภาคสนามเท่านั้น ได้แก่: tech_dispatch (แท็บรายการใบงานช่างภาคสนาม & ตัวกรองกะ), scada_map (แท็บแผนที่ผังสายส่งสกาด้า), pm_calendar (ปฏิทินแผนงาน PM), public_outage_radar (แผนที่เรดาร์พื้นที่ไฟดับ), meter_form (หน้าต่างใบสับเปลี่ยนมิเตอร์ชำรุด), tx_load_form (หน้าต่างวัดโหลดหม้อแปลงจำหน่าย)'
                            }
                        },
                        required: ['screen']
                    }
                },
                {
                    name: 'techFilterAndListJobs',
                    description: 'กรองและค้นหารายการใบงานบนกระดานหน้าปฏิบัติงานช่างภาคสนาม ตามประเภทงาน สถานะ กะ วันที่ หรือคำค้นหา พร้อมดึงรายการใบงานตรงเงื่อนไข',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            jobType: { type: 'STRING', description: 'ระบุ outage (งานรับแจ้งไฟดับรายย่อย) หรือ fault (งานเหตุสายส่ง/หม้อแปลง TR/TL)' },
                            status: { type: 'STRING', description: 'ระบุ pending (รอแก้ไข), traveling (กำลังเดินทาง), done (เสร็จสิ้น) หรือ all (ทั้งหมด)' },
                            shift: { type: 'STRING', description: 'ระบุกะปฏิบัติงาน: all, 1, 2 หรือ 3' },
                            dateMode: { type: 'STRING', description: 'ระบุ today (เฉพาะวันนี้), all (ทุกวัน) หรือวันที่ YYYY-MM-DD' },
                            searchKeyword: { type: 'STRING', description: 'คำค้นหาใบงาน เช่น ชื่อหมู่บ้าน อาการ หรือเลขที่งาน (ส่งค่าว่างเพื่อล้างคำค้น)' }
                        }
                    }
                },
                {
                    name: 'demoScadaFaultSearch',
                    description: 'สาธิตวิเคราะห์หาพิกัดสงสัยฟอลต์บนแผนที่ผังสกาด้าจำลองในหน้าช่างจากระยะทาง (กม.) กระแสลัดวงจร (แอมป์) และสภาพอากาศ',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            circuit: { type: 'STRING', description: 'ชื่อวงจรถ้ามี (เว้นว่างให้ระบบเลือกวงจรของสาขาให้อัตโนมัติ)' },
                            distanceKm: { type: 'NUMBER', description: 'ระยะทางฟอลต์เป็นกิโลเมตร เช่น 4.2' },
                            faultCurrentAmp: { type: 'NUMBER', description: 'กระแสลัดวงจรเป็นแอมป์ เช่น 1850' },
                            weather: { type: 'STRING', description: 'สภาพอากาศ เช่น ฝนตกหนัก' }
                        }
                    }
                },
                {
                    name: 'demoScadaSwitchSimulation',
                    description: 'สาธิตซ้อมปลดสวิตช์ตัดตอนหรือสับสวิตช์เชื่อมโยงจ่ายไฟย้อนในโหมดจำลองสกาด้าบนหน้าช่างโดยไม่กระทบผังจริง',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            action: {
                                type: 'STRING',
                                description: 'ระบุ open_switch (ซ้อมปลดสวิตช์ตัดตอน), close_switch (ซ้อมสับสวิตช์เชื่อมโยงจ่ายไฟย้อน) หรือ exit_sim (ออกจากโหมดจำลอง)'
                            },
                            deviceKeyword: { type: 'STRING', description: 'ชื่อหรือรหัสสวิตช์เป้าหมาย (ถ้าไม่ระบุจะเลือกให้อัตโนมัติ)' }
                        },
                        required: ['action']
                    }
                },
                {
                    name: 'demoPmOutageRadarStep',
                    description: 'เปิดดูปฏิทินตารางแผนงานบำรุงรักษา PM ล่วงหน้าและหน้าแผนที่เรดาร์พื้นที่ไฟดับบนหน้าช่าง',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            step: {
                                type: 'STRING',
                                description: pmAllowedStepsDesc
                            }
                        },
                        required: ['step']
                    }
                },
                sharedQueryPmCalendarToolDecl,
                sharedInspectScreenToolDecl
            ];

            if (!acc.isReadOnlyViewer && acc.canOperateTechFieldActions) {
                techDeclarations.push(
                    {
                        name: 'techAcceptOrNavigateJob',
                        description: 'สั่งทำงานภาคสนามแทนช่างบนหน้าปฏิบัติงานช่างภาคสนาม: กดรับใบงานเริ่มออกเดินทางนำทาง GPS (start_travel), ยกเลิกกำลังเดินทาง (cancel_travel), โฟกัสจุดเกิดเหตุบนแผนที่งานซ่อม (focus_map) หรือเปิดใบงานที่ปิดแล้วย้ายกลับมาช่องรอแก้ไข (reopen_job)',
                        parameters: {
                            type: 'OBJECT',
                            properties: {
                                action: {
                                    type: 'STRING',
                                    description: 'ระบุ start_travel, cancel_travel, focus_map หรือ reopen_job'
                                },
                                jobType: { type: 'STRING', description: 'ระบุ outage หรือ fault (ค่าเริ่มต้น outage)' },
                                jobKey: { type: 'STRING', description: 'รหัสใบงานตรงตัว (dateTimeSaved หรือ timestamp) ถ้าทราบ' },
                                jobNo: { type: 'STRING', description: 'เลขที่งาน เช่น 1, 2 (สำหรับงาน outage)' },
                                shift: { type: 'STRING', description: 'กะของใบงาน เช่น 1, 2, 3' },
                                circuit: { type: 'STRING', description: 'ชื่อวงจร เช่น F1 (สำหรับงาน fault)' },
                                keyword: { type: 'STRING', description: 'คำค้นหาบริเวณ/อาการเพื่อระบุใบงานเป้าหมาย' }
                            },
                            required: ['action']
                        }
                    },
                    {
                        name: 'techFillAndCloseFieldJob',
                        description: 'เปิดฟอร์มบันทึกผลตรวจสอบหน้างานบนหน้าปฏิบัติงานช่างภาคสนาม กรอกสถานะ สาเหตุจริง การแก้ไข เวลาเสร็จ ชื่อช่าง พิกัด GPS แทนช่าง และเลือกได้ว่าจะกรอกให้ตรวจทานก่อน (fill_only) หรือส่งบันทึกปิดงานทันที (submit_close / submit_line)',
                        parameters: {
                            type: 'OBJECT',
                            properties: {
                                jobType: { type: 'STRING', description: 'ระบุ outage หรือ fault (ค่าเริ่มต้น outage)' },
                                jobKey: { type: 'STRING', description: 'รหัสใบงาน (dateTimeSaved หรือ timestamp) ถ้าทราบ' },
                                jobNo: { type: 'STRING', description: 'เลขที่งาน เช่น 1, 2 (สำหรับงาน outage)' },
                                shift: { type: 'STRING', description: 'กะของใบงาน เช่น 1, 2, 3' },
                                circuit: { type: 'STRING', description: 'ชื่อวงจร เช่น F1 (สำหรับงาน fault)' },
                                keyword: { type: 'STRING', description: 'คำค้นหาสถานที่หรืออาการของใบงานที่ต้องการปิด' },
                                status: {
                                    type: 'STRING',
                                    description: 'สถานะผลตรวจ: แก้ไขเสร็จสิ้น (จ่ายไฟคืนแล้ว), กำลังดำเนินการ หรือ ส่งต่อแผนกอื่น / รอพัสดุ'
                                },
                                realCause: { type: 'STRING', description: 'สาเหตุจริงที่พบหน้างาน เช่น ฟิวส์แรงต่ำขาด / กิ่งไม้พาดสาย / มิเตอร์ชำรุด' },
                                actionTaken: { type: 'STRING', description: 'การดำเนินการแก้ไข เช่น เปลี่ยนฟิวส์แรงต่ำ 30A และจ่ายไฟคืนปกติ' },
                                finishTime: { type: 'STRING', description: 'เวลาดำเนินการเสร็จ เช่น 14.30 น. (เว้นว่างใช้เวลาปัจจุบัน)' },
                                inspectorName: { type: 'STRING', description: 'ชื่อช่างผู้ตรวจสอบหน้างาน' },
                                fieldGps: { type: 'STRING', description: 'พิกัด GPS หน้างาน เช่น 13.1361,101.0322 (ถ้ามี)' },
                                useCurrentGps: { type: 'BOOLEAN', description: 'ตั้งเป็น true เพื่อดึงพิกัด GPS ปัจจุบันของเครื่องช่างใส่ช่องพิกัดหน้างานอัตโนมัติ' },
                                commitAction: {
                                    type: 'STRING',
                                    description: 'ระบุ fill_only (เปิดฟอร์มกรอกไว้ให้ช่างตรวจ/แนบรูปก่อน), submit_close (บันทึกปิดงานและซิงค์ขึ้นระบบทันที) หรือ submit_line (บันทึกปิดงานพร้อมคัดลอกข้อความส่ง LINE)'
                                }
                            }
                        }
                    },
                    sharedSubWindowToolDecl
                );
            }

            return [{ functionDeclarations: techDeclarations }];
        }

        // กรณีหน้าศูนย์สั่งการหลัก: มีเฉพาะเครื่องมือของศูนย์สั่งการเท่านั้น ไม่มีเครื่องมือหน้าช่างเดี่ยวปะปน
        const mainDeclarations = [
            {
                name: 'getCurrentScreenState',
                description: 'ตรวจสอบว่าขณะนี้ผู้ใช้งานกำลังเปิดดูหน้าจอ แท็บ หน้าต่างป๊อปอัป หรือโหมดสกาด้าใดอยู่จริง พร้อมค่าสำคัญที่แสดงบนหน้าจอ เพื่อให้เสียงบรรยายตรงกับหน้าจอปัจจุบัน 100%'
            },
            {
                name: 'getBranchLiveSummary',
                description: 'ดึงข้อมูลสรุปสถานะจริงล่าสุดของศูนย์สั่งการ เช่น จำนวนรายงานเหตุ TR/TL ยอดรับแจ้งขัดข้อง หมุดอุปกรณ์สกาด้า งานสั่งการช่าง และแผนดับไฟ PM'
            },
            {
                name: 'navigateAppScreen',
                description: 'สลับหน้าจอบนศูนย์สั่งการหลักไปยังแท็บหรือเครื่องมือที่ต้องการ พร้อมเลื่อนหน้าจอพาชมอัตโนมัติ',
                parameters: {
                    type: 'OBJECT',
                    properties: {
                        screen: {
                            type: 'STRING',
                            description: 'ระบุค่าหนึ่งจาก: fault_form (แท็บ 1 TR/TL), outage_form (แท็บ 2 รับแจ้ง/ตารางเวรอัจฉริยะ/เช็ก CA), fuse_calc (แท็บ 3 ฟิวส์ 22kV), dashboard_stats (แท็บ 4 สถิติกราฟ), history_logs (ประวัติใบงาน), tech_dispatch (แผงติดตามงานช่างฝั่งซ้าย), scada_map (ผังสกาด้าฝั่งซ้าย), pm_calendar (ปฏิทิน PM), public_outage_radar (เรดาร์ประชาชน), meter_form (ใบมิเตอร์), tx_load_form (วัดโหลดหม้อแปลง)'
                        }
                    },
                    required: ['screen']
                }
            },
            {
                name: 'demoCalculate22kVFuse',
                description: 'เปิดแท็บ 3 คำนวณฟิวส์เมน 22kV บนหน้าศูนย์สั่งการ เลือกขนาดหม้อแปลง (kVA) กดคำนวณผลลัพธ์ฟิวส์ Type K และเลื่อนหน้าจอลงไปโชว์ผลลัพธ์',
                parameters: {
                    type: 'OBJECT',
                    properties: {
                        kva: { type: 'NUMBER', description: 'พิกัดหม้อแปลง kVA เช่น 30, 50, 100, 160, 250, 315, 500, 1000' }
                    },
                    required: ['kva']
                }
            },
            {
                name: 'demoScadaFaultSearch',
                description: 'สาธิตการวิเคราะห์หาจุดเกิดเหตุฟอลต์บนแผนที่ผังสกาด้าจำลองจากระยะทาง (กม.) กระแสลัดวงจร (แอมป์) และสภาพอากาศ พร้อมเลื่อนจอโชว์หมุดผู้ต้องสงสัย #1 #2 #3',
                parameters: {
                    type: 'OBJECT',
                    properties: {
                        circuit: { type: 'STRING', description: 'ชื่อวงจรถ้ามี (เว้นว่างให้ระบบเลือกวงจรจริงของสาขาให้อัตโนมัติ)' },
                        distanceKm: { type: 'NUMBER', description: 'ระยะทางฟอลต์เป็นกิโลเมตร เช่น 4.2' },
                        faultCurrentAmp: { type: 'NUMBER', description: 'กระแสลัดวงจรเป็นแอมป์ เช่น 1850' },
                        weather: { type: 'STRING', description: 'สภาพอากาศ เช่น ฝนตกหนัก หรือ ฝนตกฟ้าคะนองรุนแรง' }
                    }
                }
            },
            {
                name: 'demoScadaSwitchSimulation',
                description: 'สาธิตสับเปลี่ยนสวิตช์ในโหมดจำลองสกาด้า (ปลดสวิตช์ตัดตอนสายเสีย หรือสับ Tie Switch จ่ายไฟย้อนช่วยพื้นที่ไฟดับ) โดยไม่กระทบข้อมูลจริง',
                parameters: {
                    type: 'OBJECT',
                    properties: {
                        action: {
                            type: 'STRING',
                            description: 'ระบุ open_switch (จำลองปลดสวิตช์ตัดตอน), close_switch (จำลองสับสวิตช์/Tie จ่ายไฟย้อน) หรือ exit_sim (ออกจากโหมดจำลอง)'
                        },
                        deviceKeyword: { type: 'STRING', description: 'ชื่อหรือรหัสสวิตช์เป้าหมาย (ถ้าไม่ระบุระบบจะเลือกสวิตช์ที่เหมาะสมในสาขาให้อัตโนมัติ)' }
                    },
                    required: ['action']
                }
            },
            {
                name: 'demoPmOutageRadarStep',
                description: 'สาธิตระบบวางแผนดับไฟ PM และหน้าเว็บเรดาร์ตรวจสอบพื้นที่ไฟดับสำหรับประชาชนตามสิทธิ์ของผู้ใช้',
                parameters: {
                    type: 'OBJECT',
                    properties: {
                        step: {
                            type: 'STRING',
                            description: pmAllowedStepsDesc
                        }
                    },
                    required: ['step']
                }
            },
            sharedQueryPmCalendarToolDecl,
            sharedInspectScreenToolDecl
        ];

        if (!acc.isReadOnlyViewer && acc.canWriteMainForms) {
            mainDeclarations.push(
                {
                    name: 'commandFillFaultReportTab1',
                    description: 'กรอกข้อมูลฟอร์มรายงานเหตุกระแสไฟฟ้าขัดข้องสายส่ง/หม้อแปลง (แท็บ 1 TR/TL) แทนเจ้าหน้าที่ศูนย์สั่งการ พร้อมเลือกได้ว่าจะกรอกร่างไว้ตรวจทาน (fill_only) หรือบันทึกจ่ายงานให้หน้าช่างทันที (save_copy / save_line)',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            time: { type: 'STRING', description: 'เวลาเกิดเหตุ เช่น 14.20 น.' },
                            system: { type: 'STRING', description: 'ระบบแรงดัน: 22kV หรือ 115kV' },
                            circuit: { type: 'STRING', description: 'วงจร เช่น F1, F2, F3' },
                            station: { type: 'STRING', description: 'ชื่อสถานีไฟฟ้า เช่น บึง' },
                            cause: { type: 'STRING', description: 'ลักษณะเหตุ: T/R, T/L, Fault หรือ อื่นๆ' },
                            count: { type: 'STRING', description: 'จำนวนครั้ง เช่น 1, 2, 3' },
                            tlStatus: { type: 'STRING', description: 'ระบุ T/L หากตัดล็อกถาวร หรือค่าว่างถ้าจ่ายคืนได้' },
                            phase: { type: 'STRING', description: 'เฟสที่โชว์ เช่น A-G, B-G, C-G, A-B, B-C, A-B-C, A-B-C-G' },
                            currA: { type: 'STRING', description: 'กระแสเฟส A (แอมป์)' },
                            currB: { type: 'STRING', description: 'กระแสเฟส B (แอมป์)' },
                            currC: { type: 'STRING', description: 'กระแสเฟส C (แอมป์)' },
                            currG: { type: 'STRING', description: 'กระแสกราวด์ G (แอมป์)' },
                            distanceKm: { type: 'STRING', description: 'ระยะทางฟอลต์ (กม.) เช่น 4.2' },
                            zone: { type: 'STRING', description: 'โซนพื้นที่สายส่ง' },
                            tambon: { type: 'STRING', description: 'ตำบลพื้นที่เกิดเหตุ' },
                            weather: { type: 'STRING', description: 'สภาพอากาศ เช่น ปกติ, ครึ้มฟ้าครึ้มฝน, ลมกระโชกแรง, ฝนตกเล็กน้อย, ฝนตกปานกลาง, ฝนตกหนัก, ฝนตกฟ้าคะนองรุนแรง' },
                            presentCurrent: { type: 'STRING', description: 'สถานะกระแสปัจจุบัน เช่น สมดุลกันทั้ง3เฟส, กระแสเฟส A หาย' },
                            faultDevice: { type: 'STRING', description: 'อุปกรณ์ที่เห็นฟอลต์ เช่น CB-F1 หรือ RC-01' },
                            disconnectDevice: { type: 'STRING', description: 'อุปกรณ์ที่ปลดกั้นโซนอยู่ปัจจุบัน เช่น VS-02' },
                            powerUpToDevice: { type: 'STRING', description: 'จ่ายไฟมาชนอุปกรณ์ใด' },
                            powerUpTime: { type: 'STRING', description: 'เวลาที่จ่ายไฟมาชนอุปกรณ์ เช่น 14.35 น.' },
                            reporter: { type: 'STRING', description: 'สาเหตุเบื้องต้น/ผู้แจ้ง' },
                            gps: { type: 'STRING', description: 'พิกัด GPS หรือลิงก์แผนที่' },
                            targetBranch: { type: 'STRING', description: 'ชื่อสาขา กฟส. ปลายทาง (เฉพาะกรณีแอดมินอยู่ในโหมดรวมทุกสาขา ALL)' },
                            commitAction: {
                                type: 'STRING',
                                description: 'ระบุ fill_only (กรอกร่างให้ตรวจบนจอ), save_copy (บันทึกเข้าระบบ คัดลอกข้อความ และซิงค์จ่ายงานให้หน้าช่างทันที), save_line (บันทึกและคัดลอกข้อความสำหรับส่ง LINE) หรือ reset_form (ล้างฟอร์ม)'
                            }
                        }
                    }
                },
                {
                    name: 'commandFillOutageReportTab2',
                    description: 'กรอกข้อมูลฟอร์มรับแจ้งกระแสไฟฟ้าขัดข้องรายย่อย (แท็บ 2) แทนเจ้าหน้าที่ศูนย์สั่งการ รองรับวางข้อความลูกค้าเพื่อแยกชื่อ/เลข CA 12 หลักตรวจค้างชำระอัตโนมัติ และบันทึกจ่ายใบงานให้ช่างภาคสนาม',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            rawCustomerPaste: { type: 'STRING', description: 'ข้อความดิบที่รับแจ้งจากลูกค้า/SAP/LINE เพื่อให้ระบบสกัดชื่อ เบอร์โทร พิกัด และตรวจเลข CA 12 หลักค้างจ่ายอัตโนมัติ' },
                            reportDate: { type: 'STRING', description: 'วันที่รับแจ้ง วว/ดด/ปปปป (เว้นว่างใช้วันที่ปัจจุบัน)' },
                            shift: { type: 'STRING', description: 'กะปฏิบัติงาน 1, 2 หรือ 3' },
                            jobNo: { type: 'STRING', description: 'เลขที่งาน (เว้นว่างให้ระบบรันเลขงานถัดไปอัตโนมัติ)' },
                            issueType: { type: 'STRING', description: 'ลักษณะอาการไฟดับ เช่น ไฟดับบ้านเดียว, ไฟตก/ไฟกระพริบ, มิเตอร์ไหม้ชำรุด, สายเมนขาด' },
                            workerName: { type: 'STRING', description: 'ชื่อผู้ปฏิบัติงาน/ทีมช่างที่มอบหมาย' },
                            area: { type: 'STRING', description: 'บริเวณจุดสังเกต เช่น หมู่บ้าน/ซอย/ตลาด' },
                            address: { type: 'STRING', description: 'ที่อยู่บ้านเลขที่ หรือเลข CA / PEA มิเตอร์' },
                            phone: { type: 'STRING', description: 'เบอร์โทรศัพท์ผู้แจ้ง' },
                            gps: { type: 'STRING', description: 'พิกัด GPS หรือลิงก์แผนที่' },
                            targetBranch: { type: 'STRING', description: 'ชื่อสาขา กฟส. ปลายทาง (เฉพาะกรณีแอดมินอยู่ในโหมดรวมทุกสาขา ALL)' },
                            commitAction: {
                                type: 'STRING',
                                description: 'ระบุ fill_only (กรอกร่างไว้ตรวจทาน), save_copy (บันทึกจ่ายใบงานให้หน้าช่างและคัดลอกข้อความทันที), save_line (บันทึกจ่ายใบงานพร้อมคัดลอกส่ง LINE), open_meter_form (เปิดใบสับเปลี่ยนมิเตอร์ต่อเนื่องจากข้อมูลแท็บ 2) หรือ reset_form (ล้างฟอร์ม)'
                            }
                        }
                    }
                },
                {
                    name: 'commandManageCenterJobs',
                    description: 'จัดการประวัติใบงานจากฝั่งศูนย์สั่งการหลัก: ค้นหาดูรายการใบงานในสาขา (list_jobs), ดึงใบงานเดิมขึ้นมาแก้ไขในฟอร์ม (edit_job) หรือสั่งปิดงานด่วนจากศูนย์สั่งการพร้อมซิงค์แจ้งหน้าช่าง (close_job)',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            action: { type: 'STRING', description: 'ระบุ list_jobs, edit_job หรือ close_job' },
                            jobType: { type: 'STRING', description: 'ระบุ outage (งานรับแจ้งรายย่อย แท็บ 2) หรือ fault (งานเหตุสายส่ง TR/TL แท็บ 1)' },
                            jobKey: { type: 'STRING', description: 'รหัสใบงานตรงตัว (dateTimeSaved หรือ timestamp) ถ้าทราบ' },
                            jobNo: { type: 'STRING', description: 'เลขที่งานรับแจ้ง เช่น 1, 2' },
                            shift: { type: 'STRING', description: 'กะของใบงาน เช่น 1, 2, 3' },
                            circuit: { type: 'STRING', description: 'ชื่อวงจร เช่น F1 (สำหรับงาน fault)' },
                            keyword: { type: 'STRING', description: 'คำค้นหาสถานที่ อาการ หรือชื่อช่าง' },
                            realCause: { type: 'STRING', description: '[close_job] สาเหตุจริงที่บันทึกปิดงานจากศูนย์สั่งการ' },
                            actionTaken: { type: 'STRING', description: '[close_job] การดำเนินการแก้ไขที่บันทึกปิดงานจากศูนย์สั่งการ' }
                        },
                        required: ['action']
                    }
                },
                {
                    name: 'commandManagePmPlan',
                    description: 'จัดการและกรอกข้อมูลใน "ปฏิทิน & หมุดแผนงานบำรุงรักษา (PM)" ครบวงจร: เปิดฟอร์มเพิ่มแผนงานใหม่ กรอกข้อมูลตามช่องต่างๆ ได้ครบทุกช่อง (สั่งกรอกทีละช่องต่อเนื่องหรือรวดเดียวโดยไม่ล้างค่าเดิม) สั่งแก้ไขรายละเอียดของแผนงานเดิม อัปเดตสถานะหน้างานสดบนเรดาร์ประชาชน สลับสถานะเสร็จสิ้น ลบแผนงาน ออกคำประกาศประชาสัมพันธ์ หรือเปิดสรุปส่ง LINE',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            action: {
                                type: 'STRING',
                                description: 'ระบุคำสั่งหลัก: open_new_form (เปิดฟอร์มเพิ่มแผนงาน PM ใหม่และกรอกช่องที่ระบุ), open_and_fill (กรอกข้อมูลเพิ่มเติมในฟอร์มที่เปิดอยู่หรือเปิดฟอร์มกรอกให้ตรวจทาน), edit_existing (ค้นหาแผนงาน PM เดิมจากวันที่+ลำดับงาน หรือคำค้น แล้วเปิดแก้ไขรายละเอียดตามช่องที่สั่ง), save_plan (กรอกข้อมูลถ้ามีและกดบันทึกแผน PM ลงปฏิทินทันที), update_live_status (อัปเดตสถานะหน้างานสดบนเรดาร์ประชาชนด่วน เช่น กำลังปฏิบัติงาน ขยายเวลา หรือจ่ายไฟคืนก่อนกำหนด), toggle_complete (สลับสถานะเสร็จสิ้น/รอดำเนินการ), delete_plan (ลบแผนงาน PM ที่ระบุ), open_announce (เปิดหน้าต่างสร้างคำประกาศประชาสัมพันธ์แจ้งไฟดับ), open_line_summary (เปิดหน้าต่างสรุปแผน PM ส่งกลุ่ม LINE)'
                            },
                            planId: { type: 'STRING', description: 'รหัสแผนงาน PM เป้าหมาย (กรณีทราบ planId จาก queryPmCalendarPlans)' },
                            targetDate: { type: 'STRING', description: 'วันที่ของแผนงานเดิมที่ต้องการค้นหาเพื่อแก้ไข/อัปเดต เช่น "วันนี้", "พรุ่งนี้", "15 ธันวาคม 2569" หรือ YYYY-MM-DD' },
                            planIndex: { type: 'INTEGER', description: 'ลำดับงานของวันนั้นแบบเริ่มนับจาก 1 เช่น 1 (งานที่ 1), 2 (งานที่ 2)' },
                            keyword: { type: 'STRING', description: 'คำค้นหาชื่อแผนงาน วงจร รหัสอุปกรณ์ หรือหมู่บ้านของแผนงานเดิมที่ต้องการแก้ไข' },
                            autoSave: { type: 'BOOLEAN', description: 'ตั้งเป็น true เมื่อสั่ง edit_existing แล้วผู้ใช้งานสั่งว่าให้บันทึกการแก้ไขทันที' },
                            title: { type: 'STRING', description: '[ช่องหัวข้อแผนงาน] ชื่อหัวข้อแผนงาน PM เช่น ตัดรอนกิ่งไม้ใกล้แนวสาย 22kV บ้านบึง' },
                            category: { type: 'STRING', description: '[ช่องหมวดงาน] ระบุหมวดงาน: tree (ตัดรอนกิ่งไม้), scada (ตรวจสวิตช์/SCADA), tr (บำรุงรักษาหม้อแปลง), thermo (ส่องกล้องความร้อน Thermo Scan), hotline (งานฮอตไลน์/ซ่อมบำรุง), patrol (แผนดับไฟปฏิบัติงาน/สำรวจสาย)' },
                            pinColor: { type: 'STRING', description: '[ช่องสีหมุดบนแผนที่] ระบุสีหมุด: auto (สีอัตโนมัติตามหมวด), emerald (เขียว), sky (ฟ้า), amber (เหลือง), orange (ส้ม), rose (แดงชมพู), purple (ม่วง)' },
                            date: { type: 'STRING', description: '[ช่องวันที่กำหนดทำ] วันที่กำหนดทำแผน PM รองรับทั้ง YYYY-MM-DD, วว/ดด/ปปปป หรือภาษาพูด เช่น "พรุ่งนี้", "20 ธันวาคม 2569"' },
                            timeSlot: { type: 'STRING', description: '[ช่องช่วงเวลา] ช่วงเวลาปฏิบัติงาน/ดับไฟ เช่น 09.00-15.00 หรือ ตลอดวัน' },
                            switchingStatus: { type: 'STRING', description: '[ปุ่มสถานะสวิชชิ่งดับไฟ] ระบุ pending (รอทำสวิชชิ่งดับไฟ), done (ทำสวิชชิ่งดับไฟแล้ว) หรือ clear (ยกเลิกการเลือก)' },
                            siteNotifyStatus: { type: 'STRING', description: '[ปุ่มสถานะแจ้งดับไฟหน้างาน] ระบุ pending (รอแจ้งดับไฟหน้างาน), done (แจ้งดับไฟหน้างานแล้ว) หรือ clear (ยกเลิกการเลือก)' },
                            notifyDaysBefore: { type: 'INTEGER', description: '[ช่องแจ้งเตือนล่วงหน้า] จำนวนวันเตือนล่วงหน้า: 0 (เฉพาะวันจริง), 1, 2, 3, 5, 7, 14 หรือ 30' },
                            repeatMonths: { type: 'INTEGER', description: '[ช่องรอบทำซ้ำอัตโนมัติ] รอบทำซ้ำเป็นเดือน: 0 (ทำครั้งเดียว), 1, 3, 6 หรือ 12' },
                            alertMode: { type: 'STRING', description: '[ช่องโหมดเวลาแจ้งเตือน] ระบุ standard (เวลามาตรฐาน), both (มาตรฐาน + เวลาที่กำหนดเอง), custom_only (เฉพาะเวลาที่กำหนดเอง) หรือ off (ปิดแจ้งเตือนแผนนี้)' },
                            customAlertTimes: { type: 'STRING', description: '[ช่องเพิ่มเวลาเตือนกำหนดเอง] เวลาเตือน HH:MM คั่นด้วยจุลภาค เช่น "07:30, 13:00"' },
                            scadaPinKeyword: { type: 'STRING', description: '[ช่องเลือกผูกหมุดอุปกรณ์จากผัง SCADA] ชื่อหรือรหัสหมุดสกาด้าในสาขาเพื่อดึงพิกัดและวงจรอัตโนมัติ' },
                            circuits22kV: { type: 'STRING', description: '[ช่องชุดวงจรและอุปกรณ์ไฟดับ 22kV] รองรับหลายวงจรคั่นด้วย ; เช่น "BNH03: BNH03S-51 ถึง BNU3S-51; BNF06: RC-01 ถึง VS-02"' },
                            circuits115kV: { type: 'STRING', description: '[ช่องชุดวงจรและอุปกรณ์ไฟดับ 115kV] รองรับหลายวงจรคั่นด้วย ; เช่น "115KV-L1: 115-CB01 ถึง 115-DS02"' },
                            clear22kV: { type: 'BOOLEAN', description: 'ตั้งเป็น true เพื่อล้างช่องชุดวงจร 22kV ทั้งหมดในฟอร์ม' },
                            clear115kV: { type: 'BOOLEAN', description: 'ตั้งเป็น true เพื่อล้างช่องชุดวงจร 115kV ทั้งหมดในฟอร์ม' },
                            equipCode: { type: 'STRING', description: 'รหัสอุปกรณ์สวิตช์/หม้อแปลง หรือช่วงไฟดับ เช่น BNH03S-51 ถึง BNU3S-51' },
                            feeder: { type: 'STRING', description: 'ชื่อฟีดเดอร์/วงจรหลัก เช่น BNH03 หรือ F1' },
                            coord: { type: 'STRING', description: '[ช่องพิกัด GPS หมุดแผนงาน] ละติจูด,ลองจิจูด เช่น 13.1361,101.0322' },
                            useCurrentGps: { type: 'BOOLEAN', description: 'ตั้งเป็น true เพื่อดึงพิกัด GPS ปัจจุบันจากมือถือใส่ช่องพิกัดหมุดแผนงานอัตโนมัติ' },
                            note: { type: 'STRING', description: '[ช่องรายละเอียดเพิ่มเติม] ข้อความรายละเอียดงาน (เขียนทับช่องรายละเอียด)' },
                            appendNote: { type: 'STRING', description: '[ต่อท้ายช่องรายละเอียดเพิ่มเติม] ข้อความที่ต้องการเพิ่มต่อท้ายบรรทัดใหม่ในช่องรายละเอียดโดยไม่ลบข้อความเดิม' },
                            appendCriticalWarningNote: { type: 'BOOLEAN', description: 'ตั้งเป็น true เพื่อกดแนบรายชื่อสถานที่สำคัญที่อยู่ในเขตไฟดับลงท้ายช่องรายละเอียดอัตโนมัติ' },
                            enablePublicRadar: { type: 'BOOLEAN', description: '[สวิตช์เปิดเรดาร์แจ้งพื้นที่ไฟดับประชาชน] ตั้งเป็น true เพื่อเปิดใช้งานเรดาร์ประชาชน หรือ false เพื่อปิด' },
                            zoneRadiusMeters: { type: 'NUMBER', description: '[รัศมีวงกลมพื้นที่ไฟดับ] รัศมีเขตไฟดับเป็นเมตร (100 ถึง 5000 เมตร) รอบพิกัดหมุดแผนงาน' },
                            pubNote: { type: 'STRING', description: '[ช่องคำอธิบายแจ้งประชาชนบนเรดาร์] สาเหตุไฟดับสำหรับแสดงให้ประชาชนทราบ เช่น ปรับปรุงระบบจำหน่ายแรงสูง 22kV' },
                            outagePlaces: { type: 'STRING', description: '[ช่องรายชื่อหมู่บ้าน/สถานที่ไฟดับ] รายชื่อหมู่บ้าน ซอย หรือจุดสังเกตสำหรับประกาศแจ้งประชาชน' },
                            appendOutagePlaces: { type: 'STRING', description: 'เพิ่มรายชื่อหมู่บ้าน/สถานที่ไฟดับต่อท้ายรายการเดิมโดยไม่ลบของเก่า' },
                            extractPlacesInZone: { type: 'BOOLEAN', description: 'ตั้งเป็น true เพื่อสั่งดึงชื่อหมู่บ้านและถนนในกรอบพื้นที่ไฟดับจากแผนที่ออนไลน์อัตโนมัติ' },
                            liveState: { type: 'STRING', description: '[สถานะหน้างานสดบนเรดาร์ประชาชน] ระบุ normal (ตามกำหนดการปกติ), working (กำลังปฏิบัติงานหน้างาน), delayed (ขยายเวลาดับไฟ) หรือ restored (จ่ายไฟคืนเรียบร้อยแล้ว/ก่อนกำหนด)' },
                            liveEta: { type: 'STRING', description: '[ช่องเวลาคาดว่าจะจ่ายไฟใหม่/เวลาจ่ายไฟคืน] เช่น 16.30 น. หรือ 14.15 น.' },
                            liveNote: { type: 'STRING', description: '[ช่องข้อความอัปเดตสดแจ้งประชาชน] เช่น พบจุดชำรุดเพิ่มเติม กำลังเร่งแก้ไข หรือ จ่ายไฟคืนครบทุกจุดแล้ว' },
                            announceStyle: { type: 'STRING', description: '[open_announce] รูปแบบคำประกาศ: formal (ทางการ Facebook), line (ส่งกลุ่ม LINE กระชับ) หรือ short (สั้น SMS)' },
                            summaryMode: { type: 'STRING', description: '[open_line_summary] โหมดสรุปส่ง LINE: day (รายวัน), week (7 วันข้างหน้า) หรือ month (ทั้งเดือน)' },
                            targetBranch: { type: 'STRING', description: 'ชื่อสาขา กฟส. ปลายทาง (กรณีแอดมินอยู่ในโหมดรวมทุกสาขา ALL)' }
                        },
                        required: ['action']
                    }
                },
                sharedSubWindowToolDecl
            );
        }

        return [{ functionDeclarations: mainDeclarations }];
    }

    // ========================================================================
    // 4. ตัวรันคำสั่งเครื่องมือ + กั้นคำสั่งข้ามหน้า/ล้ำสิทธิ์ & ล็อกยืนยัน simSandbox
    // ========================================================================
    function buildCrossPageDeniedResult(requestedFeatureLabel) {
        const acc = getVoiceAccessProfile();
        if (acc.role === 'tech') {
            return {
                ok: false,
                forbiddenOrWrongPage: true,
                currentPage: 'หน้าปฏิบัติงานช่างภาคสนาม',
                userRole: 'tech',
                requestedFeature: requestedFeatureLabel,
                instructionForAi: `แจ้งผู้ฟังอย่างสุภาพว่าบัญชีช่างเทคนิคภาคสนามมีสิทธิ์สั่งใช้งานเฉพาะหน้าปฏิบัติงานช่างภาคสนามเท่านั้น ไม่มีสิทธิ์เข้าใช้งาน "${requestedFeatureLabel}" ของหน้าศูนย์สั่งการหลัก แล้วเสนอแนะนำฟีเจอร์บนหน้าช่าง เช่น กระดานใบงาน ผังสกาด้า หรือตาราง PM แทนค่ะ`
            };
        }
        return {
            ok: false,
            forbiddenOrWrongPage: true,
            currentPage: acc.isTechPage ? 'หน้าปฏิบัติงานช่างภาคสนาม' : 'หน้าศูนย์สั่งการหลัก',
            userRole: acc.role,
            requestedFeature: requestedFeatureLabel,
            instructionForAi: `แจ้งผู้ฟังอย่างสุภาพว่าขณะนี้กำลังเปิดใช้งานอยู่บนหน้าปฏิบัติงานช่างภาคสนาม จึงไม่สามารถเปิด "${requestedFeatureLabel}" ซึ่งอยู่บนหน้าศูนย์สั่งการหลักข้ามหน้าต่างได้ค่ะ`
        };
    }

    function collectBranchLiveSummary() {
        const acc = getVoiceAccessProfile();
        if (!acc.canAccessCurrentPage) {
            return buildCrossPageDeniedResult('หน้าศูนย์สั่งการหลัก');
        }

        const grp = getActiveVoiceGroup();
        const adminAll = isAdminAllMode();
        const matchesScope = (rawOwnerGrp) => adminAll || (normGroup(rawOwnerGrp) || 'กฟส.บึง') === grp;

        let faultCount = 0, outageCount = 0, scadaCount = 0, openSwitchCount = 0, tieCount = 0, pmActiveCount = 0, radarCount = 0;
        let techPendingCount = 0, techTravelingCount = 0, techCompletedCount = 0;

        const domFault = parseInt(document.getElementById('statFaultTotal')?.textContent || '', 10);
        const domOutage = parseInt(document.getElementById('statOutageTotal')?.textContent || '', 10);
        const domPending = parseInt(document.getElementById('countPendingJobs')?.textContent || '', 10);
        const domTraveling = parseInt(document.getElementById('countTravelingJobs')?.textContent || '', 10);
        const domCompletedEl = document.getElementById('countDoneJobs') || document.getElementById('countCompletedJobs');
        const domCompleted = parseInt(domCompletedEl?.textContent || '', 10);

        try {
            const closedReg = readClosedJobsRegistryMap();
            const scopedOutages = getScopedBranchJobRecords('outage');
            const scopedFaults = getScopedBranchJobRecords('fault');
            faultCount = scopedFaults.length;
            outageCount = scopedOutages.length;

            const tallyJobStatus = (j, rk) => {
                const tr = (j.techReport && typeof j.techReport === 'object') ? j.techReport : closedReg[rk];
                const st = String(tr?.status || j.status || '');
                const done = /เสร็จสิ้น|completed|done/i.test(st);
                if (done) {
                    techCompletedCount++;
                } else if (isJobRecordTraveling(j, false)) {
                    techTravelingCount++;
                } else {
                    techPendingCount++;
                }
            };

            scopedOutages.forEach(j => tallyJobStatus(j, String(j.dateTimeSaved || j.timestamp || '')));
            scopedFaults.forEach(j => tallyJobStatus(j, String(j.timestamp || j.dateTimeSaved || '')));
        } catch (e) {}

        const fallbackDelJobs = readDeletedJobsRegistryMap();
        if (!faultCount) {
            try {
                const logs = JSON.parse(rawGet('electricity_logs') || rawGet('fault_logs') || '[]');
                faultCount = logs.filter(l => !l?.deleted && !fallbackDelJobs[String(l?.timestamp || '')] && matchesScope(l?.ownerGroup)).length;
            } catch (e) {}
            if (!faultCount && !isNaN(domFault)) faultCount = domFault;
        }

        if (!outageCount) {
            try {
                const oLogs = JSON.parse(rawGet('outage_logs') || '[]');
                outageCount = oLogs.filter(l => !l?.deleted && !fallbackDelJobs[String(l?.dateTimeSaved || '')] && matchesScope(l?.ownerGroup)).length;
            } catch (e) {}
            if (!outageCount && !isNaN(domOutage)) outageCount = domOutage;
        }

        if (!techPendingCount && !techTravelingCount && !techCompletedCount && (!isNaN(domPending) || !isNaN(domTraveling))) {
            techPendingCount = isNaN(domPending) ? 0 : domPending;
            techTravelingCount = isNaN(domTraveling) ? 0 : domTraveling;
        }
        if (!techCompletedCount && !faultCount && !outageCount && !isNaN(domCompleted)) {
            techCompletedCount = domCompleted;
        }

        try {
            const delMap = JSON.parse(rawGet('elec_deleted_labeled_places_map') || '{}');
            const allPins = JSON.parse(rawGet('elec_labeled_places_list') || '[]');
            const scopedPins = allPins.filter(p => p?.id && !delMap[p.id] && p.scadaNode && matchesScope(p.ownerGroup));
            scadaCount = scopedPins.length;
            openSwitchCount = scopedPins.filter(p => isVoiceSwitchablePin(p) && (p.scadaNode?.st === 'O' || p.scadaNode?.currentState === 'open')).length;
            tieCount = scopedPins.filter(p => isVoiceTieCandidatePin(p)).length;
        } catch (e) {}

        try {
            const plans = JSON.parse(rawGet('elec_pm_calendar_plans_v1') || '[]');
            const myPlans = plans.filter(p => p && !p.pmDeleted && matchesScope(p.ownerGroup));
            pmActiveCount = myPlans.filter(p => p.status !== 'done').length;
            radarCount = myPlans.filter(p => p.status !== 'done' && !isVoiceEmergencyOutagePlan(p) && p.pub && p.oz).length;
        } catch (e) {}

        let safetyRegistryCount = 0;
        let kytLogsCount = 0;
        let dutyRosterStaffToday = [];
        try {
            const safetyList = JSON.parse(rawGet('elec_grid_safety_registry_v1') || '[]');
            if (Array.isArray(safetyList)) {
                safetyRegistryCount = safetyList.filter(x => x && !x.deleted && matchesScope(x.ownerGroup)).length;
            }
        } catch (e) {}
        try {
            const kytList = JSON.parse(rawGet('elec_kyt_zero_accident_logs_v1') || '[]');
            if (Array.isArray(kytList)) {
                kytLogsCount = kytList.filter(x => x && !x.deleted && matchesScope(x.ownerGroup)).length;
            }
        } catch (e) {}
        try {
            dutyRosterStaffToday = Array.from(document.querySelectorAll('#peaDutyRosterCard [data-duty-fill-name]'))
                .map(el => String(el.getAttribute('data-duty-fill-name') || '').trim())
                .filter(Boolean)
                .slice(0, 6);
        } catch (e) {}

        // หากอยู่บนหน้าช่าง คืนเฉพาะตัวเลขภาคสนามโดยไม่มีคีย์ Tab1/Tab2 เพื่อกัน AI เผลออ้างอิงแท็บหน้าหลัก
        if (acc.isTechPage) {
            return {
                currentPage: 'หน้าปฏิบัติงานช่างภาคสนาม',
                userRole: acc.role,
                isReadOnlyViewer: acc.isReadOnlyViewer,
                branchGroup: adminAll ? `รวมทุกสาขา (${grp} เป็นสาขาตัวอย่าง)` : grp,
                pendingFieldJobs: techPendingCount,
                travelingFieldJobs: techTravelingCount,
                totalOpenFieldJobs: techPendingCount + techTravelingCount,
                completedFieldJobs: techCompletedCount,
                scadaEquipmentPins: scadaCount,
                currentlyOpenSwitches: openSwitchCount,
                tieSwitchesAvailable: tieCount,
                gridSafetyWatchPoints: safetyRegistryCount,
                kytSafetyCheckLogs: kytLogsCount,
                activePmPlans: pmActiveCount,
                activePublicRadarZones: radarCount,
                publicRadarUrl: getPublicOutageRadarUrl(false),
                boundaryReminder: 'สำหรับการพรีเซนต์หน้าจอปัจจุบันให้บรรยายเฉพาะฟีเจอร์บนหน้าปฏิบัติงานช่างภาคสนามตามสิทธิ์ปัจจุบัน (งดพูดชื่อไฟล์โค้ด)'
            };
        }

        return {
            currentPage: 'หน้าศูนย์สั่งการหลัก',
            userRole: acc.role,
            isReadOnlyViewer: acc.isReadOnlyViewer,
            branchGroup: adminAll ? `รวมทุกสาขา (${grp} เป็นสาขาตัวอย่าง)` : grp,
            isAdminAllBranchesView: adminAll,
            totalFaultRecordsTab1: faultCount,
            totalOutageReportsTab2: outageCount,
            activeShiftDutyStaff: dutyRosterStaffToday,
            scadaEquipmentPins: scadaCount,
            currentlyOpenSwitches: openSwitchCount,
            tieSwitchesAvailable: tieCount,
            gridSafetyWatchPoints: safetyRegistryCount,
            kytSafetyCheckLogs: kytLogsCount,
            activePmPlans: pmActiveCount,
            activePublicRadarZones: radarCount,
            pendingTechDispatchJobs: techPendingCount + techTravelingCount,
            publicRadarUrl: getPublicOutageRadarUrl(false)
        };
    }

    function openStandaloneToolInDock(relUrl, labelTxt) {
        const acc = getVoiceAccessProfile();
        if (!acc.canUseMainCommandTabs) return false;

        exitVoiceActivatedSimModeIfNeeded();
        restoreTab1DemoBackupIfNeeded();

        const dock = document.getElementById('leftBrowserDock');
        const iframe = document.getElementById('leftBrowserIframe');
        const urlInp = document.getElementById('leftBrowserUrlInput');
        const retBar = document.getElementById('mobileScadaReturnBar');
        const retTxt = document.getElementById('mobileScadaReturnText');

        if (typeof window.openLeftWebBrowser === 'function') {
            openedLeftDockByVoice = true;
            window.openLeftWebBrowser();
            if (typeof window.loadLeftBrowserUrl === 'function') {
                window.loadLeftBrowserUrl(relUrl, true);
            }
        }
        if (dock && iframe) {
            openedLeftDockByVoice = true;
            dock.classList.remove('hidden');
            dock.classList.add('flex');
            if (window.innerWidth < 1024) {
                dock.classList.add('mobile-force-open');
                if (retTxt) retTxt.textContent = labelTxt;
                retBar?.classList.remove('hidden');
                retBar?.classList.add('flex');
            }
            const cleanFile = relUrl.replace(/^\.\//, '');
            if (!(iframe.getAttribute('src') || '').includes(cleanFile)) {
                iframe.src = relUrl;
            }
            if (urlInp) urlInp.value = relUrl;
            return true;
        }
        return false;
    }

    async function handleNavigateAppScreen(screen) {
        const target = String(screen || '').trim().toLowerCase();
        const acc = getVoiceAccessProfile();
        setDockMinimized(true);

        if (!acc.canAccessCurrentPage) {
            return buildCrossPageDeniedResult('หน้าศูนย์สั่งการหลัก');
        }

        const MAIN_PAGE_ONLY_SCREENS = {
            fault_form: 'แท็บ 1 ฟอร์มรายงานเหตุ TR/TL',
            outage_form: 'แท็บ 2 ฟอร์มรับแจ้งไฟฟ้าขัดข้องและเช็กเลข CA',
            fuse_calc: 'แท็บ 3 เครื่องคำนวณฟิวส์เมน 22kV',
            dashboard_stats: 'แท็บ 4 แดชบอร์ดสถิติกราฟ',
            history_logs: 'คลังประวัติใบงานและส่งออก Excel บนหน้าหลัก'
        };

        // กั้นเด็ดขาด: หากอยู่บนหน้าช่าง page2.html (หรือสิทธิ์ tech) ห้ามแกล้งตอบว่าเปิดแท็บ 1-4 ของ index.html สำเร็จ
        if ((acc.isTechPage || !acc.canUseMainCommandTabs) && MAIN_PAGE_ONLY_SCREENS[target]) {
            return buildCrossPageDeniedResult(MAIN_PAGE_ONLY_SCREENS[target]);
        }

        const viewerHint = acc.isReadOnlyViewer ? ' (โหมดผู้สำรวจ: ดูข้อมูลอย่างเดียว ไม่แนะนำปุ่มบันทึกหรือแก้ไขข้อมูลจริง)' : '';

        // แท็บ 1: ฟอร์มรายงานเหตุ TR / TL (#tab1 บน index.html เท่านั้น)
        if (target === 'fault_form') {
            closeVoiceOpenedPmAndRadarModals();
            closeVoiceOpenedLeftDockIfNeeded();
            dismissMobileCoveringLeftDockForMainTab();
            window.switchTab?.('tab1');
            runGuidedAutoScrollSequence(window, [
                { topZero: true, delayMs: 80 },
                { selector: '#circuitSelect, #systemSelect', delayMs: 1600, block: 'center' },
                { selector: '#currentsField, #currA', delayMs: 3800, block: 'center' },
                { selector: '#weatherSelect, #liveWeatherStatus', delayMs: 6200, block: 'center' },
                { selector: '#deviceInput, #disconnectDeviceInput', delayMs: 8600, block: 'center' },
                { topZero: true, delayMs: 11200 }
            ]);
            return {
                ok: true,
                screen: 'fault_form',
                tab: 'tab1',
                userRole: acc.role,
                note: 'เปิดแท็บ 1 ฟอร์มรายงานเหตุ TR/TL บนหน้าศูนย์สั่งการ และกำลังเลื่อนหน้าจอพาชมช่องกรอกกระแสลัดวงจร เรดาร์น้ำฝน Rain Alarm และอุปกรณ์สวิตช์ให้อัตโนมัติ' + viewerHint
            };
        }

        // แท็บ 2: ฟอร์มรับแจ้งไฟฟ้าขัดข้อง (#tab2 บน index.html เท่านั้น)
        if (target === 'outage_form') {
            closeVoiceOpenedPmAndRadarModals();
            closeVoiceOpenedLeftDockIfNeeded();
            dismissMobileCoveringLeftDockForMainTab();
            window.switchTab?.('tab2');
            runGuidedAutoScrollSequence(window, [
                { topZero: true, delayMs: 80 },
                { selector: '#peaDutyRosterCard', delayMs: 1200, block: 'center' },
                { selector: '#autoFillCustomerContainer', delayMs: 3800, block: 'center' },
                { selector: '#sortable-tab2', delayMs: 6500, block: 'center' },
                { selector: '#historyListOutage', delayMs: 9200, block: 'center' },
                { topZero: true, delayMs: 11800 }
            ]);
            return {
                ok: true,
                screen: 'outage_form',
                tab: 'tab2',
                userRole: acc.role,
                summary: collectBranchLiveSummary(),
                note: 'เปิดแท็บ 2 รับแจ้งไฟฟ้าขัดข้อง พร้อมเลื่อนพาชมตารางเวรแก้กระแสไฟฟ้าขัดข้องประจำกะ ช่องวางข้อมูลตรวจจับเลข CA 12 หลักค้างจ่ายอัตโนมัติ และประวัติรับแจ้ง' + viewerHint
            };
        }

        // แท็บ 3: คำนวณฟิวส์เมน 22kV (#tab3 บน index.html เท่านั้น)
        if (target === 'fuse_calc') {
            return await handleDemoCalculate22kVFuse({ kva: 160 });
        }

        // แท็บ 4: แดชบอร์ดและสถิติกราฟ (#tab4 บน index.html เท่านั้น)
        if (target === 'dashboard_stats') {
            closeVoiceOpenedPmAndRadarModals();
            closeVoiceOpenedLeftDockIfNeeded();
            dismissMobileCoveringLeftDockForMainTab();
            window.switchTab?.('tab4');
            window.loadAnalyticsData?.();
            await new Promise(r => setTimeout(r, 150));
            const fTxt = document.getElementById('analyticsFaultCount')?.textContent || '';
            const oTxt = document.getElementById('analyticsOutageCount')?.textContent || '';
            runGuidedAutoScrollSequence(window, [
                { topZero: true, delayMs: 100 },
                { selector: '#analyticsFaultCount', delayMs: 1600, block: 'center' },
                { selector: '#issueBarChart', delayMs: 4000, block: 'center' },
                { selector: '#systemDoughnutChart', delayMs: 6800, block: 'center' },
                { topZero: true, delayMs: 9600 }
            ]);
            return {
                ok: true,
                screen: 'dashboard_stats',
                tab: 'tab4',
                analyticsFaultText: fTxt,
                analyticsOutageText: oTxt,
                summary: collectBranchLiveSummary(),
                note: 'เปิดแท็บ 4 แดชบอร์ดสถิติกราฟ โหลดข้อมูลล่าสุด และกำลังเลื่อนพาชมกราฟอาการขัดข้องยอดฮิตและสัดส่วนระบบ 22kV/115kV ให้อัตโนมัติ' + viewerHint
            };
        }

        // ประวัติการบันทึก (#historyListFault ใน Tab 1 บน index.html เท่านั้น)
        if (target === 'history_logs') {
            closeVoiceOpenedPmAndRadarModals();
            closeVoiceOpenedLeftDockIfNeeded();
            dismissMobileCoveringLeftDockForMainTab();
            window.switchTab?.('tab1');
            window.loadFaultHistory?.();
            runGuidedAutoScrollSequence(window, [
                { selector: '#statFaultTotal', delayMs: 150, block: 'center' },
                { selector: '#searchFaultInput', delayMs: 1800, block: 'center' },
                { selector: '#historyListFault', delayMs: 3600, block: 'center' }
            ]);
            return {
                ok: true,
                screen: 'history_logs',
                summary: collectBranchLiveSummary(),
                note: 'เลื่อนหน้าจอลงไปยังคลังประวัติรายงานเหตุและปุ่มส่งออกไฟล์ Excel เรียบร้อยแล้ว' + viewerHint
            };
        }

        // กระดานใบงานช่าง (#shiftQuickPills & #jobCardsContainer) — แยกคำอธิบายตามหน้าจริง
        if (target === 'tech_dispatch') {
            closePeaVoiceSubToolModal();
            closeVoiceOpenedPmAndRadarModals();
            exitVoiceActivatedSimModeIfNeeded();
            if (acc.isTechPage) {
                window.switchTechMainTab?.('jobs');
                runGuidedAutoScrollSequence(window, [
                    { topZero: true, delayMs: 100 },
                    { selector: '#shiftQuickPills', delayMs: 1400, block: 'center' },
                    { selector: '#jobCardsContainer', delayMs: 3200, block: 'center' }
                ]);
                return {
                    ok: true,
                    screen: 'tech_dispatch',
                    currentPage: 'หน้าปฏิบัติงานช่างภาคสนาม',
                    userRole: acc.role,
                    summary: collectBranchLiveSummary(),
                    note: acc.isReadOnlyViewer
                        ? 'เปิดแท็บรายการใบงานช่างภาคสนาม (โหมดผู้สำรวจ ดูสถานะใบงานอย่างเดียว)'
                        : 'เปิดแท็บรายการใบงานช่างภาคสนาม พร้อมเลื่อนชมสรุปยอดงาน ตัวกรองกะ และการ์ดใบงานสำหรับกดนำทาง GPS และส่งผลปิดงานแนบรูปถ่ายหน้างาน'
                };
            }
            const scadaWin = await ensureScadaMapWindowReady();
            scadaWin?.switchTechMainTab?.('jobs');
            if (scadaWin) {
                runGuidedAutoScrollSequence(scadaWin, [
                    { topZero: true, delayMs: 120 },
                    { selector: '#shiftQuickPills', delayMs: 1400, block: 'center' },
                    { selector: '#jobCardsContainer', delayMs: 3200, block: 'center' }
                ]);
            }
            return {
                ok: true,
                screen: 'tech_dispatch',
                currentPage: 'หน้าศูนย์สั่งการหลัก (แผงติดตามงานช่างฝั่งซ้าย)',
                summary: collectBranchLiveSummary(),
                note: 'เปิดแผงติดตามกระดานงานช่างฝั่งซ้ายของศูนย์สั่งการ เพื่อให้เจ้าหน้าที่ศูนย์สั่งการดูสถานะการรับงานและการเดินทางของทีมช่างแบบเรียลไทม์' + viewerHint
            };
        }

        // แผนที่ผัง SCADA (#labeledInteractiveMap & #mapFullscreenContainer)
        if (target === 'scada_map') {
            closePeaVoiceSubToolModal();
            const scadaWin = await ensureScadaMapWindowReady();
            if (scadaWin) {
                runGuidedAutoScrollSequence(scadaWin, [
                    { selector: '#labeledInteractiveMap, #mapFullscreenContainer', delayMs: 220, block: 'center' },
                    { selector: '#scadaFaultLocatorPanel, #scadaControlToolbar, #labeledInteractiveMap', delayMs: 4200, block: 'center' },
                    { selector: '#labeledInteractiveMap, #mapFullscreenContainer', delayMs: 7200, block: 'center' }
                ]);
            }
            return {
                ok: true,
                screen: 'scada_map',
                currentPage: acc.isTechPage ? 'หน้าปฏิบัติงานช่างภาคสนาม' : 'หน้าศูนย์สั่งการหลัก',
                canEditRealScadaPins: acc.canEditScadaAndPm,
                summary: collectBranchLiveSummary(),
                note: acc.isTechPage
                    ? 'เปิดแท็บแผนที่ผังสายส่งสกาด้าบนหน้าช่าง สำหรับค้นหาตำแหน่งสวิตช์ นำทาง GPS และตรวจสอบแนวสายส่ง (การปรับแก้หมุดจริงสงวนสิทธิ์เฉพาะศูนย์สั่งการ แต่ช่างสามารถใช้โหมดซ้อมจำลองได้เต็มรูปแบบ)'
                    : ('เปิดแผนที่ผังสกาด้าบนแผนที่และเลื่อนจัดกึ่งกลางแผนที่ให้ชมชัดเจนแล้ว' + viewerHint)
            };
        }

        if (target === 'pm_calendar') {
            return await handleDemoPmOutageRadarStep('open_calendar');
        }

        if (target === 'public_outage_radar') {
            return await handleDemoPmOutageRadarStep('open_public_radar');
        }

        if (target === 'meter_form') {
            closeVoiceOpenedPmAndRadarModals();
            if (acc.isTechPage) {
                if (acc.isReadOnlyViewer) {
                    return {
                        ok: false,
                        forbiddenRole: true,
                        reason: 'viewer_read_only',
                        userRole: acc.role,
                        instructionForAi: 'แจ้งผู้สำรวจอย่างสุภาพว่าบัญชีดูอย่างเดียวไม่สามารถเปิดกรอกใบสับเปลี่ยนมิเตอร์บนหน้าปฏิบัติงานช่างได้ค่ะ'
                    };
                }
                const subWin = await openOrLocateSubWindowIframe('meter_form');
                if (subWin) {
                    return { ok: true, screen: 'meter_form', currentPage: 'หน้าปฏิบัติงานช่างภาคสนาม', note: 'เปิดหน้าต่างแบบฟอร์มใบรายงานสับเปลี่ยนมิเตอร์ชำรุดบนหน้าช่างเรียบร้อยแล้วค่ะ พร้อมรับคำสั่งกรอกข้อมูลตามบอกได้เลยค่ะ' };
                }
                return { ok: false, error: 'ไม่สามารถเปิดหน้าต่างใบรายงานสับเปลี่ยนมิเตอร์ชำรุดได้ในขณะนี้' };
            }
            if (openStandaloneToolInDock('./meter-form.html', '📋 แบบฟอร์มขอสับเปลี่ยนมิเตอร์')) {
                return { ok: true, screen: 'meter_form', note: 'เปิดหน้าแบบฟอร์มรายงานมิเตอร์ชำรุด เซ็นชื่อออนไลน์ 4 ช่อง และส่งออก PDF 1 หน้า A4 แล้ว' + viewerHint };
            }
            return buildCrossPageDeniedResult('หน้าต่างแบบฟอร์มสับเปลี่ยนมิเตอร์ฝั่งซ้ายของศูนย์สั่งการ');
        }

        if (target === 'tx_load_form') {
            closeVoiceOpenedPmAndRadarModals();
            if (acc.isTechPage) {
                if (acc.isReadOnlyViewer) {
                    return {
                        ok: false,
                        forbiddenRole: true,
                        reason: 'viewer_read_only',
                        userRole: acc.role,
                        instructionForAi: 'แจ้งผู้สำรวจอย่างสุภาพว่าบัญชีดูอย่างเดียวไม่สามารถเปิดกรอกฟอร์มวัดโหลดหม้อแปลงบนหน้าปฏิบัติงานช่างได้ค่ะ'
                    };
                }
                const subWin = await openOrLocateSubWindowIframe('tx_load_form');
                if (subWin) {
                    return { ok: true, screen: 'tx_load_form', currentPage: 'หน้าปฏิบัติงานช่างภาคสนาม', note: 'เปิดหน้าต่างระบบวัดโหลดหม้อแปลงจำหน่ายบนหน้าช่างเรียบร้อยแล้วค่ะ พร้อมรับคำสั่งกรอกค่ากระแสและพิกัดหม้อแปลงได้เลยค่ะ' };
                }
                return { ok: false, error: 'ไม่สามารถเปิดหน้าต่างระบบวัดโหลดหม้อแปลงได้ในขณะนี้' };
            }
            if (openStandaloneToolInDock('./tx-load-form.html', '📊 ระบบวัดโหลดหม้อแปลง')) {
                return { ok: true, screen: 'tx_load_form', note: 'เปิดหน้าวัดโหลดหม้อแปลง คำนวณพิกัด F/L และเกณฑ์ตัดสินติดตั้งมิเตอร์ไม่เกิน 80% แล้ว' + viewerHint };
            }
            return buildCrossPageDeniedResult('หน้าต่างระบบวัดโหลดหม้อแปลงฝั่งซ้ายของศูนย์สั่งการ');
        }

        return { ok: true, summary: collectBranchLiveSummary() };
    }

    // คำนวณฟิวส์เมน 22kV — อนุญาตเฉพาะเมื่อเปิดอยู่บนหน้าหลัก index.html เท่านั้น
    async function handleDemoCalculate22kVFuse(args) {
        const acc = getVoiceAccessProfile();
        if (acc.isTechPage || !acc.canUseMainCommandTabs) {
            return buildCrossPageDeniedResult('แท็บ 3 เครื่องคำนวณขนาดฟิวส์เมน 22kV');
        }

        const standardKvas = [30, 50, 75, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500];
        const reqKva = Number(args?.kva) || 160;
        const chosenKva = standardKvas.reduce((prev, curr) => Math.abs(curr - reqKva) < Math.abs(prev - reqKva) ? curr : prev, 160);

        setDockMinimized(true);
        closeVoiceOpenedPmAndRadarModals();
        closeVoiceOpenedLeftDockIfNeeded();
        dismissMobileCoveringLeftDockForMainTab();

        const hvAmp = Number((chosenKva / (Math.sqrt(3) * 22)).toFixed(2));
        let resKvaText = `${chosenKva} kVA`;
        let resAmpText = `${hvAmp} A`;
        let resInrushText = '';
        let recommendedFuseText = '';

        window.switchTab?.('tab3');
        await new Promise(r => setTimeout(r, 120));

        const sel = document.querySelector('#transformer-list select.tx-input') || document.querySelector('#tab3 select');
        if (sel) {
            sel.value = String(chosenKva);
            sel.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const qtyInp = document.querySelector('#transformer-list input.tx-qty');
        if (qtyInp) {
            qtyInp.value = '1';
            qtyInp.dispatchEvent(new Event('input', { bubbles: true }));
        }

        window.calculateFuseCalc?.();
        await new Promise(r => setTimeout(r, 140));

        resKvaText = document.getElementById('res-kva')?.textContent?.trim() || resKvaText;
        resAmpText = document.getElementById('res-amp')?.textContent?.trim() || resAmpText;
        resInrushText = document.getElementById('res-inrush')?.textContent?.trim() || '';
        recommendedFuseText = document.getElementById('res-fuse')?.textContent?.replace(/\s+/g, ' ')?.trim() || '';

        runGuidedAutoScrollSequence(window, [
            { selector: '#transformer-list', delayMs: 80, block: 'center' },
            { selector: '#result-box-fuse', delayMs: 1300, block: 'center' }
        ]);

        return {
            ok: true,
            tab: 'tab3',
            transformerKva: resKvaText,
            ratedCurrent22kV: resAmpText,
            inrushWithMultiplier: resInrushText,
            recommendedTypeKFuse: recommendedFuseText || 'คำนวณตามมาตรฐานฟิวส์แรงสูง Type K ของ กฟภ.',
            note: 'เปิดแท็บ 3 เลือกขนาดหม้อแปลง กดปุ่มคำนวณขนาดฟิวส์ Type K และเลื่อนหน้าจอลงไปแสดงกล่องผลลัพธ์เรียบร้อยแล้วค่ะ'
        };
    }

    async function handleDemoScadaFaultSearch(args) {
        const acc = getVoiceAccessProfile();
        if (!acc.canAccessCurrentPage) {
            return buildCrossPageDeniedResult('หน้าศูนย์สั่งการหลัก');
        }

        const km = Math.max(0.3, Number(args?.distanceKm) || 4.2);
        const amp = Math.max(100, Number(args?.faultCurrentAmp) || 1850);
        const weather = String(args?.weather || 'ฝนตกหนัก').trim();

        if (acc.isMainPage && document.getElementById('mainAppContent')) {
            snapshotTab1BeforeDemo();
            isApplyingTab1DemoFill = true;
            try {
                const distEl = document.getElementById('distanceInput');
                if (distEl) distEl.value = String(km);
                const currAEl = document.getElementById('currA');
                if (currAEl) currAEl.value = String(amp);
                const qKm = document.getElementById('tab1QuickFaultKmInput');
                if (qKm) qKm.value = String(km);
                const qAmp = document.getElementById('tab1QuickFaultAmpInput');
                if (qAmp) qAmp.value = String(amp);
            } finally {
                isApplyingTab1DemoFill = false;
            }
        }

        const scadaWin = await ensureScadaMapWindowReady();
        if (!scadaWin || !scadaWin.document) {
            return { ok: false, error: 'ไม่สามารถเปิดหน้าแผนที่สกาด้าได้ในขณะนี้' };
        }

        clearDemoFaultHighlightLayer(scadaWin);

        const { pins, seededDemo } = await ensureVoiceSimSandboxAndEquipment(scadaWin);
        let chosenCircuit = String(args?.circuit || '').trim();
        if (!chosenCircuit && pins.length > 0) {
            const freq = {};
            pins.forEach(p => {
                const c = String(p.scadaNode?.fd || p.scadaNode?.circuit || p.scadaNode?.feeder || '').trim();
                if (c && c.toUpperCase() !== 'TIE') freq[c] = (freq[c] || 0) + 1;
            });
            chosenCircuit = Object.entries(freq).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
        }

        const sDoc = scadaWin.document;
        if (typeof scadaWin.openScadaFaultLocatorPanel === 'function') {
            await scadaWin.openScadaFaultLocatorPanel();
        }

        const cirEl = sDoc.getElementById('scadaFaultSourceSelect') || sDoc.getElementById('scadaFaultCircuitSelect') || sDoc.getElementById('scadaFaultCircuit');
        if (cirEl) {
            if (chosenCircuit) {
                const opt = Array.from(cirEl.options || []).find(o => o.value === chosenCircuit || o.textContent.includes(`(${chosenCircuit})`) || o.textContent.includes(chosenCircuit));
                if (opt) cirEl.value = opt.value;
            }
            if (!cirEl.value && cirEl.options?.length > 1) {
                cirEl.selectedIndex = 1;
                chosenCircuit = cirEl.options[1]?.textContent || cirEl.value;
            }
            cirEl.dispatchEvent(new Event('change', { bubbles: true }));
            scadaWin.onFaultFilterPinsChanged?.(true);
        }

        const kmEl = sDoc.getElementById('scadaFaultKmInput') || sDoc.getElementById('scadaFaultDistanceKm');
        if (kmEl) {
            kmEl.value = String(km);
            kmEl.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const ampEl = sDoc.getElementById('scadaFaultAmpInput') || sDoc.getElementById('scadaFaultCurrentAmp');
        if (ampEl) {
            ampEl.value = String(amp);
            ampEl.dispatchEvent(new Event('input', { bubbles: true }));
        }
        const wthEl = sDoc.getElementById('scadaFaultWeatherSelect') || sDoc.getElementById('scadaFaultWeather');
        if (wthEl) {
            const wOpt = Array.from(wthEl.options || []).find(o => o.value.includes(weather) || o.textContent.includes('ฝน'));
            if (wOpt) wthEl.value = wOpt.value;
            wthEl.dispatchEvent(new Event('change', { bubbles: true }));
        }

        scrollElementSmoothlyInWin(scadaWin, '#scadaFaultKmInput, #scadaFaultResultBox, #labeledInteractiveMap', 'center');

        if (typeof scadaWin.runScadaFaultLocatorSearch === 'function') {
            scadaWin.runScadaFaultLocatorSearch();
        } else if (typeof scadaWin.runScadaFaultLocator === 'function') {
            scadaWin.runScadaFaultLocator();
        } else if (typeof scadaWin.executeScadaFaultSearch === 'function') {
            scadaWin.executeScadaFaultSearch();
        } else {
            try {
                const safeTargetOrigin = (window.location.origin && window.location.origin !== 'null') ? window.location.origin : '*';
                scadaWin.postMessage({
                    type: 'SCADA_LOCATE_FAULT_DISTANCE',
                    feeder: chosenCircuit,
                    circuit: chosenCircuit,
                    distanceKm: km,
                    hasExplicitRelayKm: Number(km) > 0,
                    faultAmp: amp,
                    weather,
                    ts: Date.now()
                }, safeTargetOrigin);
            } catch (e) {}
            if (acc.isMainPage) window.openScadaFaultLocatorFromTab1?.();
        }

        let resultText = '';
        for (let attempt = 0; attempt < 12; attempt++) {
            await new Promise(r => setTimeout(r, 120));
            const resBox = sDoc.getElementById('scadaFaultResultBox');
            const txt = resBox ? resBox.innerText.replace(/\s+/g, ' ').trim() : '';
            if (txt && txt.length > 20 && !/กำลังคำนวณ/.test(txt)) {
                resultText = txt.slice(0, 500);
                break;
            }
        }

        if (!resultText && pins.length === 0 && scadaWin.__labeledLeafletMap && scadaWin.L) {
            const c = pickRepresentativeBranchCoord();
            demoFaultHighlightLayer = scadaWin.L.circle([c.lat, c.lon], {
                radius: 350,
                color: '#ef4444',
                fillColor: '#f97316',
                fillOpacity: 0.28,
                weight: 3
            }).addTo(scadaWin.__labeledLeafletMap).bindPopup(`⚡ จุดสงสัยฟอลต์จำลอง (${km} กม. / ${amp} A)`).openPopup();
            scadaWin.__labeledLeafletMap.flyTo([c.lat, c.lon], 15, { duration: 0.9 });
        }

        runGuidedAutoScrollSequence(scadaWin, [
            { selector: '#scadaFaultResultBox, #scadaFaultKmInput', delayMs: 120, block: 'center' },
            { selector: '#labeledInteractiveMap, #mapFullscreenContainer', delayMs: 2400, block: 'center' }
        ]);

        return {
            ok: true,
            currentPage: acc.isTechPage ? 'หน้าปฏิบัติงานช่างภาคสนาม' : 'หน้าศูนย์สั่งการหลัก',
            simulationSandbox: true,
            seededDemoEquipment: seededDemo,
            circuit: chosenCircuit || 'วงจรหลัก F1',
            distanceKm: km,
            faultCurrentAmp: amp,
            weather,
            candidatesSummary: resultText || `ชี้เป้าพิกัดสงสัยฟอลต์ที่ระยะ ${km} กม. กระแส ${amp} A บนแผนที่สกาด้าเรียบร้อยแล้ว`,
            note: 'แสดงผลการจัดอันดับจุดสงสัย #1 #2 #3 ในโหมดจำลองและเลื่อนหน้าจอไปยังแผนที่ผังสกาด้าให้ชมแล้ว'
        };
    }

    async function handleDemoScadaSwitchSimulation(args) {
        const acc = getVoiceAccessProfile();
        if (!acc.canAccessCurrentPage) {
            return buildCrossPageDeniedResult('หน้าศูนย์สั่งการหลัก');
        }

        const action = String(args?.action || 'open_switch').trim().toLowerCase();
        const kw = String(args?.deviceKeyword || '').trim().toLowerCase();

        const scadaWin = await ensureScadaMapWindowReady();
        if (!scadaWin || !scadaWin.document) {
            return { ok: false, error: 'ยังไม่สามารถเชื่อมต่อหน้าผังสกาด้าได้' };
        }

        if (action === 'exit_sim') {
            exitVoiceActivatedSimModeIfNeeded(scadaWin);
            return { ok: true, action: 'exit_sim', note: 'ออกจากโหมดจำลองสกาด้าและคืนค่าผังสายส่งสู่สถานะใช้งานจริงเรียบร้อยแล้ว' };
        }

        const { simActive, seededDemo, pins, checkSimActive } = await ensureVoiceSimSandboxAndEquipment(scadaWin);

        // ล็อกยืนยันว่าเข้าสู่โหมดจำลอง (Sandbox) สำเร็จแล้วเท่านั้น ห้ามแตะสวิตช์ผังจริงทุกกรณี
        if (!simActive || !checkSimActive()) {
            return {
                ok: false,
                simulationBlocked: true,
                note: 'ระงับการสลับสวิตช์ชั่วคราวเนื่องจากโหมดจำลอง (Sandbox) ยังไม่เปิดทำงาน เพื่อความปลอดภัยของผังจริง'
            };
        }

        const switchablePins = pins.filter(isVoiceSwitchablePin);
        if (switchablePins.length === 0) {
            return {
                ok: true,
                simulationSandbox: true,
                noPinsYet: true,
                note: 'เปิดโหมดจำลองสกาด้าแล้ว (สาขานี้ยังไม่มีอุปกรณ์สวิตช์สับ-ปลดในระบบ)'
            };
        }

        const wantOpen = action !== 'close_switch';
        const desiredState = wantOpen ? 'O' : 'C';

        let targetPin = null;
        if (kw) {
            const matched = switchablePins.find(p => {
                const hay = `${p.name || ''} ${p.scadaNode?.id || ''} ${p.scadaNode?.fd || ''}`.toLowerCase();
                return hay.includes(kw);
            });
            if (matched && !(desiredState === 'C' && isVoicePinLotoLocked(matched))) {
                targetPin = matched;
            }
        }
        if (!targetPin) {
            if (wantOpen) {
                targetPin = switchablePins.find(p => {
                    const eqT = String(p.scadaNode?.t || '').toUpperCase();
                    const st = p.scadaNode?.st || 'C';
                    return st !== 'O' && (eqT === 'VS' || eqT === 'S') && !isVoiceExplicitTiePin(p);
                }) || switchablePins.find(p => {
                    const eqT = String(p.scadaNode?.t || '').toUpperCase();
                    const st = p.scadaNode?.st || 'C';
                    return st !== 'O' && eqT !== 'CB' && eqT !== 'GEN' && !isVoiceExplicitTiePin(p);
                }) || switchablePins.find(p => (p.scadaNode?.st || 'C') !== 'O') || switchablePins[0];
            } else {
                const unlocked = switchablePins.filter(p => !isVoicePinLotoLocked(p));
                const pool = unlocked.length > 0 ? unlocked : switchablePins;
                targetPin = pool.find(p => p.scadaNode?.st === 'O' && isVoiceExplicitTiePin(p))
                    || pool.find(p => p.scadaNode?.st === 'O')
                    || pool.find(p => isVoiceExplicitTiePin(p))
                    || pool[0];
            }
        }

        scrollElementSmoothlyInWin(scadaWin, '#labeledInteractiveMap, #mapFullscreenContainer', 'center');

        if (typeof scadaWin.focusSinglePinOnMap === 'function') {
            scadaWin.focusSinglePinOnMap(targetPin.id);
        } else if (scadaWin.__labeledLeafletMap) {
            const lat = parseFloat(targetPin.lat), lon = parseFloat(targetPin.lon);
            if (!isNaN(lat) && !isNaN(lon)) {
                scadaWin.__labeledLeafletMap.flyTo([lat, lon], 15, { duration: 0.7 });
            }
        }

        await new Promise(r => setTimeout(r, 320));

        // ตรวจซ้ำอีกครั้งหลังหน่วงเวลาเลื่อนแผนที่ เผื่อผู้ใช้กดปิดโหมดจำลองเองระหว่างทาง
        if (!checkSimActive()) {
            return {
                ok: false,
                simulationBlocked: true,
                note: 'โหมดจำลองถูกปิดระหว่างดำเนินการ ระบบระงับการสลับสวิตช์ทันทีเพื่อปกป้องผังจริง'
            };
        }

        const prevInterceptor = scadaWin.__customConfirmInterceptor;
        scadaWin.__customConfirmInterceptor = (_msg, onConfirm) => {
            if (typeof onConfirm === 'function') onConfirm();
            return true;
        };
        try {
            if (typeof scadaWin.simulateSwitchStateChange === 'function') {
                // หากอุปกรณ์เป้าหมายมีสถานะตรงกับ desiredState อยู่แล้ว ให้สลับกลับก่อน 1 จังหวะใน Sandbox เพื่อให้เห็นการเปลี่ยนสถานะจริงชัดเจน
                const curSt = targetPin.scadaNode?.st || 'C';
                if (curSt === desiredState) {
                    scadaWin.simulateSwitchStateChange(targetPin.id, desiredState === 'O' ? 'C' : 'O');
                }
                scadaWin.simulateSwitchStateChange(targetPin.id, desiredState);
            } else if (scadaWin.PeaCore?.simSandbox?.active && scadaWin.localStorage) {
                const list = JSON.parse(scadaWin.localStorage.getItem('elec_labeled_places_list') || '[]');
                const found = list.find(x => x && x.id === targetPin.id);
                if (found && found.scadaNode) {
                    found.scadaNode.st = desiredState;
                    const jsonStr = JSON.stringify(list);
                    scadaWin.PeaCore.simSandbox.workingJson = jsonStr;
                    scadaWin.localStorage.setItem('elec_labeled_places_list', jsonStr);
                    scadaWin.renderLabeledPlacesList?.(true);
                }
            }
        } finally {
            scadaWin.__customConfirmInterceptor = prevInterceptor;
        }

        await new Promise(r => setTimeout(r, 320));

        try { scadaWin.fitAllLabeledPinsOnMap?.(); } catch (e) {}
        const mk = findLeafletMarkerForPin(scadaWin, scadaWin.__labeledLeafletMap, targetPin);
        try { mk?.openPopup?.(); } catch (e) {}

        const tieBox = scadaWin.document.getElementById('scadaTieAdvisorResultBox') || scadaWin.document.getElementById('scadaTieAdvisorBox') || scadaWin.document.getElementById('tieAdvisorResultBox');
        const tieHint = tieBox ? tieBox.innerText.replace(/\s+/g, ' ').trim().slice(0, 380) : '';

        if (tieHint) {
            runGuidedAutoScrollSequence(scadaWin, [
                { selector: '#labeledInteractiveMap, #mapFullscreenContainer', delayMs: 100, block: 'center' },
                { selector: '#scadaTieAdvisorResultBox, #scadaTieAdvisorBox, #tieAdvisorResultBox', delayMs: 2800, block: 'center' },
                { selector: '#labeledInteractiveMap, #mapFullscreenContainer', delayMs: 6200, block: 'center' }
            ]);
        } else {
            runGuidedAutoScrollSequence(scadaWin, [
                { selector: '#scadaSimBannerPanel, #labeledInteractiveMap', delayMs: 120, block: 'center' },
                { selector: '#labeledInteractiveMap, #mapFullscreenContainer', delayMs: 2200, block: 'center' }
            ]);
        }

        return {
            ok: true,
            currentPage: acc.isTechPage ? 'หน้าปฏิบัติงานช่างภาคสนาม' : 'หน้าศูนย์สั่งการหลัก',
            simulationSandbox: true,
            seededDemoEquipment: seededDemo,
            switchedDeviceId: targetPin.id,
            switchedDeviceName: targetPin.name || targetPin.scadaNode?.id || 'สวิตช์แรงสูง',
            switchedEquipType: targetPin.scadaNode?.t || 'VS',
            newStateCode: desiredState,
            newState: desiredState === 'O' ? 'OPEN (ซ้อมปลดสวิตช์ตัดตอนกั้นโซนฟอลต์)' : 'CLOSED (ซ้อมสับสวิตช์พ่วงจ่ายไฟย้อนช่วย)',
            tieAdvisorRecommendation: tieHint || 'อัปเดตสีเส้นทางไหลของกระแสไฟบนผังสกาด้าจำลองทันที',
            note: 'ดำเนินการในโหมดจำลองอย่างปลอดภัยโดยไม่กระทบข้อมูลผังจริงของ กฟภ.'
        };
    }

    async function handleDemoPmOutageRadarStep(stepRaw) {
        const acc = getVoiceAccessProfile();
        if (!acc.canAccessCurrentPage) {
            return buildCrossPageDeniedResult('หน้าศูนย์สั่งการหลัก');
        }

        const step = String(stepRaw || 'open_calendar').trim().toLowerCase();
        const grp = getActiveVoiceGroup();
        const adminAll = isAdminAllMode();
        setDockMinimized(true);

        closePeaVoiceSubToolModal();
        closeVoiceOpenedLeftDockIfNeeded();

        if (step === 'close_all') {
            closeVoiceOpenedPmAndRadarModals();
            return { ok: true, step: 'close_all', note: 'ปิดหน้าต่างปฏิทินแผน PM และเรดาร์เรียบร้อยแล้ว' };
        }

        let activePlans = [];
        let radarPlans = [];
        let branchRadarPlans = [];
        try {
            const all = JSON.parse(rawGet('elec_pm_calendar_plans_v1') || '[]');
            activePlans = all.filter(p => p && !p.pmDeleted && p.status !== 'done' && (adminAll || (normGroup(p.ownerGroup) || 'กฟส.บึง') === grp));
            radarPlans = activePlans.filter(p => !isVoiceEmergencyOutagePlan(p) && p.pub && p.oz);
            branchRadarPlans = all.filter(p => p && !p.pmDeleted && !isVoiceEmergencyOutagePlan(p) && p.status !== 'done' && (normGroup(p.ownerGroup) || 'กฟส.บึง') === grp && p.pub && p.oz);
        } catch (e) {}

        if (step === 'open_calendar') {
            closePeaLivePublicRadarPreview();
            closeVoiceOpenedPmDraftOnly();
            const calAlreadyOpen = Boolean(document.getElementById('pmCalendarModal') && !document.getElementById('pmCalendarModal').classList.contains('hidden'));
            if (!calAlreadyOpen) openedPmCalendarByVoice = true;
            const todayIso = formatLocalTodayIsoVoice();
            const sortedPlans = [...activePlans].filter(p => /^\d{4}-\d{2}-\d{2}$/.test(String(p.date || ''))).sort((a, b) => String(a.date).localeCompare(String(b.date)));
            const bestPlan = sortedPlans.find(p => p.date >= todayIso) || sortedPlans[0] || null;
            window.openPmCalendarModal?.(bestPlan?.date || null);
            await new Promise(r => setTimeout(r, 240));
            const calModal = document.getElementById('pmCalendarModal');
            if (calModal) {
                calModal.classList.remove('hidden');
                // คงลำดับชั้น z-index มาตรฐานของ pm-calendar.js (1320 < 1360 ฟอร์มปักแผน < 1420 แจ้งเตือน < 1492 ประกาศ < 1494 สรุป LINE)
                calModal.style.zIndex = '';
                if (activePlans.length === 0) {
                    const tasksBox = document.getElementById('pmSelectedDayTasksContainer');
                    if (tasksBox && !document.getElementById('peaVoiceDemoPmPreviewCard')) {
                        const demoCard = document.createElement('div');
                        demoCard.id = 'peaVoiceDemoPmPreviewCard';
                        demoCard.className = 'mb-2.5 p-3 rounded-2xl bg-gradient-to-br from-indigo-50 via-white to-amber-50 border-2 border-indigo-300 shadow-sm text-left';
                        demoCard.innerHTML = `
                            <div class="flex items-center justify-between gap-2 mb-1">
                                <span class="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-600 text-white">📅 ตัวอย่างแผนงานสาธิต (ไม่บันทึกจริง)</span>
                                <span class="text-[11px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-lg border border-amber-300">⏰ 09.00-15.00 น.</span>
                            </div>
                            <div class="text-xs sm:text-sm font-extrabold text-slate-800">${safeEsc(DEMO_PM_DRAFT_TITLE)}</div>
                            <div class="text-[11px] text-slate-600 mt-1">🏢 พื้นที่รับผิดชอบ: <b>${safeEsc(grp)}</b> • 🔔 รองรับแจ้งเตือน Web Push ล่วงหน้า & เชื่อมต่อเรดาร์พื้นที่ไฟดับประชาชนอัตโนมัติ</div>
                        `;
                        tasksBox.prepend(demoCard);
                    }
                }
                runGuidedAutoScrollSequence(window, [
                    { selector: '#pmCalendarDaysGrid', delayMs: 180, block: 'center' },
                    { selector: '#peaVoiceDemoPmPreviewCard, #pmSelectedDayTasksContainer', delayMs: 2600, block: 'center' }
                ]);
            }
            return {
                ok: true,
                step: 'open_calendar',
                currentPage: acc.isTechPage ? 'หน้าปฏิบัติงานช่างภาคสนาม' : 'หน้าศูนย์สั่งการหลัก',
                canCreateOrEditPlans: canEditPmAndScadaSafe(),
                branchGroup: adminAll ? `รวมทุกสาขา (${grp})` : grp,
                activePmPlansCount: activePlans.length,
                activeRadarZonesCount: radarPlans.length,
                note: acc.isTechPage
                    ? (acc.isReadOnlyViewer
                        ? 'เปิดปฏิทินแผนงาน PM บนหน้าช่าง (โหมดผู้สำรวจ ดูตารางแผนงานล่วงหน้าอย่างเดียว)'
                        : 'เปิดปฏิทินแผนงาน PM บนหน้าช่าง สำหรับตรวจสอบกำหนดการบำรุงรักษาล่วงหน้าและกดเปิดรับแจ้งเตือนพุชเข้ามือถือ (การเพิ่ม/ลบแผนงานสงวนสิทธิ์เฉพาะเจ้าหน้าที่ศูนย์สั่งการ)')
                    : ('เปิดปฏิทินแผนงานบำรุงรักษา PM บนหน้าศูนย์สั่งการ แสดงตารางแผนดับไฟล่วงหน้าและการแจ้งเตือนพุชชัดเจนแล้ว' + (acc.isReadOnlyViewer ? ' (โหมดผู้ชม ดูอย่างเดียว)' : ''))
            };
        }

        if (step === 'open_plan_form_preview') {
            if (acc.isTechPage || !canEditPmAndScadaSafe()) {
                return {
                    ok: false,
                    forbiddenRoleOrPage: true,
                    currentPage: acc.isTechPage ? 'หน้าปฏิบัติงานช่างภาคสนาม' : 'หน้าศูนย์สั่งการหลัก',
                    userRole: acc.role,
                    instructionForAi: 'แจ้งผู้ฟังอย่างสุภาพว่าการสร้างหรือแก้ไขแผนงาน PM สงวนสิทธิ์เฉพาะเจ้าหน้าที่ศูนย์สั่งการบนหน้าหลักเท่านั้น สำหรับหน้านี้สามารถเปิดดูตารางแผนงานในปฏิทินและดูเรดาร์พื้นที่ไฟดับได้ค่ะ'
                };
            }
            closePeaLivePublicRadarPreview();
            window.openPmCalendarModal?.();
            const calModalRef = document.getElementById('pmCalendarModal');
            if (calModalRef) calModalRef.style.zIndex = '';
            await new Promise(r => setTimeout(r, 150));
            if (typeof window.openPmPlanFormModal === 'function') {
                window.openPmPlanFormModal();
                await new Promise(r => setTimeout(r, 200));
                const formModal = document.getElementById('pmPlanFormModal');
                if (formModal) {
                    formModal.style.zIndex = '';
                    formModal.dataset.voiceDemoDraft = '1';
                    openedPmDraftByVoice = true;
                    const titleInp = document.getElementById('pmTitleInput');
                    if (titleInp && !titleInp.value) titleInp.value = DEMO_PM_DRAFT_TITLE;
                    runGuidedAutoScrollSequence(window, [
                        { selector: '#pmTitleInput, #pmPlanFormModal', delayMs: 120, block: 'center' },
                        { selector: '#pmFormMiniMapWrap, #pmPubOutagePanel', delayMs: 2400, block: 'center' }
                    ]);
                }
                return { ok: true, step: 'open_plan_form_preview', note: 'เปิดฟอร์มสร้างแผนงาน PM พร้อมเลื่อนให้ชมแผนที่และสวิตช์เปิดเรดาร์แจ้งเตือนประชาชนแล้ว' };
            }
            return { ok: false, error: 'ไม่พบฟอร์มสร้างแผนงาน PM ในหน้านี้' };
        }

        if (step === 'preview_public_announce') {
            if (acc.isTechPage || !canEditPmAndScadaSafe()) {
                return {
                    ok: false,
                    forbiddenRoleOrPage: true,
                    currentPage: acc.isTechPage ? 'หน้าปฏิบัติงานช่างภาคสนาม' : 'หน้าศูนย์สั่งการหลัก',
                    userRole: acc.role,
                    instructionForAi: 'แจ้งผู้ฟังอย่างสุภาพว่าการออกประกาศประชาสัมพันธ์แจ้งแผนดับไฟเป็นเครื่องมือของเจ้าหน้าที่ศูนย์สั่งการ ส่วนในหน้านี้สามารถเปิดดูแผนที่เรดาร์พื้นที่ไฟดับได้ค่ะ'
                };
            }
            closePeaLivePublicRadarPreview();
            const firstPlan = branchRadarPlans[0] || radarPlans[0] || activePlans.find(p => !isVoiceEmergencyOutagePlan(p)) || null;
            if (firstPlan && typeof window.openPmPublicAnnounceModal === 'function') {
                window.openPmPublicAnnounceModal(firstPlan.id);
                await new Promise(r => setTimeout(r, 180));
                const annModal = document.getElementById('pmPublicAnnounceModal');
                if (annModal) {
                    annModal.style.zIndex = '';
                    runGuidedAutoScrollSequence(window, [
                        { selector: '#pmPublicAnnounceTextarea, #pmPublicAnnounceModal', delayMs: 200, block: 'center' }
                    ]);
                }
                return {
                    ok: true,
                    step: 'preview_public_announce',
                    planTitle: firstPlan.title || 'แผนงาน PM',
                    publicRadarUrl: getPublicOutageRadarUrl(false),
                    note: 'เปิดหน้าต่างสร้างคำประกาศแจ้งไฟดับอัตโนมัติสำหรับโพสต์ Facebook และ LINE พร้อมลิงก์เรดาร์แล้ว'
                };
            }
            const sampleText = buildSampleAnnouncementTextForVoice(grp, 'facebook');
            return {
                ok: true,
                step: 'preview_public_announce_sample',
                sampleAnnouncement: sampleText,
                publicRadarUrl: getPublicOutageRadarUrl(false),
                note: 'สร้างข้อความตัวอย่างประชาสัมพันธ์แจ้งแผนดับไฟพร้อมแนบลิงก์เรดาร์ตรวจสอบพิกัดให้เรียบร้อยแล้ว'
            };
        }

        if (step === 'open_public_radar') {
            closeVoiceOpenedPmDraftOnly();
            openPeaLivePublicRadarPreview(branchRadarPlans.length);
            return {
                ok: true,
                step: 'open_public_radar',
                branchGroup: grp,
                activeRadarZonesCount: branchRadarPlans.length,
                publicRadarUrl: getPublicOutageRadarUrl(false),
                note: 'เปิดหน้าแผนที่เรดาร์ตรวจสอบพื้นที่ไฟดับสำหรับประชาชนขึ้นแสดงบนหน้าจอแล้ว ผู้ใช้ไฟกดเช็กพิกัด GPS บ้านตนเองได้ทันทีโดยไม่ต้องล็อกอิน'
            };
        }

        return { ok: true, summary: collectBranchLiveSummary() };
    }

    // ========================================================================
    // 4.5 ระบบกรอกฟอร์ม ปิดงาน และหน้าต่างย่อยแทนผู้ใช้งาน (แยกขาด ช่าง vs ศูนย์สั่งการ)
    // ========================================================================
    async function withVoiceAutoConfirm(targetWin, fn) {
        const w = targetWin || window;
        const prev = w.__customConfirmInterceptor;
        const pendingConfirmPromises = [];
        w.__customConfirmInterceptor = (_msg, onConfirm) => {
            if (typeof onConfirm === 'function') {
                try {
                    const res = onConfirm();
                    if (res && typeof res.then === 'function') {
                        pendingConfirmPromises.push(res);
                    }
                } catch (e) {}
            }
            return true;
        };
        try {
            const out = await fn();
            if (pendingConfirmPromises.length > 0) {
                await Promise.allSettled(pendingConfirmPromises);
            }
            return out;
        } finally {
            w.__customConfirmInterceptor = prev;
        }
    }

    function guardVoiceOperationalWrite(targetScope, featureLabel, opts = {}) {
        if (!isLoggedIn()) {
            return {
                ok: false,
                reason: 'not_logged_in',
                instructionForAi: 'แจ้งผู้ใช้งานอย่างสุภาพว่ากรุณาเข้าสู่ระบบก่อนสั่งกรอกข้อมูลหรือบันทึกงานค่ะ'
            };
        }
        const acc = getVoiceAccessProfile();
        if (acc.isReadOnlyViewer) {
            return {
                ok: false,
                forbiddenRole: true,
                reason: 'viewer_readonly',
                userRole: 'viewer',
                requestedFeature: featureLabel,
                instructionForAi: `แจ้งผู้ใช้งานอย่างสุภาพว่าบัญชีผู้สำรวจ (viewer — ดูข้อมูลอย่างเดียว) ไม่มีสิทธิ์ใช้งาน "${featureLabel}" หรือแก้ไขบันทึกข้อมูลในแอปค่ะ`
            };
        }
        if (!acc.isTechPage && acc.role === 'tech') {
            return buildCrossPageDeniedResult(featureLabel);
        }
        if (acc.isTechPage && (targetScope === 'command_center' || targetScope === 'pm_manage')) {
            return {
                ok: false,
                forbiddenOrWrongPage: true,
                reason: 'wrong_page_tech_cannot_use_command_center',
                currentPage: 'หน้าปฏิบัติงานช่างภาคสนาม',
                userRole: acc.role,
                requestedFeature: featureLabel,
                instructionForAi: `แจ้งผู้ใช้งานอย่างสุภาพว่าขณะนี้อยู่บนหน้าปฏิบัติงานช่างภาคสนาม จึงไม่สามารถสั่งทำงาน "${featureLabel}" ของหน้าศูนย์สั่งการหลักได้ค่ะ`
            };
        }
        if (!acc.isTechPage && targetScope === 'field_tech') {
            return {
                ok: false,
                forbiddenOrWrongPage: true,
                reason: 'wrong_page_command_center_cannot_use_field_tech_tool',
                currentPage: 'หน้าศูนย์สั่งการหลัก',
                userRole: acc.role,
                requestedFeature: featureLabel,
                instructionForAi: `แจ้งผู้ใช้งานอย่างสุภาพว่าคำสั่ง "${featureLabel}" เป็นเครื่องมือเฉพาะบนหน้าปฏิบัติงานช่างภาคสนาม ส่วนบนหน้าศูนย์สั่งการหลักให้ใช้คำสั่งจัดการใบงานของศูนย์สั่งการแทนค่ะ`
            };
        }
        if (targetScope === 'pm_manage' && (acc.role !== 'admin' && acc.role !== 'user')) {
            return {
                ok: false,
                forbiddenRole: true,
                reason: 'pm_requires_command_role',
                userRole: acc.role,
                instructionForAi: 'แจ้งผู้ใช้งานอย่างสุภาพว่าการสร้างหรือแก้ไขแผนงาน PM สงวนสิทธิ์เฉพาะเจ้าหน้าที่ศูนย์สั่งการ (user/admin) บนหน้าหลักเท่านั้นค่ะ'
            };
        }

        // หากเคยเปิดโหมดซ้อมจำลองสกาด้าผ่านเสียงไว้ ให้ปิดโหมดซ้อมอัตโนมัติก่อนบันทึกงานจริง
        exitVoiceActivatedSimModeIfNeeded();

        if (opts.isCommitWrite && Boolean(getCore()?.simSandbox?.active)) {
            return {
                ok: false,
                reason: 'sim_sandbox_active',
                instructionForAi: 'แจ้งผู้ใช้งานอย่างสุภาพว่าขณะนี้ผู้ใช้เปิดโหมดซ้อมจำลอง SCADA (Sandbox) ค้างไว้อยู่ กรุณากดออกจากโหมดจำลองก่อนบันทึกข้อมูลจริงเข้าระบบค่ะ'
            };
        }

        if (opts.isCommitWrite && opts.requireExplicitBranchForAdmin && isAdminAllMode()) {
            const requestedBranch = normGroup(opts.targetBranch || '');
            if (requestedBranch) {
                if (typeof window.onAdminBranchScopeChange === 'function') {
                    window.onAdminBranchScopeChange(requestedBranch);
                }
                if (isAdminAllMode()) {
                    rawSet('elec_app_current_group', requestedBranch);
                    try { localStorage.setItem('elec_app_current_group', requestedBranch); } catch (e) {}
                }
            }
            if (isAdminAllMode()) {
                return {
                    ok: false,
                    reason: 'admin_branch_required',
                    requiresBranchSelection: true,
                    draftFilledOnScreen: Boolean(opts.draftAlreadyFilled),
                    instructionForAi: 'แจ้งผู้ดูแลระบบว่ากรอกข้อมูลร่างไว้บนหน้าจอเรียบร้อยแล้ว แต่เนื่องจากขณะนี้อยู่ในมุมมอง "รวมทุกสาขา (ALL)" ตามเงื่อนไขของแอปต้องระบุชื่อสาขา กฟส. ปลายทางก่อนจึงจะกดบันทึกจริงได้ค่ะ'
                };
            }
        }

        return null;
    }

    function setDomFieldAndHighlight(targetWin, selectorOrId, rawValue, dispatchEvents = ['input', 'change']) {
        if (rawValue === undefined || rawValue === null) return false;
        const w = targetWin || window;
        const doc = w.document;
        if (!doc) return false;
        const el = selectorOrId.startsWith('#') || selectorOrId.includes(' ')
            ? doc.querySelector(selectorOrId)
            : (doc.getElementById(selectorOrId) || doc.querySelector(selectorOrId));
        if (!el) return false;

        if (el.type === 'checkbox') {
            const nextChecked = Boolean(rawValue);
            if (el.checked !== nextChecked) {
                el.checked = nextChecked;
            }
            dispatchEvents.forEach(evName => {
                try { el.dispatchEvent(new w.Event(evName, { bubbles: true })); } catch (e) {}
            });
            return true;
        }

        const strVal = String(rawValue).trim();
        if (el.tagName === 'SELECT') {
            const opts = Array.from(el.options || []);
            const lowerVal = strVal.toLowerCase();
            const exactOpt = opts.find(o => o.value === strVal)
                || opts.find(o => o.value.toLowerCase() === lowerVal)
                || opts.find(o => o.textContent.trim() === strVal)
                || opts.find(o => o.textContent.toLowerCase().includes(lowerVal) || o.value.toLowerCase().includes(lowerVal));
            if (exactOpt) {
                el.value = exactOpt.value;
            } else {
                el.value = strVal;
            }
        } else {
            el.value = strVal;
        }

        dispatchEvents.forEach(evName => {
            try { el.dispatchEvent(new w.Event(evName, { bubbles: true })); } catch (e) {}
        });

        try {
            const prevOutline = el.style.boxShadow;
            el.style.boxShadow = '0 0 0 3px rgba(16, 185, 129, 0.45)';
            setTimeout(() => { try { el.style.boxShadow = prevOutline; } catch (e) {} }, 1200);
        } catch (e) {}
        return true;
    }

    function readClosedJobsRegistryMap() {
        try {
            return JSON.parse(rawGet('elec_closed_jobs_registry') || '{}') || {};
        } catch (e) {
            return {};
        }
    }

    function readDeletedJobsRegistryMap() {
        try {
            return JSON.parse(rawGet('elec_deleted_jobs_registry') || '{}') || {};
        } catch (e) {
            return {};
        }
    }

    function isJobRecordDone(item, key, closedReg) {
        const st = String(item?.techReport?.status || closedReg?.[key]?.status || '');
        return st.includes('เสร็จสิ้น');
    }

    function isJobRecordTraveling(item, done = false) {
        if (done || !item?.techNav || typeof item.techNav !== 'object') return false;
        const nav = item.techNav;
        return Boolean(
            nav.status === 'traveling' ||
            nav.techName ||
            nav.departTime ||
            nav.departTimestamp ||
            nav.etaTime ||
            nav.statusText ||
            nav.updatedAt
        );
    }

    function getVoiceJobDateThai(item) {
        if (!item) return '-';
        const toThaiSlash = (raw) => {
            const s = String(raw || '').trim();
            if (!s || s === '-') return '';
            const datePart = s.split(/\s+/)[0] || '';
            const iso = datePart.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
            if (iso) {
                let y = parseInt(iso[1], 10);
                if (y < 2400) y += 543;
                return `${String(parseInt(iso[3], 10)).padStart(2, '0')}/${String(parseInt(iso[2], 10)).padStart(2, '0')}/${y}`;
            }
            const sl = datePart.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
            if (sl) {
                let y = parseInt(sl[3], 10);
                if (y < 2400) y += 543;
                return `${String(parseInt(sl[1], 10)).padStart(2, '0')}/${String(parseInt(sl[2], 10)).padStart(2, '0')}/${y}`;
            }
            return '';
        };
        if (item.reportDate && item.reportDate !== '-') {
            const n = toThaiSlash(item.reportDate);
            if (n) return n;
        }
        if (item.dateTimeSaved && item.dateTimeSaved !== 'TECH_LOC_REGISTRY') {
            const n = toThaiSlash(item.dateTimeSaved);
            if (n) return n;
        }
        if (item.timestamp) {
            const n = toThaiSlash(item.timestamp);
            if (n) return n;
            const parsed = Date.parse(item.timestamp);
            if (!isNaN(parsed)) {
                const bkk = new Date(parsed + 7 * 60 * 60 * 1000);
                return `${String(bkk.getUTCDate()).padStart(2, '0')}/${String(bkk.getUTCMonth() + 1).padStart(2, '0')}/${bkk.getUTCFullYear() + 543}`;
            }
        }
        return '-';
    }

    function getVoiceEffectiveJobShift(item) {
        if (!item) return 'ไม่ระบุ';
        const rawShift = String(item.shift ?? '').trim();
        if (rawShift === '1' || rawShift === '2' || rawShift === '3') return rawShift;
        const timeStr = String(
            item.time ||
            (item.dateTimeSaved ? String(item.dateTimeSaved).split(/\s+/)[1] : '') ||
            (item.timestamp ? String(item.timestamp).split(/\s+/)[1] : '') ||
            ''
        ).trim();
        const tm = timeStr.match(/(\d{1,2})[:.](\d{2})/);
        if (tm) {
            const mins = parseInt(tm[1], 10) * 60 + parseInt(tm[2], 10);
            if (mins >= 30 && mins < 510) return '1';
            if (mins >= 510 && mins < 990) return '2';
            return '3';
        }
        return 'ไม่ระบุ';
    }

    function getScopedBranchJobRecords(jobType = 'outage') {
        const isFault = String(jobType || 'outage').toLowerCase() === 'fault';
        const storageKey = isFault ? 'fault_reports_all' : 'elecReportsComplete_all';
        const keyField = isFault ? 'timestamp' : 'dateTimeSaved';
        const grp = getActiveVoiceGroup();
        const adminAll = isAdminAllMode();
        const delReg = readDeletedJobsRegistryMap();
        let all = [];
        try {
            all = JSON.parse(rawGet(storageKey) || '[]');
            if (!Array.isArray(all)) all = [];
        } catch (e) {
            all = [];
        }
        return all.filter(item => {
            if (!item || item.deleted || item.jobType === 'tech_loc' || !item[keyField]) return false;
            if (delReg[String(item[keyField])]) return false;
            if (adminAll) return true;
            const owner = normGroup(item.ownerGroup || '') || 'กฟส.บึง';
            return owner === grp;
        });
    }

    function findBranchJobForVoice(opts = {}) {
        const isFault = String(opts.jobType || 'outage').toLowerCase() === 'fault';
        const keyField = isFault ? 'timestamp' : 'dateTimeSaved';
        const closedReg = readClosedJobsRegistryMap();
        const scoped = getScopedBranchJobRecords(isFault ? 'fault' : 'outage');
        if (scoped.length === 0) return null;

        const exactKey = String(opts.jobKey || '').trim();
        if (exactKey) {
            const byKey = scoped.find(item => String(item[keyField]) === exactKey);
            if (byKey) return { item: byKey, key: String(byKey[keyField]), jobType: isFault ? 'fault' : 'outage' };
        }

        let pool = scoped;
        if (opts.onlyClosed) {
            const doneOnly = scoped.filter(item => isJobRecordDone(item, String(item[keyField]), closedReg));
            if (doneOnly.length > 0) pool = doneOnly;
        } else if (opts.preferUnclosed !== false) {
            const openOnly = scoped.filter(item => !isJobRecordDone(item, String(item[keyField]), closedReg));
            if (openOnly.length > 0) pool = openOnly;
        }

        const wantedJobNo = String(opts.jobNo ?? '').trim();
        const wantedShift = String(opts.shift ?? '').trim();
        if (!isFault && wantedJobNo) {
            const byNo = pool.filter(item => String(item.jobNo ?? '').trim() === wantedJobNo);
            if (byNo.length > 0) {
                const picked = (wantedShift && byNo.find(item => String(item.shift ?? '').trim() === wantedShift)) || byNo[0];
                return { item: picked, key: String(picked[keyField]), jobType: 'outage' };
            }
        }

        const wantedCircuit = String(opts.circuit || '').trim().toLowerCase();
        if (isFault && wantedCircuit) {
            const byCircuit = pool.find(item => String(item.circuit || '').trim().toLowerCase() === wantedCircuit);
            if (byCircuit) return { item: byCircuit, key: String(byCircuit[keyField]), jobType: 'fault' };
        }

        const kw = String(opts.keyword || '').trim().toLowerCase();
        if (kw) {
            const byKw = pool.find(item => {
                const hay = [
                    item[keyField], item.jobNo, item.issueType, item.workerName,
                    item.area, item.address, item.circuit, item.station, item.cause, item.zone
                ].filter(Boolean).join(' ').toLowerCase();
                return hay.includes(kw);
            });
            if (byKw) return { item: byKw, key: String(byKw[keyField]), jobType: isFault ? 'fault' : 'outage' };
        }

        if (!exactKey && !wantedJobNo && !wantedCircuit && !kw) {
            const first = pool[0];
            return first ? { item: first, key: String(first[keyField]), jobType: isFault ? 'fault' : 'outage' } : null;
        }
        return null;
    }

    const VOICE_THAI_MONTHS_FULL = [
        'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
        'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
    ];
    const VOICE_THAI_WEEKDAYS_FULL = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
    const VOICE_THAI_MONTH_ALIASES = [
        { month: 1, patterns: ['มกราคม', 'ม.ค.', 'มค'] },
        { month: 2, patterns: ['กุมภาพันธ์', 'กุมภา', 'ก.พ.', 'กพ'] },
        { month: 3, patterns: ['มีนาคม', 'มีนา', 'มี.ค.', 'มีค'] },
        { month: 4, patterns: ['เมษายน', 'เมษา', 'เม.ย.', 'เมย'] },
        { month: 5, patterns: ['พฤษภาคม', 'พฤษภา', 'พ.ค.', 'พค'] },
        { month: 6, patterns: ['มิถุนายน', 'มิถุนา', 'มิ.ย.', 'มิย'] },
        { month: 7, patterns: ['กรกฎาคม', 'กรกฎา', 'ก.ค.', 'กค'] },
        { month: 8, patterns: ['สิงหาคม', 'สิงหา', 'ส.ค.', 'สค'] },
        { month: 9, patterns: ['กันยายน', 'กันยา', 'ก.ย.', 'กย'] },
        { month: 10, patterns: ['ตุลาคม', 'ตุลา', 'ต.ค.', 'ตค'] },
        { month: 11, patterns: ['พฤศจิกายน', 'พฤศจิกา', 'พ.ย.', 'พย'] },
        { month: 12, patterns: ['ธันวาคม', 'ธันวา', 'ธ.ค.', 'ธค'] }
    ];
    const VOICE_PM_CATEGORY_LABELS = {
        tree: 'ตัดรอนกิ่งไม้ใกล้แนวสาย',
        scada: 'ตรวจสอบสวิตช์/SCADA',
        tr: 'บำรุงรักษาหม้อแปลง',
        thermo: 'ส่องกล้องความร้อน (Thermo Scan)',
        hotline: 'งานฮอตไลน์/ซ่อมบำรุง',
        patrol: 'แผนดับไฟปฏิบัติงาน / สำรวจสาย'
    };
    const VOICE_PM_PIN_COLOR_LABELS = {
        auto: 'สีอัตโนมัติตามหมวด',
        emerald: 'สีเขียว',
        sky: 'สีฟ้า',
        amber: 'สีเหลือง',
        orange: 'สีส้ม',
        rose: 'สีแดงชมพู',
        purple: 'สีม่วง'
    };

    function shiftVoiceIsoDateByDays(isoDate, deltaDays) {
        const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return String(isoDate || '');
        const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Number(deltaDays || 0)));
        return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    }

    function normalizeVoiceGregorianYear(rawYear, fallbackYear) {
        if (!Number.isFinite(rawYear) || rawYear <= 0) return fallbackYear;
        let y = Math.trunc(rawYear);
        if (y >= 2400) return y - 543;
        if (y >= 1900 && y < 2400) return y;
        if (y >= 60 && y <= 99) return (y + 2500) - 543;
        if (y >= 20 && y <= 59) return 2000 + y;
        return fallbackYear;
    }

    function buildValidatedVoiceIsoDate(year, month, day) {
        if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return '';
        const y = Math.trunc(year);
        const m = Math.trunc(month);
        const d = Math.trunc(day);
        if (m < 1 || m > 12 || d < 1 || d > 31) return '';
        const dt = new Date(Date.UTC(y, m - 1, d));
        if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return '';
        return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }

    function formatIsoDateThaiVoice(isoDate) {
        const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!m) return String(isoDate || '');
        const y = Number(m[1]);
        const mo = Number(m[2]);
        const d = Number(m[3]);
        const dt = new Date(Date.UTC(y, mo - 1, d));
        const wd = VOICE_THAI_WEEKDAYS_FULL[dt.getUTCDay()] || '';
        const moName = VOICE_THAI_MONTHS_FULL[mo - 1] || '';
        return `วัน${wd}ที่ ${d} ${moName} ${y + 543}`;
    }

    function normalizeVoiceDateIso(rawDate, baseTodayIso = '') {
        const raw = String(rawDate || '').trim();
        if (!raw) return '';
        const baseIso = /^\d{4}-\d{2}-\d{2}$/.test(baseTodayIso) ? baseTodayIso : formatLocalTodayIsoVoice();
        const baseYear = Number(baseIso.slice(0, 4)) || 2026;
        const baseMonth = Number(baseIso.slice(5, 7)) || 1;
        const lower = raw.toLowerCase().replace(/\s+/g, ' ').trim();

        if (/^(?:today|วันนี้|วันปัจจุบัน)$/i.test(lower)) return baseIso;
        if (/^(?:tomorrow|พรุ่งนี้|วันพรุ่งนี้)$/i.test(lower)) return shiftVoiceIsoDateByDays(baseIso, 1);
        if (/^(?:มะรืน|มะรืนนี้|วันมะรืน|วันมะรืนนี้)$/i.test(lower)) return shiftVoiceIsoDateByDays(baseIso, 2);
        if (/^(?:yesterday|เมื่อวาน|เมื่อวานนี้|วานนี้)$/i.test(lower)) return shiftVoiceIsoDateByDays(baseIso, -1);
        if (/^(?:เมื่อวานซืน|วานซืน)$/i.test(lower)) return shiftVoiceIsoDateByDays(baseIso, -2);

        const relFuture = lower.match(/(?:อีก)\s*(\d{1,3})\s*วัน/);
        if (relFuture) return shiftVoiceIsoDateByDays(baseIso, Number(relFuture[1]));
        const relPast = lower.match(/(\d{1,3})\s*วัน(?:ที่แล้ว|ก่อน)/);
        if (relPast) return shiftVoiceIsoDateByDays(baseIso, -Number(relPast[1]));

        const isoMatch = lower.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
        if (isoMatch) {
            const y = normalizeVoiceGregorianYear(Number(isoMatch[1]), baseYear);
            return buildValidatedVoiceIsoDate(y, Number(isoMatch[2]), Number(isoMatch[3]));
        }
        const slashMatch = lower.match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?$/);
        if (slashMatch) {
            const d = Number(slashMatch[1]);
            const mo = Number(slashMatch[2]);
            const y = slashMatch[3] ? normalizeVoiceGregorianYear(Number(slashMatch[3]), baseYear) : baseYear;
            return buildValidatedVoiceIsoDate(y, mo, d);
        }

        for (const entry of VOICE_THAI_MONTH_ALIASES) {
            for (const pat of entry.patterns) {
                const escaped = pat.replace(/\./g, '\\.');
                const re = new RegExp(`(?:วันที่\\s*)?(\\d{1,2})\\s*${escaped}(?:\\s*(?:พ\\.ศ\\.?\\s*|ค\\.ศ\\.?\\s*)?(\\d{2,4}))?`, 'i');
                const m = lower.match(re);
                if (m) {
                    const d = Number(m[1]);
                    const y = m[2] ? normalizeVoiceGregorianYear(Number(m[2]), baseYear) : baseYear;
                    const built = buildValidatedVoiceIsoDate(y, entry.month, d);
                    if (built) return built;
                }
            }
        }

        const dayOnly = lower.match(/^วันที่\s*(\d{1,2})$/);
        if (dayOnly) {
            return buildValidatedVoiceIsoDate(baseYear, baseMonth, Number(dayOnly[1]));
        }
        return '';
    }

    function parseVoicePmQueryRangeObj(rawQuery, baseTodayIso = '') {
        const baseIso = /^\d{4}-\d{2}-\d{2}$/.test(baseTodayIso) ? baseTodayIso : formatLocalTodayIsoVoice();
        const s = String(rawQuery || '').trim();
        if (!s) {
            return { mode: 'single', startDate: baseIso, endDate: baseIso, labelTh: `วันนี้ (${formatIsoDateThaiVoice(baseIso)})` };
        }
        const lower = s.toLowerCase();
        const single = normalizeVoiceDateIso(s, baseIso);
        if (single) {
            return { mode: 'single', startDate: single, endDate: single, labelTh: formatIsoDateThaiVoice(single) };
        }

        if (/(?:สัปดาห์นี้|อาทิตย์นี้|7\s*วันนี้|เจ็ดวันนี้)/.test(lower)) {
            const end = shiftVoiceIsoDateByDays(baseIso, 6);
            return { mode: 'week', startDate: baseIso, endDate: end, labelTh: `7 วันจากวันนี้ (${baseIso} ถึง ${end})` };
        }
        if (/(?:สัปดาห์หน้า|อาทิตย์หน้า)/.test(lower)) {
            const start = shiftVoiceIsoDateByDays(baseIso, 7);
            const end = shiftVoiceIsoDateByDays(baseIso, 13);
            return { mode: 'week', startDate: start, endDate: end, labelTh: `สัปดาห์หน้า (${start} ถึง ${end})` };
        }

        const baseYear = Number(baseIso.slice(0, 4)) || 2026;
        const baseMonth = Number(baseIso.slice(5, 7)) || 1;
        if (/(?:เดือนนี้|ทั้งเดือนนี้|ประจำเดือนนี้)/.test(lower)) {
            const lastDay = new Date(Date.UTC(baseYear, baseMonth, 0)).getUTCDate();
            const start = buildValidatedVoiceIsoDate(baseYear, baseMonth, 1);
            const end = buildValidatedVoiceIsoDate(baseYear, baseMonth, lastDay);
            return { mode: 'month', startDate: start, endDate: end, labelTh: `เดือน${VOICE_THAI_MONTHS_FULL[baseMonth - 1]} ${baseYear + 543}` };
        }
        if (/(?:เดือนหน้า)/.test(lower)) {
            const nextDt = new Date(Date.UTC(baseYear, baseMonth, 1));
            const ny = nextDt.getUTCFullYear();
            const nm = nextDt.getUTCMonth() + 1;
            const lastDay = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
            const start = buildValidatedVoiceIsoDate(ny, nm, 1);
            const end = buildValidatedVoiceIsoDate(ny, nm, lastDay);
            return { mode: 'month', startDate: start, endDate: end, labelTh: `เดือน${VOICE_THAI_MONTHS_FULL[nm - 1]} ${ny + 543}` };
        }

        for (const entry of VOICE_THAI_MONTH_ALIASES) {
            for (const pat of entry.patterns) {
                if (lower.includes(pat)) {
                    const yMatch = lower.match(/(\d{4})/);
                    const y = yMatch ? normalizeVoiceGregorianYear(Number(yMatch[1]), baseYear) : baseYear;
                    const lastDay = new Date(Date.UTC(y, entry.month, 0)).getUTCDate();
                    const start = buildValidatedVoiceIsoDate(y, entry.month, 1);
                    const end = buildValidatedVoiceIsoDate(y, entry.month, lastDay);
                    return { mode: 'month', startDate: start, endDate: end, labelTh: `เดือน${VOICE_THAI_MONTHS_FULL[entry.month - 1]} ${y + 543}` };
                }
            }
        }

        const rangeMatch = s.match(/^(.+?)\s*(?:ถึง|จนถึง|-|–)\s*(.+)$/);
        if (rangeMatch) {
            const d1 = normalizeVoiceDateIso(rangeMatch[1], baseIso);
            const d2 = normalizeVoiceDateIso(rangeMatch[2], baseIso);
            if (d1 && d2) {
                const start = d1 <= d2 ? d1 : d2;
                const end = d1 <= d2 ? d2 : d1;
                return { mode: 'range', startDate: start, endDate: end, labelTh: `${formatIsoDateThaiVoice(start)} ถึง ${formatIsoDateThaiVoice(end)}` };
            }
        }

        return { mode: 'single', startDate: baseIso, endDate: baseIso, labelTh: formatIsoDateThaiVoice(baseIso) };
    }

    function normalizeVoicePmCategoryKey(rawCategory) {
        const s = String(rawCategory || '').trim().toLowerCase();
        if (!s) return '';
        if (['tree', 'scada', 'tr', 'thermo', 'hotline', 'patrol'].includes(s)) return s;
        if (/(?:ต้นไม้|กิ่งไม้|รอนกิ่ง|ตัดไม้|tree)/.test(s)) return 'tree';
        if (/(?:สกาด้า|สวิตช์|รีโคลส|เบรกเกอร์|scada|switch|rc)/.test(s)) return 'scada';
        if (/(?:หม้อแปลง|tx|transformer)/.test(s)) return 'tr';
        if (/(?:ความร้อน|ส่องกล้อง|เทอร์โม|thermo|scan)/.test(s)) return 'thermo';
        if (/(?:ฮอตไลน์|ไม่ดับไฟ|hotline)/.test(s)) return 'hotline';
        if (/(?:ดับไฟ|สำรวจ|สายส่ง|ปรับปรุง|patrol|line|other|อื่น)/.test(s)) return 'patrol';
        return '';
    }

    function normalizeVoicePmPinColorKey(rawColor) {
        const s = String(rawColor || '').trim().toLowerCase();
        if (!s) return '';
        if (['auto', 'emerald', 'sky', 'amber', 'orange', 'rose', 'purple'].includes(s)) return s;
        if (/(?:อัตโนมัติ|ตามหมวด|เริ่มต้น|default)/.test(s)) return 'auto';
        if (/(?:เขียว|green)/.test(s)) return 'emerald';
        if (/(?:ฟ้า|น้ำเงิน|คราม|blue|cyan)/.test(s)) return 'sky';
        if (/(?:เหลือง|ทอง|yellow)/.test(s)) return 'amber';
        if (/(?:ส้ม|แสด)/.test(s)) return 'orange';
        if (/(?:แดง|ชมพู|red|pink)/.test(s)) return 'rose';
        if (/(?:ม่วง|violet|indigo)/.test(s)) return 'purple';
        return '';
    }

    function normalizeVoicePmLiveStateKey(rawState) {
        const s = String(rawState || '').trim().toLowerCase();
        if (!s) return '';
        if (s === 'working' || /(?:กำลังปฏิบัติงาน|กำลังทำ|กำลังซ่อม|อยู่หน้างาน)/.test(s)) return 'working';
        if (s === 'delayed' || /(?:ขยายเวลา|เลื่อนเวลา|ล่าช้า|ช้ากว่ากำหนด|ยังไม่เสร็จ)/.test(s)) return 'delayed';
        if (s === 'restored' || /(?:จ่ายไฟคืน|จ่ายไฟแล้ว|คืนไฟ|ก่อนกำหนด|เสร็จก่อน|ปกติแล้ว)/.test(s)) return 'restored';
        if (s === 'normal' || s === 'clear' || /(?:ตามกำหนด|ปกติ|ล้างสถานะสด)/.test(s)) return '';
        return '';
    }

    function collectScopedPmPlansForVoice(includeVirtualScadaPins = true) {
        const grp = getActiveVoiceGroup();
        const adminAll = isAdminAllMode();
        const plans = [];
        try {
            const all = JSON.parse(rawGet('elec_pm_calendar_plans_v1') || '[]');
            all.forEach(p => {
                if (!p || p.pmDeleted) return;
                const owner = normGroup(p.ownerGroup) || 'กฟส.บึง';
                if (adminAll || owner === grp) {
                    plans.push(p);
                }
            });
        } catch (e) {}

        if (includeVirtualScadaPins && rawGet('elec_pm_show_scada_due_pins') !== 'false') {
            try {
                const pins = JSON.parse(rawGet('elec_labeled_places_list') || '[]');
                const delMap = JSON.parse(rawGet('elec_deleted_labeled_places_map') || '{}');
                pins.forEach(pin => {
                    if (!pin || !pin.id || !pin.dueDate) return;
                    const cleanDueIso = normalizeVoiceDateIso(pin.dueDate);
                    if (!cleanDueIso) return;
                    const delIso = delMap[pin.id];
                    if (delIso) {
                        const delMs = new Date(delIso).getTime() || 0;
                        const updMs = new Date(pin.updatedAt || 0).getTime() || 0;
                        if (delMs <= 0 || updMs <= delMs) return;
                    }
                    const owner = normGroup(pin.ownerGroup) || 'กฟส.บึง';
                    if (!adminAll && owner !== grp) return;
                    plans.push({
                        id: `scada_due_${pin.id}`,
                        isScadaPinDue: true,
                        isVirtualScada: true,
                        linkedPinId: pin.id,
                        scadaPinId: pin.id,
                        ownerGroup: owner,
                        title: `ครบกำหนดหมุด: ${pin.name || 'อุปกรณ์ SCADA'}`,
                        category: 'scada',
                        date: cleanDueIso,
                        timeSlot: '08.30 น.',
                        status: 'pending',
                        equipCode: pin.name || '',
                        feeder: pin.scadaNode?.fd || '',
                        note: pin.note || 'ตั้งเตือนวันครบกำหนดจากผังอุปกรณ์ไฟฟ้า'
                    });
                });
            } catch (e) {}
        }
        return plans;
    }

    function closePeaVoiceSubToolModal() {
        openedSubToolModalByVoice = false;
        const modal = document.getElementById('peaVoiceSubToolModal');
        if (modal && !modal.classList.contains('hidden')) {
            modal.classList.add('hidden');
        }
        const iframe = document.getElementById('peaVoiceSubToolIframe');
        if (iframe && iframe.getAttribute('src') !== 'about:blank') {
            iframe.src = 'about:blank';
            iframe.removeAttribute('data-loaded-subtool');
        }
        scheduleScreenStateCheck(false);
    }

    async function openOrLocateSubWindowIframe(windowType, opts = {}) {
        const acc = getVoiceAccessProfile();
        const isTx = String(windowType || '').toLowerCase() === 'tx_load_form';
        const grp = getActiveVoiceGroup();
        let targetUrl = String(opts.explicitUrl || '').trim();

        if (!targetUrl) {
            if (isTx) {
                targetUrl = `./tx-load-form.html?g=${encodeURIComponent(grp)}`;
            } else {
                const matchedJob = (opts.linkedJobKey || opts.linkedJobNo)
                    ? findBranchJobForVoice({
                        jobType: 'outage',
                        jobKey: opts.linkedJobKey,
                        jobNo: opts.linkedJobNo,
                        preferUnclosed: false
                    })
                    : null;
                if (matchedJob) {
                    const mKey = matchedJob.item?.meterKey ? `&mk=${encodeURIComponent(matchedJob.item.meterKey)}` : '';
                    const fromTag = acc.isTechPage ? 'tech' : 'main';
                    targetUrl = `./meter-form.html?job=${encodeURIComponent(matchedJob.key)}&g=${encodeURIComponent(grp)}&from=${fromTag}${mKey}`;
                } else {
                    targetUrl = `./meter-form.html?g=${encodeURIComponent(grp)}`;
                }
            }
        }

        let iframeEl = null;
        if (acc.isTechPage) {
            let modal = document.getElementById('peaVoiceSubToolModal');
            if (!modal) {
                modal = document.createElement('div');
                modal.id = 'peaVoiceSubToolModal';
                modal.className = 'fixed inset-0 z-[1455] hidden bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-0 pb-[62px] sm:p-4';
                modal.onclick = (ev) => { if (ev.target === modal) closePeaVoiceSubToolModal(); };
                modal.innerHTML = `
                    <div class="bg-slate-900 text-white rounded-none sm:rounded-3xl shadow-2xl w-full max-w-5xl h-full sm:h-[88dvh] overflow-hidden flex flex-col border-0 sm:border-2 sm:border-cyan-400/75">
                        <div class="px-3.5 py-2.5 bg-gradient-to-r from-indigo-900 via-blue-800 to-cyan-800 flex items-center justify-between gap-2 shrink-0">
                            <div class="min-w-0 flex items-center gap-2">
                                <span id="peaVoiceSubToolTitle" class="text-xs sm:text-sm font-extrabold truncate">📟 หน้าต่างแบบฟอร์มย่อยภาคสนาม</span>
                                <span id="peaVoiceSubToolBranchBadge" class="bg-black/30 text-amber-300 px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0"></span>
                            </div>
                            <button type="button" onclick="closePeaVoiceSubToolModal()" class="bg-rose-600 hover:bg-rose-700 text-white px-3 py-1 rounded-xl text-[11px] font-extrabold border border-white/40 shadow shrink-0">✕ ปิดหน้าต่าง</button>
                        </div>
                        <iframe id="peaVoiceSubToolIframe" src="about:blank" title="หน้าต่างเครื่องมือย่อยภาคสนาม" class="w-full flex-1 bg-white border-0"></iframe>
                    </div>
                `;
                document.body.appendChild(modal);
            }
            const titleEl = document.getElementById('peaVoiceSubToolTitle');
            if (titleEl) {
                titleEl.textContent = isTx
                    ? '📊 แบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย'
                    : '📟 ใบรายงานสับเปลี่ยนมิเตอร์ชำรุด';
            }
            const grpBadge = document.getElementById('peaVoiceSubToolBranchBadge');
            if (grpBadge) grpBadge.textContent = `🏢 ${grp}`;

            iframeEl = document.getElementById('peaVoiceSubToolIframe');
            const prevLoaded = iframeEl?.getAttribute('data-loaded-subtool') || '';
            const wantReload = opts.explicitUrl || opts.linkedJobKey || opts.linkedJobNo
                ? prevLoaded !== targetUrl
                : !(isTx ? prevLoaded.includes('tx-load-form') : prevLoaded.includes('meter-form'));
            if (iframeEl && wantReload) {
                iframeEl.src = targetUrl;
                iframeEl.setAttribute('data-loaded-subtool', targetUrl);
            }
            modal.classList.remove('hidden');
            openedSubToolModalByVoice = true;
        } else {
            closePeaLivePublicRadarPreview();
            closeVoiceOpenedPmAndRadarModals();
            iframeEl = document.getElementById('leftBrowserIframe');
            const dock = document.getElementById('leftBrowserDock');
            const curSrc = String(iframeEl?.getAttribute('src') || '').toLowerCase();
            const isSameToolAlreadyOpen = dock && !dock.classList.contains('hidden') && !opts.explicitUrl && !opts.linkedJobKey && !opts.linkedJobNo &&
                (isTx ? curSrc.includes('tx-load-form') : curSrc.includes('meter-form'));
            if (!isSameToolAlreadyOpen) {
                openedLeftDockByVoice = true;
                if (typeof window.openLeftWebBrowser === 'function') {
                    window.openLeftWebBrowser();
                }
                if (typeof window.loadLeftBrowserUrl === 'function') {
                    window.loadLeftBrowserUrl(targetUrl, true);
                } else if (iframeEl) {
                    iframeEl.src = targetUrl;
                    dock?.classList.remove('hidden');
                    dock?.classList.add('flex');
                }
            }
            if (window.innerWidth < 1024 && dock) {
                dock.classList.add('mobile-force-open');
                const retBar = document.getElementById('mobileScadaReturnBar');
                retBar?.classList.remove('hidden');
                retBar?.classList.add('flex');
            }
        }

        const expectedSelector = isTx ? '#peaNoInput' : '#oldPeaInput';
        for (let i = 0; i < 68; i++) {
            try {
                const subWin = iframeEl?.contentWindow;
                const subDoc = subWin?.document;
                const extraReady = !isTx || Boolean(subDoc?.getElementById('iC1A') && subDoc?.getElementById('txKvaSelect'));
                if (subWin && subDoc && subDoc.readyState !== 'loading' && subDoc.querySelector(expectedSelector) && extraReady) {
                    attachIframeScreenHooksIfNeeded();
                    await new Promise(r => setTimeout(r, 90));
                    return subWin;
                }
            } catch (e) {}
            await new Promise(r => setTimeout(r, 110));
        }
        return iframeEl?.contentWindow || null;
    }

    // (1) ศูนย์สั่งการ: กรอกและบันทึกรายงานเหตุสายส่ง/หม้อแปลง แท็บ 1 (TR/TL)
    async function handleCommandFillFaultReportTab1(args = {}) {
        const commitAction = String(args.commitAction || 'fill_only').trim().toLowerCase();
        const isCommitWrite = commitAction === 'save_copy' || commitAction === 'save_line';
        const preGuard = guardVoiceOperationalWrite('command_center', 'ฟอร์มรายงานเหตุสายส่ง/หม้อแปลง แท็บ 1 (TR/TL)', {
            isCommitWrite: false
        });
        if (preGuard) return preGuard;

        // ล้างสำรองข้อมูลสาธิตทันที เพื่อไม่ให้ข้อมูลจริงที่ผู้ใช้สั่งกรอกถูกลบทิ้งตอนกดปิดไมค์
        discardTab1DemoBackup();
        closeVoiceOpenedPmAndRadarModals();
        closeVoiceOpenedLeftDockIfNeeded();
        dismissMobileCoveringLeftDockForMainTab();
        setDockMinimized(true);
        window.switchTab?.('tab1');
        await new Promise(r => setTimeout(r, 100));

        if (commitAction === 'reset_form') {
            await withVoiceAutoConfirm(window, () => window.resetFaultForm?.());
            return { ok: true, commitAction: 'reset_form', note: 'ล้างข้อมูลฟอร์มรายงานเหตุแท็บ 1 เรียบร้อยแล้วค่ะ' };
        }

        const filledFields = [];
        if (args.system) {
            if (setDomFieldAndHighlight(window, 'systemSelect', args.system)) {
                window.updateCircuitDropdown?.();
                filledFields.push(`ระบบ=${args.system}`);
            }
        }
        if (args.time) {
            if (setDomFieldAndHighlight(window, 'timeInput', args.time)) {
                window.isTimeManuallyEdited = true;
                filledFields.push(`เวลา=${args.time}`);
            }
        }
        if (args.station) {
            if (typeof window.selectStation === 'function') {
                window.selectStation(String(args.station).trim());
                filledFields.push(`สถานี=${args.station}`);
            } else if (setDomFieldAndHighlight(window, 'stationValue', args.station)) {
                filledFields.push(`สถานี=${args.station}`);
            }
        }
        if (args.tambon) {
            if (typeof window.selectTambon === 'function') {
                window.selectTambon(String(args.tambon).trim());
                filledFields.push(`ตำบล=${args.tambon}`);
            } else if (setDomFieldAndHighlight(window, 'tambonSelect', args.tambon)) {
                filledFields.push(`ตำบล=${args.tambon}`);
            }
        }

        const fieldPairs = [
            ['circuit', 'circuitSelect', 'วงจร'],
            ['cause', 'causeSelect', 'เหตุ'],
            ['count', 'countSelect', 'จำนวนครั้ง'],
            ['tlStatus', 'tlSelect', 'สถานะ T/L'],
            ['phase', 'phaseSelect', 'เฟส'],
            ['currA', 'currA', 'กระแส A'],
            ['currB', 'currB', 'กระแส B'],
            ['currC', 'currC', 'กระแส C'],
            ['currG', 'currG', 'กระแส G'],
            ['distanceKm', 'distanceInput', 'ระยะทาง(กม.)'],
            ['zone', 'zoneInput', 'โซน'],
            ['weather', 'weatherSelect', 'สภาพอากาศ'],
            ['presentCurrent', 'presentCurrInput', 'กระแสปัจจุบัน'],
            ['faultDevice', 'deviceInput', 'อุปกรณ์เห็นฟอลต์'],
            ['disconnectDevice', 'disconnectDeviceInput', 'ปลดอุปกรณ์'],
            ['powerUpToDevice', 'powerUpToDeviceInput', 'จ่ายไฟชนอุปกรณ์'],
            ['powerUpTime', 'powerUpTimeInput', 'เวลาจ่ายไฟชน'],
            ['reporter', 'reporterInput', 'รับแจ้งเบื้องต้น'],
            ['gps', 'gpsInput', 'พิกัด GPS']
        ];
        fieldPairs.forEach(([argKey, domId, label]) => {
            if (args[argKey] !== undefined && args[argKey] !== null && String(args[argKey]).trim() !== '') {
                if (setDomFieldAndHighlight(window, domId, args[argKey])) {
                    if (domId === 'weatherSelect') window.onWeatherManualChange?.();
                    filledFields.push(`${label}=${args[argKey]}`);
                }
            }
        });

        window.saveFaultDraft?.();
        window.checkAndRenderFormScadaWarnings?.();
        scrollElementSmoothlyInWin(window, '#sortable-tab1', 'start');

        if (isCommitWrite) {
            const commitGuard = guardVoiceOperationalWrite('command_center', 'บันทึกรายงานเหตุ (TR/TL)', {
                isCommitWrite: true,
                requireExplicitBranchForAdmin: !rawGet('elec_editing_fault_id'),
                targetBranch: args.targetBranch,
                draftAlreadyFilled: true
            });
            if (commitGuard) return Object.assign({}, commitGuard, { filledFields });

            const beforeRecords = getScopedBranchJobRecords('fault');
            const beforeTopTs = beforeRecords[0]?.timestamp || '';
            const beforeCount = beforeRecords.length;
            const editingBefore = String(rawGet('elec_editing_fault_id') || '').trim();
            const prevEditedAt = editingBefore ? (beforeRecords.find(r => r?.timestamp === editingBefore)?.editedAt || '') : '';

            window.saveAndCopyFault?.(false);
            await new Promise(r => setTimeout(r, 150));

            const afterRecords = getScopedBranchJobRecords('fault');
            const latestFault = afterRecords[0] || null;
            const editingAfter = String(rawGet('elec_editing_fault_id') || '').trim();
            const updatedRec = editingBefore ? afterRecords.find(r => r?.timestamp === editingBefore) : null;
            const didSave = editingBefore
                ? (!editingAfter && Boolean(updatedRec && updatedRec.editedAt !== prevEditedAt))
                : (afterRecords.length > beforeCount || Boolean(latestFault?.timestamp && latestFault.timestamp !== beforeTopTs));

            if (!didSave) {
                return {
                    ok: false,
                    saved: false,
                    draftAlreadyFilled: true,
                    validationOrBranchBlocked: true,
                    filledFields,
                    instructionForAi: 'แจ้งผู้ใช้งานว่ากรอกข้อมูลร่างในแท็บ 1 ไว้ให้แล้ว แต่ระบบยังไม่ได้บันทึกจริงเนื่องจากติดเงื่อนไขเลือกสาขาปลายทางหรือสิทธิ์การบันทึก กรุณาตรวจสอบแถบแจ้งเตือนบนหน้าจอค่ะ'
                };
            }

            scrollElementSmoothlyInWin(window, '#historyListFault', 'start');
            return {
                ok: true,
                saved: true,
                commitAction,
                copiedForLine: true,
                savedTimestamp: (updatedRec || latestFault)?.timestamp || '',
                branchGroup: getActiveVoiceGroup(),
                filledFields,
                note: 'บันทึกรายงานเหตุ TR/TL เข้าระบบ คัดลอกข้อความรายงาน และซิงค์แจ้งหน้าช่างภาคสนามเรียบร้อยแล้วค่ะ'
            };
        }

        return {
            ok: true,
            saved: false,
            draftSaved: true,
            filledFields,
            note: 'กรอกข้อมูลลงในฟอร์มรายงานเหตุแท็บ 1 และบันทึกร่างไว้ให้ตรวจสอบบนหน้าจอเรียบร้อยแล้วค่ะ'
        };
    }

    // (2) ศูนย์สั่งการ: กรอกข้อมูลรับแจ้งไฟดับ แท็บ 2 + ตรวจ CA 12 หลัก + จ่ายใบงาน
    async function handleCommandFillOutageReportTab2(args = {}) {
        const commitAction = String(args.commitAction || 'fill_only').trim().toLowerCase();
        const isCommitWrite = commitAction === 'save_copy' || commitAction === 'save_line';
        const preGuard = guardVoiceOperationalWrite('command_center', 'ฟอร์มรับแจ้งกระแสไฟฟ้าขัดข้อง แท็บ 2', {
            isCommitWrite: false
        });
        if (preGuard) return preGuard;

        closeVoiceOpenedPmAndRadarModals();
        closeVoiceOpenedLeftDockIfNeeded();
        dismissMobileCoveringLeftDockForMainTab();
        setDockMinimized(true);
        window.switchTab?.('tab2');
        await new Promise(r => setTimeout(r, 100));

        if (commitAction === 'reset_form') {
            await withVoiceAutoConfirm(window, () => window.resetOutageForm?.());
            return { ok: true, commitAction: 'reset_form', note: 'ล้างข้อมูลฟอร์มรับแจ้งไฟฟ้าขัดข้องแท็บ 2 เรียบร้อยแล้วค่ะ' };
        }

        const filledFields = [];
        if (args.rawCustomerPaste) {
            if (setDomFieldAndHighlight(window, 'rawCustomerPasteInput', args.rawCustomerPaste, ['input'])) {
                filledFields.push('วางข้อความข้อมูลลูกค้าอัตโนมัติ');
                await new Promise(r => setTimeout(r, 120));
            }
        }
        if (args.reportDate && setDomFieldAndHighlight(window, 'reportDate', args.reportDate)) {
            if (!args.jobNo) (window.autoFillJobNo || window.autoUpdateNextJobNo)?.(true);
            filledFields.push(`วันที่=${args.reportDate}`);
        }
        if (args.shift && setDomFieldAndHighlight(window, 'shift', args.shift)) {
            if (!args.jobNo) (window.autoFillJobNo || window.autoUpdateNextJobNo)?.(true);
            filledFields.push(`กะ=${args.shift}`);
        }
        if (args.jobNo && setDomFieldAndHighlight(window, 'jobNo', args.jobNo)) {
            filledFields.push(`งานที่=${args.jobNo}`);
        }
        if (args.issueType) {
            if (typeof window.selectIssueType === 'function') {
                window.selectIssueType(String(args.issueType).trim());
                filledFields.push(`อาการ=${args.issueType}`);
            } else if (setDomFieldAndHighlight(window, 'issueType', args.issueType)) {
                filledFields.push(`อาการ=${args.issueType}`);
            }
        }
        [
            ['workerName', 'workerName', 'ผู้ปฏิบัติงาน'],
            ['area', 'area', 'บริเวณ'],
            ['address', 'address', 'ที่อยู่/CA'],
            ['phone', 'phone', 'เบอร์โทร'],
            ['gps', 'gps', 'พิกัด GPS']
        ].forEach(([argKey, domId, label]) => {
            if (args[argKey] !== undefined && args[argKey] !== null && String(args[argKey]).trim() !== '') {
                if (setDomFieldAndHighlight(window, domId, args[argKey])) {
                    filledFields.push(`${label}=${args[argKey]}`);
                }
            }
        });

        window.saveOutageDraft?.();
        scrollElementSmoothlyInWin(window, '#sortable-tab2', 'start');

        const caBanner = document.getElementById('caOverdueBanner');
        const caOverdueWarning = (caBanner && isDomElementVisibleNow(caBanner))
            ? readCleanTextSnippet(document, '#caOverdueText', 140)
            : '';

        if (commitAction === 'open_meter_form') {
            let capturedMeterUrl = '';
            const origOpen = window.open;
            window.open = (u) => { capturedMeterUrl = String(u || ''); return null; };
            try {
                window.openMeterFormFromCurrentTab2?.();
            } finally {
                window.open = origOpen;
            }
            await openOrLocateSubWindowIframe('meter_form', { explicitUrl: capturedMeterUrl });
            return {
                ok: true,
                openedMeterForm: true,
                caOverdueWarning,
                filledFields,
                note: 'กรอกข้อมูลแท็บ 2 และเปิดหน้าต่างใบรายงานสับเปลี่ยนมิเตอร์ชำรุดพร้อมดึงข้อมูลลูกค้าไปใส่ให้เรียบร้อยแล้วค่ะ'
            };
        }

        if (isCommitWrite) {
            const commitGuard = guardVoiceOperationalWrite('command_center', 'บันทึกรับแจ้งไฟฟ้าขัดข้อง แท็บ 2', {
                isCommitWrite: true,
                requireExplicitBranchForAdmin: !rawGet('elec_editing_outage_id'),
                targetBranch: args.targetBranch,
                draftAlreadyFilled: true
            });
            if (commitGuard) return Object.assign({}, commitGuard, { caOverdueWarning, filledFields });

            const beforeOutages = getScopedBranchJobRecords('outage');
            const beforeTopKey = beforeOutages[0]?.dateTimeSaved || '';
            const beforeOutageCount = beforeOutages.length;
            const editingOutageBefore = String(rawGet('elec_editing_outage_id') || '').trim();
            const prevOutageEditedAt = editingOutageBefore ? (beforeOutages.find(r => r?.dateTimeSaved === editingOutageBefore)?.editedAt || '') : '';

            window.generateOutageMessage?.(false);
            await new Promise(r => setTimeout(r, 160));

            const afterOutages = getScopedBranchJobRecords('outage');
            const latestOutage = afterOutages[0] || null;
            const editingOutageAfter = String(rawGet('elec_editing_outage_id') || '').trim();
            const updatedOutage = editingOutageBefore ? afterOutages.find(r => r?.dateTimeSaved === editingOutageBefore) : null;
            const didSaveOutage = editingOutageBefore
                ? (!editingOutageAfter && Boolean(updatedOutage && updatedOutage.editedAt !== prevOutageEditedAt))
                : (afterOutages.length > beforeOutageCount || Boolean(latestOutage?.dateTimeSaved && latestOutage.dateTimeSaved !== beforeTopKey));

            if (!didSaveOutage) {
                return {
                    ok: false,
                    saved: false,
                    draftAlreadyFilled: true,
                    validationOrBranchBlocked: true,
                    caOverdueWarning,
                    filledFields,
                    instructionForAi: 'แจ้งผู้ใช้งานว่ากรอกข้อมูลรับแจ้งในแท็บ 2 ไว้ให้แล้ว แต่ระบบยังไม่ได้บันทึกจ่ายงานจริงเนื่องจากรอเลือกสาขาปลายทางหรือเงื่อนไขบนหน้าจอค่ะ'
                };
            }

            const savedRecord = updatedOutage || latestOutage;
            scrollElementSmoothlyInWin(window, '#historyListOutage', 'start');
            return {
                ok: true,
                saved: true,
                commitAction,
                copiedForLine: true,
                jobKey: savedRecord?.dateTimeSaved || '',
                jobNo: savedRecord?.jobNo || '',
                shift: savedRecord?.shift || '',
                branchGroup: getActiveVoiceGroup(),
                caOverdueWarning,
                filledFields,
                note: `บันทึกจ่ายใบงานที่ ${savedRecord?.jobNo || '-'} (กะ ${savedRecord?.shift || '-'}) คัดลอกข้อความส่งไลน์ และซิงค์เข้ากระดานช่างภาคสนามเรียบร้อยแล้วค่ะ`
            };
        }

        return {
            ok: true,
            saved: false,
            draftSaved: true,
            caOverdueWarning,
            filledFields,
            note: 'กรอกข้อมูลลงในฟอร์มรับแจ้งไฟฟ้าขัดข้องแท็บ 2 และบันทึกร่างไว้บนหน้าจอเรียบร้อยแล้วค่ะ'
        };
    }

    // (3) ศูนย์สั่งการ: ค้นหา ดึงแก้ไข หรือสั่งปิดงานด่วนจากศูนย์สั่งการ
    async function handleCommandManageCenterJobs(args = {}) {
        const action = String(args.action || 'list_jobs').trim().toLowerCase();
        const jobType = String(args.jobType || 'outage').trim().toLowerCase() === 'fault' ? 'fault' : 'outage';
        const acc = getVoiceAccessProfile();

        if (!acc.canAccessCurrentPage || acc.isTechPage) {
            return guardVoiceOperationalWrite('command_center', 'การจัดการประวัติใบงานศูนย์สั่งการ', { isCommitWrite: false });
        }

        if (action === 'list_jobs') {
            const closedReg = readClosedJobsRegistryMap();
            const scoped = getScopedBranchJobRecords(jobType);
            const keyField = jobType === 'fault' ? 'timestamp' : 'dateTimeSaved';
            const mapped = scoped.slice(0, 8).map(item => {
                const k = String(item[keyField]);
                const done = isJobRecordDone(item, k, closedReg);
                const traveling = isJobRecordTraveling(item, done);
                return jobType === 'fault'
                    ? {
                        jobKey: k,
                        circuit: item.circuit || '-',
                        station: item.station || '-',
                        cause: item.cause || '-',
                        status: done ? 'เสร็จสิ้น' : (traveling ? 'กำลังเดินทาง' : 'รอดำเนินการ')
                    }
                    : {
                        jobKey: k,
                        jobNo: item.jobNo || '-',
                        shift: item.shift || '-',
                        issueType: item.issueType || '-',
                        area: item.area || '-',
                        status: done ? 'เสร็จสิ้น' : (traveling ? 'กำลังเดินทาง' : 'รอดำเนินการ')
                    };
            });
            closeVoiceOpenedPmAndRadarModals();
            closeVoiceOpenedLeftDockIfNeeded();
            dismissMobileCoveringLeftDockForMainTab();
            window.switchTab?.(jobType === 'fault' ? 'tab1' : 'tab2');
            scrollElementSmoothlyInWin(window, jobType === 'fault' ? '#historyListFault' : '#historyListOutage', 'start');
            return {
                ok: true,
                action: 'list_jobs',
                jobType,
                totalInBranch: scoped.length,
                jobs: mapped
            };
        }

        const writeGuard = guardVoiceOperationalWrite('command_center', 'การแก้ไขหรือปิดใบงานจากศูนย์สั่งการ', {
            isCommitWrite: action === 'close_job'
        });
        if (writeGuard) return writeGuard;

        const found = findBranchJobForVoice({
            jobType,
            jobKey: args.jobKey,
            jobNo: args.jobNo,
            shift: args.shift,
            circuit: args.circuit,
            keyword: args.keyword,
            preferUnclosed: action === 'close_job'
        });
        if (!found) {
            return {
                ok: false,
                notFound: true,
                jobType,
                instructionForAi: 'แจ้งผู้ใช้งานว่าไม่พบใบงานที่ตรงกับเงื่อนไขในสาขาปัจจุบันค่ะ'
            };
        }

        if (action === 'edit_job') {
            closeVoiceOpenedPmAndRadarModals();
            closeVoiceOpenedLeftDockIfNeeded();
            dismissMobileCoveringLeftDockForMainTab();
            if (jobType === 'fault') {
                discardTab1DemoBackup();
                window.switchTab?.('tab1');
                window.editFaultItem?.(found.key);
                scrollElementSmoothlyInWin(window, '#sortable-tab1', 'start');
            } else {
                window.switchTab?.('tab2');
                window.editOutageItem?.(found.key);
                scrollElementSmoothlyInWin(window, '#sortable-tab2', 'start');
            }
            return {
                ok: true,
                action: 'edit_job',
                jobType,
                jobKey: found.key,
                note: 'ดึงข้อมูลใบงานขึ้นมาในฟอร์มแก้ไขเรียบร้อยแล้ว สามารถสั่งแก้ไขรายละเอียดและบันทึกทับได้ทันทีค่ะ'
            };
        }

        if (action === 'close_job') {
            const sk = jobType === 'fault' ? 'fault_reports_all' : 'elecReportsComplete_all';
            const kf = jobType === 'fault' ? 'timestamp' : 'dateTimeSaved';
            if (args.realCause || args.actionTaken) {
                try {
                    const list = JSON.parse(rawGet(sk) || '[]');
                    const idx = list.findIndex(x => x && String(x[kf]) === found.key);
                    if (idx !== -1) {
                        list[idx].techReport = Object.assign({}, list[idx].techReport || {}, {
                            ...(args.realCause ? { realCause: String(args.realCause).trim() } : {}),
                            ...(args.actionTaken ? { actionTaken: String(args.actionTaken).trim() } : {})
                        });
                        rawSet(sk, JSON.stringify(list));
                    }
                } catch (e) {}
            }
            await withVoiceAutoConfirm(window, async () => {
                await window.quickCloseJobFromMainHistory?.(found.key, jobType);
            });
            return {
                ok: true,
                action: 'close_job',
                jobType,
                closedJobKey: found.key,
                closedJobSummary: jobType === 'fault'
                    ? `วงจร ${found.item.circuit || '-'} สถานี${found.item.station || '-'}`
                    : `งานที่ ${found.item.jobNo || '-'} กะ ${found.item.shift || '-'} (${found.item.area || '-'})`,
                note: 'สั่งปิดงานจากศูนย์สั่งการพร้อมซิงค์สถานะเสร็จสิ้นไปยังกระดานช่างภาคสนามเรียบร้อยแล้วค่ะ'
            };
        }

        return { ok: false, error: `ไม่รู้จักคำสั่งจัดการใบงาน ${action}` };
    }

    // (4.0) ทุกหน้าจอและทุกสิทธิ์ที่ล็อกอินแล้ว: รายงานแผนงาน PM รายวัน / ช่วงวันที่ที่ถาม
    async function handleQueryPmCalendarPlans(args = {}) {
        const todayIso = formatLocalTodayIsoVoice();
        let rangeObj;
        const explicitStart = normalizeVoiceDateIso(args.startDate, todayIso);
        const explicitEnd = normalizeVoiceDateIso(args.endDate, todayIso);
        if (explicitStart && explicitEnd) {
            const s = explicitStart <= explicitEnd ? explicitStart : explicitEnd;
            const e = explicitStart <= explicitEnd ? explicitEnd : explicitStart;
            rangeObj = {
                mode: s === e ? 'single' : 'range',
                startDate: s,
                endDate: e,
                labelTh: s === e ? formatIsoDateThaiVoice(s) : `${formatIsoDateThaiVoice(s)} ถึง ${formatIsoDateThaiVoice(e)}`
            };
        } else if (explicitStart) {
            rangeObj = {
                mode: 'single',
                startDate: explicitStart,
                endDate: explicitStart,
                labelTh: formatIsoDateThaiVoice(explicitStart)
            };
        } else {
            rangeObj = parseVoicePmQueryRangeObj(args.dateQuery || 'วันนี้', todayIso);
        }

        const statusFilter = String(args.statusFilter || 'all').trim().toLowerCase();
        const catFilter = normalizeVoicePmCategoryKey(args.categoryFilter);
        const kw = String(args.keyword || '').trim().toLowerCase();

        const allScoped = collectScopedPmPlansForVoice(true);
        const matched = allScoped.filter(p => {
            const d = String(p.date || '').trim();
            if (!d || d < rangeObj.startDate || d > rangeObj.endDate) return false;
            const st = p.status === 'done' ? 'done' : 'pending';
            if (statusFilter === 'pending' && st !== 'pending') return false;
            if (statusFilter === 'done' && st !== 'done') return false;
            if (catFilter && String(p.category || '').trim() !== catFilter) return false;
            if (kw) {
                const hay = [
                    p.title, p.feeder, p.equipCode, p.note,
                    p.pubNote, p.pubPlaces,
                    p.pubOutage?.note, p.pubOutage?.placesText, p.ownerGroup
                ].filter(Boolean).join(' ').toLowerCase();
                if (!hay.includes(kw)) return false;
            }
            return true;
        }).sort((a, b) => {
            const dCmp = String(a.date || '').localeCompare(String(b.date || ''));
            if (dCmp !== 0) return dCmp;
            const sCmp = (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0);
            if (sCmp !== 0) return sCmp;
            const tCmp = String(a.timeSlot || '').localeCompare(String(b.timeSlot || ''));
            if (tCmp !== 0) return tCmp;
            return String(a.title || '').localeCompare(String(b.title || ''));
        });

        const dailyCountsByDate = {};
        let pendingCount = 0;
        let doneCount = 0;
        let publicRadarCount = 0;

        const tasks = matched.map((p, idx) => {
            const d = String(p.date || '').trim();
            dailyCountsByDate[d] = (dailyCountsByDate[d] || 0) + 1;
            const isDone = p.status === 'done';
            if (isDone) doneCount++;
            else pendingCount++;

            const hasPublicRadar = !isVoiceEmergencyOutagePlan(p) && Boolean((p.pub && p.oz) || (p.pubOutage && p.pubOutage.enabled));
            if (hasPublicRadar) publicRadarCount++;

            const liveStateRaw = String(p.pubLiveState ?? p.pubOutage?.liveStatus?.state ?? '').trim();
            const liveEtaRaw = String(p.pubLiveEta ?? p.pubOutage?.liveStatus?.etaText ?? '').trim();
            const liveNoteRaw = String(p.pubLiveNote ?? p.pubOutage?.liveStatus?.note ?? '').trim();
            let liveRadarStatusTh = '';
            if (liveStateRaw === 'working') liveRadarStatusTh = 'กำลังปฏิบัติงานหน้างาน';
            else if (liveStateRaw === 'delayed') liveRadarStatusTh = `ขยายเวลาดับไฟ${liveEtaRaw ? ` (คาดจ่ายไฟ ${liveEtaRaw})` : ''}`;
            else if (liveStateRaw === 'restored') liveRadarStatusTh = `จ่ายไฟคืนเรียบร้อยแล้ว${liveEtaRaw ? ` (${liveEtaRaw})` : ''}`;
            else if (hasPublicRadar) liveRadarStatusTh = 'ตามกำหนดการปกติ';

            const swRaw = String(p.switchingStatus || '').trim();
            const snRaw = String(p.siteNotifyStatus || '').trim();

            return {
                index: idx + 1,
                planId: String(p.id || ''),
                isVirtualScada: Boolean(p.isVirtualScada),
                ownerGroup: normGroup(p.ownerGroup) || getActiveVoiceGroup(),
                title: String(p.title || 'แผนงาน PM'),
                date: d,
                thaiDate: formatIsoDateThaiVoice(d),
                timeSlot: String(p.timeSlot || 'ตลอดวัน'),
                category: String(p.category || 'patrol'),
                categoryName: VOICE_PM_CATEGORY_LABELS[p.category] || 'แผนงานบำรุงรักษา',
                status: isDone ? 'done' : 'pending',
                statusLabelTh: isDone ? 'ดำเนินการเสร็จสิ้นแล้ว' : 'รอดำเนินการ',
                switchingStatus: swRaw === 'done' ? 'ทำสวิชชิ่งดับไฟแล้ว' : (swRaw === 'pending' ? 'รอทำสวิชชิ่งดับไฟ' : 'ยังไม่ระบุ'),
                siteNotifyStatus: snRaw === 'done' ? 'แจ้งดับไฟหน้างานแล้ว' : (snRaw === 'pending' ? 'รอแจ้งดับไฟหน้างาน' : 'ยังไม่ระบุ'),
                feeder: String(p.feeder || ''),
                equipCode: String(p.equipCode || ''),
                note: String(p.note || ''),
                hasPublicRadar,
                pubNote: String(p.pubNote ?? p.pubOutage?.note ?? ''),
                pubPlaces: String(p.pubPlaces ?? p.pubOutage?.placesText ?? ''),
                liveRadarStatus: liveRadarStatusTh,
                liveRadarNote: liveNoteRaw
            };
        });

        if (args.openCalendar) {
            closePeaLivePublicRadarPreview();
            closePeaVoiceSubToolModal();
            setDockMinimized(true);
            const calModalBefore = document.getElementById('pmCalendarModal');
            const wasCalVisible = Boolean(calModalBefore && isDomElementVisibleNow(calModalBefore));
            window.openPmCalendarModal?.();
            if (!wasCalVisible) openedPmCalendarByVoice = true;
            await new Promise(r => setTimeout(r, 140));
            (window.selectPmCalendarDate || window.pmSelectCalendarDay)?.(rangeObj.startDate);
            await new Promise(r => setTimeout(r, 80));
        }

        const summaryNote = tasks.length === 0
            ? `ไม่พบแผนงานบำรุงรักษา PM ใน${rangeObj.labelTh} สำหรับขอบเขต ${getVoiceScopeDisplayLabel()} ค่ะ`
            : `พบแผนงานบำรุงรักษา PM ใน${rangeObj.labelTh} ทั้งหมด ${tasks.length} งาน (รอดำเนินการ ${pendingCount} งาน, เสร็จสิ้น ${doneCount} งาน, เปิดเรดาร์ประชาชน ${publicRadarCount} งาน) ค่ะ`;

        return {
            ok: true,
            scopeBranch: getVoiceScopeDisplayLabel(),
            queryMode: rangeObj.mode,
            startDate: rangeObj.startDate,
            endDate: rangeObj.endDate,
            dateRangeLabelTh: rangeObj.labelTh,
            totalCount: tasks.length,
            pendingCount,
            doneCount,
            publicRadarCount,
            dailyCountsByDate,
            tasks: tasks.slice(0, 30),
            truncatedCount: Math.max(0, tasks.length - 30),
            calendarOpened: Boolean(args.openCalendar),
            note: summaryNote
        };
    }

    // (4) ศูนย์สั่งการ: กรอกข้อมูลเพิ่มแผนงาน PM ครบทุกช่อง / แก้ไขรายละเอียดแผนเดิม / อัปเดตสถานะสดเรดาร์
    async function handleCommandManagePmPlan(args = {}) {
        const action = String(args.action || 'open_and_fill').trim().toLowerCase();
        const preGuard = guardVoiceOperationalWrite('pm_manage', 'การสร้างและจัดการแผนงานบำรุงรักษา PM', {
            isCommitWrite: false
        });
        if (preGuard) return preGuard;

        closePeaLivePublicRadarPreview();
        closePeaVoiceSubToolModal();
        closeVoiceOpenedLeftDockIfNeeded();
        setDockMinimized(true);

        const todayIso = formatLocalTodayIsoVoice();
        // รวมหมุดครบกำหนด SCADA ในการเรียงลำดับเพื่อให้เลขลำดับงาน (planIndex) ตรงกับที่รายงานและตรงกับตารางปฏิทิน 100%
        const scopedPlans = collectScopedPmPlansForVoice(true);
        const sortedScopedPlans = scopedPlans.slice().sort((a, b) => {
            const dCmp = String(a.date || '').localeCompare(String(b.date || ''));
            if (dCmp !== 0) return dCmp;
            const sCmp = (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0);
            if (sCmp !== 0) return sCmp;
            const tCmp = String(a.timeSlot || '').localeCompare(String(b.timeSlot || ''));
            if (tCmp !== 0) return tCmp;
            return String(a.title || '').localeCompare(String(b.title || ''));
        });

        const buildVirtualScadaReadOnlyNotice = (vPlan) => ({
            ok: false,
            isVirtualScadaPin: true,
            planId: String(vPlan.id || ''),
            planTitle: String(vPlan.title || 'ครบกำหนดหมุด SCADA'),
            date: String(vPlan.date || ''),
            instructionForAi: `แจ้งผู้ใช้งานว่ารายการ "${vPlan.title || 'ครบกำหนดหมุด SCADA'}" เป็นวันครบกำหนดอัตโนมัติที่ดึงมาจากหมุดอุปกรณ์บนผัง SCADA จึงแก้ไขหรือลบจากตารางแผน PM โดยตรงไม่ได้ หากต้องการเปลี่ยนวันครบกำหนดต้องแก้ที่หมุดอุปกรณ์ในผัง SCADA หรือสั่งสร้างเป็นแผนงาน PM ใหม่แทนค่ะ`
        });

        const parsedTargetDate = normalizeVoiceDateIso(args.targetDate, todayIso);
        const rawPlanIdx = Number(args.planIndex);
        const hasPlanIndex = Number.isFinite(rawPlanIdx) && rawPlanIdx >= 1;
        const hasExplicitTargetLookup = Boolean(
            String(args.planId || '').trim() ||
            parsedTargetDate ||
            hasPlanIndex ||
            String(args.keyword || '').trim()
        );

        const findMatchingPm = (allowFallbackFirst = true) => {
            const exactId = String(args.planId || '').trim();
            if (exactId) {
                const exact = sortedScopedPlans.find(p => String(p.id) === exactId);
                if (exact) return exact;
                if (!allowFallbackFirst) return null;
            }

            let pool = sortedScopedPlans;
            if (parsedTargetDate) {
                pool = sortedScopedPlans.filter(p => String(p.date || '').trim() === parsedTargetDate);
                if (pool.length === 0 && !allowFallbackFirst) return null;
            }

            const kw = String(args.keyword || '').trim().toLowerCase();
            if (kw) {
                const kwMatches = pool.filter(p => {
                    const hay = [
                        p.title, p.equipCode, p.feeder, p.note,
                        p.pubNote, p.pubPlaces,
                        p.pubOutage?.note, p.pubOutage?.placesText
                    ].filter(Boolean).join(' ').toLowerCase();
                    return hay.includes(kw);
                });
                if (kwMatches.length > 0) {
                    if (hasPlanIndex && kwMatches[Math.trunc(rawPlanIdx) - 1]) {
                        return kwMatches[Math.trunc(rawPlanIdx) - 1];
                    }
                    return kwMatches.find(p => !p.isVirtualScada) || kwMatches[0];
                }
                if (!allowFallbackFirst) return null;
            }

            if (hasPlanIndex) {
                const idx0 = Math.trunc(rawPlanIdx) - 1;
                if (pool[idx0]) return pool[idx0];
                if (!allowFallbackFirst) return null;
            }

            if (parsedTargetDate && pool.length > 0) {
                return pool.find(p => !p.isVirtualScada && p.status !== 'done') || pool.find(p => !p.isVirtualScada) || pool[0];
            }

            if (!allowFallbackFirst) return null;
            const titleKw = String(args.title || '').trim().toLowerCase();
            if (titleKw) {
                const byTitle = sortedScopedPlans.find(p => !p.isVirtualScada && String(p.title || '').toLowerCase().includes(titleKw));
                if (byTitle) return byTitle;
            }
            return sortedScopedPlans.find(p => !p.isVirtualScada && p.status !== 'done') || sortedScopedPlans.find(p => !p.isVirtualScada) || null;
        };

        const existingFormModal = document.getElementById('pmPlanFormModal');
        const isFormAlreadyOpen = Boolean(existingFormModal && isDomElementVisibleNow(existingFormModal));
        const alreadyOpenEditId = isFormAlreadyOpen ? String(existingFormModal.dataset.voiceEditingPlanId || '').trim() : '';
        const delBtnInModal = document.getElementById('pmDeleteBtnInModal');
        const formTitleTxt = String(document.getElementById('pmPlanFormTitle')?.textContent || '');
        const isManualExistingEditOpen = isFormAlreadyOpen && !hasExplicitTargetLookup && Boolean(
            existingFormModal.dataset.voiceManualExistingEdit === '1' ||
            (delBtnInModal && !delBtnInModal.classList.contains('hidden')) ||
            /แก้ไขแผนงาน/.test(formTitleTxt)
        );

        const ensurePmCalendarBaseOpen = async (selectDateIso = '') => {
            window.openPmCalendarModal?.();
            const calModalRef = document.getElementById('pmCalendarModal');
            if (calModalRef) calModalRef.style.zIndex = '';
            await new Promise(r => setTimeout(r, 140));
            if (selectDateIso) {
                (window.selectPmCalendarDate || window.pmSelectCalendarDay)?.(selectDateIso);
                await new Promise(r => setTimeout(r, 60));
            }
        };

        // 1) เปิดหน้าต่างสรุปแผน PM ส่งกลุ่ม LINE (รายวัน / 7 วัน / ทั้งเดือน)
        if (action === 'open_line_summary') {
            await ensurePmCalendarBaseOpen(parsedTargetDate || '');
            const rawSumMode = String(args.summaryMode || 'week').trim().toLowerCase();
            const sumMode = ['day', 'week', 'month'].includes(rawSumMode)
                ? rawSumMode
                : (/วัน/.test(rawSumMode) ? 'day' : (/เดือน/.test(rawSumMode) ? 'month' : 'week'));
            window.openPmLineSummaryModal?.(sumMode);
            await new Promise(r => setTimeout(r, 150));
            const cntTxt = readCleanTextSnippet(document, '#pmLineSumCountBadge', 45);
            const previewTxt = readCleanTextSnippet(document, '#pmLineSummaryTextarea', 220);
            return {
                ok: true,
                action: 'open_line_summary',
                summaryMode: sumMode,
                countBadge: cntTxt,
                previewSnippet: previewTxt,
                note: `เปิดหน้าต่างสรุปแผนงาน PM ส่งกลุ่ม LINE (${cntTxt || sumMode}) เรียบร้อยแล้วค่ะ`
            };
        }

        // 2) สลับสถานะเสร็จสิ้น / รอดำเนินการ
        if (action === 'toggle_complete') {
            await ensurePmCalendarBaseOpen(parsedTargetDate || '');
            const targetPlan = findMatchingPm(!hasExplicitTargetLookup);
            if (!targetPlan) {
                return { ok: false, notFound: true, instructionForAi: 'แจ้งผู้ใช้งานว่าไม่พบแผนงาน PM ที่ต้องการสลับสถานะในสาขานี้ค่ะ' };
            }
            if (targetPlan.isVirtualScada) return buildVirtualScadaReadOnlyNotice(targetPlan);
            const commitGuard = guardVoiceOperationalWrite('pm_manage', 'สลับสถานะแผนงานบำรุงรักษา PM', {
                isCommitWrite: true,
                requireExplicitBranchForAdmin: false,
                targetBranch: args.targetBranch
            });
            if (commitGuard) return commitGuard;
            await withVoiceAutoConfirm(window, async () => {
                await window.togglePmPlanCompleteStatus?.(targetPlan.id);
            });
            return {
                ok: true,
                action: 'toggle_complete',
                planId: targetPlan.id,
                planTitle: targetPlan.title || 'แผนงาน PM',
                date: targetPlan.date,
                note: `สลับสถานะแผนงาน PM "${targetPlan.title || 'แผนงาน PM'}" เรียบร้อยแล้วค่ะ`
            };
        }

        // 3) ลบแผนงาน PM ที่ระบุชัดเจน
        if (action === 'delete_plan') {
            if (!hasExplicitTargetLookup) {
                return {
                    ok: false,
                    validationFailed: true,
                    instructionForAi: 'แจ้งผู้ใช้งานว่ากรุณาระบุชื่อหัวข้อแผนงาน หรือวันที่และลำดับงานที่ต้องการลบให้ชัดเจนก่อนลบจริงค่ะ'
                };
            }
            await ensurePmCalendarBaseOpen(parsedTargetDate || '');
            const targetPlan = findMatchingPm(false);
            if (!targetPlan) {
                return { ok: false, notFound: true, instructionForAi: 'แจ้งผู้ใช้งานว่าไม่พบแผนงาน PM ที่ตรงกับเงื่อนไขที่ต้องการลบค่ะ' };
            }
            if (targetPlan.isVirtualScada) return buildVirtualScadaReadOnlyNotice(targetPlan);
            const commitGuard = guardVoiceOperationalWrite('pm_manage', 'ลบแผนงานบำรุงรักษา PM', {
                isCommitWrite: true,
                requireExplicitBranchForAdmin: false,
                targetBranch: args.targetBranch
            });
            if (commitGuard) return commitGuard;
            await withVoiceAutoConfirm(window, async () => {
                if (typeof window.quickDeletePmPlanCard === 'function') {
                    await window.quickDeletePmPlanCard(targetPlan.id);
                } else {
                    await window.deletePmPlanById?.(targetPlan.id);
                }
            });
            await new Promise(r => setTimeout(r, 80));
            return {
                ok: true,
                action: 'delete_plan',
                deletedPlanId: targetPlan.id,
                deletedPlanTitle: targetPlan.title || 'แผนงาน PM',
                deletedPlanDate: targetPlan.date || '',
                note: `ลบแผนงาน PM "${targetPlan.title || ''}" ออกจากปฏิทินเรียบร้อยแล้วค่ะ`
            };
        }

        // 4) อัปเดตสถานะหน้างานสดบนเรดาร์ประชาชนด่วน (กำลังปฏิบัติงาน / ขยายเวลา / จ่ายไฟคืนก่อนกำหนด)
        if (action === 'update_live_status') {
            await ensurePmCalendarBaseOpen(parsedTargetDate || '');
            const fallbackEditPlan = alreadyOpenEditId ? sortedScopedPlans.find(p => String(p.id) === alreadyOpenEditId) : null;
            const targetPlan = hasExplicitTargetLookup ? findMatchingPm(false) : (fallbackEditPlan || findMatchingPm(true));
            if (!targetPlan) {
                return { ok: false, notFound: true, instructionForAi: 'แจ้งผู้ใช้งานว่าไม่พบแผนงาน PM ที่ต้องการอัปเดตสถานะหน้างานสดค่ะ' };
            }
            if (targetPlan.isVirtualScada) return buildVirtualScadaReadOnlyNotice(targetPlan);
            const liveKey = normalizeVoicePmLiveStateKey(args.liveState || 'working');
            window.openPmLiveRadarStatusModal?.(targetPlan.id);
            await new Promise(r => setTimeout(r, 140));
            window.selectQuickLiveRadarState?.(liveKey);
            if (args.liveEta !== undefined) {
                setDomFieldAndHighlight(window, 'pmQuickLiveEtaInput', String(args.liveEta || ''));
            }
            if (args.liveNote !== undefined) {
                setDomFieldAndHighlight(window, 'pmQuickLiveNoteInput', String(args.liveNote || ''));
            }

            if (args.autoSave !== false) {
                const commitGuard = guardVoiceOperationalWrite('pm_manage', 'อัปเดตสถานะหน้างานสดบนเรดาร์ประชาชน', {
                    isCommitWrite: true,
                    requireExplicitBranchForAdmin: false,
                    targetBranch: args.targetBranch,
                    draftAlreadyFilled: true
                });
                if (commitGuard) return commitGuard;
                await window.saveQuickPmLiveRadarStatus?.();
                await new Promise(r => setTimeout(r, 150));
            }

            const stateLabelMap = {
                '': 'ตามกำหนดการปกติ',
                working: 'กำลังปฏิบัติงานหน้างาน',
                delayed: 'ขยายเวลาดับไฟ',
                restored: 'จ่ายไฟคืนเรียบร้อยแล้ว'
            };
            return {
                ok: true,
                action: 'update_live_status',
                saved: args.autoSave !== false,
                planId: targetPlan.id,
                planTitle: targetPlan.title || 'แผนงาน PM',
                date: targetPlan.date || '',
                liveState: liveKey || 'normal',
                liveStateLabelTh: stateLabelMap[liveKey] || 'ตามกำหนดการปกติ',
                liveEta: String(args.liveEta || ''),
                liveNote: String(args.liveNote || ''),
                note: `อัปเดตสถานะสดบนเรดาร์ประชาชนของแผน "${targetPlan.title || 'แผนงาน PM'}" เป็น "${stateLabelMap[liveKey] || 'ปกติ'}" เรียบร้อยแล้วค่ะ`
            };
        }

        // 5) เปิดหน้าต่างสร้างคำประกาศประชาสัมพันธ์แจ้งไฟดับ
        if (action === 'open_announce') {
            await ensurePmCalendarBaseOpen(parsedTargetDate || '');
            const targetPlan = findMatchingPm(!hasExplicitTargetLookup);
            if (!targetPlan) {
                return { ok: false, notFound: true, instructionForAi: 'แจ้งผู้ใช้งานว่ายังไม่มีแผนงาน PM ที่ตรงกับเงื่อนไขในสาขาสำหรับสร้างคำประกาศค่ะ' };
            }
            if (targetPlan.isVirtualScada) return buildVirtualScadaReadOnlyNotice(targetPlan);
            window.openPmPublicAnnounceModal?.(targetPlan.id);
            await new Promise(r => setTimeout(r, 160));
            if (args.announceStyle && ['formal', 'line', 'short'].includes(String(args.announceStyle).toLowerCase())) {
                window.switchPmAnnounceStyle?.(String(args.announceStyle).toLowerCase());
            }
            const annModal = document.getElementById('pmPublicAnnounceModal');
            if (annModal) annModal.style.zIndex = '';
            return {
                ok: true,
                action: 'open_announce',
                planId: targetPlan.id,
                planTitle: targetPlan.title || 'แผนงาน PM',
                publicRadarUrl: getPublicOutageRadarUrl(false),
                note: 'เปิดหน้าต่างสร้างคำประกาศประชาสัมพันธ์แจ้งแผนดับไฟพร้อมแนบลิงก์เรดาร์ให้เรียบร้อยแล้วค่ะ'
            };
        }

        // 6) โหมดเปิดฟอร์มเพิ่มแผนใหม่ / กรอกเพิ่มเติมทีละช่อง / แก้ไขแผนงานเดิม / บันทึกแผน
        const parsedInputDate = normalizeVoiceDateIso(args.date, todayIso);
        const defaultNewDate = parsedInputDate || parsedTargetDate || todayIso;

        let openPlanId = null;
        let shouldReopenFormModal = false;

        if (action === 'open_new_form') {
            openPlanId = null;
            shouldReopenFormModal = true;
        } else if (action === 'edit_existing') {
            const targetEditPlan = findMatchingPm(!hasExplicitTargetLookup);
            if (!targetEditPlan) {
                return {
                    ok: false,
                    notFound: true,
                    instructionForAi: 'แจ้งผู้ใช้งานว่าไม่พบแผนงาน PM เดิมที่ตรงกับวันที่ ลำดับงาน หรือคำค้นหาที่ระบุ กรุณาตรวจสอบวันที่หรือชื่อหัวข้องานอีกครั้งค่ะ'
                };
            }
            if (targetEditPlan.isVirtualScada) return buildVirtualScadaReadOnlyNotice(targetEditPlan);
            openPlanId = String(targetEditPlan.id);
            shouldReopenFormModal = !isFormAlreadyOpen || alreadyOpenEditId !== openPlanId;
        } else {
            // open_and_fill หรือ save_plan
            if (hasExplicitTargetLookup) {
                const lookedUp = findMatchingPm(false);
                if (!lookedUp && !args.title && !isFormAlreadyOpen) {
                    return {
                        ok: false,
                        notFound: true,
                        instructionForAi: 'แจ้งผู้ใช้งานว่าไม่พบแผนงาน PM ที่ตรงกับคำค้นหาในสาขาปัจจุบันค่ะ'
                    };
                }
                if (lookedUp) {
                    openPlanId = String(lookedUp.id);
                    shouldReopenFormModal = !isFormAlreadyOpen || alreadyOpenEditId !== openPlanId;
                } else {
                    openPlanId = alreadyOpenEditId || null;
                    shouldReopenFormModal = !isFormAlreadyOpen;
                }
            } else {
                openPlanId = alreadyOpenEditId || null;
                shouldReopenFormModal = !isFormAlreadyOpen;
            }
        }

        if (shouldReopenFormModal) {
            await ensurePmCalendarBaseOpen(defaultNewDate);
            window.openPmPlanFormModal?.(openPlanId || null, defaultNewDate);
            await new Promise(r => setTimeout(r, 200));
        }

        const formModal = document.getElementById('pmPlanFormModal');
        if (formModal) {
            formModal.style.zIndex = '';
            openedPmDraftByVoice = false;
            delete formModal.dataset.voiceDemoDraft;
            formModal.dataset.voiceEditingPlanId = openPlanId || '';
            if (isManualExistingEditOpen && !openPlanId && action !== 'open_new_form') {
                formModal.dataset.voiceManualExistingEdit = '1';
            } else {
                delete formModal.dataset.voiceManualExistingEdit;
            }
        }

        const filledFields = [];

        // (ก) หัวข้อแผนงาน PM
        if (args.title !== undefined && String(args.title).trim() !== '') {
            if (setDomFieldAndHighlight(window, 'pmTitleInput', String(args.title).trim())) {
                filledFields.push(`หัวข้อ=${String(args.title).trim()}`);
            }
        }

        // (ข) หมวดงาน PM (ตรงกับคีย์จริงใน pm-calendar.js: tree, scada, tr, thermo, hotline, patrol)
        if (args.category !== undefined && String(args.category).trim() !== '') {
            const catKey = normalizeVoicePmCategoryKey(args.category);
            if (catKey && setDomFieldAndHighlight(window, 'pmCategorySelect', catKey)) {
                window.onPmCategorySelectChange?.();
                filledFields.push(`หมวด=${VOICE_PM_CATEGORY_LABELS[catKey] || catKey}`);
            }
        }

        // (ค) สีหมุดบนแผนที่ (auto, emerald, sky, amber, orange, rose, purple)
        if (args.pinColor !== undefined && String(args.pinColor).trim() !== '') {
            const colorKey = normalizeVoicePmPinColorKey(args.pinColor);
            if (colorKey && typeof window.selectPmFormPinColor === 'function') {
                window.selectPmFormPinColor(colorKey);
                filledFields.push(`สีหมุด=${VOICE_PM_PIN_COLOR_LABELS[colorKey] || colorKey}`);
            }
        }

        // (ง) วันที่กำหนดทำแผน PM
        if (args.date !== undefined && String(args.date).trim() !== '') {
            const dateToSet = parsedInputDate || normalizeVoiceDateIso(args.date, todayIso);
            if (dateToSet && setDomFieldAndHighlight(window, 'pmDateInput', dateToSet)) {
                window.updatePmZoneConflictAlertUI?.();
                filledFields.push(`วันที่=${dateToSet} (${formatIsoDateThaiVoice(dateToSet)})`);
            }
        }

        // (จ) ช่วงเวลาปฏิบัติงาน/ดับไฟ
        if (args.timeSlot !== undefined && String(args.timeSlot).trim() !== '') {
            if (setDomFieldAndHighlight(window, 'pmTimeSlotInput', String(args.timeSlot).trim())) {
                filledFields.push(`ช่วงเวลา=${String(args.timeSlot).trim()}`);
            }
        }

        // (ฉ) สถานะสวิชชิ่งดับไฟ & สถานะแจ้งดับไฟหน้างาน
        const normalizePrepStatusArg = (rawVal) => {
            const v = String(rawVal || '').trim().toLowerCase();
            if (!v) return '';
            if (v === 'done' || /(?:ทำแล้ว|เสร็จแล้ว|เรียบร้อย|แจ้งแล้ว)/.test(v)) return 'done';
            if (v === 'pending' || /(?:รอ|ยังไม่)/.test(v)) return 'pending';
            if (v === 'clear' || v === 'none' || /(?:ล้าง|ยกเลิก|ไม่ระบุ)/.test(v)) return 'clear';
            return v;
        };
        if (args.switchingStatus !== undefined && typeof window.selectPmSwitchingStatus === 'function') {
            const swArg = normalizePrepStatusArg(args.switchingStatus);
            const appliedSw = window.selectPmSwitchingStatus(swArg === 'clear' ? '' : swArg, false);
            filledFields.push(`สวิชชิ่งดับไฟ=${appliedSw === 'done' ? 'ทำสวิชชิ่งดับไฟแล้ว' : (appliedSw === 'pending' ? 'รอทำสวิชชิ่งดับไฟ' : 'ไม่ระบุ')}`);
        }
        if (args.siteNotifyStatus !== undefined && typeof window.selectPmSiteNotifyStatus === 'function') {
            const snArg = normalizePrepStatusArg(args.siteNotifyStatus);
            const appliedSn = window.selectPmSiteNotifyStatus(snArg === 'clear' ? '' : snArg, false);
            filledFields.push(`แจ้งดับไฟหน้างาน=${appliedSn === 'done' ? 'แจ้งดับไฟหน้างานแล้ว' : (appliedSn === 'pending' ? 'รอแจ้งดับไฟหน้างาน' : 'ไม่ระบุ')}`);
        }

        // (ช) แจ้งเตือนล่วงหน้า (0, 1, 2, 3, 5, 7, 14, 30 วัน) & รอบทำซ้ำอัตโนมัติ (0, 1, 3, 6, 12 เดือน)
        if (args.notifyDaysBefore !== undefined && args.notifyDaysBefore !== null && args.notifyDaysBefore !== '') {
            const validDays = [0, 1, 2, 3, 5, 7, 14, 30];
            const reqDay = Number(args.notifyDaysBefore);
            if (Number.isFinite(reqDay)) {
                const bestDay = validDays.reduce((prev, curr) => Math.abs(curr - reqDay) < Math.abs(prev - reqDay) ? curr : prev, 3);
                if (setDomFieldAndHighlight(window, 'pmNotifyBeforeSelect', String(bestDay))) {
                    filledFields.push(`แจ้งเตือนล่วงหน้า=${bestDay === 0 ? 'เตือนเฉพาะวันจริง' : `${bestDay} วัน`}`);
                }
            }
        }
        if (args.repeatMonths !== undefined && args.repeatMonths !== null && args.repeatMonths !== '') {
            const validRepeats = [0, 1, 3, 6, 12];
            const reqRep = Number(args.repeatMonths);
            if (Number.isFinite(reqRep)) {
                const bestRep = validRepeats.reduce((prev, curr) => Math.abs(curr - reqRep) < Math.abs(prev - reqRep) ? curr : prev, 0);
                if (setDomFieldAndHighlight(window, 'pmRepeatMonthsSelect', String(bestRep))) {
                    filledFields.push(`รอบทำซ้ำ=${bestRep === 0 ? 'ทำครั้งเดียว' : `ทุก ${bestRep} เดือน`}`);
                }
            }
        }

        // (ซ) โหมดเวลาแจ้งเตือน & เพิ่มเวลาเตือนกำหนดเอง (HH:MM)
        if (args.alertMode !== undefined && String(args.alertMode).trim() !== '') {
            const rawAm = String(args.alertMode).trim().toLowerCase();
            let amKey = rawAm;
            if (!['standard', 'both', 'custom_only', 'off'].includes(amKey)) {
                if (/ปิด|ไม่เตือน/.test(rawAm)) amKey = 'off';
                else if (/เฉพาะ|กำหนดเองอย่างเดียว/.test(rawAm)) amKey = 'custom_only';
                else if (/คู่|ผสม|เพิ่มเติม/.test(rawAm)) amKey = 'both';
                else amKey = 'standard';
            }
            if (setDomFieldAndHighlight(window, 'pmAlertModeSelect', amKey)) {
                window.onPmAlertModeChange?.(amKey);
                filledFields.push(`โหมดเวลาเตือน=${amKey}`);
            }
        }
        if (args.customAlertTimes !== undefined && String(args.customAlertTimes).trim() !== '') {
            const curAmEl = document.getElementById('pmAlertModeSelect');
            if (curAmEl && (curAmEl.value === 'standard' || curAmEl.value === 'off')) {
                setDomFieldAndHighlight(window, 'pmAlertModeSelect', 'both');
                window.onPmAlertModeChange?.('both');
            }
            const timeTokens = String(args.customAlertTimes).match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/g) || [];
            const addedTimes = [];
            timeTokens.forEach(tok => {
                const [hh, mm] = tok.split(/[:.]/);
                const hhmm = `${String(Number(hh)).padStart(2, '0')}:${mm}`;
                const timeInp = document.getElementById('pmCustomTimePickerInput') || document.getElementById('pmNewCustomTimeInput');
                if (timeInp) timeInp.value = hhmm;
                window.addPmCustomTimeChip?.(hhmm);
                addedTimes.push(hhmm);
            });
            if (addedTimes.length > 0) {
                filledFields.push(`เวลาเตือนกำหนดเอง=${addedTimes.join(', ')}`);
            }
        }

        // (ฌ) ผูกหมุดอุปกรณ์จากผัง SCADA อัตโนมัติ
        if (args.scadaPinKeyword !== undefined && String(args.scadaPinKeyword).trim() !== '') {
            const picker = document.getElementById('pmScadaPinPicker');
            const pinKw = String(args.scadaPinKeyword).trim().toLowerCase();
            if (picker && picker.options) {
                const matchedOpt = Array.from(picker.options).find(opt => opt.value && String(opt.textContent || '').toLowerCase().includes(pinKw));
                if (matchedOpt) {
                    picker.value = matchedOpt.value;
                    window.onPmScadaEquipPick?.(matchedOpt.value);
                    filledFields.push(`ผูกหมุดSCADA=${String(matchedOpt.textContent || '').trim()}`);
                }
            }
        }

        // (ญ) ล้างหรือกรอกชุดวงจรและช่วงอุปกรณ์ไฟดับหลายวงจร (22kV & 115kV)
        if (args.clear22kV && typeof window.clearPmEquipChainSlots === 'function') {
            window.clearPmEquipChainSlots('22kV');
            filledFields.push('ล้างชุดวงจร22kV');
        }
        if (args.clear115kV && typeof window.clearPmEquipChainSlots === 'function') {
            window.clearPmEquipChainSlots('115kV');
            filledFields.push('ล้างชุดวงจร115kV');
        }

        const applyVoicePmVoltageGroups = (vKey, specGroups) => {
            if (!Array.isArray(specGroups) || specGroups.length === 0) return false;
            if (typeof window.clearPmEquipChainSlots !== 'function' || typeof window.onPmEquipCircuitInput !== 'function' || typeof window.onPmEquipSlotInput !== 'function') {
                return false;
            }
            window.clearPmEquipChainSlots(vKey);
            const wrapId = vKey === '115kV' ? 'pmEquipChain115Rows' : 'pmEquipChain22Rows';
            specGroups.forEach((g, gIdx) => {
                if (gIdx > 0 && typeof window.addPmEquipCircuitGroup === 'function') {
                    window.addPmEquipCircuitGroup(vKey);
                }
                if (g.circuit) {
                    window.onPmEquipCircuitInput(vKey, gIdx, g.circuit);
                }
                const devs = Array.isArray(g.devices) ? g.devices : [];
                devs.forEach((devCode, dIdx) => {
                    if (dIdx >= 2 && typeof window.addPmEquipChainSlot === 'function') {
                        window.addPmEquipChainSlot(vKey, gIdx);
                    }
                    window.onPmEquipSlotInput(vKey, gIdx, dIdx, devCode);
                });
                const wrapEl = document.getElementById(wrapId);
                const cardEl = wrapEl?.querySelector(`[data-pm-equip-group-card="${vKey}"][data-pm-group-idx="${gIdx}"]`);
                if (cardEl) {
                    const cirInput = cardEl.querySelector('input[list="pmScadaFeederDatalist"]');
                    if (cirInput) cirInput.value = g.circuit || '';
                    const slotInputs = Array.from(cardEl.querySelectorAll('input[list="pmScadaAllDatalist"]'));
                    devs.forEach((devCode, dIdx) => {
                        if (slotInputs[dIdx]) slotInputs[dIdx].value = devCode || '';
                    });
                }
            });
            return true;
        };

        const parseVoicePmSpecString = (rawSpec) => {
            const txt = Array.isArray(rawSpec)
                ? rawSpec.map(x => String(x || '').trim()).filter(Boolean).join(' ; ')
                : String(rawSpec || '').trim();
            if (!txt) return [];
            return txt.split(/\n+|;\s*|\s+\|\s+/g).map(s => s.trim()).filter(Boolean).map(line => {
                const cleaned = line.replace(/^ระบบ\s*(?:22|115)\s*kv\s*/i, '').replace(/^\d+\.\s*/, '').trim();
                let circuit = '';
                let chainPart = cleaned;
                const m = cleaned.match(/^(?:วงจร\s*)?([^\n:;→➔|]{1,28}?)\s*(?::|ไฟดับจาก)\s*(.+)$/i);
                if (m) {
                    circuit = m[1].trim().toUpperCase();
                    chainPart = m[2].trim();
                } else {
                    const m2 = cleaned.match(/^วงจร\s+([^\n:;→➔|]{1,24}?)(?:\s+(?:ช่วง|จาก)?\s*(.+))?$/i);
                    if (m2) {
                        circuit = m2[1].trim().toUpperCase();
                        chainPart = String(m2[2] || '').trim();
                    } else if (!/(?:ถึง|->|→|➔|,)/.test(cleaned) && cleaned.length <= 24) {
                        circuit = cleaned.toUpperCase();
                        chainPart = '';
                    }
                }
                const devices = chainPart
                    ? chainPart.replace(/^ไฟดับจาก\s*/i, '').split(/\s*(?:ถึง|->|→|➔|,|;|\|)\s*/g).map(x => x.trim()).filter(Boolean)
                    : [];
                return (circuit || devices.length > 0) ? { circuit, devices } : null;
            }).filter(Boolean);
        };

        let parsed22 = parseVoicePmSpecString(args.circuits22kV);
        let parsed115 = parseVoicePmSpecString(args.circuits115kV);
        if (parsed22.length === 0 && parsed115.length === 0 && (args.equipCode || args.feeder)) {
            const rawFd = String(args.feeder || '').trim().replace(/^(?:\d+\.\s*)?วงจร\s*/i, '').toUpperCase();
            const rawEq = String(args.equipCode || '').trim();
            const devs = rawEq
                ? rawEq.replace(/^ระบบ\s*(?:22|115)\s*kv\s*(?:ไฟดับจาก\s*)?/i, '').split(/\s*(?:ถึง|->|→|➔|,|;|\|)\s*/g).map(x => x.trim()).filter(Boolean)
                : [];
            const is115 = /\b115\s*kv\b|^115[\-_/A-Z0-9]/i.test(`${rawFd} ${rawEq}`);
            if (is115) parsed115 = [{ circuit: rawFd, devices: devs }];
            else parsed22 = [{ circuit: rawFd, devices: devs }];
        }

        if (parsed22.length > 0) {
            if (applyVoicePmVoltageGroups('22kV', parsed22)) {
                filledFields.push(`ชุดวงจร22kV=${parsed22.map(g => `${g.circuit || '-'}:${g.devices.join('->')}`).join(';')}`);
            } else if (args.equipCode && setDomFieldAndHighlight(window, 'pmEquipCodeInput', args.equipCode)) {
                filledFields.push(`รหัสอุปกรณ์=${args.equipCode}`);
            }
        }
        if (parsed115.length > 0) {
            if (applyVoicePmVoltageGroups('115kV', parsed115)) {
                filledFields.push(`ชุดวงจร115kV=${parsed115.map(g => `${g.circuit || '-'}:${g.devices.join('->')}`).join(';')}`);
            }
        }
        if (args.feeder && setDomFieldAndHighlight(window, 'pmFeederInput', String(args.feeder).trim())) {
            if (parsed22.length === 0 && parsed115.length === 0) {
                filledFields.push(`วงจร=${String(args.feeder).trim()}`);
            }
        }

        // (ฎ) พิกัดหมุดแผนงาน PM (กรอกตัวเลขพิกัด หรือดึง GPS มือถือปัจจุบัน)
        if (args.coord !== undefined && String(args.coord).trim() !== '') {
            if (setDomFieldAndHighlight(window, 'pmCoordInput', String(args.coord).trim())) {
                try { await window.onPmCoordTextManualInput?.(String(args.coord).trim()); } catch (e) {}
                filledFields.push(`พิกัด=${String(args.coord).trim()}`);
            }
        } else if (args.useCurrentGps) {
            try {
                window.fillPmCurrentMobileGps?.();
                await new Promise(r => setTimeout(r, 250));
                const curCoord = String(document.getElementById('pmCoordInput')?.value || '').trim();
                filledFields.push(`พิกัดGPSปัจจุบัน=${curCoord || 'กำลังดึงพิกัด'}`);
            } catch (e) {}
        }

        // (ฏ) รายละเอียดเพิ่มเติม (เขียนทับ หรือ ต่อท้ายบรรทัดใหม่โดยไม่ลบข้อความเดิม)
        if (args.note !== undefined && String(args.note).trim() !== '') {
            if (setDomFieldAndHighlight(window, 'pmNoteInput', String(args.note).trim())) {
                window.autoResizePmNoteInput?.();
                filledFields.push(`รายละเอียด=${String(args.note).trim()}`);
            }
        }
        if (args.appendNote !== undefined && String(args.appendNote).trim() !== '') {
            const noteEl = document.getElementById('pmNoteInput');
            if (noteEl) {
                const prev = String(noteEl.value || '').trim();
                const merged = prev ? `${prev}\n${String(args.appendNote).trim()}` : String(args.appendNote).trim();
                setDomFieldAndHighlight(window, 'pmNoteInput', merged);
                window.autoResizePmNoteInput?.();
                filledFields.push(`ต่อท้ายรายละเอียด=${String(args.appendNote).trim()}`);
            }
        }

        // (ฐ) เรดาร์แจ้งพื้นที่ไฟดับสำหรับประชาชน + รัศมีวงกลม + คำอธิบายประชาชน + รายชื่อสถานที่ + สถานะสดในฟอร์ม
        const wantsPublicRadarAutoEnable = Boolean(
            args.enablePublicRadar === true ||
            (args.enablePublicRadar === undefined && (
                args.zoneRadiusMeters ||
                args.pubNote ||
                args.outagePlaces ||
                args.appendOutagePlaces ||
                args.extractPlacesInZone ||
                args.liveState ||
                args.liveEta ||
                args.liveNote
            ))
        );
        if (args.enablePublicRadar === false) {
            const pubChk = document.getElementById('pmPubOutageEnableChk');
            if (pubChk) {
                pubChk.checked = false;
                await window.onTogglePmPublicOutage?.(false);
                filledFields.push('เรดาร์ประชาชน=ปิดใช้งาน');
            }
        } else if (wantsPublicRadarAutoEnable) {
            const pubChk = document.getElementById('pmPubOutageEnableChk');
            if (pubChk) {
                const wasChecked = Boolean(pubChk.checked);
                pubChk.checked = true;
                await window.onTogglePmPublicOutage?.(true);
                const curCoordTxt = String(document.getElementById('pmCoordInput')?.value || '').trim();
                if (curCoordTxt) {
                    try { await window.onPmCoordTextManualInput?.(curCoordTxt); } catch (e) {}
                }
                await new Promise(r => setTimeout(r, 80));
                if (!wasChecked || args.enablePublicRadar === true) {
                    filledFields.push('เรดาร์ประชาชน=เปิดใช้งาน');
                }
            }
        }

        if (args.zoneRadiusMeters !== undefined && args.zoneRadiusMeters !== null && Number.isFinite(Number(args.zoneRadiusMeters))) {
            const clampedR = Math.max(100, Math.min(5000, Math.round(Number(args.zoneRadiusMeters))));
            window.setPmZoneDrawSubMode?.('circle');
            const sliderEl = document.getElementById('pmCircleRadiusSlider');
            if (sliderEl) sliderEl.value = String(clampedR);
            window.onPmCircleRadiusInput?.(clampedR);
            await new Promise(r => setTimeout(r, 90));
            filledFields.push(`รัศมีวงกลมไฟดับ=${clampedR} เมตร`);
        }

        if (args.pubNote !== undefined && String(args.pubNote).trim() !== '') {
            if (setDomFieldAndHighlight(window, 'pmPubOutageNoteInput', String(args.pubNote).trim())) {
                filledFields.push(`คำอธิบายแจ้งประชาชน=${String(args.pubNote).trim()}`);
            }
        }

        if (args.outagePlaces !== undefined && String(args.outagePlaces).trim() !== '') {
            if (setDomFieldAndHighlight(window, 'pmPubOutagePlacesInput', String(args.outagePlaces).trim())) {
                window.onPubPlacesTextareaInput?.(String(args.outagePlaces).trim());
                filledFields.push(`พื้นที่ไฟดับ=${String(args.outagePlaces).trim()}`);
            }
        }
        if (args.appendOutagePlaces !== undefined && String(args.appendOutagePlaces).trim() !== '') {
            const plEl = document.getElementById('pmPubOutagePlacesInput');
            if (plEl) {
                const prevPl = String(plEl.value || '').trim();
                const mergedPl = prevPl ? `${prevPl}, ${String(args.appendOutagePlaces).trim()}` : String(args.appendOutagePlaces).trim();
                setDomFieldAndHighlight(window, 'pmPubOutagePlacesInput', mergedPl);
                window.onPubPlacesTextareaInput?.(mergedPl);
                filledFields.push(`เพิ่มพื้นที่ไฟดับ=${String(args.appendOutagePlaces).trim()}`);
            }
        }

        if (args.extractPlacesInZone) {
            try {
                await window.extractPlacesInCurrentOutageZone?.(false);
                const extractedTxt = readCleanTextSnippet(document, '#pmPubOutagePlacesInput', 95);
                if (extractedTxt) filledFields.push(`ดึงชื่อหมู่บ้านอัตโนมัติ=${extractedTxt}`);
            } catch (e) {}
        }

        if (args.appendCriticalWarningNote) {
            window.appendCriticalPlacesNoteToPmForm?.();
            filledFields.push('แนบชื่อสถานที่สำคัญลงหมายเหตุ');
        }

        if (args.liveState !== undefined || args.liveEta !== undefined || args.liveNote !== undefined) {
            if (args.liveState !== undefined) {
                const fLiveKey = normalizeVoicePmLiveStateKey(args.liveState);
                window.onFormLiveRadarStateChange?.(fLiveKey);
                filledFields.push(`สถานะสดในฟอร์ม=${fLiveKey || 'ตามกำหนดปกติ'}`);
            }
            if (args.liveEta !== undefined && setDomFieldAndHighlight(window, 'pmFormLiveEtaInput', String(args.liveEta))) {
                filledFields.push(`เวลาจ่ายไฟใหม่=${args.liveEta}`);
            }
            if (args.liveNote !== undefined && setDomFieldAndHighlight(window, 'pmFormLiveNoteInput', String(args.liveNote))) {
                filledFields.push(`ข้อความสดหน้างาน=${args.liveNote}`);
            }
        }

        window.updatePmZoneConflictAlertUI?.();
        const conflictBox = document.getElementById('pmZoneConflictAlertBox');
        const conflictAlertText = (conflictBox && isDomElementVisibleNow(conflictBox))
            ? readCleanTextSnippet(document, '#pmZoneConflictAlertList, #pmZoneConflictAlertBox', 200)
            : '';

        const shouldCommitSaveNow = action === 'save_plan' || (action === 'edit_existing' && args.autoSave === true);
        if (shouldCommitSaveNow) {
            const isUpdatingExistingPlan = Boolean(openPlanId || isManualExistingEditOpen);
            const commitGuard = guardVoiceOperationalWrite('pm_manage', 'บันทึกแผนงานบำรุงรักษา PM', {
                isCommitWrite: true,
                requireExplicitBranchForAdmin: !isUpdatingExistingPlan,
                targetBranch: args.targetBranch,
                draftAlreadyFilled: true
            });
            if (commitGuard) return Object.assign({}, commitGuard, { filledFields, conflictAlertText });

            const curTitle = String(document.getElementById('pmTitleInput')?.value || '').trim();
            const curDate = String(document.getElementById('pmDateInput')?.value || '').trim();
            if (!curTitle || !curDate) {
                return {
                    ok: false,
                    validationFailed: true,
                    missingFields: [!curTitle ? 'title' : '', !curDate ? 'date' : ''].filter(Boolean),
                    filledFields,
                    conflictAlertText,
                    instructionForAi: 'แจ้งผู้ใช้งานว่าเปิดฟอร์มแผนงาน PM และกรอกช่องที่สั่งไว้ให้แล้ว แต่จำเป็นต้องระบุหัวข้อแผนงานและวันที่กำหนดทำก่อนจึงจะบันทึกเข้าระบบได้ค่ะ'
                };
            }

            await window.savePmPlanFromModal?.();
            await new Promise(r => setTimeout(r, 180));
            const stillOpen = isDomElementVisibleNow(document.getElementById('pmPlanFormModal'));
            const needsRadarCenter = stillOpen && Boolean(document.getElementById('pmPubOutageEnableChk')?.checked) && !String(document.getElementById('pmCoordInput')?.value || '').trim();
            return {
                ok: !stillOpen,
                saved: !stillOpen,
                isEditedExisting: isUpdatingExistingPlan,
                planId: openPlanId || undefined,
                title: curTitle,
                date: curDate,
                thaiDate: formatIsoDateThaiVoice(curDate),
                branchGroup: getActiveVoiceGroup(),
                filledFields,
                conflictAlertText,
                instructionForAi: stillOpen
                    ? (needsRadarCenter
                        ? 'แจ้งผู้ใช้งานว่ากรอกข้อมูลแผนงานและเปิดเรดาร์ประชาชนให้แล้ว แต่กรุณาแจ้งพิกัด GPS หรือผูกหมุดอุปกรณ์ SCADA (หรือแตะจุดศูนย์กลางบนแผนที่ย่อในฟอร์ม) ก่อนบันทึกค่ะ'
                        : 'แจ้งผู้ใช้งานว่ากรอกข้อมูลลงในฟอร์มแผนงาน PM แล้ว กรุณาตรวจสอบพิกัดหรือเงื่อนไขที่แจ้งเตือนบนหน้าจอก่อนกดบันทึกค่ะ')
                    : undefined,
                note: !stillOpen
                    ? `${isUpdatingExistingPlan ? 'บันทึกการแก้ไขแผนงาน PM' : 'บันทึกแผนงาน PM ใหม่'} "${curTitle}" วันที่ ${formatIsoDateThaiVoice(curDate)} เรียบร้อยแล้วค่ะ`
                    : 'กรอกข้อมูลลงในฟอร์มแผนงาน PM แล้ว กรุณาตรวจสอบพิกัดหรือเงื่อนไขเพิ่มเติมบนหน้าจอก่อนกดบันทึกค่ะ'
            };
        }

        const curFormSnapshot = {
            editingPlanId: openPlanId || null,
            title: String(document.getElementById('pmTitleInput')?.value || '').trim(),
            category: String(document.getElementById('pmCategorySelect')?.value || '').trim(),
            date: String(document.getElementById('pmDateInput')?.value || '').trim(),
            timeSlot: String(document.getElementById('pmTimeSlotInput')?.value || '').trim(),
            coord: String(document.getElementById('pmCoordInput')?.value || '').trim(),
            publicRadarEnabled: Boolean(document.getElementById('pmPubOutageEnableChk')?.checked)
        };

        return {
            ok: true,
            action,
            saved: false,
            draftFilled: true,
            isEditingExisting: Boolean(openPlanId || isManualExistingEditOpen),
            planId: openPlanId || null,
            filledFields,
            currentFormState: curFormSnapshot,
            conflictAlertText,
            note: openPlanId
                ? `ดึงแผนงาน PM เดิมขึ้นมาแก้ไขตามช่องที่สั่ง (${filledFields.join(', ') || 'เปิดฟอร์มแก้ไข'}) บนหน้าจอเรียบร้อยแล้วค่ะ สามารถสั่งแก้ช่องอื่นเพิ่มหรือสั่งว่า "บันทึกแผนเลย" ได้ทันทีค่ะ`
                : `กรอกข้อมูลลงในฟอร์มแผนงาน PM (${filledFields.join(', ') || 'เปิดฟอร์มใหม่'}) เรียบร้อยแล้วค่ะ สามารถสั่งกรอกช่องถัดไปเพิ่มเติมหรือสั่งว่า "บันทึกแผนเลย" ได้ทันทีค่ะ`
        };
    }

    var scadaMapLiveShareDebounceTimer = null;
    var optsNeedsCanvasWiresFlag = false;

    function cleanScadaLabelWhitespace(raw) {
        return String(raw ?? '')
            .replace(/\u00a0/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function extractCleanLeafletPopupText(popupContentEl) {
        if (!popupContentEl) return '';
        try {
            const clone = popupContentEl.cloneNode(true);
            clone.querySelectorAll('button, script, style').forEach(el => el.remove());
            return cleanScadaLabelWhitespace(clone.textContent || '').slice(0, 320);
        } catch (e) {
            return cleanScadaLabelWhitespace(popupContentEl.textContent || '').slice(0, 320);
        }
    }

    function formatScadaPinViewportLabel(pin, nState) {
        const nd = pin?.scadaNode || {};
        const eqType = String(nState?.eqType || nd.t || 'PIN').toUpperCase();
        const st = String(nState?.st || nd.st || 'C').toUpperCase();
        const isBreaker = eqType === 'CB' || eqType === 'RC' || eqType === 'VB';
        const symMap = {
            CB: '■', RC: '■', VB: '▣', VS: '◆',
            VSC: st === 'O' ? '○' : '●',
            S: '_/ _', DF: '&', TR: '☋', GEN: 'Ⓖ', PIN: '⚡'
        };
        const symbol = symMap[eqType] || '⚡';
        const lotoTxt = String(nd.loto || '').trim();
        const lotoPrefix = lotoTxt ? '🔒[ห้ามสับ] ' : '';
        const pubId = String(pin?.publicNodeId || nd.pubId || '').trim();
        const pubSuffix = pubId ? ` [ID ${pubId}]` : '';
        const baseName = cleanScadaLabelWhitespace(pin?.name || '');

        if (!nState || nState.isStandalonePin || (nState.isUnmonitored && (eqType === 'PIN' || eqType === 'TR'))) {
            const labelText = cleanScadaLabelWhitespace(`${lotoPrefix}${symbol} ${baseName}${pubSuffix}`);
            return { symbol, labelText, statusSummaryTh: lotoTxt ? `ติดป้ายห้ามสับ (${lotoTxt})` : 'หมุดอุปกรณ์ทั่วไป' };
        }
        if (nState.isUnmonitored) {
            const tail = st === 'O' ? ' (ปลด)' : (st === 'F' ? (eqType === 'DF' ? ' (ฟิวส์ขาด)' : ' (ทริป/ชำรุด)') : '');
            const labelText = cleanScadaLabelWhitespace(`${lotoPrefix}${symbol} ${baseName}${pubSuffix}${tail}`);
            return { symbol, labelText, statusSummaryTh: tail ? tail.replace(/^\s*\(|\)\s*$/g, '') : 'ต่อใช้งาน' };
        }

        const genWarn = (!nState.energized && Array.isArray(nState.genSources) && nState.genSources.length > 0)
            ? ` (⚠️ ระวังไฟย้อน GEN: ${nState.genSources[0]?.name || 'GEN'})`
            : '';
        let tail = '';
        let statusSummaryTh = '';
        if (isBreaker) {
            if (st === 'C') {
                tail = ' (CB จ่ายไฟ)';
                statusSummaryTh = 'เบรกเกอร์สับจ่ายไฟปกติ';
            } else if (Array.isArray(nState.terminalSources) && nState.terminalSources.length > 0) {
                const srcName = nState.terminalSources[0]?.name || 'CB';
                tail = ` (CB ${st === 'F' ? 'ทริป' : 'ปลด'} • ไฟย้อนรอ: ${srcName})`;
                statusSummaryTh = `เบรกเกอร์${st === 'F' ? 'ทริป' : 'ปลด'} มีไฟย้อนรอจาก ${srcName}`;
            } else if (st === 'F') {
                tail = ' (CB ทริป!)';
                statusSummaryTh = 'เบรกเกอร์ทริป';
            } else {
                tail = ' (CB ปลด)';
                statusSummaryTh = 'เบรกเกอร์ปลด';
            }
        } else if (nState.energized) {
            if (nState.isBackfeed && nState.primarySource?.name) {
                tail = ` (ไฟย้อน: ${nState.primarySource.name})`;
                statusSummaryTh = `มีไฟ (รับไฟย้อนจาก ${nState.primarySource.name})`;
            } else if (nState.isParallel) {
                tail = ' (ขนานไฟ 2 CB)';
                statusSummaryTh = 'มีไฟ (ขนานไฟ 2 แหล่งจ่าย)';
            } else {
                tail = '';
                statusSummaryTh = nState.primarySource?.name
                    ? `มีไฟปกติ (รับไฟจาก ${nState.primarySource.name})`
                    : 'มีไฟปกติ';
            }
        } else if (nState.hasStandbyPower) {
            if (nState.isTieTwoSources) {
                const s1 = nState.terminalSources?.[0]?.name || 'CB1';
                const s2 = nState.terminalSources?.[1]?.name || 'CB2';
                tail = ` (N.O. ชนไฟ: ${s1} ↔ ${s2})`;
                statusSummaryTh = `สวิตช์ปลด N.O. ชนไฟ 2 วงจร (${s1} ↔ ${s2})`;
            } else {
                const s1 = nState.primarySource?.name || 'CB';
                tail = ` (N.O. รอไฟ: ${s1})`;
                statusSummaryTh = `สวิตช์ปลด N.O. รอไฟด้านเดียวจาก ${s1}`;
            }
        } else if (st === 'O') {
            tail = ` (ปลด • ไม่มีไฟ)${genWarn}`;
            statusSummaryTh = 'ปลดสวิตช์และไม่มีไฟทั้งสองด้าน';
        } else if (st === 'F' && eqType === 'DF') {
            tail = ` (ฟิวส์ขาด)${genWarn}`;
            statusSummaryTh = 'ฟิวส์ขาด (ไม่มีไฟ)';
        } else {
            tail = ` (⚪ ไม่มีไฟ)${genWarn}`;
            statusSummaryTh = 'ไฟดับ / ไม่มีไฟ';
        }

        const labelText = cleanScadaLabelWhitespace(`${lotoPrefix}${symbol} ${baseName}${pubSuffix}${tail}`);
        return { symbol, labelText, statusSummaryTh };
    }

    function bindScadaMapLiveShareHooksIfNeeded(scadaWin, lMap) {
        if (!lMap || lMap._peaVoiceLiveShareHooked || typeof lMap.on !== 'function') return;
        lMap._peaVoiceLiveShareHooked = true;
        const onMapViewportOrPopupChanged = () => {
            scheduleScreenStateCheck(false);
            if (!isScreenShareActive) return;
            if (scadaMapLiveShareDebounceTimer) clearTimeout(scadaMapLiveShareDebounceTimer);
            scadaMapLiveShareDebounceTimer = setTimeout(() => {
                scadaMapLiveShareDebounceTimer = null;
                if (isScreenShareActive && typeof captureAndSendScreenShareFrameOnce === 'function') {
                    captureAndSendScreenShareFrameOnce(true).catch(() => {});
                }
            }, 280);
        };
        try {
            lMap.on('moveend zoomend popupopen popupclose', onMapViewportOrPopupChanged);
        } catch (e) {}
    }

    function collectVisibleScadaMapViewportSnapshot(scadaWinOpt, opts = {}) {
        const maxPins = Math.max(1, Number(opts.maxPins || 25));
        const skipWires = Boolean(opts.skipWires);
        const scadaWin = scadaWinOpt || getAnyScadaWindowRef() || (!document.getElementById('mainAppContent') ? window : null);
        if (!scadaWin || !scadaWin.document) return null;

        // หากเป็น iframe บนหน้า index.html ต้องตรวจว่าแผงด้านซ้ายเปิดแสดงอยู่จริง
        if (scadaWin !== window) {
            const leftDock = document.getElementById('leftBrowserDock');
            if (!leftDock || !isDomElementVisibleNow(leftDock)) return null;
        }

        const scadaDoc = scadaWin.document;
        const mapWrap = scadaDoc.getElementById('labeledMapViewWrapper');
        if (mapWrap && !isDomElementVisibleNow(mapWrap)) return null;
        const lMap = scadaWin.__labeledLeafletMap;
        const mapContainer = lMap?.getContainer?.() || scadaDoc.getElementById('labeledInteractiveMap');
        if (!mapContainer || !isDomElementVisibleNow(mapContainer)) return null;
        const mapRect = mapContainer.getBoundingClientRect();
        if (!mapRect || mapRect.width < 40 || mapRect.height < 40) return null;

        if (lMap) bindScadaMapLiveShareHooksIfNeeded(scadaWin, lMap);

        const breakerStatsText = cleanScadaLabelWhitespace(scadaDoc.getElementById('scadaBreakerLiveStatsBadge')?.textContent || '');
        const feederSel = scadaDoc.getElementById('scadaFeederFilterSelect');
        const feederFilterText = feederSel
            ? cleanScadaLabelWhitespace(feederSel.selectedOptions?.[0]?.textContent || feederSel.value || '')
            : '';
        const pmPinsBtnText = cleanScadaLabelWhitespace(scadaDoc.getElementById('btnTogglePmMapPins')?.textContent || '');

        const openPopupEl = mapContainer.querySelector('.leaflet-popup-content');
        const openedPopupText = (openPopupEl && isDomElementVisibleNow(openPopupEl))
            ? extractCleanLeafletPopupText(openPopupEl)
            : '';

        // อ่านป้าย Tooltip จริงที่เรนเดอร์อยู่ในกรอบแผนที่ปัจจุบัน (ทั้งหมุด SCADA, หมุด PM และป้ายสายไฟ)
        const tooltipsHiddenByZoom = mapContainer.classList.contains('hide-pin-tooltips');
        const domPinTooltipList = [];
        const pmPlanTooltipList = [];
        const mapCenterClientX = mapRect.left + mapRect.width / 2;
        const mapCenterClientY = mapRect.top + mapRect.height / 2;

        const tooltipEls = Array.from(mapContainer.querySelectorAll('.labeled-pin-tooltip, .pm-plan-tooltip, .scada-wire-hover-tooltip, .leaflet-tooltip'));
        for (const tEl of tooltipEls) {
            const isScadaPinTip = tEl.classList.contains('labeled-pin-tooltip');
            if (isScadaPinTip && tooltipsHiddenByZoom) continue;
            const r = tEl.getBoundingClientRect();
            if (!r || r.width < 2 || r.height < 2) continue;
            if (r.right < mapRect.left || r.left > mapRect.right || r.bottom < mapRect.top || r.top > mapRect.bottom) continue;
            const txt = cleanScadaLabelWhitespace(tEl.textContent || '');
            if (!txt) continue;
            const cx = r.left + r.width / 2;
            const cy = r.top + r.height / 2;
            const distPx = Math.hypot(cx - mapCenterClientX, cy - mapCenterClientY);
            if (tEl.classList.contains('pm-plan-tooltip')) {
                pmPlanTooltipList.push({ text: txt, distPx });
            } else {
                domPinTooltipList.push({
                    text: txt,
                    distPx,
                    isScadaPinTip,
                    cxLocal: cx - mapRect.left,
                    cyLocal: cy - mapRect.top,
                    _used: false
                });
            }
        }
        domPinTooltipList.sort((a, b) => a.distPx - b.distPx);
        pmPlanTooltipList.sort((a, b) => a.distPx - b.distPx);

        let zoom = null;
        let centerCoord = null;
        const visiblePins = [];
        const visibleWires = [];
        let totalPinsInViewport = 0;

        if (lMap && typeof lMap.getBounds === 'function' && typeof lMap.getCenter === 'function') {
            try {
                const bounds = lMap.getBounds();
                const center = lMap.getCenter();
                zoom = typeof lMap.getZoom === 'function' ? lMap.getZoom() : null;
                centerCoord = center ? { lat: Number(center.lat.toFixed(6)), lon: Number(center.lng.toFixed(6)) } : null;

                const south = bounds.getSouth();
                const north = bounds.getNorth();
                const west = bounds.getWest();
                const east = bounds.getEast();

                const internal = scadaWin.__peascadaTestHooks?.getInternalState?.() || null;
                const activeFeederFilter = String(internal?.scadaSettings?.feederFilter || 'ALL').trim().toUpperCase();
                let topo = internal?.cachedTopology || null;
                let pinIterList = [];

                if (topo?.pinMap instanceof Map && topo.pinMap.size > 0) {
                    pinIterList = Array.from(topo.pinMap.values());
                } else {
                    const grp = getActiveVoiceGroup();
                    const adminAll = isAdminAllMode();
                    const delPins = internal?.deletedLabeledMap || (() => {
                        try { return JSON.parse(rawGet('elec_deleted_labeled_places_map') || '{}') || {}; } catch (e) { return {}; }
                    })();
                    const rawPins = Array.isArray(internal?.labeledPlaces) && internal.labeledPlaces.length > 0
                        ? internal.labeledPlaces
                        : (() => {
                            try { return JSON.parse(rawGet('elec_labeled_places_list') || '[]') || []; } catch (e) { return []; }
                        })();
                    pinIterList = rawPins.filter(p => p && p.id && !delPins[p.id] && (adminAll || (normGroup(p.ownerGroup) || 'กฟส.บึง') === grp));
                    if (!topo && pinIterList.length > 0 && typeof scadaWin.computeUnifiedTopology === 'function') {
                        try { topo = scadaWin.computeUnifiedTopology(pinIterList); } catch (e) {}
                    }
                }

                const tTapIdSet = new Set();
                for (const p of pinIterList) {
                    const nm = String(p?.name || '').trim();
                    if (p?.scadaNode?.t === 'TAP' || /^จุดแยก\s*T-Tap/i.test(nm)) {
                        tTapIdSet.add(p.id);
                    }
                }

                const matchesFeeder = (pin, nState) => {
                    if (!activeFeederFilter || activeFeederFilter === 'ALL') return true;
                    const cands = [
                        pin?.scadaNode?.fd,
                        nState?.primarySource?.feeder,
                        nState?.physSource?.feeder,
                        ...(Array.isArray(nState?.conductingSources) ? nState.conductingSources.map(s => s?.feeder) : []),
                        ...(Array.isArray(nState?.terminalSources) ? nState.terminalSources.map(s => s?.feeder) : [])
                    ];
                    return cands.some(fd => String(fd || '').trim().toUpperCase() === activeFeederFilter);
                };

                const pinCandidates = [];
                for (const pin of pinIterList) {
                    if (!pin || !pin.id || !pin.name) continue;
                    const lat = parseFloat(pin.lat);
                    const lon = parseFloat(pin.lon);
                    if (isNaN(lat) || isNaN(lon)) continue;
                    if (lat < south || lat > north || lon < west || lon > east) continue;
                    const nState = topo?.nodeStates?.get?.(pin.id) || null;
                    if (!matchesFeeder(pin, nState)) continue;

                    const eqType = String(nState?.eqType || pin.scadaNode?.t || (tTapIdSet.has(pin.id) ? 'TAP' : 'PIN')).toUpperCase();
                    if (eqType === 'TAP') continue;

                    let nx = (lon - west) / Math.max(1e-7, east - west);
                    let ny = (north - lat) / Math.max(1e-7, north - south);
                    let distPx = 99999;
                    if (typeof lMap.latLngToContainerPoint === 'function') {
                        const pt = lMap.latLngToContainerPoint([lat, lon]);
                        if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
                            nx = pt.x / Math.max(1, mapRect.width);
                            ny = pt.y / Math.max(1, mapRect.height);
                            distPx = Math.hypot(pt.x - mapRect.width / 2, pt.y - mapRect.height / 2);
                        }
                    }
                    if (nx < -0.04 || nx > 1.04 || ny < -0.04 || ny > 1.04) continue;

                    const distMeters = center ? Math.round(calcGeoMetersVoice(center.lat, center.lng, lat, lon)) : 0;
                    const formatted = formatScadaPinViewportLabel(pin, nState);
                    const cleanPinCode = cleanScadaLabelWhitespace(pin.name);
                    let domMatchedTip = null;
                    let bestTipDist = Infinity;
                    for (const dt of domPinTooltipList) {
                        if (dt._used) continue;
                        const bodyAfterSym = dt.text
                            .replace(/^🔒\[ห้ามสับ\]\s*/, '')
                            .replace(/^(?:_\/\s*_|[^\w\u0E00-\u0E7F()[\]]+)\s+/, '')
                            .trim();
                        if (!bodyAfterSym.startsWith(cleanPinCode)) continue;
                        const rest = bodyAfterSym.slice(cleanPinCode.length);
                        if (rest !== '' && !rest.startsWith(' (') && !rest.startsWith(' [ID ')) continue;
                        const tipDist = Math.hypot((nx * mapRect.width) - dt.cxLocal, (ny * mapRect.height) - dt.cyLocal) - (dt.isScadaPinTip ? 25 : 0);
                        if (tipDist < bestTipDist) {
                            bestTipDist = tipDist;
                            domMatchedTip = dt;
                        }
                    }
                    if (domMatchedTip) domMatchedTip._used = true;

                    pinCandidates.push({
                        id: pin.id,
                        equipCode: cleanPinCode,
                        equipType: eqType,
                        switchState: String(nState?.st || pin.scadaNode?.st || 'C').toUpperCase(),
                        energized: Boolean(nState?.energized),
                        hasStandbyPower: Boolean(nState?.hasStandbyPower),
                        isTieTwoSources: Boolean(nState?.isTieTwoSources),
                        lotoLocked: Boolean(String(pin.scadaNode?.loto || '').trim()),
                        feeder: String(pin.scadaNode?.fd || nState?.primarySource?.feeder || nState?.physSource?.feeder || '').trim(),
                        primaryColor: String(nState?.primaryColor || '#10b981'),
                        secondaryColor: nState?.secondaryColor ? String(nState.secondaryColor) : null,
                        symbol: formatted.symbol,
                        labelText: domMatchedTip ? domMatchedTip.text : formatted.labelText,
                        statusSummaryTh: formatted.statusSummaryTh,
                        lat: Number(lat.toFixed(6)),
                        lon: Number(lon.toFixed(6)),
                        distFromCenterMeters: distMeters,
                        distPx,
                        nx: Number(Math.min(1, Math.max(0, nx)).toFixed(4)),
                        ny: Number(Math.min(1, Math.max(0, ny)).toFixed(4))
                    });
                }

                pinCandidates.sort((a, b) => (a.distPx - b.distPx) || (a.distFromCenterMeters - b.distFromCenterMeters));
                totalPinsInViewport = pinCandidates.length;
                for (let i = 0; i < Math.min(maxPins, pinCandidates.length); i++) {
                    const item = Object.assign({}, pinCandidates[i]);
                    delete item.distPx;
                    visiblePins.push(item);
                }

                // ดึงเส้นสายไฟที่พาดผ่านกรอบแผนที่ปัจจุบันเพื่อวาดลงโหมดแชร์จอแอปสด
                if (!skipWires && topo?.edgeStates instanceof Map && typeof lMap.latLngToContainerPoint === 'function') {
                    const padLat = Math.max(0.002, (north - south) * 0.35);
                    const padLon = Math.max(0.002, (east - west) * 0.35);
                    for (const eState of topo.edgeStates.values()) {
                        if (visibleWires.length >= 95) break;
                        const fp = eState?.fromPin;
                        const tp = eState?.toPin;
                        if (!fp || !tp) continue;
                        if (activeFeederFilter && activeFeederFilter !== 'ALL') {
                            const eFd = String(eState?.edge?.fd || eState?.primarySource?.feeder || eState?.physSource?.feeder || '').trim().toUpperCase();
                            if (eFd && eFd !== activeFeederFilter) continue;
                        }
                        const rawCoords = [[parseFloat(fp.lat), parseFloat(fp.lon)]];
                        if (Array.isArray(eState?.edge?.pts)) {
                            for (const wp of eState.edge.pts) {
                                if (Array.isArray(wp) && wp.length >= 2) {
                                    rawCoords.push([parseFloat(wp[0]), parseFloat(wp[1])]);
                                } else if (wp && wp.lat !== undefined) {
                                    rawCoords.push([parseFloat(wp.lat), parseFloat(wp.lon ?? wp.lng)]);
                                }
                            }
                        }
                        rawCoords.push([parseFloat(tp.lat), parseFloat(tp.lon)]);

                        let minLa = Infinity, maxLa = -Infinity, minLo = Infinity, maxLo = -Infinity;
                        const validCoords = [];
                        for (const [la, lo] of rawCoords) {
                            if (isNaN(la) || isNaN(lo)) continue;
                            validCoords.push([la, lo]);
                            if (la < minLa) minLa = la;
                            if (la > maxLa) maxLa = la;
                            if (lo < minLo) minLo = lo;
                            if (lo > maxLo) maxLo = lo;
                        }
                        if (validCoords.length < 2) continue;
                        if (maxLa < south - padLat || minLa > north + padLat || maxLo < west - padLon || minLo > east + padLon) continue;

                        const normPts = validCoords.map(([la, lo]) => {
                            const pt = lMap.latLngToContainerPoint([la, lo]);
                            return [
                                Number((pt.x / Math.max(1, mapRect.width)).toFixed(4)),
                                Number((pt.y / Math.max(1, mapRect.height)).toFixed(4))
                            ];
                        });
                        visibleWires.push({
                            pts: normPts,
                            energized: Boolean(eState.energized),
                            color: eState.energized ? String(eState.color || '#10b981') : '#cbd5e1',
                            ug: Boolean(eState.edge?.ug)
                        });
                    }
                }
            } catch (e) {}
        }

        // กรณีมี Tooltip บน DOM ที่ไม่อยู่ใน pinIterList (เช่น หมุดพิเศษหรือโหมดทดสอบ) ให้เก็บตกครบทุกป้าย
        if (visiblePins.length === 0 && domPinTooltipList.length > 0) {
            totalPinsInViewport = domPinTooltipList.length;
            domPinTooltipList.slice(0, maxPins).forEach((dt, idx) => {
                visiblePins.push({
                    id: `dom_tip_${idx}`,
                    equipCode: dt.text,
                    equipType: 'PIN',
                    switchState: 'C',
                    energized: !dt.text.includes('ไม่มีไฟ') && !dt.text.includes('N.O.'),
                    hasStandbyPower: dt.text.includes('N.O.'),
                    isTieTwoSources: dt.text.includes('ชนไฟ'),
                    lotoLocked: dt.text.includes('ห้ามสับ'),
                    feeder: '',
                    primaryColor: '#10b981',
                    secondaryColor: null,
                    symbol: '⚡',
                    labelText: dt.text,
                    statusSummaryTh: dt.text,
                    lat: centerCoord?.lat || 0,
                    lon: centerCoord?.lon || 0,
                    distFromCenterMeters: 0,
                    nx: 0.5,
                    ny: 0.5
                });
            });
        }

        const uniquePmTooltips = [];
        const seenPmSet = new Set();
        for (const pt of pmPlanTooltipList) {
            if (seenPmSet.has(pt.text)) continue;
            seenPmSet.add(pt.text);
            uniquePmTooltips.push(pt.text);
            if (uniquePmTooltips.length >= 10) break;
        }

        return {
            mapVisible: true,
            zoom,
            centerCoord,
            tooltipsHiddenByZoom,
            breakerStatsText,
            feederFilterText,
            pmPinsButtonText: pmPinsBtnText,
            openedPopupText: openedPopupText || null,
            totalPinsInViewport,
            centerNearestPin: visiblePins[0] || null,
            visiblePinLabels: visiblePins.map(p => p.labelText),
            visiblePins,
            visiblePmPlanLabels: uniquePmTooltips,
            visibleWires
        };
    }

    function calcGeoMetersVoice(lat1, lon1, lat2, lon2) {
        const R = 6371000;
        const toRad = d => (d * Math.PI) / 180;
        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);
        const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
        return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
    }

    // (4.5) ตรวจสอบข้อมูลเชิงลึกทุกส่วนที่กำลังแสดงบนหน้าจอจริง (รองรับโหมดแชร์จอสด & ถาม-ตอบจากหน้าจอ)
    function collectVisibleScreenDeepInspection(focusArea = 'all') {
        const detected = detectCurrentVisibleScreenState();
        const focus = String(focusArea || 'all').trim().toLowerCase();

        const subModalEl = document.getElementById('peaVoiceSubToolModal');
        const subIframeEl = document.getElementById('peaVoiceSubToolIframe');
        const leftDockEl = document.getElementById('leftBrowserDock');
        const leftIframeEl = document.getElementById('leftBrowserIframe');

        let inspectDoc = document;
        if (isDomElementVisibleNow(subModalEl) && subIframeEl?.contentWindow?.document) {
            inspectDoc = subIframeEl.contentWindow.document;
        } else if (
            isDomElementVisibleNow(leftDockEl) &&
            (detected.screenId.startsWith('scada_') || ['tech_dispatch', 'tech_inspect_modal', 'equip_pin_modal', 'switching_order_modal', 'meter_form', 'tx_load_form'].includes(detected.screenId))
        ) {
            if (leftIframeEl?.contentWindow?.document) {
                inspectDoc = leftIframeEl.contentWindow.document;
            }
        }

        // ค้นหาคอนเทนเนอร์หลักที่เปิดอยู่บนสุด (Modal ที่เปิดอยู่ทั้งบนหน้าหลักหรือใน iframe หรือ แท็บปัจจุบัน)
        let activeRoot = inspectDoc.body;
        const priorityModalIds = [
            'peaGasConfirmModal', 'peaGasStudioModal',
            'peaCriticalImpactAlertModal', 'peaKytModal', 'peaGridSafetyModal', 'peaDutyRosterModal',
            'peaScadaEngAuditModal', 'peaLinePatrolModal', 'peaShiftHandoverModal',
            'pmLiveRadarStatusModal', 'pmLineSummaryModal', 'pmPublicAnnounceModal',
            'pmAlertPopupModal', 'pmPlanFormModal', 'pmCalendarModal',
            'scadaLotoPromptModal', 'scadaSimPlanModal', 'scadaNodeConfigModal', 'equipPinModal',
            'scadaCadImportModal', 'inspectModal', 'peaLivePublicRadarModal'
        ];
        for (const mid of priorityModalIds) {
            const mEl = document.getElementById(mid) || (inspectDoc !== document ? inspectDoc.getElementById(mid) : null);
            if (mEl && isDomElementVisibleNow(mEl)) {
                activeRoot = mEl;
                inspectDoc = mEl.ownerDocument || inspectDoc;
                break;
            }
        }
        if (activeRoot === document.body && detected.activeMainTabId) {
            const tabEl = document.getElementById(detected.activeMainTabId);
            if (tabEl && isDomElementVisibleNow(tabEl)) activeRoot = tabEl;
        }

        const hasModalCoveringMap = Boolean(
            activeRoot &&
            activeRoot !== inspectDoc.body &&
            activeRoot !== document.body &&
            !String(activeRoot.id || '').startsWith('tab')
        );

        // 1. แบนเนอร์แจ้งเตือนบนหน้าจอ
        const visibleAlerts = [];
        ['#caOverdueBanner', '#scadaFormLiveAlertBox', '#pmZoneConflictAlertBox', '#pmMapZoneConflictBanner', '#scadaFaultResultBox', '#scadaTieAdvisorResultBox', '#swUpdateReadyBar'].forEach(sel => {
            const el = inspectDoc.querySelector(sel) || document.querySelector(sel);
            if (el && isDomElementVisibleNow(el)) {
                const txt = String(el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 220);
                if (txt) visibleAlerts.push(txt);
            }
        });

        // 2. ช่องฟอร์มและค่าที่กรอกค้างอยู่บนหน้าจอ
        const visibleFormFields = [];
        if (focus === 'all' || focus === 'form_fields' || focus === 'pm_calendar') {
            const controls = Array.from(activeRoot.querySelectorAll('input, select, textarea'));
            for (const ctrl of controls) {
                if (visibleFormFields.length >= 38) break;
                if (!ctrl || ctrl.type === 'hidden' || ctrl.type === 'file') continue;
                if (ctrl.closest('#peaLiveVoiceDock')) continue;
                if (!isDomElementVisibleNow(ctrl)) continue;

                let labelTxt = '';
                if (ctrl.id) {
                    const explicitLbl = activeRoot.querySelector(`label[for="${ctrl.id}"]`);
                    if (explicitLbl) labelTxt = String(explicitLbl.textContent || '').replace(/\s+/g, ' ').trim();
                }
                if (!labelTxt) {
                    const parentLbl = ctrl.closest('label') || ctrl.parentElement?.querySelector('label, .text-xs, .font-bold');
                    if (parentLbl && parentLbl !== ctrl) {
                        labelTxt = String(parentLbl.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 55);
                    }
                }
                if (!labelTxt) labelTxt = ctrl.getAttribute('aria-label') || ctrl.getAttribute('placeholder') || ctrl.id || ctrl.name || 'ช่องข้อมูล';

                let valStr = '';
                if (ctrl.type === 'checkbox' || ctrl.type === 'radio') {
                    if (!ctrl.checked && ctrl.type === 'radio') continue;
                    valStr = ctrl.checked ? 'ติ๊กเลือกอยู่ (เปิด)' : 'ไม่ได้ติ๊ก (ปิด)';
                } else if (ctrl.tagName === 'SELECT') {
                    const selOpt = ctrl.selectedOptions?.[0];
                    valStr = String(selOpt ? selOpt.textContent : ctrl.value || '').replace(/\s+/g, ' ').trim();
                } else {
                    valStr = String(ctrl.value || '').replace(/\s+/g, ' ').trim();
                }

                visibleFormFields.push({
                    fieldLabel: labelTxt.slice(0, 60),
                    value: valStr ? valStr.slice(0, 140) : '(ว่าง — ยังไม่ได้กรอก)'
                });
            }
        }

        // 3. ข้อมูลแผนที่ SCADA สด ป้ายชื่อรหัสอุปกรณ์ ป๊อปอัปหมุด และสายส่งในกรอบแผนที่ปัจจุบัน
        // อ่านผังแผนที่เฉพาะเมื่อเปิดดูแผนที่ SCADA อยู่บนสุดจริง (ไม่มี Modal ทับ) หรือเมื่อสั่งเจาะจง focusArea === 'scada_map'
        let scadaMapViewport = null;
        if (focus === 'scada_map' || (detected.screenId.startsWith('scada_') && !hasModalCoveringMap)) {
            const rawMapSnap = collectVisibleScadaMapViewportSnapshot(null, {
                maxPins: 25,
                skipWires: !optsNeedsCanvasWiresFlag
            });
            if (rawMapSnap && rawMapSnap.mapVisible) {
                scadaMapViewport = rawMapSnap;
            }
        }

        // 4. หัวข้อและการ์ดข้อมูลสำคัญที่แสดงอยู่ในหน้าจอปัจจุบัน
        const visibleHeadingsAndCards = [];
        if (scadaMapViewport) {
            if (scadaMapViewport.breakerStatsText) {
                visibleHeadingsAndCards.push(`สถานะผัง SCADA: ${scadaMapViewport.breakerStatsText}`);
            }
            if (scadaMapViewport.openedPopupText) {
                visibleHeadingsAndCards.push(`ป๊อปอัปที่เปิดบนแผนที่: ${scadaMapViewport.openedPopupText}`);
            }
            scadaMapViewport.visiblePins.slice(0, 12).forEach((p, idx) => {
                const posTag = idx === 0 ? '[ใกล้กึ่งกลางจอที่สุด] ' : '';
                visibleHeadingsAndCards.push(`หมุดบนแผนที่ #${idx + 1}: ${posTag}${p.labelText}`);
            });
            scadaMapViewport.visiblePmPlanLabels.slice(0, 5).forEach(pmTxt => {
                visibleHeadingsAndCards.push(`หมุดแผน PM บนแผนที่: ${pmTxt}`);
            });
        }

        if (focus === 'all' || focus === 'jobs_list' || focus === 'pm_calendar' || focus === 'scada_map') {
            const cardSelectors = [
                '#pmSelectedDayTasksContainer > div',
                '#jobCardsContainer > div',
                '#historyListFault > div',
                '#historyListOutage > div',
                '#result-box-fuse',
                '#scadaFaultResultBox > div',
                '#scadaTieAdvisorResultBox > div'
            ];
            const searchRoot = hasModalCoveringMap ? activeRoot : null;
            for (const sel of cardSelectors) {
                const scopeNode = searchRoot
                    ? (searchRoot.querySelectorAll(sel).length ? searchRoot : null)
                    : (inspectDoc.querySelectorAll(sel).length ? inspectDoc : document);
                if (!scopeNode) continue;
                const nodes = Array.from(scopeNode.querySelectorAll(sel));
                for (const node of nodes) {
                    if (visibleHeadingsAndCards.length >= 18) break;
                    if (!isDomElementVisibleNow(node)) continue;
                    const txt = String(node.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 180);
                    if (txt) visibleHeadingsAndCards.push(txt);
                }
                if (visibleHeadingsAndCards.length >= 18) break;
            }

            // เก็บตกป้ายหมุดบนแผนที่ย่อในหน้าปฏิทิน PM (#pmCalendarEmbeddedMap / #pmFormMiniMap) หากเปิดแท็บแผนที่อยู่
            if (!scadaMapViewport && activeRoot) {
                const extraMapTips = Array.from(activeRoot.querySelectorAll('.pm-plan-tooltip, .labeled-pin-tooltip, .leaflet-popup-content'));
                for (const tipEl of extraMapTips) {
                    if (visibleHeadingsAndCards.length >= 18) break;
                    if (!isDomElementVisibleNow(tipEl)) continue;
                    const cleanTip = tipEl.classList.contains('leaflet-popup-content')
                        ? extractCleanLeafletPopupText(tipEl)
                        : cleanScadaLabelWhitespace(tipEl.textContent || '');
                    if (cleanTip) visibleHeadingsAndCards.push(`ป้ายบนแผนที่: ${cleanTip.slice(0, 160)}`);
                }
            }
        }

        // 5. ข้อมูลปฏิทิน PM วันนี้และวันที่กำลังเปิดดูบนปฏิทิน (ถ้าเปิดอยู่)
        let pmCalendarLiveInfo = null;
        const calModal = document.getElementById('pmCalendarModal') || (inspectDoc !== document ? inspectDoc.getElementById('pmCalendarModal') : null);
        if ((calModal && isDomElementVisibleNow(calModal)) || focus === 'pm_calendar') {
            const calDoc = calModal?.ownerDocument || inspectDoc || document;
            pmCalendarLiveInfo = {
                displayedMonthTitle: readCleanTextSnippet(calDoc, '#pmCalendarMonthTitle', 55),
                selectedDayHeader: readCleanTextSnippet(calDoc, '#pmSelectedListHeader', 85),
                monthSummaryBar: readCleanTextSnippet(calDoc, '#pmMonthSummaryBar', 95)
            };
        }

        let scadaPayloadForTool = null;
        if (scadaMapViewport) {
            scadaPayloadForTool = optsNeedsCanvasWiresFlag
                ? scadaMapViewport
                : Object.assign({}, scadaMapViewport, { visibleWires: undefined });
        }

        return {
            detectedScreen: detected,
            screenShareStatus: {
                active: isScreenShareActive,
                mode: screenShareMode,
                framesSent: screenShareFramesSent,
                lastFrameAgeMs: screenShareLastFrameAtMs ? (Date.now() - screenShareLastFrameAtMs) : null
            },
            visibleAlerts,
            visibleFormFields,
            visibleCardsAndRows: visibleHeadingsAndCards,
            scadaMapViewport: scadaPayloadForTool,
            pmCalendarLiveInfo,
            branchLiveSummary: collectBranchLiveSummary()
        };
    }

    async function handleInspectVisibleScreenData(args = {}) {
        const normArgs = (typeof args === 'string') ? { focusArea: args } : (args || {});
        if (normArgs.captureFreshFrame && isScreenShareActive && typeof captureAndSendScreenShareFrameOnce === 'function') {
            try { await captureAndSendScreenShareFrameOnce(true); } catch (e) {}
        }
        const focusTarget = normArgs.focusArea || normArgs.targetSection || normArgs.section || 'all';
        const inspection = collectVisibleScreenDeepInspection(focusTarget);
        return Object.assign({ ok: true }, inspection);
    }

    // (5) ช่างภาคสนาม (page2.html): กรองและค้นหารายการใบงาน
    async function handleTechFilterAndListJobs(args = {}) {
        const acc = getVoiceAccessProfile();
        if (!acc.isTechPage) {
            return guardVoiceOperationalWrite('field_tech', 'ตัวกรองกระดานใบงานช่างภาคสนาม', { isCommitWrite: false });
        }

        closePeaVoiceSubToolModal();
        closePeaLivePublicRadarPreview();
        window.switchTechMainTab?.('jobs');
        await new Promise(r => setTimeout(r, 80));

        if (args.jobType && (args.jobType === 'outage' || args.jobType === 'fault')) {
            setDomFieldAndHighlight(window, 'filterJobType', args.jobType);
        }
        if (args.status && ['pending', 'traveling', 'done', 'all'].includes(String(args.status).toLowerCase())) {
            window.switchStatusTab?.(String(args.status).toLowerCase());
        }
        if (args.shift && ['all', '1', '2', '3'].includes(String(args.shift).toLowerCase())) {
            window.selectShiftFilter?.(String(args.shift).toLowerCase());
        }
        if (args.dateMode) {
            const dm = String(args.dateMode).trim().toLowerCase();
            if (dm === 'today') {
                window.setTechDateFilterToday?.();
            } else if (dm === 'all') {
                window.clearTechDateFilter?.();
            } else {
                const iso = normalizeVoiceDateIso(args.dateMode);
                if (iso && setDomFieldAndHighlight(window, 'filterJobDate', iso)) {
                    window.onTechDateInputChanged?.();
                }
            }
        }
        if (args.searchKeyword !== undefined) {
            setDomFieldAndHighlight(window, 'searchJobKeyword', args.searchKeyword);
        }

        window.renderJobCards?.(true);
        scrollElementSmoothlyInWin(window, '#jobCardsContainer', 'start');

        const activeType = document.getElementById('filterJobType')?.value === 'fault' ? 'fault' : 'outage';
        const activeStatusFilter = String(document.getElementById('filterJobStatus')?.value || args.status || 'all').trim().toLowerCase();
        const activeShiftFilter = String(document.getElementById('filterJobShift')?.value || args.shift || 'all').trim().toLowerCase();
        const activeIsoDate = String(document.getElementById('filterJobDate')?.value || '').trim();
        let activeThaiDateFilter = '';
        if (activeIsoDate && /^\d{4}-\d{2}-\d{2}$/.test(activeIsoDate)) {
            const [y, m, d] = activeIsoDate.split('-');
            const numY = parseInt(y, 10);
            activeThaiDateFilter = `${d}/${m}/${numY < 2400 ? numY + 543 : numY}`;
        }
        const closedReg = readClosedJobsRegistryMap();
        const scoped = getScopedBranchJobRecords(activeType);
        const kf = activeType === 'fault' ? 'timestamp' : 'dateTimeSaved';
        const kw = String(document.getElementById('searchJobKeyword')?.value || '').trim().toLowerCase();

        const matchedAll = scoped.filter(item => {
            const k = String(item[kf]);
            if (activeThaiDateFilter && getVoiceJobDateThai(item) !== activeThaiDateFilter) {
                return false;
            }
            if (activeShiftFilter === '1' || activeShiftFilter === '2' || activeShiftFilter === '3') {
                if (getVoiceEffectiveJobShift(item) !== activeShiftFilter) return false;
            }
            const rep = item.techReport || closedReg[k];
            const done = isJobRecordDone(item, k, closedReg);
            const traveling = isJobRecordTraveling(item, done);
            if (activeStatusFilter === 'pending' && (done || traveling)) return false;
            if (activeStatusFilter === 'traveling' && !traveling) return false;
            if (activeStatusFilter === 'done' && !done) return false;
            if (kw) {
                const hay = [
                    item.jobNo, item.issueType, item.workerName, item.area, item.address,
                    item.phone, item.circuit, item.station, item.cause, item.reporter,
                    rep?.realCause, rep?.actionTaken, rep?.inspector
                ].filter(Boolean).join(' ').toLowerCase();
                if (!hay.includes(kw)) return false;
            }
            return true;
        });

        const filteredPreview = matchedAll.slice(0, 10).map(item => {
            const k = String(item[kf]);
            const done = isJobRecordDone(item, k, closedReg);
            const traveling = isJobRecordTraveling(item, done);
            return activeType === 'fault'
                ? {
                    jobKey: k,
                    circuit: item.circuit || '-',
                    station: item.station || '-',
                    cause: item.cause || '-',
                    status: done ? 'เสร็จสิ้น' : (traveling ? 'กำลังเดินทาง' : 'รอแก้ไข')
                }
                : {
                    jobKey: k,
                    jobNo: item.jobNo || '-',
                    shift: getVoiceEffectiveJobShift(item),
                    issueType: item.issueType || '-',
                    area: item.area || '-',
                    status: done ? 'เสร็จสิ้น' : (traveling ? 'กำลังเดินทาง' : 'รอแก้ไข')
                };
        });

        return {
            ok: true,
            jobType: activeType,
            activeFilters: {
                status: activeStatusFilter,
                shift: activeShiftFilter,
                date: activeThaiDateFilter || 'ทุกวัน',
                keyword: kw
            },
            matchedCount: matchedAll.length,
            jobs: filteredPreview,
            note: 'อัปเดตตัวกรองกระดานใบงานช่างภาคสนามเรียบร้อยแล้วค่ะ'
        };
    }

    // (6) ช่างภาคสนาม (page2.html): กดรับงานเริ่มเดินทาง / ยกเลิกเดินทาง / โฟกัสแผนที่ / เปิดงานซ้ำ
    async function handleTechAcceptOrNavigateJob(args = {}) {
        const action = String(args.action || 'start_travel').trim().toLowerCase();
        const guard = guardVoiceOperationalWrite('field_tech', 'การกดรับงานและนำทางภาคสนาม', {
            isCommitWrite: action !== 'focus_map'
        });
        if (guard) return guard;

        closePeaVoiceSubToolModal();
        window.switchTechMainTab?.('jobs');
        await new Promise(r => setTimeout(r, 80));

        const jobType = String(args.jobType || document.getElementById('filterJobType')?.value || 'outage').toLowerCase() === 'fault' ? 'fault' : 'outage';
        const found = findBranchJobForVoice({
            jobType,
            jobKey: args.jobKey,
            jobNo: args.jobNo,
            shift: args.shift,
            circuit: args.circuit,
            keyword: args.keyword,
            onlyClosed: action === 'reopen_job',
            preferUnclosed: action !== 'reopen_job'
        });
        if (!found) {
            return {
                ok: false,
                notFound: true,
                instructionForAi: 'แจ้งช่างอย่างสุภาพว่าไม่พบใบงานที่ตรงกับเงื่อนไขบนกระดานงานภาคสนามค่ะ'
            };
        }

        if (action === 'focus_map') {
            window.focusJobOnRepairMap?.(found.key);
            scrollElementSmoothlyInWin(window, '#repairJobsMapSection, #repairJobsMap', 'center');
            return {
                ok: true,
                action: 'focus_map',
                jobKey: found.key,
                note: 'เลื่อนแผนที่ไปยังหมุดจุดเกิดเหตุของใบงานเรียบร้อยแล้วค่ะ'
            };
        }

        if (action === 'cancel_travel') {
            await window.handleCancelNavigation?.(found.key, found.jobType);
            return {
                ok: true,
                action: 'cancel_travel',
                jobKey: found.key,
                note: 'ยกเลิกสถานะกำลังเดินทางและย้ายใบงานกลับช่องรอแก้ไขเรียบร้อยแล้วค่ะ'
            };
        }

        if (action === 'reopen_job') {
            await withVoiceAutoConfirm(window, async () => {
                await window.reopenClosedJob?.(found.key, found.jobType);
            });
            return {
                ok: true,
                action: 'reopen_job',
                jobKey: found.key,
                note: 'เปิดใบงานซ้ำและย้ายกลับไปยังช่องรอแก้ไขเรียบร้อยแล้วค่ะ'
            };
        }

        // start_travel: บันทึกสถานะรับงานกำลังเดินทางและติดตาม GPS โดยไม่โดนบล็อกป๊อปอัปในเบราว์เซอร์
        const origOpen = window.open;
        let capturedMapUrl = '';
        window.open = (u) => { capturedMapUrl = String(u || ''); return null; };
        try {
            await window.handleStartNavigation?.(found.key, found.jobType, found.item.gps || '');
        } finally {
            window.open = origOpen;
        }
        window.switchStatusTab?.('traveling');
        return {
            ok: true,
            action: 'start_travel',
            jobKey: found.key,
            jobType: found.jobType,
            googleMapsUrl: capturedMapUrl || found.item.gps || '',
            jobSummary: found.jobType === 'fault'
                ? `วงจร ${found.item.circuit || '-'} สถานี${found.item.station || '-'}`
                : `งานที่ ${found.item.jobNo || '-'} กะ ${found.item.shift || '-'} (${found.item.area || '-'})`,
            note: 'กดรับใบงานเปลี่ยนสถานะเป็น "กำลังเดินทาง" และเปิดระบบซิงค์พิกัด GPS ช่างให้ศูนย์สั่งการติดตามเรียบร้อยแล้วค่ะ'
        };
    }

    // (7) ช่างภาคสนาม (page2.html): เปิดฟอร์มกรอกผลตรวจหน้างานและส่งปิดงาน
    async function handleTechFillAndCloseFieldJob(args = {}) {
        const commitAction = String(args.commitAction || 'fill_only').trim().toLowerCase();
        const isSubmit = commitAction === 'submit_close' || commitAction === 'submit_line';
        const guard = guardVoiceOperationalWrite('field_tech', 'การกรอกผลตรวจสอบและส่งปิดงานภาคสนาม', {
            isCommitWrite: isSubmit
        });
        if (guard) return guard;

        closePeaVoiceSubToolModal();
        setDockMinimized(true);
        window.switchTechMainTab?.('jobs');
        await new Promise(r => setTimeout(r, 80));

        const modalEl = document.getElementById('inspectModal');
        const hasTargetQuery = Boolean(args.jobKey || args.jobNo || args.circuit || args.keyword);
        let activeJobKey = '';
        let activeJobSummary = '';

        if (!isDomElementVisibleNow(modalEl) || hasTargetQuery) {
            const jobType = String(args.jobType || document.getElementById('filterJobType')?.value || 'outage').toLowerCase() === 'fault' ? 'fault' : 'outage';
            const found = findBranchJobForVoice({
                jobType,
                jobKey: args.jobKey,
                jobNo: args.jobNo,
                shift: args.shift,
                circuit: args.circuit,
                keyword: args.keyword,
                preferUnclosed: true
            });
            if (!found) {
                return {
                    ok: false,
                    notFound: true,
                    instructionForAi: 'แจ้งช่างอย่างสุภาพว่าไม่พบใบงานรอแก้ไขที่ตรงกับคำสั่งบนกระดานใบงานค่ะ'
                };
            }
            activeJobKey = found.key;
            activeJobSummary = found.jobType === 'fault'
                ? `วงจร ${found.item.circuit || '-'} สถานี${found.item.station || '-'}`
                : `งานที่ ${found.item.jobNo || '-'} กะ ${found.item.shift || '-'} (${found.item.area || '-'})`;
            window.openInspectModal?.(found.key, found.jobType);
            await new Promise(r => setTimeout(r, 120));
            const openedModal = document.getElementById('inspectModal');
            if (openedModal) {
                openedModal.dataset.voiceEditingJobKey = found.key;
                openedModal.dataset.voiceEditingJobType = found.jobType;
            }
        } else {
            activeJobSummary = readCleanTextSnippet(document, '#modalJobSummary', 100);
            activeJobKey = String(modalEl?.dataset?.voiceEditingJobKey || '').trim();
            if (!activeJobKey && activeJobSummary) {
                const outageSummaryMatch = activeJobSummary.match(/งานที่\s*(\d+)\s*\(กะ\s*([123])/);
                const faultSummaryMatch = activeJobSummary.match(/วงจร\s*([A-Za-z0-9_-]+)/);
                if (outageSummaryMatch) {
                    const inferred = findBranchJobForVoice({
                        jobType: 'outage',
                        jobNo: outageSummaryMatch[1],
                        shift: outageSummaryMatch[2],
                        preferUnclosed: true
                    });
                    if (inferred) activeJobKey = inferred.key;
                } else if (faultSummaryMatch) {
                    const inferredFault = findBranchJobForVoice({
                        jobType: 'fault',
                        circuit: faultSummaryMatch[1],
                        preferUnclosed: true
                    });
                    if (inferredFault) activeJobKey = inferredFault.key;
                }
            }
        }

        if (!isDomElementVisibleNow(document.getElementById('inspectModal'))) {
            return {
                ok: false,
                error: 'ไม่สามารถเปิดฟอร์มบันทึกผลตรวจสอบหน้างานได้',
                instructionForAi: 'แจ้งช่างว่ายังไม่สามารถเปิดฟอร์มปิดงานของรายการนี้ได้ กรุณาตรวจสอบรายการใบงานบนหน้าจอค่ะ'
            };
        }

        const filledFields = [];
        if (args.status && setDomFieldAndHighlight(window, 'techStatusInput', args.status)) {
            filledFields.push(`สถานะ=${args.status}`);
        }
        if (args.realCause && setDomFieldAndHighlight(window, 'techCauseInput', args.realCause)) {
            filledFields.push(`สาเหตุจริง=${args.realCause}`);
        }
        if (args.actionTaken && setDomFieldAndHighlight(window, 'techActionInput', args.actionTaken)) {
            filledFields.push(`การแก้ไข=${args.actionTaken}`);
        }
        if (args.finishTime && setDomFieldAndHighlight(window, 'techFinishTimeInput', args.finishTime)) {
            filledFields.push(`เวลาเสร็จ=${args.finishTime}`);
        }
        if (args.inspectorName && setDomFieldAndHighlight(window, 'techInspectorInput', args.inspectorName)) {
            filledFields.push(`ผู้ตรวจสอบ=${args.inspectorName}`);
        }
        if (args.fieldGps && setDomFieldAndHighlight(window, 'techGpsInput', args.fieldGps)) {
            filledFields.push(`พิกัดหน้างาน=${args.fieldGps}`);
        } else if (args.useCurrentGps && typeof window.captureCurrentTechGpsForModal === 'function') {
            window.captureCurrentTechGpsForModal();
            filledFields.push('ดึงพิกัด GPS ปัจจุบัน');
        }

        if (isSubmit) {
            const submittedStatus = String(document.getElementById('techStatusInput')?.value || '');
            await window.submitTechReport?.(false);
            await new Promise(r => setTimeout(r, 180));
            const inspectModalStillOpen = isDomElementVisibleNow(document.getElementById('inspectModal'));
            if (inspectModalStillOpen) {
                return {
                    ok: false,
                    submitted: false,
                    modalStillOpen: true,
                    jobKey: activeJobKey,
                    jobSummary: activeJobSummary,
                    filledFields,
                    instructionForAi: 'แจ้งช่างว่ากรอกข้อมูลในฟอร์มปิดงานให้แล้ว แต่ระบบยังไม่ได้ส่งปิดงานจริงเนื่องจากอาจกำลังอัปโหลดรูปภาพขึ้น Google Drive หรือรอตรวจสอบข้อมูลบนหน้าจอ กรุณารอสักครู่แล้วสั่งส่งปิดงานอีกครั้งค่ะ'
                };
            }
            const closedModalRef = document.getElementById('inspectModal');
            if (closedModalRef) {
                delete closedModalRef.dataset.voiceEditingJobKey;
                delete closedModalRef.dataset.voiceEditingJobType;
            }
            if (submittedStatus.includes('เสร็จสิ้น')) {
                const remainTraveling = parseInt(document.getElementById('countTravelingJobs')?.textContent || '0', 10);
                const remainPending = parseInt(document.getElementById('countPendingJobs')?.textContent || '0', 10);
                if (!remainTraveling) {
                    window.switchStatusTab?.(remainPending > 0 ? 'pending' : 'done');
                }
            }
            return {
                ok: true,
                submitted: true,
                commitAction,
                copiedForLine: true,
                jobKey: activeJobKey,
                jobSummary: activeJobSummary,
                filledFields,
                note: 'บันทึกผลตรวจสอบปิดงานหน้างาน คัดลอกข้อความรายงาน และซิงค์แจ้งศูนย์สั่งการเรียบร้อยแล้วค่ะ'
            };
        }

        return {
            ok: true,
            submitted: false,
            modalOpenForReview: true,
            jobKey: activeJobKey,
            jobSummary: activeJobSummary,
            filledFields,
            note: 'เปิดฟอร์มปิดงานและกรอกรายละเอียดให้บนหน้าจอแล้ว ช่างสามารถแนบรูปถ่ายเพิ่มเติมหรือสั่งว่า "ส่งปิดงานเลย" ได้ทันทีค่ะ'
        };
    }

    // (8) หน้าต่างอื่นๆ (ทั้งศูนย์สั่งการ & ช่างภาคสนาม): กรอกใบสับเปลี่ยนมิเตอร์ชำรุด & ระบบวัดโหลดหม้อแปลง
    async function handleFillSubWindowForm(args = {}) {
        const rawType = String(args.windowType || 'meter_form').trim().toLowerCase();
        const windowType = rawType.includes('tx') ? 'tx_load_form' : 'meter_form';
        const commitAction = String(args.commitAction || 'fill_only').trim().toLowerCase();

        if (commitAction === 'close_window') {
            if (getVoiceAccessProfile().isTechPage) {
                closePeaVoiceSubToolModal();
            } else {
                window.closeLeftWebBrowser?.();
            }
            return { ok: true, windowType, commitAction: 'close_window', note: 'ปิดหน้าต่างย่อยเรียบร้อยแล้วค่ะ' };
        }

        const preGuard = guardVoiceOperationalWrite(
            'sub_window',
            windowType === 'tx_load_form' ? 'แบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย' : 'ใบรายงานสับเปลี่ยนมิเตอร์ชำรุด',
            { isCommitWrite: false }
        );
        if (preGuard) return preGuard;

        setDockMinimized(true);
        const subWin = await openOrLocateSubWindowIframe(windowType, args);
        if (!subWin || !subWin.document) {
            return { ok: false, error: 'ไม่สามารถเปิดหน้าต่างแบบฟอร์มย่อยได้ในขณะนี้' };
        }

        const filledFields = [];

        if (windowType === 'meter_form') {
            if (commitAction === 'reset') {
                await withVoiceAutoConfirm(subWin, () => subWin.resetAll?.());
                return { ok: true, windowType, commitAction: 'reset', note: 'ล้างข้อมูลใบรายงานมิเตอร์ชำรุดเรียบร้อยแล้วค่ะ' };
            }

            if (args.shift) {
                const sh = String(args.shift).trim();
                ['1', '2', '3'].forEach(n => {
                    setDomFieldAndHighlight(subWin, `shift${n}`, sh === n);
                });
                filledFields.push(`กะ=${sh}`);
            }

            const meterTextFields = [
                ['docNo', 'docNoInput', 'เลขที่เอกสาร'],
                ['docDate', 'docDateInput', 'วันที่'],
                ['shiftDate', 'shiftDateInput', 'วันที่เข้าเวร'],
                ['oldPeaNo', 'oldPeaInput', 'PEA มิเตอร์ชำรุด'],
                ['addrLine1', 'addrLine1Input', 'ชื่อ/ที่อยู่บรรทัด 1'],
                ['addrLine2', 'addrLine2Input', 'ที่อยู่บรรทัด 2'],
                ['phone', 'phoneInput', 'เบอร์โทร'],
                ['causeOther', 'causeOtherInput', 'สาเหตุอื่นๆ'],
                ['newPeaNo', 'newPeaInput', 'PEA มิเตอร์ใหม่'],
                ['startUnit', 'startUnitInput', 'หน่วยเริ่มต้น'],
                ['staffSignerName', 'name-sig1', 'ชื่อพนักงานเวร'],
                ['customerSignerName', 'name-sig2', 'ชื่อผู้ใช้ไฟ']
            ];
            meterTextFields.forEach(([argKey, domId, label]) => {
                if (args[argKey] !== undefined && args[argKey] !== null && String(args[argKey]).trim() !== '') {
                    if (setDomFieldAndHighlight(subWin, domId, args[argKey])) {
                        filledFields.push(`${label}=${args[argKey]}`);
                    }
                }
            });

            const meterCheckFields = [
                ['causeLightning', 'causeLightning', 'ฟ้าลง'],
                ['causeWater', 'causeWater', 'น้ำเข้า'],
                ['causeAccident', 'causeAccident', 'อุบัติเหตุ'],
                ['causeTermIn', 'causeTermIn', 'จุดเข้าสายด้านเข้าชำรุด'],
                ['causeTermOut', 'causeTermOut', 'จุดเข้าสายด้านออกชำรุด'],
                ['compBoard', 'compBoard', 'ไม้กระดานชำรุด'],
                ['compBox', 'compBox', 'ตู้มิเตอร์ชำรุด'],
                ['compWire', 'compWire', 'สายเข้า/ออกชำรุด'],
                ['actDirect', 'actDirect', 'ต่อตรงชั่วคราว'],
                ['actReplace', 'actReplace', 'สับเปลี่ยนมิเตอร์สำรอง']
            ];
            meterCheckFields.forEach(([argKey, domId, label]) => {
                if (typeof args[argKey] === 'boolean') {
                    if (setDomFieldAndHighlight(subWin, domId, args[argKey])) {
                        filledFields.push(`${label}=${args[argKey] ? 'ติ๊กเลือก' : 'นำออก'}`);
                    }
                }
            });

            subWin.saveLocalDraftState?.();

            if (commitAction === 'save') {
                const commitGuard = guardVoiceOperationalWrite('sub_window', 'บันทึกใบรายงานสับเปลี่ยนมิเตอร์ชำรุด', {
                    isCommitWrite: true,
                    draftAlreadyFilled: true
                });
                if (commitGuard) return Object.assign({}, commitGuard, { filledFields });
                await subWin.syncMeterStateToCloud?.(false);
                return {
                    ok: true,
                    windowType,
                    saved: true,
                    filledFields,
                    note: 'กรอกและซิงค์บันทึกข้อมูลใบรายงานสับเปลี่ยนมิเตอร์ชำรุดเข้าระบบเรียบร้อยแล้วค่ะ (เว้นช่องลายเซ็นจริงไว้ให้ลงนามบนหน้าจอ)'
                };
            }

            if (commitAction === 'export_pdf') {
                await subWin.shareAsPDF?.();
                return {
                    ok: true,
                    windowType,
                    exportedPdf: true,
                    filledFields,
                    note: 'กรอกข้อมูลและสั่งสร้างไฟล์ PDF ใบรายงานสับเปลี่ยนมิเตอร์ชำรุดเรียบร้อยแล้วค่ะ'
                };
            }

            return {
                ok: true,
                windowType,
                saved: false,
                draftSaved: true,
                filledFields,
                note: 'เปิดและกรอกข้อมูลใบรายงานสับเปลี่ยนมิเตอร์ชำรุดไว้บนหน้าจอเรียบร้อยแล้วค่ะ'
            };
        }

        // กรณี tx_load_form (ระบบบันทึกโหลดหม้อแปลงจำหน่าย)
        if (commitAction === 'reset') {
            await withVoiceAutoConfirm(subWin, () => subWin.resetTxLoadForm?.(true));
            return { ok: true, windowType, commitAction: 'reset', note: 'ล้างฟอร์มวัดโหลดหม้อแปลงเรียบร้อยแล้วค่ะ' };
        }

        if (args.peaNo) {
            const cleanPea = typeof subWin.normalizePeaNo === 'function' ? subWin.normalizePeaNo(args.peaNo) : String(args.peaNo).trim();
            if (setDomFieldAndHighlight(subWin, 'peaNoInput', cleanPea)) {
                filledFields.push(`PEA หม้อแปลง=${cleanPea}`);
            }
        }
        if (args.txKva) {
            const normalizeTxKvaForSelect = (rawVal) => {
                const raw = String(rawVal ?? '').trim().replace(/,/g, '');
                if (!raw) return '';
                const explicit = raw.match(/^\s*(3P|1P3W|1P2W)\s*:\s*(\d{2,4})/i);
                if (explicit) return `${explicit[1].toUpperCase()}:${explicit[2]}`;
                const kvaUnit = raw.match(/(\d{2,4})\s*kva\b/i);
                const stdKva = raw.match(/\b(30|50|75|100|125|160|200|250|315|400|500|630|800|1000|1250|1600|2000)\b/);
                const allNums = raw.match(/\d{2,4}/g);
                const kva = kvaUnit?.[1] || stdKva?.[1] || (allNums ? allNums[allNums.length - 1] : '');
                if (!kva) return raw.toUpperCase();
                const is1P2W = /1\s*p\s*2\s*w|1\s*เฟส\s*2\s*สาย|2\s*สาย/i.test(raw);
                const is1P = is1P2W || /1\s*p(?:\s*3\s*w)?|1\s*เฟส|เฟสเดียว|single\s*phase/i.test(raw);
                if (is1P && (kva === '30' || kva === '50')) {
                    return is1P2W ? `1P2W:${kva}` : `1P3W:${kva}`;
                }
                return `3P:${kva}`;
            };
            const kvaCandidate = normalizeTxKvaForSelect(args.txKva);
            if (setDomFieldAndHighlight(subWin, 'txKvaSelect', kvaCandidate)) {
                subWin.onKvaSelectionChange?.();
                filledFields.push(`พิกัดหม้อแปลง=${kvaCandidate}`);
            }
        }
        if (args.measureDate) {
            const iso = normalizeVoiceDateIso(args.measureDate) || String(args.measureDate).trim();
            if (setDomFieldAndHighlight(subWin, 'measureDateInput', iso)) {
                filledFields.push(`วันที่วัด=${iso}`);
            }
        }
        [
            ['reqNo', 'reqNoInput', 'เลขที่คำร้อง'],
            ['officeName', 'officeNameInput', 'การไฟฟ้า'],
            ['locationNote', 'locationNoteInput', 'สถานที่ติดตั้ง'],
            ['remark', 'remarkInput', 'หมายเหตุ'],
            ['inspectorName', 'inspectorNameInput', 'ผู้ตรวจวัด']
        ].forEach(([argKey, domId, label]) => {
            if (args[argKey] !== undefined && args[argKey] !== null && String(args[argKey]).trim() !== '') {
                if (setDomFieldAndHighlight(subWin, domId, args[argKey])) {
                    filledFields.push(`${label}=${args[argKey]}`);
                }
            }
        });

        if ([args.c3A, args.c3B, args.c3C].some(v => v !== undefined && v !== null)) {
            subWin.toggleExtraCircuits?.(true);
        }

        [
            ['c1A', 'iC1A', 'กระแสวงจร 1 เฟส A'], ['c1B', 'iC1B', 'กระแสวงจร 1 เฟส B'], ['c1C', 'iC1C', 'กระแสวงจร 1 เฟส C'],
            ['c2A', 'iC2A', 'กระแสวงจร 2 เฟส A'], ['c2B', 'iC2B', 'กระแสวงจร 2 เฟส B'], ['c2C', 'iC2C', 'กระแสวงจร 2 เฟส C'],
            ['c3A', 'iC3A', 'กระแสวงจร 3 เฟส A'], ['c3B', 'iC3B', 'กระแสวงจร 3 เฟส B'], ['c3C', 'iC3C', 'กระแสวงจร 3 เฟส C'],
            ['v1A', 'vC1A', 'แรงดันต้นสายเฟส A'], ['v1B', 'vC1B', 'แรงดันต้นสายเฟส B'], ['v1C', 'vC1C', 'แรงดันต้นสายเฟส C'],
            ['vEndA', 'vEndA', 'แรงดันปลายสายเฟส A'], ['vEndB', 'vEndB', 'แรงดันปลายสายเฟส B'], ['vEndC', 'vEndC', 'แรงดันปลายสายเฟส C'],
            ['streetAmp', 'streetAmpInput', 'กระแสไฟสาธารณะ']
        ].forEach(([argKey, domId, label]) => {
            if (args[argKey] !== undefined && args[argKey] !== null && String(args[argKey]).trim() !== '') {
                if (setDomFieldAndHighlight(subWin, domId, args[argKey])) {
                    filledFields.push(`${label}=${args[argKey]}`);
                }
            }
        });

        if (args.streetPhase && setDomFieldAndHighlight(subWin, 'streetPhaseSelect', args.streetPhase)) {
            subWin.onStreetPhaseChange?.();
            filledFields.push(`เฟสไฟสาธารณะ=${args.streetPhase}`);
        }

        subWin.recalcAndRender?.();
        await new Promise(r => setTimeout(r, 90));

        const liveCalcSummary = [
            readCleanTextSnippet(subWin.document, '#limit80Badge', 80),
            readCleanTextSnippet(subWin.document, '#liveSummaryCards', 160)
        ].filter(Boolean).join(' | ');

        if (commitAction === 'save') {
            const commitGuard = guardVoiceOperationalWrite('sub_window', 'บันทึกผลวัดโหลดหม้อแปลงจำหน่าย', {
                isCommitWrite: true,
                requireExplicitBranchForAdmin: !getVoiceAccessProfile().isTechPage,
                targetBranch: args.targetBranch,
                draftAlreadyFilled: true
            });
            if (commitGuard) return Object.assign({}, commitGuard, { liveCalcSummary, filledFields });

            const curPeaNo = String(subWin.document.getElementById('peaNoInput')?.value || '').trim();
            if (!curPeaNo) {
                return {
                    ok: false,
                    validationFailed: true,
                    missingRequiredField: 'peaNo',
                    liveCalcSummary,
                    filledFields,
                    instructionForAi: 'แจ้งผู้ใช้งานว่ากรอกค่ากระแสและคำนวณเปอร์เซ็นต์โหลดหม้อแปลงให้บนจอแล้ว แต่ตามเงื่อนไขของระบบต้องระบุหมายเลข PEA หม้อแปลงก่อนจึงจะกดบันทึกเข้าระบบได้ค่ะ'
                };
            }

            await withVoiceAutoConfirm(subWin, async () => {
                await subWin.saveTxLoadRecord?.();
            });
            return {
                ok: true,
                windowType,
                saved: true,
                peaNo: curPeaNo,
                liveCalcSummary,
                filledFields,
                note: `คำนวณและบันทึกผลวัดโหลดหม้อแปลง PEA ${curPeaNo} เข้าระบบเรียบร้อยแล้วค่ะ`
            };
        }

        if (commitAction === 'export_pdf') {
            await subWin.exportReportPdf?.();
            return {
                ok: true,
                windowType,
                exportedPdf: true,
                liveCalcSummary,
                filledFields,
                note: 'คำนวณโหลดหม้อแปลงและส่งออกรายงาน PDF เรียบร้อยแล้วค่ะ'
            };
        }

        return {
            ok: true,
            windowType,
            saved: false,
            liveCalcSummary,
            filledFields,
            note: 'เปิดหน้าต่างวัดโหลดหม้อแปลง กรอกค่า และคำนวณเปอร์เซ็นต์โหลดเทียบเกณฑ์ 80% ขึ้นแสดงบนหน้าจอเรียบร้อยแล้วค่ะ'
        };
    }

    async function executeVoiceToolCall(name, args) {
        const isVisual = PRESENTATION_SYNC_TOOLS.has(name) || (name === 'queryPmCalendarPlans' && Boolean(args?.openCalendar));
        if (isVisual) {
            isProgrammaticVoiceNavInProgress = true;
            if (manualScreenSyncTimer) {
                clearTimeout(manualScreenSyncTimer);
                manualScreenSyncTimer = null;
            }
        }
        try {
            let rawRes;
            switch (name) {
                case 'getCurrentScreenState': {
                    const detectedNow = detectCurrentVisibleScreenState();
                    lastDetectedScreenId = detectedNow.screenId;
                    lastAutoSyncedScreenId = detectedNow.screenId;
                    updateVoiceDockScreenBadgeUI(detectedNow);
                    return {
                        ok: true,
                        activeScreenNow: detectedNow,
                        summary: collectBranchLiveSummary()
                    };
                }
                case 'getBranchLiveSummary': {
                    const summary = collectBranchLiveSummary();
                    const detectedNow = detectCurrentVisibleScreenState();
                    lastDetectedScreenId = detectedNow.screenId;
                    updateVoiceDockScreenBadgeUI(detectedNow);
                    return Object.assign({}, summary, { activeScreenNow: detectedNow });
                }
                case 'inspectVisibleScreenData':
                    rawRes = await handleInspectVisibleScreenData(args);
                    break;
                case 'queryPmCalendarPlans':
                    rawRes = await handleQueryPmCalendarPlans(args);
                    break;
                case 'navigateAppScreen':
                    rawRes = await handleNavigateAppScreen(args?.screen);
                    break;
                case 'demoCalculate22kVFuse':
                    rawRes = await handleDemoCalculate22kVFuse(args);
                    break;
                case 'demoScadaFaultSearch':
                    rawRes = await handleDemoScadaFaultSearch(args);
                    break;
                case 'demoScadaSwitchSimulation':
                    rawRes = await handleDemoScadaSwitchSimulation(args);
                    break;
                case 'demoPmOutageRadarStep':
                    rawRes = await handleDemoPmOutageRadarStep(args?.step);
                    break;
                case 'commandFillFaultReportTab1':
                    rawRes = await handleCommandFillFaultReportTab1(args);
                    break;
                case 'commandFillOutageReportTab2':
                    rawRes = await handleCommandFillOutageReportTab2(args);
                    break;
                case 'commandManageCenterJobs':
                    rawRes = await handleCommandManageCenterJobs(args);
                    break;
                case 'commandManagePmPlan':
                    rawRes = await handleCommandManagePmPlan(args);
                    break;
                case 'techFilterAndListJobs':
                    rawRes = await handleTechFilterAndListJobs(args);
                    break;
                case 'techAcceptOrNavigateJob':
                    rawRes = await handleTechAcceptOrNavigateJob(args);
                    break;
                case 'techFillAndCloseFieldJob':
                    rawRes = await handleTechFillAndCloseFieldJob(args);
                    break;
                case 'fillSubWindowForm':
                    rawRes = await handleFillSubWindowForm(args);
                    break;
                default:
                    return { ok: false, error: `ไม่รู้จักคำสั่ง ${name}`, activeScreenNow: detectCurrentVisibleScreenState() };
            }

            let detected = detectCurrentVisibleScreenState();
            if (rawRes && rawRes.ok !== false && !doesVoiceScreenMatchToolTarget(detected.screenId, name, args)) {
                await ensureTargetScreenVisibleAfterTool(name, args);
                detected = detectCurrentVisibleScreenState();
            }
            const verifiedMatch = doesVoiceScreenMatchToolTarget(detected.screenId, name, args);
            lastDetectedScreenId = detected.screenId;
            lastAutoSyncedScreenId = detected.screenId;
            updateVoiceDockScreenBadgeUI(detected);

            if (isScreenShareActive && (isVisual || name === 'commandManagePmPlan' || name === 'queryPmCalendarPlans')) {
                setTimeout(() => {
                    if (isScreenShareActive) {
                        captureAndSendScreenShareFrameOnce(true).catch(() => {});
                    }
                }, 140);
            }

            if (rawRes && typeof rawRes === 'object') {
                return Object.assign({}, rawRes, {
                    activeScreenNow: detected,
                    screenVerifiedMatch: verifiedMatch
                });
            }
            return { ok: true, result: rawRes, activeScreenNow: detected, screenVerifiedMatch: verifiedMatch };
        } catch (err) {
            return {
                ok: false,
                error: String(err?.message || err || 'เกิดข้อผิดพลาดขณะรันคำสั่งหน้าจอ'),
                activeScreenNow: detectCurrentVisibleScreenState()
            };
        } finally {
            if (isVisual) {
                isProgrammaticVoiceNavInProgress = false;
                lastProgrammaticNavAtMs = Date.now();
            }
        }
    }

    // ========================================================================
    // 5. ระบบประมวลผลเสียงพูดสองทาง (รองรับทั้ง 8kHz Bluetooth HFP & 48kHz Mic + Watchdog)
    // ========================================================================
    function pcmInt16ToBase64(int16Arr) {
        const bytes = new Uint8Array(int16Arr.buffer, int16Arr.byteOffset, int16Arr.byteLength);
        let bin = '';
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
        }
        return btoa(bin);
    }

    function base64ToInt16Array(b64) {
        const bin = atob(b64);
        const len = bin.length - (bin.length % 2);
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
        return new Int16Array(bytes.buffer);
    }

    function resampleFloat32To16kInt16(float32Buf, inputRate) {
        const srcLen = float32Buf.length;
        if (!srcLen) return new Int16Array(0);
        if (!inputRate || inputRate === 16000) {
            const out = new Int16Array(srcLen);
            for (let i = 0; i < srcLen; i++) {
                const s = Math.max(-1, Math.min(1, float32Buf[i]));
                out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7FFF);
            }
            micResamplerState.srcCursor = 0;
            micResamplerState.prevLastSample = float32Buf[srcLen - 1] || 0;
            micResamplerState.hasPrev = true;
            return out;
        }

        const ratio = inputRate / 16000;
        const outSamples = [];
        let cursor = micResamplerState.srcCursor;
        const sampleAt = (idx) => {
            if (idx < 0) return micResamplerState.hasPrev ? micResamplerState.prevLastSample : float32Buf[0];
            if (idx >= srcLen) return float32Buf[srcLen - 1];
            return float32Buf[idx];
        };

        while (cursor < srcLen) {
            if (ratio <= 1) {
                const i0 = Math.floor(cursor);
                const frac = cursor - i0;
                const s0 = sampleAt(i0);
                const s1 = sampleAt(i0 + 1);
                const interp = s0 + (s1 - s0) * frac;
                const clamped = Math.max(-1, Math.min(1, interp));
                outSamples.push(clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7FFF));
            } else {
                const halfWin = ratio * 0.5;
                const startPos = cursor - halfWin;
                const endPos = Math.min(srcLen, cursor + halfWin);
                const firstIdx = Math.floor(startPos);
                const lastIdx = Math.floor(endPos);
                let weightedSum = 0;
                let weightTotal = 0;
                for (let i = firstIdx; i <= lastIdx; i++) {
                    const segLeft = Math.max(startPos, i);
                    const segRight = Math.min(endPos, i + 1);
                    const w = segRight - segLeft;
                    if (w > 0) {
                        weightedSum += sampleAt(i) * w;
                        weightTotal += w;
                    }
                }
                const avg = weightTotal > 0 ? (weightedSum / weightTotal) : sampleAt(Math.floor(cursor));
                const clamped = Math.max(-1, Math.min(1, avg));
                outSamples.push(clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7FFF));
            }
            cursor += ratio;
        }

        micResamplerState.srcCursor = Math.max(0, cursor - srcLen);
        micResamplerState.prevLastSample = float32Buf[srcLen - 1] || 0;
        micResamplerState.hasPrev = true;
        return Int16Array.from(outSamples);
    }

    function ensureOutputAudioContext() {
        if (!outputAudioCtx || outputAudioCtx.state === 'closed') {
            const AC = window.AudioContext || window.webkitAudioContext;
            try {
                outputAudioCtx = new AC({ sampleRate: 24000 });
            } catch (e) {
                outputAudioCtx = new AC();
            }
            nextPlayTimeSec = 0;
        }
        if (outputAudioCtx.state === 'suspended' || outputAudioCtx.state === 'interrupted') {
            outputAudioCtx.resume().catch(() => {});
        }
        return outputAudioCtx;
    }

    function startFrozenAudioWatchdog() {
        if (frozenAudioCheckTimer) clearInterval(frozenAudioCheckTimer);
        frozenAudioCheckTimer = setInterval(() => {
            if (!isUserSessionActive) return;
            if (!isAiSpeakingNow || !outputAudioCtx) return;

            if (outputAudioCtx.state === 'suspended' || outputAudioCtx.state === 'interrupted') {
                outputAudioCtx.resume().catch(() => {});
            }

            const overduePlayback = activePlaybackSources.size > 0 &&
                                    nextPlayTimeSec > 0 &&
                                    outputAudioCtx.currentTime > (nextPlayTimeSec + 1.25) &&
                                    !isServerTurnGenerating;
            const emptyStuck = activePlaybackSources.size === 0 && !isServerTurnGenerating && serverTurnCompletedWhilePlaying;

            if (overduePlayback || emptyStuck) {
                stopAiAudioPlaybackImmediately();
                maybePerformPendingGoAwaySwap();
            }
        }, 1400);
    }

    function stopAiAudioPlaybackImmediately() {
        activePlaybackSources.forEach(src => {
            try { src.onended = null; src.stop(0); src.disconnect(); } catch (e) {}
        });
        activePlaybackSources.clear();
        if (outputAudioCtx) {
            nextPlayTimeSec = outputAudioCtx.currentTime;
        } else {
            nextPlayTimeSec = 0;
        }
        isAiSpeakingNow = false;
        serverTurnCompletedWhilePlaying = false;
        if (playbackIdleWatchdogTimer) {
            clearTimeout(playbackIdleWatchdogTimer);
            playbackIdleWatchdogTimer = null;
        }
        updateVoiceDockStatusUI();
    }

    function scheduleAiPcmChunk(base64Pcm, sampleRate = 24000) {
        if (!isUserSessionActive || Date.now() < bargeInHoldUntilMs) return;
        const ctx = ensureOutputAudioContext();
        const int16 = base64ToInt16Array(base64Pcm);
        if (!int16.length) return;

        const float32 = new Float32Array(int16.length);
        for (let i = 0; i < int16.length; i++) {
            float32[i] = int16[i] / 32768.0;
        }

        const audioBuf = ctx.createBuffer(1, float32.length, sampleRate);
        audioBuf.getChannelData(0).set(float32);

        const src = ctx.createBufferSource();
        src.buffer = audioBuf;
        src.connect(ctx.destination);

        const now = ctx.currentTime;
        if (nextPlayTimeSec < now + 0.015) {
            nextPlayTimeSec = now + 0.03;
        }
        src.start(nextPlayTimeSec);
        nextPlayTimeSec += audioBuf.duration;

        activePlaybackSources.add(src);
        if (!isAiSpeakingNow) {
            isAiSpeakingNow = true;
            updateVoiceDockStatusUI();
        }

        src.onended = () => {
            activePlaybackSources.delete(src);
            if (activePlaybackSources.size === 0) {
                if (playbackIdleWatchdogTimer) clearTimeout(playbackIdleWatchdogTimer);
                playbackIdleWatchdogTimer = setTimeout(() => {
                    if (activePlaybackSources.size === 0 && !isServerTurnGenerating) {
                        isAiSpeakingNow = false;
                        serverTurnCompletedWhilePlaying = false;
                        updateVoiceDockStatusUI();
                        maybePerformPendingGoAwaySwap();
                    }
                }, 140);
            }
        };
    }

    async function initMicrophonePipeline() {
        if (micStream && micStream.getAudioTracks().some(t => t.readyState === 'live') &&
            inputAudioCtx && inputAudioCtx.state !== 'closed' && micProcessorNode) {
            if (inputAudioCtx.state === 'suspended' || inputAudioCtx.state === 'interrupted') {
                await inputAudioCtx.resume().catch(() => {});
            }
            return;
        }

        if (micInitPromise) return micInitPromise;
        const initEpoch = sessionEpoch;

        micInitPromise = (async () => {
            if (!navigator.mediaDevices?.getUserMedia) {
                throw new Error('เบราว์เซอร์นี้ไม่รองรับการเปิดไมโครโฟนผ่านเว็บ (ต้องเปิดผ่าน HTTPS หรือ localhost)');
            }
            const acquiredStream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true,
                    channelCount: 1
                }
            });

            if (!isUserSessionActive || initEpoch !== sessionEpoch) {
                acquiredStream.getTracks().forEach(t => { try { t.stop(); } catch (e) {} });
                return;
            }

            teardownMicrophonePipeline();
            micStream = acquiredStream;

            micStream.getAudioTracks().forEach(track => {
                track.onended = () => {
                    if (isUserSessionActive && Date.now() - lastTrackRecoveryAtMs > 2500) {
                        lastTrackRecoveryAtMs = Date.now();
                        teardownMicrophonePipeline();
                        initMicrophonePipeline().catch(() => {});
                    }
                };
            });

            const AC = window.AudioContext || window.webkitAudioContext;
            try {
                inputAudioCtx = new AC({ sampleRate: 16000 });
            } catch (e) {
                inputAudioCtx = new AC();
            }
            micResamplerState.srcCursor = 0;
            micResamplerState.prevLastSample = 0;
            micResamplerState.hasPrev = false;
            if (inputAudioCtx.state === 'suspended') {
                await inputAudioCtx.resume().catch(() => {});
            }

            micSourceNode = inputAudioCtx.createMediaStreamSource(micStream);
            micProcessorNode = inputAudioCtx.createScriptProcessor(2048, 1, 1);

            micProcessorNode.onaudioprocess = (ev) => {
                if (!isUserSessionActive || isMicMuted || !inputAudioCtx) {
                    currentMicLevel = 0;
                    return;
                }
                const inputData = ev.inputBuffer.getChannelData(0);
                let sumSq = 0;
                for (let i = 0; i < inputData.length; i++) {
                    sumSq += inputData[i] * inputData[i];
                }
                const rms = Math.sqrt(sumSq / inputData.length);
                currentMicLevel = Math.min(1, rms * 7.5);

                const chunkDurationMs = (inputData.length / inputAudioCtx.sampleRate) * 1000;
                const echoThreshold = isAiSpeakingNow ? SPEAKER_ECHO_GATE_RMS : 0.014;

                if (rms >= echoThreshold) {
                    lastUserSpeechAtMs = Date.now();
                    if (isAiSpeakingNow) {
                        bargeInSpeechMs += chunkDurationMs;
                        if (bargeInSpeechMs >= BARGE_IN_MIN_MS) {
                            bargeInSpeechMs = 0;
                            turnInterruptionSeq++;
                            // กั้นเสียงเก่าเฉพาะตอนที่เซิร์ฟเวอร์ยังสตรีม Turn เดิมไม่จบเท่านั้น (ถ้าเซิร์ฟเวอร์จบ Turn ไปแล้ว ห้ามตั้งเวลาบล็อกไม่งั้นจะกลืนต้นประโยคคำตอบถัดไป)
                            const shouldHoldForServerInterrupt = isServerTurnGenerating && !serverTurnCompletedWhilePlaying;
                            bargeInHoldUntilMs = shouldHoldForServerInterrupt ? (Date.now() + BARGE_IN_HOLD_MS) : 0;
                            stopAiAudioPlaybackImmediately();
                            stopVoiceAutoScroll();
                        }
                    }
                } else {
                    bargeInSpeechMs = Math.max(0, bargeInSpeechMs - chunkDurationMs * 0.5);
                }

                const pcm16 = resampleFloat32To16kInt16(inputData, inputAudioCtx.sampleRate);
                const b64 = pcmInt16ToBase64(pcm16);

                if (liveWs && liveWs.readyState === WebSocket.OPEN && isLiveConnected) {
                    const realtimeBody = isLegacy20LiveModel(activeConnectedModel)
                        ? { mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data: b64 }] }
                        : { audio: { mimeType: 'audio/pcm;rate=16000', data: b64 } };
                    try { liveWs.send(JSON.stringify({ realtimeInput: realtimeBody })); } catch (e) {}
                } else if (isReconnecting) {
                    // เก็บเฉพาะช่วงสลับท่อ/ต่อสายใหม่กลางคัน (ไม่เก็บเสียงบรรยากาศตอนเริ่มเชื่อมต่อครั้งแรก เพื่อไม่ให้ไปตัดบททักทายเปิดงาน)
                    handoverAudioRingBuffer.push({ b64, ts: Date.now() });
                    if (handoverAudioRingBuffer.length > 18) handoverAudioRingBuffer.shift();
                }
            };

            const muteGain = inputAudioCtx.createGain();
            muteGain.gain.value = 0;
            micSourceNode.connect(micProcessorNode);
            micProcessorNode.connect(muteGain);
            muteGain.connect(inputAudioCtx.destination);
        })();

        try {
            await micInitPromise;
        } finally {
            micInitPromise = null;
        }
    }

    function teardownMicrophonePipeline() {
        currentMicLevel = 0;
        bargeInSpeechMs = 0;
        micResamplerState.srcCursor = 0;
        micResamplerState.prevLastSample = 0;
        micResamplerState.hasPrev = false;
        try { if (micProcessorNode) micProcessorNode.onaudioprocess = null; } catch (e) {}
        try { micProcessorNode?.disconnect(); } catch (e) {}
        try { micSourceNode?.disconnect(); } catch (e) {}
        micProcessorNode = null;
        micSourceNode = null;
        if (micStream) {
            micStream.getTracks().forEach(t => {
                try { t.onended = null; t.stop(); } catch (e) {}
            });
            micStream = null;
        }
        if (inputAudioCtx && inputAudioCtx.state !== 'closed') {
            try { inputAudioCtx.close(); } catch (e) {}
        }
        inputAudioCtx = null;
    }

    // ========================================================================
    // 5.5 เอนจินโหมดแชร์จอสดให้ AI (Live Screen Share: Desktop DisplayMedia + App Live Canvas Fallback)
    // ========================================================================
    let isCapturingScreenFrame = false;
    let screenShareScratchCanvas = null;

    function buildScreenShareReadyCuePrompt() {
        const det = detectCurrentVisibleScreenState();
        const modeTxt = screenShareMode === 'display_media'
            ? 'โหมดแชร์ภาพหน้าจอสดเต็มรูปแบบ'
            : 'โหมดแชร์ภาพหน้าจอแอปสดอัตโนมัติ';
        const focusHint = det.screenId.startsWith('scada_') ? 'scada_map' : 'all';
        return `ตอนนี้ผู้ใช้เปิด "${modeTxt}" ให้เห็นภาพหน้าจอปัจจุบัน (${det.screenLabelTh}) แบบเรียลไทม์แล้วค่ะ ให้เรียก inspectVisibleScreenData({ focusArea: "${focusHint}" }) 1 ครั้งเพื่อตรวจป้ายชื่อรหัสอุปกรณ์และรายละเอียดเชิงลึกบนจอ แล้วทักทายสั้นๆ บอกว่ามองเห็นหน้าจอ "${det.shortBadgeTh}" ชัดเจนแล้ว (หากอยู่หน้าแผนที่สกาด้าให้เอ่ยชื่อรหัสอุปกรณ์กลางจอที่เห็น 1 จุดเพื่อยืนยันว่ามองเห็นป้ายชื่ออุปกรณ์ชัดเจน) พร้อมตอบคำถาม อ่านค่าบนจอ รายงานยอดงาน PM หรือสั่งกรอก/แก้ไขข้อมูลตามที่เห็นบนหน้าจอได้ทันทีค่ะ (ห้ามพูดชื่อไฟล์โค้ดเด็ดขาด)`;
    }

    function updateScreenSharePreviewUI() {
        const wrap = document.getElementById('peaVoiceScreenSharePreviewWrap');
        const thumb = document.getElementById('peaVoiceScreenShareThumb');
        const meta = document.getElementById('peaVoiceScreenShareMetaText');
        const mainShareBtn = document.getElementById('peaVoiceScreenShareBtn');
        const appCanvasBtn = document.getElementById('peaVoiceAppCanvasShareBtn');
        const miniShareBtn = document.getElementById('peaVoiceMiniScreenShareBtn');

        if (wrap) {
            wrap.classList.toggle('hidden', !isScreenShareActive);
        }
        if (thumb && isScreenShareActive && screenShareLastDataUrl) {
            if (thumb.src !== screenShareLastDataUrl) {
                thumb.src = screenShareLastDataUrl;
            }
        }
        if (meta && isScreenShareActive) {
            const modeLabel = screenShareMode === 'display_media' ? '🖥️ จอจริงสด' : '📱 จอแอปสด';
            const wsState = (isUserSessionActive && isLiveConnected)
                ? `ส่งให้ AI แล้ว ${screenShareFramesSent} เฟรม`
                : 'เตรียมภาพสดพร้อมส่งทันทีที่ต่อเสียงติด';
            meta.textContent = `${modeLabel} • ${wsState}`;
        }
        if (mainShareBtn) {
            mainShareBtn.setAttribute('aria-pressed', isScreenShareActive ? 'true' : 'false');
            if (isScreenShareActive) {
                mainShareBtn.textContent = '🛑 หยุดแชร์จอสดให้ AI';
                mainShareBtn.className = 'flex-1 py-2 px-3 rounded-xl font-extrabold text-[11px] bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110 text-white shadow border border-rose-300/60 flex items-center justify-center gap-1.5 transition';
            } else {
                mainShareBtn.textContent = '🖥️ แชร์จอสดให้ AI (โต้ตอบจากจอ)';
                mainShareBtn.className = 'flex-1 py-2 px-3 rounded-xl font-extrabold text-[11px] bg-gradient-to-r from-amber-400 via-orange-400 to-pink-500 hover:brightness-105 text-slate-950 shadow border border-amber-200/70 flex items-center justify-center gap-1.5 transition';
            }
        }
        if (appCanvasBtn) {
            if (isScreenShareActive && screenShareMode === 'app_dom_canvas') {
                appCanvasBtn.textContent = '📱 จอแอปสด (เปิดอยู่)';
                appCanvasBtn.className = 'shrink-0 py-2 px-2.5 rounded-xl font-extrabold text-[10px] bg-emerald-500/30 text-emerald-100 border border-emerald-300/60 transition';
            } else {
                appCanvasBtn.textContent = '📱 โหมดจอแอป';
                appCanvasBtn.className = 'shrink-0 py-2 px-2.5 rounded-xl font-bold text-[10px] bg-white/10 hover:bg-white/20 text-cyan-100 border border-cyan-300/35 transition';
            }
        }
        if (miniShareBtn) {
            miniShareBtn.setAttribute('aria-pressed', isScreenShareActive ? 'true' : 'false');
            miniShareBtn.className = isScreenShareActive
                ? 'w-7 h-7 rounded-full bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center justify-center shadow ring-2 ring-white animate-pulse'
                : 'w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 text-white text-xs font-extrabold flex items-center justify-center';
            miniShareBtn.title = isScreenShareActive ? 'กำลังแชร์จอสดให้ AI (คลิกเพื่อหยุด)' : 'แชร์จอสดให้ AI มองเห็นหน้าจอ';
        }
    }

    function tryDrawVisibleUntaintedCanvasPreview(targetCtx, dstX, dstY, dstW, dstH) {
        try {
            const candidates = Array.from(document.querySelectorAll('canvas')).filter(c => {
                if (!c || c === screenShareCaptureCanvas || c === screenShareScratchCanvas) return false;
                if (c.closest('#peaLiveVoiceDock')) return false;
                if (!isDomElementVisibleNow(c)) return false;
                return c.width >= 80 && c.height >= 60;
            });
            if (!candidates.length) return false;
            const srcCanvas = candidates[0];
            if (!screenShareScratchCanvas) {
                screenShareScratchCanvas = document.createElement('canvas');
                screenShareScratchCanvas.width = 64;
                screenShareScratchCanvas.height = 48;
            }
            const sctx = screenShareScratchCanvas.getContext('2d');
            if (!sctx) return false;
            sctx.clearRect(0, 0, 64, 48);
            sctx.drawImage(srcCanvas, 0, 0, 64, 48);
            // ทดสอบว่าไม่ติด Tainted Cross-Origin ก่อนวาดลงแคนวาสหลัก
            screenShareScratchCanvas.toDataURL('image/jpeg', 0.5);
            targetCtx.save();
            targetCtx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
            targetCtx.lineWidth = 2;
            targetCtx.strokeRect(dstX, dstY, dstW, dstH);
            targetCtx.drawImage(srcCanvas, dstX, dstY, dstW, dstH);
            targetCtx.restore();
            return true;
        } catch (e) {
            return false;
        }
    }

    function clipCanvasText(ctx, text, maxWidth) {
        const clean = String(text || '').replace(/\s+/g, ' ').trim();
        if (!clean) return '';
        if (ctx.measureText(clean).width <= maxWidth) return clean;
        let out = clean;
        while (out.length > 4 && ctx.measureText(out + '…').width > maxWidth) {
            out = out.slice(0, -2);
        }
        return out + '…';
    }

    function renderScadaMapViewportPanelOnCanvas(ctx, mapSnap, boxX, boxY, boxW, boxH) {
        ctx.save();
        ctx.fillStyle = '#071120';
        ctx.fillRect(boxX, boxY, boxW, boxH);
        ctx.strokeStyle = 'rgba(45, 212, 191, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(boxX, boxY, boxW, boxH);

        // แถบหัวกรอบแผนที่ SCADA
        const hdrH = 30;
        ctx.fillStyle = '#0f293a';
        ctx.fillRect(boxX + 1, boxY + 1, boxW - 2, hdrH);
        ctx.font = 'bold 13px sans-serif';
        ctx.fillStyle = '#5eead4';
        const zoomTxt = mapSnap.zoom != null ? `ซูม ${mapSnap.zoom}` : 'ผังสด';
        const hdrTitle = `🗺️ แผนที่ SCADA สด (${zoomTxt} • หมุดในจอ ${mapSnap.totalPinsInViewport || 0} จุด)`;
        ctx.fillText(clipCanvasText(ctx, hdrTitle, boxW - 20), boxX + 10, boxY + 20);

        const plotX = boxX + 8;
        const plotY = boxY + hdrH + 6;
        const plotW = boxW - 16;
        const plotH = boxH - hdrH - 14;

        ctx.beginPath();
        ctx.rect(plotX, plotY, plotW, plotH);
        ctx.clip();

        // ตารางกริดพิกัดพื้นหลังให้อ่านตำแหน่งซ้าย-ขวา-กลางจอได้แม่นยำ
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
        ctx.lineWidth = 1;
        for (let g = 1; g <= 3; g++) {
            const gx = plotX + (plotW * g) / 4;
            const gy = plotY + (plotH * g) / 4;
            ctx.beginPath(); ctx.moveTo(gx, plotY); ctx.lineTo(gx, plotY + plotH); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(plotX, gy); ctx.lineTo(plotX + plotW, gy); ctx.stroke();
        }

        // เป้ากึ่งกลางแผนที่ (Center Crosshair)
        const midX = plotX + plotW / 2;
        const midY = plotY + plotH / 2;
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(midX, midY, 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // วาดเส้นสายส่งไฟฟ้าในกรอบแผนที่ปัจจุบัน
        const wires = Array.isArray(mapSnap.visibleWires) ? mapSnap.visibleWires : [];
        for (const wSeg of wires) {
            if (!Array.isArray(wSeg.pts) || wSeg.pts.length < 2) continue;
            ctx.beginPath();
            wSeg.pts.forEach(([nx, ny], idx) => {
                const px = plotX + nx * plotW;
                const py = plotY + ny * plotH;
                if (idx === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
            });
            ctx.strokeStyle = wSeg.energized ? (wSeg.color || '#10b981') : 'rgba(203, 213, 225, 0.65)';
            ctx.lineWidth = wSeg.energized ? 3 : 2;
            if (!wSeg.energized || wSeg.ug) ctx.setLineDash([5, 4]);
            else ctx.setLineDash([]);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        // วาดสัญลักษณ์อุปกรณ์และป้ายชื่อรหัสอุปกรณ์ (ป้องกันป้ายซ้อนทับกัน)
        const pins = Array.isArray(mapSnap.visiblePins) ? mapSnap.visiblePins : [];
        for (let i = pins.length - 1; i >= 0; i--) {
            const p = pins[i];
            const px = plotX + p.nx * plotW;
            const py = plotY + p.ny * plotH;
            if (p.isTieTwoSources) {
                ctx.fillStyle = 'rgba(244, 114, 182, 0.32)';
                ctx.beginPath();
                ctx.arc(px, py, 12, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.fillStyle = p.energized ? (p.primaryColor || '#10b981') : '#ffffff';
            ctx.strokeStyle = p.isTieTwoSources ? '#38bdf8' : (p.energized ? '#ffffff' : (p.primaryColor || '#64748b'));
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(px, py, i === 0 ? 7.5 : 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
        }

        const occupiedLabelBands = [];
        const maxCallouts = Math.min(9, pins.length);
        ctx.font = 'bold 12px sans-serif';
        for (let i = 0; i < maxCallouts; i++) {
            const p = pins[i];
            const px = plotX + p.nx * plotW;
            const py = plotY + p.ny * plotH;
            const badgeTxt = clipCanvasText(ctx, p.labelText, plotW - 24);
            const txtW = Math.min(plotW - 14, Math.ceil(ctx.measureText(badgeTxt).width) + 14);
            const pillH = 21;
            let pillX = Math.round(px - txtW / 2);
            pillX = Math.max(plotX + 4, Math.min(plotX + plotW - txtW - 4, pillX));
            let pillY = Math.round(py - 28);
            if (pillY < plotY + 4) pillY = Math.round(py + 10);

            // ขยับหลบกรณีป้ายชื่อใกล้กันเพื่อให้อ่านรหัสอุปกรณ์ชัดเจนทุกตัว
            for (let tries = 0; tries < 5; tries++) {
                const hit = occupiedLabelBands.find(b =>
                    !(pillX + txtW < b.x || pillX > b.x + b.w || pillY + pillH < b.y || pillY > b.y + b.h)
                );
                if (!hit) break;
                pillY = hit.y + hit.h + 3;
                if (pillY + pillH > plotY + plotH - 4) {
                    pillY = Math.max(plotY + 4, hit.y - pillH - 3);
                    break;
                }
            }
            occupiedLabelBands.push({ x: pillX, y: pillY, w: txtW, h: pillH });

            ctx.fillStyle = i === 0 ? 'rgba(6, 78, 59, 0.96)' : 'rgba(15, 23, 42, 0.93)';
            ctx.fillRect(pillX, pillY, txtW, pillH);
            ctx.strokeStyle = p.isTieTwoSources ? '#2dd4bf' : (i === 0 ? '#fde047' : 'rgba(148, 163, 184, 0.65)');
            ctx.lineWidth = i === 0 ? 1.8 : 1.2;
            ctx.strokeRect(pillX, pillY, txtW, pillH);

            ctx.fillStyle = '#ffffff';
            ctx.fillText(badgeTxt, pillX + 7, pillY + 15);
        }

        if (pins.length === 0) {
            ctx.font = 'bold 13px sans-serif';
            ctx.fillStyle = '#94a3b8';
            ctx.fillText('(ไม่พบหมุดอุปกรณ์ SCADA ในพิกัดกรอบแผนที่ที่ซูมอยู่ขณะนี้)', plotX + 14, midY);
        }

        ctx.restore();
    }

    function renderAppDomFallbackFrameToCanvas(ctx, w, h) {
        optsNeedsCanvasWiresFlag = true;
        let snap;
        try {
            snap = collectVisibleScreenDeepInspection('all');
        } finally {
            optsNeedsCanvasWiresFlag = false;
        }
        const det = snap.detectedScreen || detectCurrentVisibleScreenState();
        const sum = snap.branchLiveSummary || {};
        const scadaMap = (det.screenId && det.screenId.startsWith('scada_') && snap.scadaMapViewport && snap.scadaMapViewport.mapVisible)
            ? snap.scadaMapViewport
            : null;
        const nowStr = new Date().toLocaleTimeString('th-TH', { hour12: false });

        // พื้นหลังโทนศูนย์สั่งการคมชัดสูง อ่านตัวอักษรไทยชัดเจนสำหรับโมเดลภาพ
        const grad = ctx.createLinearGradient(0, 0, w, h);
        grad.addColorStop(0, '#0f172a');
        grad.addColorStop(1, '#1e1b4b');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // แถบหัวด้านบน
        ctx.fillStyle = '#311042';
        ctx.fillRect(0, 0, w, 64);
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(0, 62, w, 2);

        ctx.font = 'bold 20px sans-serif';
        ctx.fillStyle = '#fde047';
        ctx.fillText(clipCanvasText(ctx, `LIVE SCREEN • ${getVoiceScopeDisplayLabel()} (${det.pageKind || ''})`, w - 210), 18, 28);

        ctx.font = 'bold 15px sans-serif';
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(clipCanvasText(ctx, `หน้าจอที่เปิดอยู่: ${det.shortBadgeTh} — ${det.screenLabelTh}`, w - 210), 18, 52);

        ctx.font = 'bold 14px monospace';
        ctx.fillStyle = '#67e8f9';
        ctx.fillText(`${nowStr} | #${screenShareFramesSent + 1}`, w - 185, 36);

        // คอลัมน์ซ้าย: หากเปิดหน้าแผนที่ SCADA วาดผังสายส่งและป้ายชื่อรหัสอุปกรณ์สดในกรอบแผนที่จริง มิฉะนั้นแสดงช่องข้อมูลฟอร์ม
        const leftX = 16;
        const leftY = 78;
        const leftW = Math.floor(w * 0.50) - 20;
        const boxH = h - 134;

        if (scadaMap) {
            renderScadaMapViewportPanelOnCanvas(ctx, scadaMap, leftX, leftY, leftW, boxH);
        } else {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
            ctx.fillRect(leftX, leftY, leftW, boxH);
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(leftX, leftY, leftW, boxH);

            ctx.font = 'bold 15px sans-serif';
            ctx.fillStyle = '#38bdf8';
            ctx.fillText('ช่องข้อมูล/ตัวกรองบนหน้าจอขณะนี้:', leftX + 12, leftY + 24);

            let curY = leftY + 48;
            const fields = Array.isArray(snap.visibleFormFields) ? snap.visibleFormFields : [];
            if (!fields.length) {
                ctx.font = '14px sans-serif';
                ctx.fillStyle = '#94a3b8';
                ctx.fillText('(หน้าจอนี้ไม่มีช่องกรอกฟอร์มที่เปิดอยู่)', leftX + 12, curY);
                curY += 26;
                tryDrawVisibleUntaintedCanvasPreview(ctx, leftX + 12, curY, leftW - 24, Math.max(120, boxH - 95));
            } else {
                for (let i = 0; i < fields.length && curY < (leftY + boxH - 16); i++) {
                    const f = fields[i];
                    const isEmpty = String(f.value || '').includes('ยังไม่ได้กรอก');
                    ctx.font = 'bold 13px sans-serif';
                    ctx.fillStyle = '#cbd5e1';
                    const lbl = clipCanvasText(ctx, `• ${f.fieldLabel}:`, Math.floor(leftW * 0.46));
                    ctx.fillText(lbl, leftX + 12, curY);

                    ctx.font = isEmpty ? '13px sans-serif' : 'bold 13px sans-serif';
                    ctx.fillStyle = isEmpty ? '#64748b' : '#4ade80';
                    const val = clipCanvasText(ctx, f.value, Math.floor(leftW * 0.50));
                    ctx.fillText(val, leftX + Math.floor(leftW * 0.48), curY);
                    curY += 24;
                }
            }
        }

        // คอลัมน์ขวา: รายชื่อรหัสอุปกรณ์ SCADA ในแผนที่ / แจ้งเตือนสำคัญ / การ์ดรายการบนหน้าจอ
        const rightX = leftX + leftW + 14;
        const rightW = w - rightX - 16;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        ctx.fillRect(rightX, leftY, rightW, boxH);
        ctx.strokeStyle = 'rgba(244, 114, 182, 0.4)';
        ctx.strokeRect(rightX, leftY, rightW, boxH);

        let rY = leftY + 24;
        ctx.font = 'bold 15px sans-serif';
        ctx.fillStyle = '#f472b6';
        ctx.fillText(scadaMap ? '⚡ รหัสอุปกรณ์ & สถานะบนแผนที่ขณะนี้:' : 'ข้อมูลสด / แจ้งเตือน / รายการที่แสดงบนจอ:', rightX + 12, rY);
        rY += 24;

        if (Array.isArray(snap.visibleAlerts) && snap.visibleAlerts.length > 0) {
            for (const al of snap.visibleAlerts.slice(0, 3)) {
                if (rY > leftY + boxH - 22) break;
                ctx.fillStyle = 'rgba(225, 29, 72, 0.28)';
                ctx.fillRect(rightX + 10, rY - 15, rightW - 20, 22);
                ctx.font = 'bold 13px sans-serif';
                ctx.fillStyle = '#fda4af';
                ctx.fillText(clipCanvasText(ctx, `⚠️ ${al}`, rightW - 28), rightX + 14, rY);
                rY += 26;
            }
        }

        if (scadaMap) {
            if (scadaMap.breakerStatsText && rY < leftY + boxH - 22) {
                ctx.font = 'bold 13px sans-serif';
                ctx.fillStyle = '#67e8f9';
                ctx.fillText(clipCanvasText(ctx, `${scadaMap.breakerStatsText}${scadaMap.feederFilterText ? ' • ' + scadaMap.feederFilterText : ''}`, rightW - 24), rightX + 12, rY);
                rY += 22;
            }
            if (scadaMap.openedPopupText && rY < leftY + boxH - 24) {
                ctx.fillStyle = 'rgba(234, 179, 8, 0.22)';
                ctx.fillRect(rightX + 10, rY - 15, rightW - 20, 22);
                ctx.font = 'bold 13px sans-serif';
                ctx.fillStyle = '#fde047';
                ctx.fillText(clipCanvasText(ctx, `📌 ป๊อปอัป: ${scadaMap.openedPopupText}`, rightW - 28), rightX + 14, rY);
                rY += 24;
            }
            const pins = Array.isArray(scadaMap.visiblePins) ? scadaMap.visiblePins : [];
            for (let i = 0; i < pins.length && rY < (leftY + boxH - 18); i++) {
                const p = pins[i];
                ctx.font = i === 0 ? 'bold 13px sans-serif' : '13px sans-serif';
                ctx.fillStyle = i === 0 ? '#4ade80' : (p.isTieTwoSources ? '#5eead4' : '#e2e8f0');
                const prefix = i === 0 ? `1) [กลางจอ] ` : `${i + 1}) `;
                ctx.fillText(clipCanvasText(ctx, `${prefix}${p.labelText}`, rightW - 24), rightX + 12, rY);
                rY += 21;
            }
            const pmLabels = Array.isArray(scadaMap.visiblePmPlanLabels) ? scadaMap.visiblePmPlanLabels : [];
            for (let j = 0; j < pmLabels.length && rY < (leftY + boxH - 18); j++) {
                ctx.font = 'bold 12px sans-serif';
                ctx.fillStyle = '#c4b5fd';
                ctx.fillText(clipCanvasText(ctx, `📅 หมุดแผน: ${pmLabels[j]}`, rightW - 24), rightX + 12, rY);
                rY += 20;
            }
        } else {
            if (snap.pmCalendarLiveInfo && (snap.pmCalendarLiveInfo.displayedMonthTitle || snap.pmCalendarLiveInfo.selectedDayHeader)) {
                ctx.font = 'bold 14px sans-serif';
                ctx.fillStyle = '#fcd34d';
                const calTxt = [
                    snap.pmCalendarLiveInfo.displayedMonthTitle,
                    snap.pmCalendarLiveInfo.selectedDayHeader
                ].filter(Boolean).join(' • ');
                ctx.fillText(clipCanvasText(ctx, `📅 ${calTxt}`, rightW - 24), rightX + 12, rY);
                rY += 24;
            }

            if (Array.isArray(det.visibleHighlights) && det.visibleHighlights.length > 0) {
                for (const hl of det.visibleHighlights.slice(0, 5)) {
                    if (rY > leftY + boxH - 20) break;
                    ctx.font = 'bold 13px sans-serif';
                    ctx.fillStyle = '#fde68a';
                    ctx.fillText(clipCanvasText(ctx, `★ ${hl}`, rightW - 24), rightX + 12, rY);
                    rY += 22;
                }
            }

            const rows = Array.isArray(snap.visibleCardsAndRows) ? snap.visibleCardsAndRows : [];
            for (let i = 0; i < rows.length && rY < (leftY + boxH - 18); i++) {
                ctx.font = '13px sans-serif';
                ctx.fillStyle = '#e2e8f0';
                ctx.fillText(clipCanvasText(ctx, `${i + 1}) ${rows[i]}`, rightW - 24), rightX + 12, rY);
                rY += 22;
            }
        }

        // แถบสรุปสถานะสาขาด้านล่าง (ใช้คีย์จริงจาก collectBranchLiveSummary ทั้งหน้าหลักและหน้าช่าง)
        const footY = h - 42;
        ctx.fillStyle = '#090d16';
        ctx.fillRect(0, footY, w, 42);
        ctx.font = 'bold 13px sans-serif';
        ctx.fillStyle = '#a5f3fc';
        const footSummary = sum.pendingFieldJobs !== undefined
            ? `สรุปยอดสด: รอตรวจ ${sum.pendingFieldJobs ?? 0} งาน | กำลังเดินทาง ${sum.travelingFieldJobs ?? 0} งาน | แผน PM ${sum.activePmPlans ?? 0} แผน | เรดาร์ดับไฟ ${sum.activePublicRadarZones ?? 0} โซน`
            : `สรุปยอดสด: ค้างส่งช่าง ${sum.pendingTechDispatchJobs ?? 0} งาน | สายส่ง ${sum.totalFaultRecordsTab1 ?? 0} | ไฟดับ ${sum.totalOutageReportsTab2 ?? 0} | แผน PM ${sum.activePmPlans ?? 0} แผน | เรดาร์ ${sum.activePublicRadarZones ?? 0} โซน`;
        ctx.fillText(clipCanvasText(ctx, footSummary, w - 32), 16, footY + 26);
    }

    async function captureAndSendScreenShareFrameOnce(forceImmediate = false) {
        if (!isScreenShareActive || isCapturingScreenFrame) return false;
        const now = Date.now();
        if (!forceImmediate && screenShareLastFrameAtMs && (now - screenShareLastFrameAtMs < SCREEN_SHARE_FRAME_INTERVAL_MS - 80)) {
            return false;
        }
        isCapturingScreenFrame = true;
        try {
            if (!screenShareCaptureCanvas) {
                screenShareCaptureCanvas = document.createElement('canvas');
            }

            let targetW = 960;
            let targetH = 600;

            if (screenShareMode === 'display_media' && screenShareVideoEl && screenShareVideoEl.readyState >= 2 && screenShareVideoEl.videoWidth > 0 && screenShareVideoEl.videoHeight > 0) {
                const vw = screenShareVideoEl.videoWidth;
                const vh = screenShareVideoEl.videoHeight;
                const scale = Math.min(1, SCREEN_SHARE_MAX_DIM_PX / Math.max(vw, vh));
                targetW = Math.max(320, Math.round((vw * scale) / 2) * 2);
                targetH = Math.max(200, Math.round((vh * scale) / 2) * 2);
                if (screenShareCaptureCanvas.width !== targetW || screenShareCaptureCanvas.height !== targetH) {
                    screenShareCaptureCanvas.width = targetW;
                    screenShareCaptureCanvas.height = targetH;
                }
                const ctx = screenShareCaptureCanvas.getContext('2d');
                if (!ctx) return false;
                ctx.drawImage(screenShareVideoEl, 0, 0, targetW, targetH);
            } else {
                targetW = 960;
                targetH = 600;
                if (screenShareCaptureCanvas.width !== targetW || screenShareCaptureCanvas.height !== targetH) {
                    screenShareCaptureCanvas.width = targetW;
                    screenShareCaptureCanvas.height = targetH;
                }
                const ctx = screenShareCaptureCanvas.getContext('2d');
                if (!ctx) return false;
                renderAppDomFallbackFrameToCanvas(ctx, targetW, targetH);
            }

            const dataUrl = screenShareCaptureCanvas.toDataURL('image/jpeg', SCREEN_SHARE_JPEG_QUALITY);
            if (!dataUrl || !dataUrl.startsWith('data:image/jpeg;base64,')) return false;

            screenShareLastDataUrl = dataUrl;
            screenShareLastFrameAtMs = Date.now();

            const b64 = dataUrl.slice('data:image/jpeg;base64,'.length);
            let sentOverWs = false;
            if (b64 && isUserSessionActive && isLiveConnected && liveWs && liveWs.readyState === WebSocket.OPEN && liveWs.bufferedAmount < 256 * 1024) {
                const realtimeBody = isLegacy20LiveModel(activeConnectedModel)
                    ? { mediaChunks: [{ mimeType: 'image/jpeg', data: b64 }] }
                    : { video: { mimeType: 'image/jpeg', data: b64 } };
                try {
                    liveWs.send(JSON.stringify({ realtimeInput: realtimeBody }));
                    screenShareFramesSent++;
                    sentOverWs = true;
                } catch (e) {}
            }

            updateScreenSharePreviewUI();
            return sentOverWs || Boolean(screenShareLastDataUrl);
        } catch (err) {
            return false;
        } finally {
            isCapturingScreenFrame = false;
        }
    }

    function startScreenShareIntervalLoop() {
        if (screenShareFrameTimer) {
            clearInterval(screenShareFrameTimer);
            screenShareFrameTimer = null;
        }
        screenShareFrameTimer = setInterval(() => {
            if (!isScreenShareActive) return;
            if (document.visibilityState === 'hidden' && screenShareMode === 'app_dom_canvas') return;
            captureAndSendScreenShareFrameOnce(false).catch(() => {});
        }, SCREEN_SHARE_FRAME_INTERVAL_MS);
    }

    async function startPeaLiveScreenShare(options = {}) {
        if (!isLoggedIn()) {
            safeToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานโหมดแชร์จอสดให้ AI ค่ะ');
            return { ok: false, error: 'not_logged_in' };
        }
        const acc = getVoiceAccessProfile();
        if (!acc.canAccessCurrentPage) {
            safeToast('🔒 บัญชีนี้ไม่มีสิทธิ์ใช้งานผู้ช่วยเสียงในหน้าปัจจุบันค่ะ');
            return { ok: false, error: 'forbidden_page' };
        }

        const preferAppCanvas = Boolean(options.preferAppCanvas || options.forceAppCanvas);
        const skipVoiceAutoStart = Boolean(options.skipVoiceAutoStart);

        // หากเปิดอยู่แล้วและต้องการสลับโหมด (เช่น จาก display_media <-> app_dom_canvas) ให้เคลียร์ตัวเดิมก่อน
        if (isScreenShareActive) {
            stopPeaLiveScreenShare(true);
        }

        let chosenMode = 'none';
        if (!preferAppCanvas && typeof navigator !== 'undefined' && navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function') {
            const pickerStartedAt = Date.now();
            try {
                const stream = await navigator.mediaDevices.getDisplayMedia({
                    video: {
                        frameRate: { ideal: 2, max: 5 },
                        width: { ideal: 1280, max: 1600 },
                        height: { ideal: 800, max: 1200 }
                    },
                    audio: false
                });
                const vidTrack = stream.getVideoTracks?.()[0];
                if (vidTrack) {
                    const vid = document.createElement('video');
                    vid.muted = true;
                    vid.playsInline = true;
                    vid.autoplay = true;
                    vid.srcObject = stream;
                    try { await vid.play(); } catch (e) {}
                    vidTrack.onended = () => {
                        if (isScreenShareActive && screenShareMode === 'display_media') {
                            stopPeaLiveScreenShare(false);
                        }
                    };
                    screenShareStream = stream;
                    screenShareVideoEl = vid;
                    chosenMode = 'display_media';
                }
            } catch (err) {
                const elapsedMs = Date.now() - pickerStartedAt;
                const errName = String(err?.name || '');
                const errMsg = String(err?.message || '');
                const isPolicyOrUnsupported =
                    errName === 'NotSupportedError' ||
                    errName === 'SecurityError' ||
                    errName === 'InvalidStateError' ||
                    errName === 'TypeError' ||
                    /permission policy|permissions policy|disallowed|not allowed by the user agent|not supported/i.test(errMsg) ||
                    (errName === 'NotAllowedError' && elapsedMs < 240);

                if (!isPolicyOrUnsupported && (errName === 'NotAllowedError' || errName === 'AbortError')) {
                    safeToast('ℹ️ ยกเลิกการเลือกหน้าจอแล้วค่ะ (กดปุ่ม "📱 โหมดจอแอป" เพื่อแชร์เฉพาะหน้าจอแอปได้ทันทีค่ะ)');
                    updateScreenSharePreviewUI();
                    return { ok: false, cancelledByUser: true };
                }
                // กรณีมือถือ / แท็บเล็ต / WebView หรือเบราว์เซอร์ไม่รองรับ getDisplayMedia -> สลับเข้าโหมดจอแอปสดอัตโนมัติ
                chosenMode = 'app_dom_canvas';
            }
        } else {
            chosenMode = 'app_dom_canvas';
        }

        isScreenShareActive = true;
        screenShareMode = chosenMode;
        screenShareFramesSent = 0;
        screenShareLastFrameAtMs = 0;
        screenShareLastDataUrl = '';

        await captureAndSendScreenShareFrameOnce(true);
        startScreenShareIntervalLoop();
        updateVoiceDockStatusUI();

        const modeToastLabel = chosenMode === 'display_media'
            ? '🖥️ เปิดแชร์หน้าจอสดให้ AI เรียบร้อยแล้วค่ะ ถาม-ตอบจากสิ่งที่เห็นบนจอได้เลย!'
            : '📱 เปิดโหมดแชร์จอแอปสดให้ AI เรียบร้อยแล้วค่ะ ถาม-ตอบจากข้อมูลบนจอได้เลย!';
        safeToast(modeToastLabel);

        if (!skipVoiceAutoStart) {
            if (!isUserSessionActive) {
                pendingScreenSharePromptAfterConnect = true;
                await startPeaLiveVoiceSession();
            } else if (isLiveConnected && liveWs && liveWs.readyState === WebSocket.OPEN) {
                setTimeout(() => {
                    if (isScreenShareActive && isLiveConnected) {
                        sendClientTextPrompt(buildScreenShareReadyCuePrompt());
                    }
                }, 180);
            } else {
                pendingScreenSharePromptAfterConnect = true;
            }
        }

        return {
            ok: true,
            mode: screenShareMode,
            framesSent: screenShareFramesSent,
            hasPreview: Boolean(screenShareLastDataUrl)
        };
    }

    function stopPeaLiveScreenShare(silent = false) {
        const wasActive = isScreenShareActive;
        isScreenShareActive = false;
        screenShareMode = 'none';
        pendingScreenSharePromptAfterConnect = false;
        screenShareLastFrameAtMs = 0;
        screenShareLastDataUrl = '';

        if (screenShareFrameTimer) {
            clearInterval(screenShareFrameTimer);
            screenShareFrameTimer = null;
        }
        if (scadaMapLiveShareDebounceTimer) {
            clearTimeout(scadaMapLiveShareDebounceTimer);
            scadaMapLiveShareDebounceTimer = null;
        }
        if (screenShareStream) {
            try {
                screenShareStream.getTracks().forEach(t => {
                    try { t.onended = null; t.stop(); } catch (e) {}
                });
            } catch (e) {}
            screenShareStream = null;
        }
        if (screenShareVideoEl) {
            try {
                screenShareVideoEl.pause();
                screenShareVideoEl.srcObject = null;
            } catch (e) {}
            screenShareVideoEl = null;
        }

        updateScreenSharePreviewUI();
        if (wasActive) {
            updateVoiceDockStatusUI();
            if (!silent) {
                safeToast('🛑 หยุดแชร์หน้าจอสดให้ AI เรียบร้อยแล้วค่ะ');
            }
        }
        return { ok: true, active: false };
    }

    async function togglePeaLiveScreenShare(options = {}) {
        if (isScreenShareActive && !options.forceModeSwitch) {
            return stopPeaLiveScreenShare(false);
        }
        return await startPeaLiveScreenShare(options);
    }

    function askAiAboutCurrentSharedScreenNow() {
        if (!isScreenShareActive) {
            startPeaLiveScreenShare({ preferAppCanvas: false }).catch(() => {});
            return;
        }
        captureAndSendScreenShareFrameOnce(true).then(() => {
            const prompt = 'ช่วยตรวจสอบภาพหน้าจอสดที่แชร์อยู่ตอนนี้ ร่วมกับเรียก inspectVisibleScreenData("all") แล้วสรุปข้อมูลสำคัญที่ปรากฏบนหน้าจอตอนนี้ให้ฟังแบบชัดเจน พร้อมบอกว่าช่วยกรอกหรือแก้ไขช่องไหนต่อได้บ้างค่ะ (ห้ามพูดชื่อไฟล์โค้ด)';
            sendPeaVoiceQuickTopic(prompt, false);
        }).catch(() => {});
    }

    // ========================================================================
    // 6. การเชื่อมต่อ Gemini Live WebSocket & บทพรีเซนต์แยกหน้า (page2 vs index)
    // ========================================================================
    function maybePerformPendingGoAwaySwap() {
        if (!pendingGoAwayReconnect || !isUserSessionActive) return;
        if (pendingToolCallCount > 0 || isAiSpeakingNow || isServerTurnGenerating || isInteractionInProgress) return;
        pendingGoAwayReconnect = false;
        seamlessRenewCount++;
        reconnectLiveSessionSeamlessly('goaway_idle_swap');
    }

    function sendClientTextPrompt(promptText) {
        const clean = stripCodeFilenamesForVoiceSpeech(promptText);
        if (!clean) return;
        turnInterruptionSeq++;
        lastClientPromptInterruptAtMs = Date.now();
        bargeInHoldUntilMs = 0;
        stopVoiceAutoScroll();
        stopAiAudioPlaybackImmediately();

        if (!liveWs || liveWs.readyState !== WebSocket.OPEN || !isLiveConnected) {
            pendingTopicCueAfterConnect = clean;
            return;
        }
        if (pendingToolCallCount > 0) {
            // รอส่งหลัง toolResponse ของรอบปัจจุบันส่งกลับเสร็จ ป้องกันลำดับ Turn บน BidiGenerateContent ชนกัน
            deferredClientPromptAfterTools = clean;
            return;
        }
        deferredClientPromptAfterTools = '';
        hasGreetedInSession = true;
        try {
            liveWs.send(JSON.stringify({
                clientContent: {
                    turns: [{ role: 'user', parts: [{ text: clean }] }],
                    turnComplete: true
                }
            }));
        } catch (e) {}
    }

    function buildAutoFullPresentationPrompt() {
        const acc = getVoiceAccessProfile();
        const scopeLabel = getVoiceScopeDisplayLabel();

        // บทพรีเซนต์เฉพาะหน้าช่างภาคสนาม — ไม่แตะต้องและไม่กล่าวถึงหน้าศูนย์สั่งการหลัก
        if (acc.isTechPage) {
            const viewerClause = acc.isReadOnlyViewer
                ? 'โดยย้ำว่าเป็นโหมดผู้สำรวจ (ดูข้อมูลอย่างเดียว) จึงไม่อธิบายปุ่มแก้ไขหรือส่งผลปิดงานจริง'
                : 'โดยอธิบายตามสิทธิ์ของช่างภาคสนามจริง และงดพูดชื่อไฟล์โค้ดทุกชนิด';
            return [
                `สวัสดีค่ะน้องพีอา ช่วยพรีเซนต์แนะนำการใช้งาน "หน้าปฏิบัติงานช่างภาคสนาม" ของ "${scopeLabel}" ให้ชมครบทุกส่วนที่มีบนหน้านี้หน่อยค่ะ (${viewerClause})`,
                `กติกาสำคัญ: ให้เรียกเครื่องมือทีละ 1 คำสั่ง แล้วพูดบรรยายสั้นๆ ให้ผู้ชมเห็นหน้าจอก่อนเรียกคำสั่งถัดไป ห้ามรวบหลายคำสั่งพร้อมกันในครั้งเดียว และห้ามพูดชื่อไฟล์โค้ดเด็ดขาด ตามลำดับนี้:`,
                `1) ดึงข้อมูลภาคสนามจริงด้วย getBranchLiveSummary แล้วทักทายเปิดงาน`,
                `2) เปิดแท็บรายการใบงานช่างด้วย navigateAppScreen("tech_dispatch") แนะนำกระดานใบงานเรียลไทม์แยกสีความเร่งด่วน พิกัดนำทาง GPS การเบิกคลังพัสดุสนาม กฟภ. และการปิดงานหน้างานตามสิทธิ์`,
                `3) เปิดแท็บแผนที่ผังสายส่งสกาด้าด้วย navigateAppScreen("scada_map") แนะนำผังวงจรแยกสีอัตโนมัติ แถบเครื่องมือสกาด้าแยก 4 หมวดหมู่ ระบบโทรกลุ่มออนไลน์ และมาตรฐานความปลอดภัย Zero Accident ทั้งป้ายล็อก LOTO เตือนไฟย้อนกลับ Solar/ผู้ใช้ไฟวิกฤต และเช็กลิสต์ KYT 30 วินาทีพร้อม AI ตรวจชุด PPE`,
                `4) สาธิตชี้เป้าพิกัดสงสัยฟอลต์บนผังจำลองด้วย demoScadaFaultSearch(ระยะ 4.2 กม. กระแส 1850 แอมป์)`,
                `5) สาธิตซ้อมปลดสวิตช์ตัดตอนกั้นโซนฟอลต์ด้วย demoScadaSwitchSimulation("open_switch") แล้วพูดอธิบายก่อน`,
                `6) สาธิตซ้อมสับสวิตช์พ่วงจ่ายไฟย้อนช่วยในโหมดจำลองด้วย demoScadaSwitchSimulation("close_switch")`,
                `7) เปิดตารางปฏิทินแผนงานบำรุงรักษา PM ด้วย demoPmOutageRadarStep("open_calendar") แนะนำตารางแผนดับไฟล่วงหน้าและการแจ้งเตือนพุช`,
                `8) ปิดท้ายด้วยแผนที่เรดาร์พื้นที่ไฟดับสำหรับประชาชน demoPmOutageRadarStep("open_public_radar")`
            ].join(' ');
        }

        // บทพรีเซนต์สำหรับหน้าศูนย์สั่งการหลัก (index.html)
        const mainViewerClause = acc.isReadOnlyViewer
            ? 'โดยบรรยายในมุมมองผู้สำรวจ (ดูข้อมูลอย่างเดียว) ไม่ชวนกดบันทึกหรือแก้ไขข้อมูลจริง'
            : '';
        return [
            `สวัสดีค่ะน้องพีอา ช่วยพรีเซนต์สาธิตระบบศูนย์สั่งการหลักของ "${scopeLabel}" แบบครบวงจรให้ผู้บริหารและทีมงานชมหน่อยค่ะ (งดพูดชื่อไฟล์โค้ดทุกชนิด) ${mainViewerClause}`,
            `กติกาสำคัญ: ให้เรียกเครื่องมือสลับหน้าจอทีละ 1 คำสั่ง แล้วพูดบรรยายสั้นๆ ให้ผู้ชมเห็นหน้าจอนั้นชัดเจนก่อนเรียกคำสั่งถัดไป ห้ามรวบหลายคำสั่งพร้อมกันในรอบเดียว และห้ามข้ามขั้นตอนใดเลย ตามลำดับดังนี้:`,
            `1) ดึงข้อมูลจริงด้วย getBranchLiveSummary แล้วทักทายเปิดงานอย่างน่าประทับใจ`,
            `2) เปิดแท็บ 1 รายงานเหตุสายส่งและหม้อแปลง ด้วย navigateAppScreen("fault_form") อธิบายการเก็บกระแสลัดวงจร A/B/C/G อุปกรณ์สวิตช์ และดึงสภาพอากาศสด Rain Alarm`,
            `3) เปิดแท็บ 2 รับแจ้งขัดข้อง ด้วย navigateAppScreen("outage_form") อธิบายตารางเวรแก้กระแสไฟฟ้าขัดข้องอัจฉริยะประจำกะที่ซิงค์รายชื่อ พนักงาน E/O พนักงานซ่อมไฟ และ ชชง. อัตโนมัติ อ่านไฟล์ตารางเวรทั้งเดือนด้วย AI ส่งรายงานเข้าไลน์ และช่องวางข้อมูลตรวจจับเลขสัญญาผู้ใช้ไฟ 12 หลักค้างจ่ายอัตโนมัติ`,
            `4) สาธิตแท็บ 3 คำนวณฟิวส์เมน 22kV ด้วย demoCalculate22kVFuse(160)`,
            `5) เปิดแท็บ 4 แดชบอร์ดสถิติกราฟ ด้วย navigateAppScreen("dashboard_stats")`,
            `6) สาธิตค้นหาจุดฟอลต์บนผังสกาด้าจำลอง demoScadaFaultSearch(ระยะ 4.2 กม. กระแส 1850 แอมป์) พร้อมกล่าวถึงแถบเครื่องมือสกาด้า 4 หมวดและระบบโทรกลุ่มออนไลน์`,
            `7) สาธิตซ้อมปลดสวิตช์ตัดตอนกั้นโซนฟอลต์ด้วย demoScadaSwitchSimulation("open_switch") พร้อมกล่าวถึงมาตรฐานความปลอดภัยป้ายล็อก LOTO ระบบเตือนไฟย้อนกลับ Solar/ผู้ใช้ไฟวิกฤต และเช็กลิสต์ KYT 30 วินาทีก่อนปฏิบัติงาน`,
            `8) สาธิตซ้อมสับสวิตช์พ่วงจ่ายไฟย้อนช่วยด้วย demoScadaSwitchSimulation("close_switch")`,
            `9) เปิดปฏิทินแผนงานบำรุงรักษา PM ด้วย demoPmOutageRadarStep("open_calendar") อธิบายตารางวางแผนดับไฟล่วงหน้า ผูกอุปกรณ์ไฟดับหลายวงจร ร่างประกาศส่งไลน์และเฟซบุ๊ก และการแจ้งเตือนล่วงหน้า (ห้ามข้ามขั้นตอนนี้เด็ดขาด)`,
            `10) ปิดท้ายด้วยการเปิดหน้าเรดาร์ตรวจสอบไฟดับสำหรับประชาชน demoPmOutageRadarStep("open_public_radar")`
        ].join(' ');
    }

    function buildInitialGreetingCuePrompt() {
        const acc = getVoiceAccessProfile();
        const scope = getVoiceScopeDisplayLabel();
        if (acc.isTechPage) {
            if (acc.isReadOnlyViewer) {
                return `ทักทายสั้นๆ แนะนำตัวว่าเป็นน้องพีอา ผู้ช่วยเสียงสดประจำหน้าปฏิบัติงานช่างภาคสนามของ ${scope} (โหมดผู้สำรวจ ดูข้อมูลอย่างเดียว) พร้อมพาชมรายการใบงาน ผังสายส่ง และตอบคำถามภาพรวมระบบค่ะ (ห้ามพูดชื่อไฟล์โค้ด)`;
            }
            return `ทักทายสั้นๆ แนะนำตัวว่าเป็นน้องพีอา ผู้ช่วยเสียงสดประจำหน้าปฏิบัติงานช่างภาคสนามของ ${scope} พร้อมช่วยจัดการกระดานใบงานช่าง ผังสายส่งสกาด้า ตารางแผนงาน PM และอธิบายภาพรวมระบบค่ะ (ห้ามพูดชื่อไฟล์โค้ด)`;
        }
        if (acc.isReadOnlyViewer) {
            return `ทักทายสั้นๆ แนะนำตัวว่าเป็นน้องพีอา ผู้ช่วยเสียงสดประจำศูนย์สั่งการ ${scope} (โหมดผู้สำรวจ ดูข้อมูลอย่างเดียว) พร้อมพาชมภาพรวมระบบครบทั้ง 8 หมวดและสถิติค่ะ (ห้ามพูดชื่อไฟล์โค้ด)`;
        }
        return `ทักทายสั้นๆ แนะนำตัวว่าเป็นน้องพีอา ผู้ช่วยเสียงสดประจำศูนย์สั่งการ ${scope} พร้อมช่วยสั่งงาน บรรยายพรีเซนต์ และอธิบายภาพรวมระบบครบทั้ง 8 หมวดค่ะ (ห้ามพูดชื่อไฟล์โค้ด)`;
    }

    function decodeRawWsFrameSync(rawData) {
        if (typeof rawData === 'string') return rawData;
        if (rawData instanceof ArrayBuffer) {
            const bytes = new Uint8Array(rawData);
            if (utf8Decoder) return utf8Decoder.decode(bytes);
            let s = '';
            for (let i = 0; i < bytes.length; i += 8192) {
                s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
            }
            return s;
        }
        return null;
    }

    function handleIncomingParsedMessage(msg, myEpoch, wsRef) {
        if (!msg || myEpoch !== sessionEpoch || wsRef._peaDisposed) return;

        if (msg.setupComplete !== undefined) {
            isLiveConnected = true;
            isLiveConnecting = false;
            isReconnecting = false;
            reconnectAttemptCount = 0;
            updateVoiceDockStatusUI();

            const nowSetupMs = Date.now();
            const useLegacyMediaChunks = isLegacy20LiveModel(activeConnectedModel);
            while (handoverAudioRingBuffer.length > 0 && liveWs?.readyState === WebSocket.OPEN) {
                const item = handoverAudioRingBuffer.shift();
                if (pendingAutoPresentAfterConnect || pendingTopicCueAfterConnect) continue;
                if (!item) continue;
                try {
                    if (typeof item === 'string') {
                        liveWs.send(item);
                    } else if (item.b64 && (nowSetupMs - Number(item.ts || 0) <= 3500)) {
                        const realtimeBody = useLegacyMediaChunks
                            ? { mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data: item.b64 }] }
                            : { audio: { mimeType: 'audio/pcm;rate=16000', data: item.b64 } };
                        liveWs.send(JSON.stringify({ realtimeInput: realtimeBody }));
                    }
                } catch (e) {
                    break;
                }
            }

            if (isScreenShareActive) {
                setTimeout(() => {
                    if (isScreenShareActive && isLiveConnected && myEpoch === sessionEpoch) {
                        captureAndSendScreenShareFrameOnce(true).catch(() => {});
                    }
                }, 120);
            }

            if (pendingAutoPresentAfterConnect) {
                pendingAutoPresentAfterConnect = false;
                pendingTopicCueAfterConnect = '';
                pendingScreenSharePromptAfterConnect = false;
                hasGreetedInSession = true;
                setDockMinimized(true);
                setTimeout(() => sendClientTextPrompt(buildAutoFullPresentationPrompt()), 220);
            } else if (pendingTopicCueAfterConnect) {
                const cue = pendingTopicCueAfterConnect;
                pendingTopicCueAfterConnect = '';
                pendingScreenSharePromptAfterConnect = false;
                hasGreetedInSession = true;
                setTimeout(() => sendClientTextPrompt(cue), 200);
            } else if (pendingScreenSharePromptAfterConnect && isScreenShareActive) {
                pendingScreenSharePromptAfterConnect = false;
                hasGreetedInSession = true;
                setTimeout(() => {
                    if (isLiveConnected && myEpoch === sessionEpoch && isScreenShareActive) {
                        sendClientTextPrompt(buildScreenShareReadyCuePrompt());
                    }
                }, 260);
            } else if (!hasGreetedInSession && seamlessRenewCount === 0 && !loadValidResumptionState(activeConnectedModel)) {
                hasGreetedInSession = true;
                setTimeout(() => {
                    if (isLiveConnected && myEpoch === sessionEpoch) {
                        sendClientTextPrompt(isScreenShareActive ? buildScreenShareReadyCuePrompt() : buildInitialGreetingCuePrompt());
                    }
                }, 220);
            }
            return;
        }

        if (msg.error) {
            const errMsg = String(msg.error?.message || msg.error?.status || JSON.stringify(msg.error));
            const errCode = Number(msg.error?.code || 0);
            isServerTurnGenerating = false;
            isInteractionInProgress = false;
            bargeInHoldUntilMs = 0;
            updateVoiceDockStatusUI();
            const cls = classifyWsServerErrorReason(errMsg);
            if (cls.isInvalidKey || errCode === 401 || errCode === 403) {
                stopPeaLiveVoiceSession(true);
                safeToast('❌ Gemini API Key ไม่ถูกต้องหรือถูกจำกัดสิทธิ์');
                openKeySetupModalFallback();
                return;
            }
            if (errCode >= 500 || /internal|unavailable|deadline|session|expired|goaway/i.test(errMsg)) {
                reconnectLiveSessionSeamlessly('mid_session_server_error');
                return;
            }
            if (pendingToolCallCount === 0 && deferredClientPromptAfterTools && isLiveConnected && liveWs?.readyState === WebSocket.OPEN) {
                const nextPrompt = deferredClientPromptAfterTools;
                deferredClientPromptAfterTools = '';
                setTimeout(() => {
                    if (myEpoch === sessionEpoch && isUserSessionActive) {
                        sendClientTextPrompt(nextPrompt);
                    }
                }, 80);
            }
            return;
        }

        if (msg.sessionResumptionUpdate) {
            const upd = msg.sessionResumptionUpdate;
            if (upd.newHandle && upd.resumable !== false) {
                saveResumptionHandleState(upd.newHandle, activeConnectedModel);
            }
        }

        if (msg.goAway) {
            pendingGoAwayReconnect = true;
            if (goAwaySwapTimer) clearTimeout(goAwaySwapTimer);
            goAwaySwapTimer = setTimeout(() => {
                if (pendingGoAwayReconnect && isUserSessionActive) {
                    pendingGoAwayReconnect = false;
                    reconnectLiveSessionSeamlessly('goaway_deadline');
                }
            }, 6500);
            maybePerformPendingGoAwaySwap();
        }

        if (msg.toolCallCancellation) {
            turnInterruptionSeq++;
            stopVoiceAutoScroll();
            if (Array.isArray(msg.toolCallCancellation.ids)) {
                msg.toolCallCancellation.ids.forEach(cid => {
                    if (cid) cancelledToolCallIds.add(String(cid));
                });
                if (cancelledToolCallIds.size > 200) {
                    const first = cancelledToolCallIds.values().next().value;
                    if (first) cancelledToolCallIds.delete(first);
                }
            }
        }

        if (msg.toolCall && Array.isArray(msg.toolCall.functionCalls)) {
            const calls = msg.toolCall.functionCalls;
            const callInterruptSnapshot = turnInterruptionSeq;
            bargeInHoldUntilMs = 0;
            if (myEpoch === sessionEpoch) {
                pendingToolCallCount += calls.length;
                updateVoiceDockStatusUI();
            }

            toolCallChain = toolCallChain.then(async () => {
                const responses = [];
                let executedVisualCountInBatch = 0;
                try {
                    for (const fc of calls) {
                        if (myEpoch !== sessionEpoch) return;
                        if (fc.id && cancelledToolCallIds.has(String(fc.id))) {
                            cancelledToolCallIds.delete(String(fc.id));
                            continue;
                        }
                        const isVisualTool = PRESENTATION_SYNC_TOOLS.has(fc.name);
                        // รอให้เสียงบรรยายของหน้าจอก่อนหน้าในบัฟเฟอร์ลำโพงพูดจบก่อนสลับไปหน้าจอถัดไป เพื่อให้ภาพตรงกับเสียงพูด 100%
                        if (isVisualTool) {
                            await waitForAudioPlaybackDrainBeforeVisualSwitch(myEpoch, callInterruptSnapshot, fc.id);
                        }
                        // ป้องกันกรณีโมเดลรวบหลายคำสั่งเปลี่ยนหน้าจอมาในเฟรมเดียว (เช่น open_calendar แล้วทับด้วย open_public_radar ทันที หรือ open_switch แล้ว close_switch ทันที)
                        if (isVisualTool && executedVisualCountInBatch > 0) {
                            for (let w = 0; w < 20; w++) {
                                if (myEpoch !== sessionEpoch || (fc.id && cancelledToolCallIds.has(String(fc.id)))) break;
                                if (callInterruptSnapshot !== turnInterruptionSeq &&
                                    (Date.now() - lastUserSpeechAtMs < POST_TURN_BARGE_WINDOW_MS ||
                                     Date.now() - lastClientPromptInterruptAtMs < POST_TURN_BARGE_WINDOW_MS ||
                                     deferredClientPromptAfterTools ||
                                     pendingTopicCueAfterConnect)) break;
                                await new Promise(r => setTimeout(r, 140));
                            }
                        }
                        const interruptedByUser = callInterruptSnapshot !== turnInterruptionSeq &&
                                                  (Date.now() - lastUserSpeechAtMs < POST_TURN_BARGE_WINDOW_MS ||
                                                   Date.now() - lastClientPromptInterruptAtMs < POST_TURN_BARGE_WINDOW_MS ||
                                                   deferredClientPromptAfterTools ||
                                                   pendingTopicCueAfterConnect);
                        if (isVisualTool && interruptedByUser) {
                            responses.push({ id: fc.id, name: fc.name, result: { skipped: true, reason: 'user_interrupted', activeScreenNow: detectCurrentVisibleScreenState() } });
                            continue;
                        }
                        const res = await executeVoiceToolCall(fc.name, fc.args || {});
                        if (isVisualTool) executedVisualCountInBatch++;
                        if (fc.id && cancelledToolCallIds.has(String(fc.id))) {
                            cancelledToolCallIds.delete(String(fc.id));
                            continue;
                        }
                        responses.push({ id: fc.id, name: fc.name, result: res });
                    }
                    if (myEpoch === sessionEpoch && liveWs && liveWs.readyState === WebSocket.OPEN && responses.length > 0) {
                        bargeInHoldUntilMs = 0;
                        const useAsyncSched = isExtendedThinkingLiveModel(activeConnectedModel);
                        liveWs.send(JSON.stringify({
                            toolResponse: {
                                functionResponses: responses.map(r => Object.assign({
                                    id: r.id,
                                    name: r.name,
                                    response: { result: sanitizePayloadCodeNamesForVoice(r.result) }
                                }, useAsyncSched ? { scheduling: 'WHEN_IDLE' } : {}))
                            }
                        }));
                    }
                } finally {
                    if (myEpoch === sessionEpoch) {
                        pendingToolCallCount = Math.max(0, pendingToolCallCount - calls.length);
                        updateVoiceDockStatusUI();
                        if (pendingToolCallCount === 0 && deferredClientPromptAfterTools && isLiveConnected && liveWs?.readyState === WebSocket.OPEN) {
                            const nextPrompt = deferredClientPromptAfterTools;
                            deferredClientPromptAfterTools = '';
                            setTimeout(() => {
                                if (myEpoch === sessionEpoch && isUserSessionActive) {
                                    sendClientTextPrompt(nextPrompt);
                                }
                            }, 60);
                        } else {
                            maybePerformPendingGoAwaySwap();
                        }
                    }
                }
            }).catch(() => {});
        }

        if (msg.serverContent) {
            const sc = msg.serverContent;
            if (sc.interactionStatus) {
                const stUpper = String(sc.interactionStatus).toUpperCase();
                isInteractionInProgress = stUpper === 'IN_PROGRESS';
                if (stUpper === 'IDLE') {
                    isServerTurnGenerating = false;
                    maybePerformPendingGoAwaySwap();
                }
            }
            if (sc.interrupted) {
                turnInterruptionSeq++;
                bargeInHoldUntilMs = 0;
                isServerTurnGenerating = false;
                isInteractionInProgress = false;
                stopAiAudioPlaybackImmediately();
                stopVoiceAutoScroll();
                return;
            }
            if (sc.modelTurn && Array.isArray(sc.modelTurn.parts)) {
                isServerTurnGenerating = true;
                for (const part of sc.modelTurn.parts) {
                    const inl = part?.inlineData;
                    if (inl?.data && String(inl.mimeType || '').startsWith('audio/pcm')) {
                        const rateMatch = String(inl.mimeType || '').match(/rate=(\d+)/i);
                        const rate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
                        scheduleAiPcmChunk(inl.data, rate || 24000);
                    }
                }
            }
            if (sc.turnComplete) {
                isServerTurnGenerating = false;
                bargeInHoldUntilMs = 0;
                if (activePlaybackSources.size === 0) {
                    isAiSpeakingNow = false;
                    serverTurnCompletedWhilePlaying = false;
                    updateVoiceDockStatusUI();
                    if (!isInteractionInProgress) {
                        maybePerformPendingGoAwaySwap();
                    }
                } else {
                    serverTurnCompletedWhilePlaying = true;
                }
            }
        }
    }

    function connectSingleModelAttempt(apiKey, modelName, myEpoch) {
        return new Promise((resolve, reject) => {
            const keyTag = String(apiKey || '').slice(-10);
            const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(apiKey)}`;
            const ws = new WebSocket(wsUrl);
            ws.binaryType = 'arraybuffer';
            let settled = false;

            const setupTimeout = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    disposeWebSocketCleanly(ws, 'setup_timeout');
                    reject(new Error(`หมดเวลาเชื่อมต่อโมเดล ${modelName}`));
                }
            }, 9000);

            ws.onopen = () => {
                if (myEpoch !== sessionEpoch || ws._peaDisposed) {
                    clearTimeout(setupTimeout);
                    disposeWebSocketCleanly(ws, 'stale_epoch');
                    return;
                }
                const isExtThinking = isExtendedThinkingLiveModel(modelName);
                const rawTools = buildVoiceToolsDeclaration();
                const setupTools = isExtThinking
                    ? rawTools.map(group => Object.assign({}, group, {
                        functionDeclarations: (group.functionDeclarations || []).map(decl => Object.assign({}, decl, { behavior: 'NON_BLOCKING' }))
                    }))
                    : rawTools;
                const genCfg = {
                    responseModalities: ['AUDIO'],
                    speechConfig: {
                        voiceConfig: {
                            prebuiltVoiceConfig: { voiceName: selectedFemaleVoice }
                        }
                    }
                };
                if (isExtThinking) {
                    genCfg.thinkingConfig = { thinkingLevel: 'LOW' };
                }
                const setupObj = {
                    model: modelName,
                    generationConfig: genCfg,
                    systemInstruction: {
                        parts: [{ text: buildPeaSystemInstruction() }]
                    },
                    tools: setupTools
                };

                if (!isLegacy20LiveModel(modelName)) {
                    setupObj.contextWindowCompression = { slidingWindow: {} };
                    const resume = loadValidResumptionState(modelName);
                    setupObj.sessionResumption = resume?.handle ? { handle: resume.handle } : {};
                }

                try {
                    ws.send(JSON.stringify({ setup: setupObj }));
                } catch (err) {
                    clearTimeout(setupTimeout);
                    settled = true;
                    reject(err);
                }
            };

            const processTextFrame = (textJson) => {
                if (!textJson || myEpoch !== sessionEpoch || ws._peaDisposed) return;
                let msg = null;
                try { msg = JSON.parse(textJson); } catch (e) { return; }
                if (!msg) return;

                if (msg.error) {
                    const errMsg = String(msg.error.message || JSON.stringify(msg.error));
                    if (!settled) {
                        settled = true;
                        clearTimeout(setupTimeout);
                        disposeWebSocketCleanly(ws, 'setup_server_error');
                        const err = new Error(errMsg);
                        err.wsReason = errMsg;
                        reject(err);
                        return;
                    }
                }

                if (!settled && msg.setupComplete !== undefined) {
                    settled = true;
                    clearTimeout(setupTimeout);
                    liveWs = ws;
                    activeConnectedModel = modelName;
                    resolve(ws);
                }

                if (settled || msg.sessionResumptionUpdate) {
                    handleIncomingParsedMessage(msg, myEpoch, ws);
                }
            };

            let pendingBlobCount = 0;
            ws.onmessage = (ev) => {
                if (myEpoch !== sessionEpoch || ws._peaDisposed) return;
                const syncText = pendingBlobCount === 0 ? decodeRawWsFrameSync(ev.data) : null;
                if (syncText !== null) {
                    processTextFrame(syncText);
                    return;
                }
                pendingBlobCount++;
                wsMessageChain = wsMessageChain.then(async () => {
                    try {
                        if (myEpoch !== sessionEpoch || ws._peaDisposed) return;
                        const direct = decodeRawWsFrameSync(ev.data);
                        if (direct !== null) {
                            processTextFrame(direct);
                            return;
                        }
                        if (ev.data instanceof Blob) {
                            const buf = await ev.data.arrayBuffer();
                            if (myEpoch !== sessionEpoch || ws._peaDisposed) return;
                            processTextFrame(decodeRawWsFrameSync(buf));
                        }
                    } finally {
                        pendingBlobCount = Math.max(0, pendingBlobCount - 1);
                    }
                }).catch(() => {});
            };

            ws.onerror = () => {
                if (!settled) {
                    settled = true;
                    clearTimeout(setupTimeout);
                    disposeWebSocketCleanly(ws, 'ws_error');
                    reject(new Error(`เชื่อมต่อ WebSocket ไม่สำเร็จ (${modelName})`));
                }
            };

            ws.onclose = (ev) => {
                clearTimeout(setupTimeout);
                const reasonStr = String(ev?.reason || '');
                const cls = classifyWsServerErrorReason(reasonStr);
                if (cls.isModelNotFound) {
                    unsupportedLiveModels.add(`${keyTag}:${modelName}`);
                }

                if (!settled) {
                    settled = true;
                    const err = new Error(reasonStr || `ปิดการเชื่อมต่อ (${ev?.code || 0})`);
                    err.wsCloseCode = ev?.code;
                    err.wsReason = reasonStr;
                    reject(err);
                    return;
                }
                if (ws._peaDisposed || myEpoch !== sessionEpoch || !isUserSessionActive) return;

                isLiveConnected = false;
                isServerTurnGenerating = false;
                isInteractionInProgress = false;
                bargeInHoldUntilMs = 0;
                updateVoiceDockStatusUI();

                if (cls.isInvalidKey) {
                    stopPeaLiveVoiceSession(true);
                    safeToast('❌ Gemini API Key ไม่ถูกต้องหรือหมดอายุ กรุณาตรวจสอบคีย์ประจำกลุ่ม');
                    openKeySetupModalFallback();
                    return;
                }
                if (/session.*not.*found|invalid.*handle|resumption/i.test(reasonStr)) {
                    clearResumptionHandleState();
                }
                reconnectLiveSessionSeamlessly('unexpected_close');
            };
        });
    }

    function reconnectLiveSessionSeamlessly(reason = 'auto') {
        if (!isUserSessionActive) return;
        if (reconnectTimer) {
            clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
        if (goAwaySwapTimer) {
            clearTimeout(goAwaySwapTimer);
            goAwaySwapTimer = null;
        }
        pendingGoAwayReconnect = false;
        if (reconnectAttemptCount >= MAX_AUTO_RECONNECT_ATTEMPTS) {
            stopPeaLiveVoiceSession(true);
            safeToast('⚠️ สัญญาณเสียงสดขาดช่วงเกินกำหนด กรุณาแตะเริ่มคุยใหม่อีกครั้งค่ะ');
            return;
        }

        if (liveWs) {
            disposeWebSocketCleanly(liveWs, `reconnect_${reason}`);
            liveWs = null;
        }

        // เพิ่ม sessionEpoch ทุกครั้งที่สลับท่อ/ต่อสายใหม่ เพื่อกั้นไม่ให้ toolCallChain ของท่อเก่าที่ตายแล้วยิง toolResponse เข้าท่อใหม่
        sessionEpoch++;
        const nextEpoch = sessionEpoch;
        if (deferredClientPromptAfterTools && !pendingTopicCueAfterConnect) {
            pendingTopicCueAfterConnect = deferredClientPromptAfterTools;
        }
        deferredClientPromptAfterTools = '';
        pendingToolCallCount = 0;
        isServerTurnGenerating = false;
        isInteractionInProgress = false;
        bargeInHoldUntilMs = 0;
        cancelledToolCallIds.clear();

        reconnectAttemptCount++;
        isReconnecting = true;
        isLiveConnected = false;
        isLiveConnecting = false;
        updateVoiceDockStatusUI();

        const baseDelay = reason.startsWith('goaway')
            ? 120
            : Math.min(5000, 600 * Math.pow(1.65, reconnectAttemptCount - 1));
        const waitMs = navigator.onLine === false ? Math.max(2500, baseDelay) : baseDelay;

        reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            if (!isUserSessionActive || nextEpoch !== sessionEpoch) return;
            const apiKey = getGroupApiKey();
            if (!apiKey) {
                stopPeaLiveVoiceSession(true);
                return;
            }
            openLiveSessionWithFailover(apiKey, nextEpoch).catch((err) => {
                if (!isUserSessionActive || nextEpoch !== sessionEpoch) return;
                if (err?.isInvalidKey) return;
                reconnectLiveSessionSeamlessly('retry_after_fail');
            });
        }, waitMs);
    }

    async function openLiveSessionWithFailover(apiKey, myEpoch) {
        isLiveConnecting = true;
        updateVoiceDockStatusUI();

        const keyTag = String(apiKey || '').slice(-10);
        const candidates = await resolveLiveModelsForKey(apiKey);
        let lastErr = null;

        for (const modelName of candidates) {
            if (myEpoch !== sessionEpoch || !isUserSessionActive) return;
            try {
                if (liveWs) disposeWebSocketCleanly(liveWs, 'switching_model');
                await connectSingleModelAttempt(apiKey, modelName, myEpoch);
                return;
            } catch (err) {
                lastErr = err;
                const cls = classifyWsServerErrorReason(err?.wsReason || err?.message || '');
                if (cls.isInvalidKey || err?.isInvalidKey) {
                    stopPeaLiveVoiceSession(true);
                    safeToast('❌ Gemini API Key ไม่ถูกต้องหรือถูกจำกัดสิทธิ์');
                    openKeySetupModalFallback();
                    err.isInvalidKey = true;
                    throw err;
                }
                if (cls.isModelNotFound) {
                    unsupportedLiveModels.add(`${keyTag}:${modelName}`);
                    continue;
                }
                if (/resumption|handle/i.test(String(err?.wsReason || ''))) {
                    clearResumptionHandleState();
                    try {
                        await connectSingleModelAttempt(apiKey, modelName, myEpoch);
                        return;
                    } catch (e2) {
                        lastErr = e2;
                    }
                }
            }
        }

        isLiveConnecting = false;
        updateVoiceDockStatusUI();
        throw lastErr || new Error('ไม่พบโมเดล Gemini Live ที่พร้อมใช้งานในขณะนี้');
    }

    // ========================================================================
    // 7. ฟังก์ชันควบคุมหลัก & UI Floating Dock (แยกปุ่มตามหน้า + JS Login Guard)
    // ========================================================================
    async function startPeaLiveVoiceSession(options = {}) {
        if (!isLoggedIn()) {
            safeToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานผู้ช่วยเสียงสดค่ะ');
            return;
        }
        const acc = getVoiceAccessProfile();
        if (!acc.canAccessCurrentPage) {
            safeToast('🔒 บัญชีช่างเทคนิคมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่างภาคสนามเท่านั้นค่ะ');
            return;
        }

        const apiKey = getGroupApiKey();
        if (!apiKey) {
            safeToast(`🔑 กรุณาตั้งค่า Gemini API Key ประจำกลุ่ม (${getActiveVoiceGroup()}) ก่อนเริ่มคุยสดค่ะ`);
            openKeySetupModalFallback();
            return;
        }

        const gcState = window.__peaGroupCallState;
        if (gcState && gcState.inCall && !gcState.isMuted) {
            safeToast('📞 สายโทรกลุ่มยังเปิดไมค์อยู่ เสียงพูดคุยกับ AI อาจดังเข้าห้องโทรกลุ่มด้วยค่ะ');
        }

        lastKnownGroupApiKey = apiKey;
        lastKnownScopeLabel = getVoiceScopeDisplayLabel();
        lastKnownUserRole = acc.role;
        lastKnownPageKind = acc.pageKind;
        lastKnownLoggedInState = true;

        if (options.autoFullPresent) {
            pendingAutoPresentAfterConnect = true;
        } else if (options.initialTopic) {
            pendingTopicCueAfterConnect = String(options.initialTopic);
        }

        if (isUserSessionActive && (isLiveConnected || isLiveConnecting || isReconnecting)) {
            if (!isVoiceScreenWakeLockHeld()) {
                acquireVoiceScreenWakeLock('session_start').catch(() => {});
            }
            if (isLiveConnected && liveWs && liveWs.readyState === WebSocket.OPEN) {
                if (pendingAutoPresentAfterConnect) {
                    pendingAutoPresentAfterConnect = false;
                    setDockMinimized(true);
                    sendClientTextPrompt(buildAutoFullPresentationPrompt());
                } else if (pendingTopicCueAfterConnect) {
                    const t = pendingTopicCueAfterConnect;
                    pendingTopicCueAfterConnect = '';
                    sendClientTextPrompt(t);
                }
            } else if (pendingAutoPresentAfterConnect) {
                // หากยังกำลังหมุนเชื่อมต่ออยู่ ให้คงค่า pendingAutoPresentAfterConnect ไว้รอส่งทันทีเมื่อ setupComplete
                setDockMinimized(true);
            }
            return;
        }

        sessionEpoch++;
        const myEpoch = sessionEpoch;
        if (goAwaySwapTimer) {
            clearTimeout(goAwaySwapTimer);
            goAwaySwapTimer = null;
        }
        pendingGoAwayReconnect = false;
        isUserSessionActive = true;
        isMicMuted = false;
        hasGreetedInSession = false;
        reconnectAttemptCount = 0;
        seamlessRenewCount = 0;
        bargeInHoldUntilMs = 0;
        cancelledToolCallIds.clear();

        ensureOutputAudioContext();
        acquireVoiceScreenWakeLock('session_start').catch(() => {});
        startFrozenAudioWatchdog();
        updateVoiceDockStatusUI();

        try {
            await initMicrophonePipeline();
            if (myEpoch !== sessionEpoch || !isUserSessionActive) return;
            await openLiveSessionWithFailover(apiKey, myEpoch);
            startVisualizerLoop();
        } catch (err) {
            if (myEpoch === sessionEpoch) {
                stopPeaLiveVoiceSession(true);
                if (!err?.isInvalidKey) {
                    safeToast(`⚠️ เริ่มระบบเสียงสดไม่สำเร็จ: ${err?.message || 'กรุณาลองใหม่อีกครั้ง'}`);
                }
            }
        }
    }

    function stopPeaLiveVoiceSession(silent = false) {
        sessionEpoch++;
        isUserSessionActive = false;
        isLiveConnected = false;
        isLiveConnecting = false;
        isReconnecting = false;
        pendingGoAwayReconnect = false;
        pendingAutoPresentAfterConnect = false;
        pendingScreenSharePromptAfterConnect = false;
        pendingTopicCueAfterConnect = '';
        deferredClientPromptAfterTools = '';
        hasGreetedInSession = false;
        pendingToolCallCount = 0;
        isServerTurnGenerating = false;
        isInteractionInProgress = false;
        bargeInHoldUntilMs = 0;
        handoverAudioRingBuffer.length = 0;
        cancelledToolCallIds.clear();

        [reconnectTimer, restartSessionTimer, goAwaySwapTimer, playbackIdleWatchdogTimer].forEach(t => {
            if (t) clearTimeout(t);
        });
        if (frozenAudioCheckTimer) clearInterval(frozenAudioCheckTimer);
        reconnectTimer = restartSessionTimer = goAwaySwapTimer = playbackIdleWatchdogTimer = frozenAudioCheckTimer = null;

        stopVoiceAutoScroll();
        stopAiAudioPlaybackImmediately();
        teardownMicrophonePipeline();
        stopPeaLiveScreenShare(true);
        releaseVoiceScreenWakeLock();

        if (liveWs) {
            disposeWebSocketCleanly(liveWs, 'user_stopped');
            liveWs = null;
        }
        if (visualizerAnimId) {
            cancelAnimationFrame(visualizerAnimId);
            visualizerAnimId = null;
        }

        closePeaLivePublicRadarPreview();
        if (!silent && openedSubToolModalByVoice) {
            closePeaVoiceSubToolModal();
        }
        closeVoiceOpenedPmDraftOnly();
        if (openedPmCalendarByVoice) {
            openedPmCalendarByVoice = false;
            const calModal = document.getElementById('pmCalendarModal');
            if (calModal) calModal.style.zIndex = '';
            window.closePmCalendarModal?.();
        }
        closeVoiceOpenedLeftDockIfNeeded();

        updateVoiceDockStatusUI();
        if (!silent) safeToast('🛑 จบการสนทนาเสียงสดและคืนค่าหน้าจอเรียบร้อยแล้วค่ะ');
    }

    function togglePeaLiveMicMute() {
        if (!isUserSessionActive) {
            startPeaLiveVoiceSession();
            return;
        }
        isMicMuted = !isMicMuted;
        if (isMicMuted && liveWs && liveWs.readyState === WebSocket.OPEN && isLiveConnected && !isLegacy20LiveModel(activeConnectedModel)) {
            try { liveWs.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } })); } catch (e) {}
        }
        updateVoiceDockStatusUI();
        safeToast(isMicMuted ? '🔇 ปิดไมค์ชั่วคราว (น้องพีอายังบรรยายต่อได้ค่ะ)' : '🎙️ เปิดไมค์รับเสียงพูดแล้วค่ะ');
    }

    function switchPeaFemaleVoice(voiceId) {
        if (!FEMALE_VOICE_PROFILES[voiceId] || voiceId === selectedFemaleVoice) return;
        selectedFemaleVoice = voiceId;
        try { localStorage.setItem(VOICE_PREF_STORAGE_KEY, voiceId); } catch (e) {}
        clearResumptionHandleState();
        updateVoiceDockStatusUI();

        if (isUserSessionActive) {
            const curKey = getGroupApiKey();
            if (!curKey) {
                stopPeaLiveVoiceSession(false);
                openKeySetupModalFallback();
                return;
            }
            safeToast(`🌸 สลับเป็นเสียง ${FEMALE_VOICE_PROFILES[voiceId].label} กำลังเชื่อมต่อใหม่...`);
            if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
            if (goAwaySwapTimer) { clearTimeout(goAwaySwapTimer); goAwaySwapTimer = null; }
            pendingGoAwayReconnect = false;
            if (liveWs) { disposeWebSocketCleanly(liveWs, 'switch_voice'); liveWs = null; }
            sessionEpoch++;
            const currentEpoch = sessionEpoch;
            isLiveConnected = false;
            isServerTurnGenerating = false;
            isInteractionInProgress = false;
            pendingToolCallCount = 0;
            reconnectAttemptCount = 0;
            bargeInHoldUntilMs = 0;
            deferredClientPromptAfterTools = '';
            cancelledToolCallIds.clear();
            stopAiAudioPlaybackImmediately();
            openLiveSessionWithFailover(curKey, currentEpoch).catch((err) => {
                if (isUserSessionActive && currentEpoch === sessionEpoch && !err?.isInvalidKey) {
                    reconnectLiveSessionSeamlessly('voice_switch_retry');
                }
            });
        }
    }

    function sendPeaVoiceQuickTopic(topicPrompt, minimizeAfter = true) {
        if (!isLoggedIn()) {
            safeToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานผู้ช่วยเสียงสดค่ะ');
            return;
        }
        const acc = getVoiceAccessProfile();
        if (!acc.canAccessCurrentPage) {
            safeToast('🔒 บัญชีช่างเทคนิคมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่างภาคสนามเท่านั้นค่ะ');
            return;
        }
        if (minimizeAfter) setDockMinimized(true);
        if (!isUserSessionActive) {
            startPeaLiveVoiceSession({ initialTopic: topicPrompt });
            return;
        }
        sendClientTextPrompt(topicPrompt);
    }

    function startPeaAutoFullPresentation() {
        if (!isLoggedIn()) {
            safeToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานผู้ช่วยเสียงสดค่ะ');
            return;
        }
        const acc = getVoiceAccessProfile();
        if (!acc.canAccessCurrentPage) {
            safeToast('🔒 บัญชีช่างเทคนิคมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่างภาคสนามเท่านั้นค่ะ');
            return;
        }
        setDockMinimized(true);
        if (!isUserSessionActive || !isLiveConnected || !liveWs || liveWs.readyState !== WebSocket.OPEN) {
            startPeaLiveVoiceSession({ autoFullPresent: true });
            return;
        }
        sendClientTextPrompt(buildAutoFullPresentationPrompt());
    }

    function buildFocusedCurrentScreenPrompt(det, isManualSwitch = false) {
        const acc = getVoiceAccessProfile();
        const viewerClause = acc.isReadOnlyViewer
            ? ' (บรรยายในมุมมองผู้สำรวจ ดูข้อมูลอย่างเดียว ไม่ชวนกดบันทึกหรือแก้ไขข้อมูลจริง)'
            : '';
        const hiText = Array.isArray(det.visibleHighlights) && det.visibleHighlights.length > 0
            ? ` ข้อมูลจริงที่แสดงอยู่บนหน้าจอตอนนี้คือ: ${det.visibleHighlights.join(' | ')}.`
            : '';

        if (isManualSwitch) {
            return `ขณะนี้ผู้ใช้งานเพิ่งคลิกสลับหน้าจอด้วยตนเองมาเปิดดู "${det.screenLabelTh}" ค่ะ${hiText} ช่วยหยุดบทพูดหน้าเดิมแล้วเปลี่ยนมาบรรยายแนะนำเฉพาะหน้าจอ "${det.screenLabelTh}" ที่กำลังเปิดอยู่ตรงหน้านี้ให้สอดคล้องกับสายตาผู้ชมทันที โดยไม่ต้องสลับหนีไปหน้าอื่นและห้ามพูดชื่อไฟล์โค้ดค่ะ${viewerClause}`;
        }
        return `ขณะนี้ผู้ใช้งานกำลังเปิดดูหน้าจอ "${det.screenLabelTh}" อยู่ค่ะ${hiText} ช่วยเรียก getCurrentScreenState หรืออ้างอิงข้อมูลหน้าจอนี้ แล้วบรรยายพรีเซนต์จุดเด่นและวิธีใช้งานเฉพาะหน้าจอ "${det.screenLabelTh}" ที่เปิดอยู่ตรงหน้านี้ให้ตรงกับภาพบนจอ 100% โดยห้ามสลับหนีไปแท็บอื่นและห้ามพูดชื่อไฟล์โค้ดค่ะ${viewerClause}`;
    }

    function presentCurrentDetectedScreen() {
        if (!isLoggedIn()) {
            safeToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานผู้ช่วยเสียงสดค่ะ');
            return;
        }
        const acc = getVoiceAccessProfile();
        if (!acc.canAccessCurrentPage) {
            safeToast('🔒 บัญชีช่างเทคนิคมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่างภาคสนามเท่านั้นค่ะ');
            return;
        }
        const det = detectCurrentVisibleScreenState();
        lastDetectedScreenId = det.screenId;
        lastAutoSyncedScreenId = det.screenId;
        updateVoiceDockScreenBadgeUI(det);
        safeToast(`🎯 กำลังบรรยายหน้าจอปัจจุบัน: ${det.shortBadgeTh}`);
        sendPeaVoiceQuickTopic(buildFocusedCurrentScreenPrompt(det, false), true);
    }

    function togglePeaVoiceAutoScreenSync() {
        isAutoFollowScreenEnabled = !isAutoFollowScreenEnabled;
        try {
            localStorage.setItem(AUTO_SCREEN_SYNC_PREF_KEY, isAutoFollowScreenEnabled ? '1' : '0');
        } catch (e) {}
        updateVoiceDockScreenBadgeUI();
        safeToast(isAutoFollowScreenEnabled
            ? '👁️ เปิดซิงค์หน้าจออัตโนมัติ: คลิกเปิดหน้าไหน น้องพีอาจะบรรยายหน้านั้นตามทันทีค่ะ'
            : '⏸️ ปิดซิงค์ตามการคลิกหน้าจออัตโนมัติชั่วคราวค่ะ');
    }

    function updateVoiceDockScreenBadgeUI(detectedOpt) {
        const det = detectedOpt || detectCurrentVisibleScreenState();
        if (det && det.screenId) {
            lastDetectedScreenId = det.screenId;
        }
        const badgeEl = document.getElementById('peaVoiceDetectedScreenBadge');
        if (badgeEl && det) {
            badgeEl.textContent = det.shortBadgeTh;
            badgeEl.title = det.screenLabelTh;
        }
        const syncBtn = document.getElementById('peaVoiceAutoSyncToggleBtn');
        if (syncBtn) {
            syncBtn.textContent = isAutoFollowScreenEnabled
                ? '👁️ ซิงค์ตามจออัตโนมัติ: เปิด'
                : '⏸️ ซิงค์ตามจออัตโนมัติ: ปิด';
            syncBtn.setAttribute('aria-pressed', isAutoFollowScreenEnabled ? 'true' : 'false');
            syncBtn.className = isAutoFollowScreenEnabled
                ? 'px-2.5 py-1.5 rounded-xl text-[10px] font-extrabold bg-cyan-500/25 hover:bg-cyan-500/35 text-cyan-100 border border-cyan-300/45 transition shrink-0'
                : 'px-2.5 py-1.5 rounded-xl text-[10px] font-bold bg-white/10 hover:bg-white/20 text-slate-300 border border-white/15 transition shrink-0';
        }
    }

    function evaluateDetectedScreenChange(fromTrustedUserAction = false) {
        const prevScreenId = lastDetectedScreenId;
        const det = detectCurrentVisibleScreenState();
        updateVoiceDockScreenBadgeUI(det);

        if (!prevScreenId) {
            lastAutoSyncedScreenId = det.screenId;
            return;
        }
        if (det.screenId === prevScreenId && det.screenId === lastAutoSyncedScreenId) {
            return;
        }

        const now = Date.now();
        const userInitiatedRecently = fromTrustedUserAction || (now - lastTrustedUserOutsideDockAtMs < 1800);
        if (!isAutoFollowScreenEnabled || !isUserSessionActive || !isLiveConnected) return;
        if (isProgrammaticVoiceNavInProgress || pendingToolCallCount > 0) return;
        if (now - lastProgrammaticNavAtMs < 1800) return;
        if (!userInitiatedRecently) return;

        if (manualScreenSyncTimer) clearTimeout(manualScreenSyncTimer);
        manualScreenSyncTimer = setTimeout(() => {
            manualScreenSyncTimer = null;
            if (!isAutoFollowScreenEnabled || !isUserSessionActive || !isLiveConnected) return;
            if (isProgrammaticVoiceNavInProgress || pendingToolCallCount > 0) return;
            if (Date.now() - lastProgrammaticNavAtMs < 1800) return;
            const latest = detectCurrentVisibleScreenState();
            updateVoiceDockScreenBadgeUI(latest);
            if (!latest.screenId || latest.screenId === lastAutoSyncedScreenId) return;
            lastAutoSyncedScreenId = latest.screenId;
            safeToast(`👁️ ซิงค์บทบรรยายตามหน้าจอ: ${latest.shortBadgeTh}`);
            sendClientTextPrompt(buildFocusedCurrentScreenPrompt(latest, true));
        }, 720);
    }

    // ========================================================================
    // ระบบหลบปุ่มบันทึกของหน้าต่าง Modal อัตโนมัติ (เช่น เพิ่มหมุดแผนงานบำรุงรักษาใหม่) + ลากย้ายปุ่มได้
    // ========================================================================
    const VOICE_DOCK_POS_STORAGE_KEY = 'elec_pea_voice_dock_pos_v1';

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

    let userManualDockPos = loadSavedVoiceDockPos(); // { rightPx, bottomPx } จำตำแหน่งที่ผู้ใช้ลากวางถาวร

    const MODAL_CLEARANCE_SELECTORS = [
        '#peaGpsMapPickerModal',
        '#peaUniversalGpsPickerModal',
        '#peaBarcodeScannerModal.pea-scan-open',
        '#peaPinMainlineFuseModal',
        '#peaSystemManageDrawer',
        '#pmFormMiniMapWrap.fixed',
        '#peaGlobalOmniboxModal',
        '#pmPlanFormModal',
        '#inspectModal',
        '#pmAlertPopupModal',
        '#pmLineSummaryModal',
        '#pmPublicAnnounceModal',
        '#pmLiveRadarStatusModal',
        '#pmLineShareReadyModal',
        '#pmAiKeyConfigModal',
        '#pmPhotoLightboxModal',
        '#equipPinModal',
        '#scadaNodeConfigModal',
        '#scadaLotoPromptModal',
        '#scadaSimPlanModal',
        '#scadaColorPaletteModal',
        '#stationModal',
        '#issueModal',
        '#tambonModal',
        '#apiKeyModal',
        '#meterLinkModal',
        '#backupModal',
        '#caModal',
        '#stripWordsModal',
        '#scadaCadImportModal',
        '#userManageModal',
        '#onlineUsersModal',
        '#peaGroupCallModal',
        '#peaGridSafetyModal',
        '#peaCriticalImpactAlertModal',
        '#peaKytModal',
        '#peaDutyRosterModal',
        '#peaGasStudioModal',
        '#peaGasConfirmModal',
        '#peaScadaEngAuditModal',
        '#peaLinePatrolModal',
        '#peaShiftHandoverModal',
        '#customAlertModal',
        '#customConfirmModal',
        '#customPromptModal'
    ];

    function collectVisibleModalBottomObstacleRects() {
        const rects = [];
        const activeIds = [];

        for (const sel of MODAL_CLEARANCE_SELECTORS) {
            const modalEl = document.querySelector(sel);
            if (!isDomElementVisibleNow(modalEl)) continue;
            activeIds.push(sel);

            const dialogEl = modalEl.firstElementChild || modalEl;
            const dRect = dialogEl.getBoundingClientRect();
            if (dRect.width <= 0 || dRect.height <= 0) continue;

            // เก็บกรอบแถบท้ายของ Modal (ที่มีปุ่มบันทึก/ยกเลิก เช่น #pmSaveSubmitBtn)
            const lastChild = dialogEl.lastElementChild;
            if (lastChild && lastChild !== dialogEl.firstElementChild) {
                const fRect = lastChild.getBoundingClientRect();
                if (fRect.width > 0 && fRect.height > 0 && fRect.height <= 130 && fRect.bottom >= dRect.bottom - 30) {
                    rects.push({ left: fRect.left, top: fRect.top, right: fRect.right, bottom: fRect.bottom });
                    continue;
                }
            }
            rects.push({
                left: dRect.left,
                top: Math.max(dRect.top, dRect.bottom - 72),
                right: dRect.right,
                bottom: dRect.bottom
            });
        }

        // ปุ่มจิ้มปักหมุดแผนใหม่มุมขวาล่างในแท็บแผนที่ของปฏิทิน PM แผงควบคุม SCADA ด้านล่าง และแถบสลับกลับบนมือถือ
        [
            '#pmCalendarModal:not(.hidden) #pmCalendarMapPanel:not(.hidden) #btnCalMapDropPin',
            '.pm-pin-drop-banner',
            '#mobileScadaReturnBar:not(.hidden)',
            '#scadaDrawActivePanel:not(.hidden)',
            '#scadaMoveWirePanel:not(.hidden)',
            '#scadaMovePinPanel:not(.hidden)',
            '#scadaFaultLocatorPanel:not(.hidden)',
            '#scadaTieAdvisorPanel:not(.hidden)'
        ].forEach(extraSel => {
            const el = document.querySelector(extraSel);
            if (!isDomElementVisibleNow(el)) return;
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) {
                activeIds.push(extraSel);
                rects.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
            }
        });

        return { rects, signature: activeIds.join('|') };
    }

    function computeSafeDockBottomFromObstacles(vw, vh, dockW, dockH, rightPx, obstacleRects) {
        const defaultBottom = 12;
        const clearance = 10;
        if (!(vw > 0 && vh > 0 && dockW > 0 && dockH > 0)) return defaultBottom;

        let candidateBottom = defaultBottom;
        const dockLeft = vw - rightPx - dockW;
        const dockRight = vw - rightPx;

        for (let pass = 0; pass < 4; pass++) {
            const dockBottomY = vh - candidateBottom;
            const dockTopY = dockBottomY - dockH;
            let highestBlockingTop = null;

            for (const r of obstacleRects) {
                if (!r || r.right <= r.left || r.bottom <= r.top) continue;
                const horizOverlap = dockLeft < r.right + clearance && dockRight > r.left - clearance;
                const vertOverlap = dockTopY < r.bottom + clearance && dockBottomY > r.top - clearance;
                if (horizOverlap && vertOverlap) {
                    if (highestBlockingTop === null || r.top < highestBlockingTop) {
                        highestBlockingTop = r.top;
                    }
                }
            }
            if (highestBlockingTop === null) break;
            const nextBottom = Math.ceil(vh - highestBlockingTop + clearance);
            if (nextBottom <= candidateBottom) break;
            candidateBottom = nextBottom;
        }

        const maxAllowedBottom = Math.max(defaultBottom, vh - dockH - 12);
        return Math.min(maxAllowedBottom, Math.max(defaultBottom, candidateBottom));
    }

    function cleanupStaleVoiceModalOverridesIfHidden() {
        const calModal = document.getElementById('pmCalendarModal');
        if (calModal && !isDomElementVisibleNow(calModal)) {
            if (calModal.style.zIndex) calModal.style.zIndex = '';
            openedPmCalendarByVoice = false;
            document.getElementById('peaVoiceDemoPmPreviewCard')?.remove();
        }
        const formModal = document.getElementById('pmPlanFormModal');
        if (formModal && !isDomElementVisibleNow(formModal)) {
            if (formModal.style.zIndex) formModal.style.zIndex = '';
            if (formModal.dataset?.voiceEditingPlanId) delete formModal.dataset.voiceEditingPlanId;
            if (formModal.dataset?.voiceManualExistingEdit) delete formModal.dataset.voiceManualExistingEdit;
            if (formModal.dataset?.voiceDemoDraft) delete formModal.dataset.voiceDemoDraft;
        }
        const annModal = document.getElementById('pmPublicAnnounceModal');
        if (annModal && !isDomElementVisibleNow(annModal)) {
            if (annModal.style.zIndex) annModal.style.zIndex = '';
            if (annModal.dataset?.voiceDemoFallback) delete annModal.dataset.voiceDemoFallback;
        }
        const pmKeyModal = document.getElementById('pmAiKeyConfigModal');
        if (pmKeyModal && !isDomElementVisibleNow(pmKeyModal) && pmKeyModal.style.zIndex) {
            pmKeyModal.style.zIndex = '';
        }
        const mainKeyModal = document.getElementById('apiKeyModal');
        if (mainKeyModal && !isDomElementVisibleNow(mainKeyModal) && mainKeyModal.style.zIndex) {
            mainKeyModal.style.zIndex = '';
        }
    }

    function isBlockingSystemModalOpen() {
        return isDomElementVisibleNow(document.getElementById('peaGasStudioModal')) ||
            isDomElementVisibleNow(document.getElementById('peaGasConfirmModal'));
    }

    function shouldHideFullVoiceDock(acc, loggedNow) {
        const activeSession = Boolean(isUserSessionActive || isLiveConnecting);
        if (!loggedNow || !acc.canAccessCurrentPage || isBootSplashBlocking()) return true;
        if (!activeSession && isBlockingSystemModalOpen()) return true;
        return false;
    }

    function syncVoiceDockModalClearance() {
        cleanupStaleVoiceModalOverridesIfHidden();
        const dock = document.getElementById('peaLiveVoiceDock');
        if (!dock) return;
        const acc = getVoiceAccessProfile();
        const loggedNow = isLoggedIn();
        const activeSession = Boolean(isUserSessionActive || isLiveConnecting);
        dock.setAttribute('data-pea-voice-session-active', activeSession ? '1' : '0');
        const hideNow = shouldHideFullVoiceDock(acc, loggedNow);
        if (dock.classList.contains('hidden') !== hideNow) {
            dock.classList.toggle('hidden', hideNow);
        }
        if (hideNow) return;

        const vw = window.innerWidth || document.documentElement.clientWidth || 0;
        const vh = window.innerHeight || document.documentElement.clientHeight || 0;
        const { rects } = collectVisibleModalBottomObstacleRects();

        // เมื่อกางการ์ดเมนูเต็ม หากผู้ใช้เคยลากปุ่มไปวางไว้ ให้ยึดตำแหน่งที่ผู้ใช้ลากวาง (กันล้นขอบจอ) ไม่เด้งกลับมุมขวาล่าง
        if (!isDockMinimized) {
            if (userManualDockPos && vw > 0 && vh > 0) {
                const expEl = document.getElementById('peaVoiceExpandedCard') || dock;
                const expRect = expEl.getBoundingClientRect();
                const expW = Math.max(300, Math.round(expRect.width || 378));
                const expH = Math.max(220, Math.round(expRect.height || 460));
                const clampedExpRight = Math.max(8, Math.min(Math.max(8, vw - expW - 8), userManualDockPos.rightPx));
                const clampedExpBottom = Math.max(12, Math.min(Math.max(12, vh - expH - 12), userManualDockPos.bottomPx));
                dock.style.right = `${clampedExpRight}px`;
                dock.style.bottom = `${clampedExpBottom}px`;
                return;
            }
            dock.style.bottom = '12px';
            dock.style.right = '12px';
            return;
        }

        const fabEl = document.getElementById('peaVoiceFloatingBar') || dock;
        const fabRect = fabEl.getBoundingClientRect();
        const dockW = Math.max(175, Math.round(fabRect.width || 215));
        const dockH = Math.max(38, Math.round(fabRect.height || 42));

        if (userManualDockPos) {
            const clampedRight = Math.max(8, Math.min(Math.max(8, vw - dockW - 8), userManualDockPos.rightPx));
            const clampedBottom = Math.max(12, Math.min(Math.max(12, vh - dockH - 12), userManualDockPos.bottomPx));
            dock.style.right = `${clampedRight}px`;
            dock.style.bottom = `${clampedBottom}px`;
            return;
        }

        dock.style.right = '12px';
        if (rects.length === 0) {
            dock.style.bottom = '12px';
            return;
        }

        const safeBottom = computeSafeDockBottomFromObstacles(vw, vh, dockW, dockH, 12, rects);
        dock.style.bottom = `${safeBottom}px`;
    }

    function bindFloatingDockDragSupport(dock) {
        if (!dock || dock._peaDragBound) return;
        dock._peaDragBound = true;

        let dragState = null;
        let suppressNextClick = false;

        dock.addEventListener('click', (ev) => {
            if (suppressNextClick) {
                suppressNextClick = false;
                ev.preventDefault();
                ev.stopPropagation();
            }
        }, true);

        dock.addEventListener('pointerdown', (ev) => {
            if (ev.button !== undefined && ev.button !== 0) return;
            if (!isDockMinimized) {
                const headerEl = ev.target?.closest?.('#peaVoiceExpandedDragHeader');
                if (!headerEl || ev.target?.closest?.('button, a, input, select, textarea')) return;
            }
            const rect = dock.getBoundingClientRect();
            const vw = window.innerWidth || document.documentElement.clientWidth || 0;
            const vh = window.innerHeight || document.documentElement.clientHeight || 0;
            dragState = {
                pointerId: ev.pointerId,
                startX: ev.clientX,
                startY: ev.clientY,
                startRight: Math.max(8, vw - rect.right),
                startBottom: Math.max(12, vh - rect.bottom),
                width: rect.width || (isDockMinimized ? 215 : 378),
                height: rect.height || (isDockMinimized ? 42 : 460),
                moved: false
            };
        }, { passive: true });

        window.addEventListener('pointermove', (ev) => {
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
            const nextRight = Math.round(Math.max(8, Math.min(Math.max(8, vw - dragState.width - 8), dragState.startRight - dx)));
            const nextBottom = Math.round(Math.max(12, Math.min(Math.max(12, vh - dragState.height - 12), dragState.startBottom - dy)));
            userManualDockPos = {
                rightPx: nextRight,
                bottomPx: nextBottom
            };
            dock.setAttribute('data-pea-manual-pos', '1');
            dock.style.transition = 'none';
            dock.style.right = `${nextRight}px`;
            dock.style.bottom = `${nextBottom}px`;
            if (firstMove) saveVoiceDockPos(userManualDockPos);
        }, { passive: true });

        const finishDrag = (ev) => {
            if (!dragState || (ev && ev.pointerId !== undefined && ev.pointerId !== dragState.pointerId)) return;
            const ptrId = dragState.pointerId;
            const didMove = dragState.moved;
            dragState = null;
            try {
                if (dock.hasPointerCapture?.(ptrId)) dock.releasePointerCapture(ptrId);
            } catch (e) {}
            if (didMove) {
                if (userManualDockPos) saveVoiceDockPos(userManualDockPos);
                suppressNextClick = true;
                setTimeout(() => { suppressNextClick = false; }, 240);
            }
            dock.style.transition = '';
        };
        window.addEventListener('pointerup', finishDrag, { passive: true });
        window.addEventListener('pointercancel', finishDrag, { passive: true });
    }

    function scheduleScreenStateCheck(fromTrustedUserAction = false) {
        if (screenCheckRafPending) return;
        screenCheckRafPending = true;
        setTimeout(() => {
            screenCheckRafPending = false;
            syncVoiceDockModalClearance();
            evaluateDetectedScreenChange(fromTrustedUserAction);
        }, 32);
    }

    function attachIframeScreenHooksIfNeeded() {
        if (typeof window.openInspectModal === 'function' && !window.openInspectModal._peaVoiceKeyTrackerWrapped) {
            const origOpenInspect = window.openInspectModal;
            const wrappedOpenInspect = function(key, jobType) {
                const ret = origOpenInspect.apply(this, arguments);
                try {
                    const m = document.getElementById('inspectModal');
                    if (m && key) {
                        m.dataset.voiceEditingJobKey = String(key);
                        m.dataset.voiceEditingJobType = String(jobType || 'outage');
                    }
                } catch (e) {}
                return ret;
            };
            wrappedOpenInspect._peaVoiceKeyTrackerWrapped = true;
            window.openInspectModal = wrappedOpenInspect;
        }

        ['leftBrowserIframe', 'peaVoiceSubToolIframe'].forEach(iframeId => {
            const iframe = document.getElementById(iframeId);
            if (!iframe) return;
            if (!iframe._peaLoadHookBound) {
                iframe._peaLoadHookBound = true;
                iframe.addEventListener('load', () => {
                    attachIframeScreenHooksIfNeeded();
                    scheduleScreenStateCheck(false);
                }, { passive: true });
            }
            try {
                const subDoc = iframe.contentWindow?.document;
                if (!subDoc || !subDoc.body) return;
                const subHref = String(iframe.contentWindow?.location?.href || '');
                const rawSrc = String(iframe.getAttribute('src') || '');
                if (subHref === 'about:blank' && (!rawSrc || rawSrc === 'about:blank')) return;
                if (hookedIframeDocs && hookedIframeDocs.has(subDoc)) return;
                if (hookedIframeDocs) hookedIframeDocs.add(subDoc);
                ['pointerdown', 'click', 'keydown'].forEach(evName => {
                    subDoc.addEventListener(evName, (ev) => {
                        if (!ev.isTrusted) return;
                        lastTrustedUserOutsideDockAtMs = Date.now();
                        setTimeout(() => scheduleScreenStateCheck(true), 120);
                    }, { passive: true, capture: true });
                });
                if (typeof MutationObserver !== 'undefined') {
                    const subObs = new MutationObserver(() => scheduleScreenStateCheck(false));
                    subObs.observe(subDoc.body, { attributes: true, attributeFilter: ['class', 'style'], subtree: true });
                }
            } catch (e) {}
        });
    }

    function bindLiveDomScreenWatcher() {
        if (domScreenObserverBound) return;
        domScreenObserverBound = true;

        ['pointerdown', 'click', 'keydown'].forEach(evName => {
            window.addEventListener(evName, (ev) => {
                if (!ev.isTrusted) return;
                const dock = document.getElementById('peaLiveVoiceDock');
                if (dock && ev.target && dock.contains(ev.target)) return;
                lastTrustedUserOutsideDockAtMs = Date.now();
                setTimeout(() => scheduleScreenStateCheck(true), 110);
            }, { passive: true, capture: true });
        });

        ['resize', 'orientationchange'].forEach(evName => {
            window.addEventListener(evName, () => scheduleScreenStateCheck(false), { passive: true });
        });

        if (typeof MutationObserver !== 'undefined' && document.body) {
            const isOnlyInsideVoiceDock = (records) => {
                const dock = document.getElementById('peaLiveVoiceDock');
                if (!dock || !Array.isArray(records) || records.length === 0) return false;
                return records.every(r => r && r.target && r.target !== dock && dock.contains(r.target));
            };
            const obs = new MutationObserver((records) => {
                if (isOnlyInsideVoiceDock(records)) return;
                scheduleScreenStateCheck(false);
            });
            obs.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'], subtree: true });
            const bodyChildObs = new MutationObserver((records) => {
                if (isOnlyInsideVoiceDock(records)) return;
                scheduleScreenStateCheck(false);
            });
            bodyChildObs.observe(document.body, { childList: true });
        }

        attachIframeScreenHooksIfNeeded();
    }

    function clearPeaVoiceConversationMemory() {
        clearResumptionHandleState();
        safeToast('🧹 ล้างความจำบทสนทนาเดิมเรียบร้อยแล้วค่ะ');
    }

    function setDockMinimized(minimized) {
        isDockMinimized = Boolean(minimized);
        const panel = document.getElementById('peaVoiceExpandedCard');
        const fabWrap = document.getElementById('peaVoiceFloatingBar');
        if (panel) panel.classList.toggle('hidden', isDockMinimized);
        if (fabWrap) fabWrap.classList.toggle('hidden', !isDockMinimized);
        updateVoiceDockStatusUI();
        syncVoiceDockModalClearance();
    }

    function togglePeaLiveVoiceDock() {
        if (!isLoggedIn()) {
            safeToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานผู้ช่วยเสียงสดค่ะ');
            return;
        }
        setDockMinimized(!isDockMinimized);
    }

    function updateMemoryBadgeUI() {
        const el = document.getElementById('peaVoiceMemBadge');
        if (!el) return;
        const hasMem = Boolean(loadValidResumptionState());
        const baseLabel = hasMem ? '🧠 จำบทสนทนาต่อเนื่อง' : '✨ เซสชันใหม่';
        const wakeSuffix = (isUserSessionActive && isVoiceScreenWakeLockHeld()) ? ' • 🔆 จอไม่ดับ' : '';
        el.textContent = baseLabel + wakeSuffix;
    }

    function buildQuickTopicButtonsHtml(acc) {
        const explainAllBtn = `
            <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยอธิบายภาพรวมระบบทั้งหมดแยกเป็น 8 หมวดหลักให้ฟังแบบกระชับเข้าใจง่าย โดยงดพูดชื่อไฟล์โค้ดทุกชนิดค่ะ')" class="col-span-2 py-1.5 px-3 rounded-xl bg-violet-500/25 hover:bg-violet-500/35 text-violet-100 text-center font-extrabold text-[11px] border border-violet-300/45 truncate">📚 อธิบายภาพรวมระบบครบ 8 หมวด</button>
        `;
        // ปุ่มลัดสำหรับหน้าปฏิบัติงานช่างภาคสนาม — แยกขาดจากศูนย์สั่งการ
        if (acc.isTechPage) {
            if (acc.isReadOnlyViewer) {
                return `
                    ${explainAllBtn}
                    <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยเช็กตารางปฏิทินแผนงานบำรุงรักษา PM ของวันนี้และพรุ่งนี้ว่ามีกี่งาน งานอะไรบ้าง แล้วเปิดปฏิทินให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 text-left font-extrabold text-[11px] border border-amber-400/35 truncate">📅 ถามยอดงาน PM รายวัน</button>
                    <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยเปิดแท็บรายการใบงานช่างบนหน้านี้และอธิบายสถานะใบงานในมุมมองผู้สำรวจให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-left font-bold text-[11px] border border-white/10 truncate">🛠️ ดูใบงานช่าง</button>
                    <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยสาธิตการวิเคราะห์หาจุดฟอลต์บนแผนที่ผังสกาด้าจำลองในหน้าช่างให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-left font-bold text-[11px] border border-white/10 truncate">⚡ ซ้อมหาพิกัดฟอลต์</button>
                    <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยสาธิตซ้อมปลดสวิตช์ตัดตอนและสับสวิตช์เชื่อมโยงจ่ายไฟย้อนในโหมดจำลองบนหน้าช่างให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-left font-bold text-[11px] border border-white/10 truncate">🔀 ซ้อมสับสวิตช์จำลอง</button>
                `;
            }
            return `
                ${explainAllBtn}
                <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยเช็กปฏิทินแผนงาน PM ของวันนี้และพรุ่งนี้ให้หน่อยค่ะว่ามีกี่งาน อะไรบ้าง และเปิดหน้าปฏิทินขึ้นมาให้ดูด้วยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/30 text-fuchsia-100 text-left font-extrabold text-[11px] border border-fuchsia-400/35 truncate">📅 รายงานแผน PM รายวัน</button>
                <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยกรองดูรายการใบงานที่รอแก้ไขบนหน้าช่างแล้วสรุปให้ฟังหน่อยค่ะ พร้อมรอรับคำสั่งกดรับงานหรือส่งปิดงานตามสั่งค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 text-left font-extrabold text-[11px] border border-emerald-400/35 truncate">✅ สั่งรับงาน/ปิดงานช่าง</button>
                <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยเปิดหน้าต่างใบรายงานสับเปลี่ยนมิเตอร์ชำรุดขึ้นมาเตรียมกรอกข้อมูลตามที่บอกหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 text-left font-extrabold text-[11px] border border-amber-400/35 truncate">📟 สั่งกรอกใบมิเตอร์</button>
                <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยเปิดหน้าต่างวัดโหลดหม้อแปลงจำหน่ายขึ้นมาเตรียมกรอกค่ากระแสตามที่บอกหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-100 text-left font-extrabold text-[11px] border border-cyan-400/35 truncate">📊 สั่งกรอกโหลดหม้อแปลง</button>
            `;
        }

        // ปุ่มลัดสำหรับหน้าศูนย์สั่งการหลัก
        if (acc.isReadOnlyViewer) {
            return `
                ${explainAllBtn}
                <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยเช็กตารางปฏิทินแผนงานบำรุงรักษา PM ของวันนี้และพรุ่งนี้ว่ามีกี่งาน อะไรบ้าง แล้วเปิดปฏิทินให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 text-left font-extrabold text-[11px] border border-amber-400/35 truncate">📅 ถามยอดงาน PM รายวัน</button>
                <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยสาธิตการวิเคราะห์หาจุดฟอลต์บนแผนที่ผังสกาด้าจำลองให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-left font-bold text-[11px] border border-white/10 truncate">⚡ สาธิตหาพิกัดฟอลต์</button>
                <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยสาธิตซ้อมปลดสวิตช์ตัดตอนกั้นโซนฟอลต์ก่อน แล้วค่อยสาธิตสับสวิตช์เชื่อมโยงจ่ายไฟย้อนบนผังสกาด้าจำลองตามลำดับให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-left font-bold text-[11px] border border-white/10 truncate">🔀 สาธิตสับสวิตช์จำลอง</button>
                <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยสาธิตคำนวณขนาดฟิวส์เมน 22kV หม้อแปลง 160 kVA ในแท็บ 3 ให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-left font-bold text-[11px] border border-white/10 truncate">🧮 คำนวณฟิวส์ 22kV</button>
            `;
        }
        return `
            ${explainAllBtn}
            <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยรายงานยอดงานในปฏิทินแผนงาน PM ของวันนี้และพรุ่งนี้ให้ฟังหน่อยค่ะ พร้อมเปิดปฏิทินรอรับคำสั่งเพิ่มแผนงานใหม่หรือแก้ไขรายละเอียดงานได้เลยค่ะ', false)" class="py-1.5 px-2.5 rounded-xl bg-fuchsia-500/25 hover:bg-fuchsia-500/35 text-fuchsia-100 text-left font-extrabold text-[11px] border border-fuchsia-300/45 truncate">📅 รายงาน/เพิ่ม-แก้แผน PM</button>
            <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยเปิดฟอร์มสร้างแผนงานบำรุงรักษา PM ใหม่ขึ้นมาเตรียมกรอกข้อมูลตามช่องต่างๆ ที่จะสั่งได้เลยค่ะ', false)" class="py-1.5 px-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 text-left font-extrabold text-[11px] border border-amber-400/35 truncate">➕ สั่งกรอกเพิ่มแผน PM</button>
            <button type="button" onclick="sendPeaVoiceQuickTopic('เปิดแท็บ 2 รับแจ้งไฟดับเตรียมกรอกจ่ายใบงานหรือสั่งปิดงานจากศูนย์สั่งการตามที่บอกได้เลยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 text-left font-extrabold text-[11px] border border-emerald-400/35 truncate">📝 สั่งคีย์จ่ายงาน/ปิดงาน</button>
            <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยสาธิตซ้อมปลดสวิตช์ตัดตอนกั้นโซนฟอลต์ก่อน แล้วค่อยสาธิตสับสวิตช์เชื่อมโยงจ่ายไฟย้อนบนผังสกาด้าจำลองตามลำดับให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-left font-bold text-[11px] border border-white/10 truncate">🔀 สาธิตสับสวิตช์จำลอง</button>
        `;
    }

    function startVisualizerLoop() {
        if (visualizerAnimId) cancelAnimationFrame(visualizerAnimId);
        const tick = () => {
            if (!isUserSessionActive) return;
            const bars = document.querySelectorAll('.pea-voice-wave-bar');
            const activeLvl = isAiSpeakingNow ? (0.35 + Math.random() * 0.6) : currentMicLevel;
            bars.forEach((b, idx) => {
                const h = Math.max(4, Math.min(22, Math.round(4 + activeLvl * 18 * ((idx % 3 + 1) / 2.2))));
                b.style.height = `${h}px`;
            });
            visualizerAnimId = requestAnimationFrame(tick);
        };
        visualizerAnimId = requestAnimationFrame(tick);
    }

    function updateVoiceDockStatusUI() {
        const acc = getVoiceAccessProfile();
        const loggedNow = isLoggedIn();
        const shouldHideDock = shouldHideFullVoiceDock(acc, loggedNow);
        const dockRoot = document.getElementById('peaLiveVoiceDock');
        if (dockRoot) {
            dockRoot.setAttribute('data-pea-voice-session-active', (isUserSessionActive || isLiveConnecting) ? '1' : '0');
            dockRoot.classList.toggle('hidden', shouldHideDock);
        }

        const grpEl = document.getElementById('peaVoiceGroupLabel');
        if (grpEl) grpEl.textContent = getVoiceScopeDisplayLabel();

        const modeEl = document.getElementById('peaVoiceModeBadge');
        if (modeEl) modeEl.textContent = acc.modeBadgeText;

        const autoPresTextEl = document.getElementById('peaVoiceAutoPresentText');
        if (autoPresTextEl) {
            autoPresTextEl.textContent = acc.isTechPage
                ? '🎬 พรีเซนต์หน้าช่างครบทุกฟีเจอร์ (Auto-Scroll)'
                : '🎬 พรีเซนต์ศูนย์สั่งการครบทุกฟีเจอร์ (Auto-Scroll)';
        }

        const quickGridEl = document.getElementById('peaVoiceQuickTopicsGrid');
        const quickKey = `${acc.pageKind}|${acc.role}`;
        if (quickGridEl && quickKey !== lastRenderedQuickTopicsKey) {
            lastRenderedQuickTopicsKey = quickKey;
            quickGridEl.innerHTML = buildQuickTopicButtonsHtml(acc);
        }

        const keyBtnEl = document.getElementById('peaVoiceKeySetupBtn');
        if (keyBtnEl) {
            keyBtnEl.classList.toggle('hidden', acc.isReadOnlyViewer);
        }

        const statusBadge = document.getElementById('peaVoiceStatusText');
        const miniStatus = document.getElementById('peaVoiceMiniStatusText');
        const mainBtn = document.getElementById('peaVoiceMainActionBtn');
        const muteBtn = document.getElementById('peaVoiceMuteBtn');
        const miniStopBtn = document.getElementById('peaVoiceMiniStopBtn');
        const miniMuteBtn = document.getElementById('peaVoiceMiniMuteBtn');
        const dotEl = document.getElementById('peaVoiceLiveDot');

        let statusStr = acc.isTechPage
            ? 'พร้อมแนะนำฟีเจอร์หน้าช่างภาคสนามตามสิทธิ์'
            : 'พร้อมเป็นผู้ช่วยบรรยาย & จัดการแผน PM';
        let miniStr = acc.isTechPage ? '🎙️ ผู้ช่วย AI หน้าช่าง' : '🎙️ ผู้ช่วย AI พรีเซนต์';

        const detectedForUi = detectCurrentVisibleScreenState();
        updateVoiceDockScreenBadgeUI(detectedForUi);
        const sharePrefix = isScreenShareActive ? '🖥️ ' : '';

        if (isLiveConnecting || isReconnecting) {
            statusStr = isReconnecting ? `🔄 กำลังต่อสัญญาณเสียงอัตโนมัติ (${reconnectAttemptCount}/${MAX_AUTO_RECONNECT_ATTEMPTS})...` : '⏳ กำลังเชื่อมต่อน้องพีอา...';
            miniStr = '⏳ กำลังเชื่อมต่อ...';
        } else if (isLiveConnected) {
            if (pendingToolCallCount > 0) {
                statusStr = `⚡ ${sharePrefix}กำลังสลับหน้าจอ: ${detectedForUi.shortBadgeTh}`;
                miniStr = `⚡ ${detectedForUi.shortBadgeTh}`;
            } else if (isAiSpeakingNow) {
                statusStr = `🌸 ${sharePrefix}กำลังบรรยาย: ${detectedForUi.shortBadgeTh} (พูดแทรกได้)`;
                miniStr = `🌸 ${detectedForUi.shortBadgeTh}`;
            } else if (isMicMuted) {
                statusStr = `🔇 ${sharePrefix}ปิดไมค์ชั่วคราว • ${detectedForUi.shortBadgeTh}`;
                miniStr = '🔇 ปิดไมค์อยู่';
            } else {
                statusStr = `🎤 ${sharePrefix}กำลังฟังคุณอยู่ • ${detectedForUi.shortBadgeTh}`;
                miniStr = `🎤 ${detectedForUi.shortBadgeTh}`;
            }
        } else if (isScreenShareActive) {
            statusStr = `🖥️ แชร์จอสดพร้อมแล้ว • กดเริ่มคุยสดเพื่อถามจากหน้าจอได้เลยค่ะ`;
            miniStr = `🖥️ แชร์จอสดอยู่`;
        }

        if (statusBadge) statusBadge.textContent = statusStr;
        if (miniStatus) miniStatus.textContent = miniStr;

        if (dotEl) {
            dotEl.className = isLiveConnected
                ? 'w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping shrink-0'
                : ((isLiveConnecting || isReconnecting) ? 'w-2.5 h-2.5 rounded-full bg-amber-300 animate-pulse shrink-0' : 'w-2.5 h-2.5 rounded-full bg-rose-200 shrink-0');
        }

        if (mainBtn) {
            if (isUserSessionActive) {
                mainBtn.textContent = '⏹️ จบการสนทนา / คืนค่าหน้าจอ';
                mainBtn.className = 'w-full py-2.5 px-4 rounded-2xl font-extrabold text-xs sm:text-sm text-white bg-rose-600 hover:bg-rose-700 shadow-lg transition';
                mainBtn.onclick = () => stopPeaLiveVoiceSession(false);
            } else {
                mainBtn.textContent = '🎙️ เริ่มคุยสดกับน้องพีอา (Gemini Live)';
                mainBtn.className = 'w-full py-2.5 px-4 rounded-2xl font-extrabold text-xs sm:text-sm text-slate-950 bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 hover:brightness-105 shadow-lg transition';
                mainBtn.onclick = () => startPeaLiveVoiceSession();
            }
        }

        if (muteBtn) {
            muteBtn.classList.toggle('hidden', !isUserSessionActive);
            muteBtn.textContent = isMicMuted ? '🔇 เปิดไมค์' : '🎙️ ปิดไมค์';
        }
        if (miniStopBtn) miniStopBtn.classList.toggle('hidden', !isUserSessionActive);
        if (miniMuteBtn) {
            miniMuteBtn.classList.toggle('hidden', !isUserSessionActive);
            miniMuteBtn.textContent = isMicMuted ? '🔇' : '🎙️';
        }

        document.querySelectorAll('[data-pea-voice-opt]').forEach(btn => {
            const active = btn.getAttribute('data-pea-voice-opt') === selectedFemaleVoice;
            btn.className = active
                ? 'flex-1 py-1.5 px-2 rounded-xl text-[11px] font-extrabold bg-pink-500 text-white shadow border border-pink-300'
                : 'flex-1 py-1.5 px-2 rounded-xl text-[11px] font-bold bg-white/10 text-slate-200 hover:bg-white/20 border border-white/15';
        });

        updateScreenSharePreviewUI();
        updateMemoryBadgeUI();
        syncVoiceDockModalClearance();
    }

    function syncRuntimeAuthAndGroupChanges() {
        const acc = getVoiceAccessProfile();
        const loggedNow = isLoggedIn();
        const shouldHideDock = shouldHideFullVoiceDock(acc, loggedNow);
        const dockRoot = document.getElementById('peaLiveVoiceDock');

        // ปิดไมโครโฟน แชร์จอ และตัด WebSocket ทันทีเมื่อผู้ใช้ออกจากระบบ หรือบัญชีไม่มีสิทธิ์ในหน้าจอปัจจุบัน
        if ((isUserSessionActive || isLiveConnecting || isScreenShareActive) && (!loggedNow || !acc.canAccessCurrentPage)) {
            lastKnownLoggedInState = loggedNow;
            lastKnownGroupApiKey = getGroupApiKey();
            stopPeaLiveScreenShare(true);
            stopPeaLiveVoiceSession(true);
            safeToast(!loggedNow
                ? '🛑 ปิดผู้ช่วยเสียงสดอัตโนมัติเนื่องจากออกจากระบบแล้วค่ะ'
                : '🔒 ปิดผู้ช่วยเสียงสดอัตโนมัติเนื่องจากสิทธิ์บัญชีไม่ตรงกับหน้าปัจจุบันค่ะ');
            return;
        }

        const curScope = getVoiceScopeDisplayLabel();
        const curKey = getGroupApiKey();
        const loginChanged = (loggedNow !== lastKnownLoggedInState);
        const scopeChanged = Boolean(lastKnownScopeLabel && curScope !== lastKnownScopeLabel);
        const roleChanged = Boolean(lastKnownUserRole && acc.role !== lastKnownUserRole);
        const pageChanged = Boolean(lastKnownPageKind && acc.pageKind !== lastKnownPageKind);
        const keyChanged = Boolean((curKey || lastKnownGroupApiKey) && curKey !== lastKnownGroupApiKey);
        const visibilityMismatch = Boolean(dockRoot && dockRoot.classList.contains('hidden') !== shouldHideDock);

        // หากสลับไปยังสาขาที่ยังไม่ได้ตั้งค่า API Key หรือผู้ใช้กดลบ API Key ขณะเปิดไมค์คุยสดอยู่ ให้ตัดสายเดิมทันที ไม่ให้ค้างบนคีย์สาขาเก่า
        if ((isUserSessionActive || isLiveConnecting) && !curKey) {
            lastKnownLoggedInState = loggedNow;
            lastKnownScopeLabel = curScope;
            lastKnownUserRole = acc.role;
            lastKnownPageKind = acc.pageKind;
            lastKnownGroupApiKey = '';
            stopPeaLiveVoiceSession(true);
            safeToast(`🔑 หยุดผู้ช่วยเสียงสดชั่วคราว เนื่องจากสาขา (${getActiveVoiceGroup()}) ยังไม่ได้ตั้งค่า Gemini API Key ค่ะ`);
            return;
        }

        if (loginChanged || scopeChanged || roleChanged || pageChanged || keyChanged || visibilityMismatch) {
            lastKnownLoggedInState = loggedNow;
            lastKnownScopeLabel = curScope;
            lastKnownUserRole = acc.role;
            lastKnownPageKind = acc.pageKind;
            lastKnownGroupApiKey = curKey;
            updateVoiceDockStatusUI();

            if ((scopeChanged || roleChanged || pageChanged || keyChanged) && isUserSessionActive && curKey && loggedNow && acc.canAccessCurrentPage) {
                if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
                if (goAwaySwapTimer) { clearTimeout(goAwaySwapTimer); goAwaySwapTimer = null; }
                pendingGoAwayReconnect = false;
                if (liveWs) { disposeWebSocketCleanly(liveWs, 'context_or_role_updated'); liveWs = null; }
                sessionEpoch++;
                const currentEpoch = sessionEpoch;
                if (deferredClientPromptAfterTools && !pendingTopicCueAfterConnect) {
                    pendingTopicCueAfterConnect = deferredClientPromptAfterTools;
                }
                deferredClientPromptAfterTools = '';
                isReconnecting = true;
                isLiveConnected = false;
                isLiveConnecting = false;
                isServerTurnGenerating = false;
                isInteractionInProgress = false;
                bargeInHoldUntilMs = 0;
                cancelledToolCallIds.clear();
                pendingToolCallCount = 0;
                reconnectAttemptCount = 0;
                stopAiAudioPlaybackImmediately();
                openLiveSessionWithFailover(curKey, currentEpoch).catch((err) => {
                    if (isUserSessionActive && currentEpoch === sessionEpoch && !err?.isInvalidKey) {
                        reconnectLiveSessionSeamlessly('context_switch_retry');
                    }
                });
            }
        } else {
            lastKnownUserRole = acc.role;
            lastKnownPageKind = acc.pageKind;
            if (curScope !== (document.getElementById('peaVoiceGroupLabel')?.textContent || '') ||
                `${acc.pageKind}|${acc.role}` !== lastRenderedQuickTopicsKey) {
                updateVoiceDockStatusUI();
            }
        }
    }

    function bindCoreRealtimeEventsIfNeeded() {
        const Core = getCore();
        if (!coreRealtimeHooked && Core && typeof Core.onRealtimeChange === 'function') {
            coreRealtimeHooked = true;
            Core.onRealtimeChange((keys) => {
                if (!Array.isArray(keys)) return;
                if (keys.some(k => k === 'elec_app_logged_in' || k === 'elec_app_current_group' || k === 'elec_app_current_role' || k === 'gemini_api_key' || String(k).startsWith(SHARED_GROUP_AI_KEY_PREFIX))) {
                    syncRuntimeAuthAndGroupChanges();
                }
            });
        }
    }

    function injectPeaLiveVoiceDockUI() {
        bindCoreRealtimeEventsIfNeeded();
        let inheritedBottom = '';
        let inheritedRight = '';
        const existingDock = document.getElementById('peaLiveVoiceDock');
        if (existingDock) {
            if (existingDock.getAttribute('data-pea-voice-stub') === '1') {
                inheritedBottom = existingDock.style.bottom || '';
                inheritedRight = existingDock.style.right || '';
                const manualFlag = existingDock.getAttribute('data-pea-manual-pos');
                if (manualFlag && (inheritedBottom || inheritedRight)) {
                    userManualDockPos = {
                        rightPx: Math.max(8, parseInt(inheritedRight, 10) || 12),
                        bottomPx: Math.max(12, parseInt(inheritedBottom, 10) || 12)
                    };
                    saveVoiceDockPos(userManualDockPos);
                }
                existingDock.remove();
            } else {
                return;
            }
        }
        if (!userManualDockPos) {
            userManualDockPos = loadSavedVoiceDockPos();
        }
        if (userManualDockPos) {
            inheritedRight = `${userManualDockPos.rightPx}px`;
            inheritedBottom = `${userManualDockPos.bottomPx}px`;
        }

        const acc = getVoiceAccessProfile();
        isDockMinimized = true;
        lastKnownLoggedInState = isLoggedIn();
        lastKnownScopeLabel = getVoiceScopeDisplayLabel();
        lastKnownGroupApiKey = getGroupApiKey();
        lastKnownUserRole = acc.role;
        lastKnownPageKind = acc.pageKind;
        lastRenderedQuickTopicsKey = `${acc.pageKind}|${acc.role}`;

        let guardStyleEl = document.getElementById('peaLiveVoiceGuardStyle');
        if (!guardStyleEl) {
            guardStyleEl = document.createElement('style');
            guardStyleEl.id = 'peaLiveVoiceGuardStyle';
            document.head.appendChild(guardStyleEl);
        }
        guardStyleEl.textContent = `
            body:has(#loginScreen:not(.hidden)) #peaLiveVoiceDock,
            body:has(#techLoginScreen:not(.hidden)) #peaLiveVoiceDock,
            body:has(#peaBootSplash:not(.splash-hide)) #peaLiveVoiceDock,
            body:has(#peaGasStudioModal:not(.hidden), #peaGasConfirmModal:not(.hidden), #peaDutyRosterModal:not(.hidden), #inspectModal:not(.hidden), #techMaterialSummaryModal:not(.hidden), #techMaterialCatalogModal:not(.hidden), #pmPlanFormModal:not(.hidden)) #peaLiveVoiceDock:not([data-pea-voice-session-active="1"]) {
                display: none !important;
            }
        `;

        const dock = document.createElement('div');
        dock.id = 'peaLiveVoiceDock';
        dock.className = 'fixed bottom-3 right-3 z-[1490] max-w-[calc(100vw-1.25rem)] select-none transition-[bottom,right] duration-150 ease-out touch-none';
        if (inheritedBottom) dock.style.bottom = inheritedBottom;
        if (inheritedRight) dock.style.right = inheritedRight;
        if (userManualDockPos) dock.setAttribute('data-pea-manual-pos', '1');
        dock.innerHTML = `
            <div id="peaVoiceFloatingBar" class="cursor-grab flex items-center gap-1.5 bg-gradient-to-r from-fuchsia-700 via-rose-600 to-indigo-800 text-white px-3 py-2 rounded-full shadow-2xl border-2 border-white/40 backdrop-blur-md">
                <button type="button" onclick="togglePeaLiveVoiceDock()" class="flex items-center gap-2 text-left min-w-0">
                    <span id="peaVoiceLiveDot" class="w-2.5 h-2.5 rounded-full bg-rose-200 shrink-0"></span>
                    <span id="peaVoiceMiniStatusText" class="text-xs font-extrabold truncate max-w-[155px]">${acc.isTechPage ? '🎙️ ผู้ช่วย AI หน้าช่าง' : '🎙️ ผู้ช่วย AI พรีเซนต์'}</span>
                    <span class="flex items-end gap-0.5 h-4 px-0.5">
                        <span class="pea-voice-wave-bar w-1 bg-amber-300 rounded-full transition-all" style="height:5px"></span>
                        <span class="pea-voice-wave-bar w-1 bg-pink-200 rounded-full transition-all" style="height:8px"></span>
                        <span class="pea-voice-wave-bar w-1 bg-amber-300 rounded-full transition-all" style="height:5px"></span>
                    </span>
                </button>
                <button id="peaVoiceMiniScreenShareBtn" type="button" onclick="togglePeaLiveScreenShare()" aria-label="แชร์หน้าจอสดให้ AI" aria-pressed="false" title="แชร์จอสดให้ AI มองเห็นหน้าจอ" class="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 text-white text-xs font-extrabold flex items-center justify-center">🖥️</button>
                <button id="peaVoiceMiniMuteBtn" type="button" onclick="togglePeaLiveMicMute()" aria-label="สลับปิดเปิดไมค์" title="สลับไมค์" class="hidden w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 text-xs font-extrabold flex items-center justify-center">🎙️</button>
                <button id="peaVoiceMiniStopBtn" type="button" onclick="stopPeaLiveVoiceSession(false)" aria-label="จบการสนทนาเสียงสด" title="จบการสนทนา" class="hidden px-2 py-1 rounded-full bg-rose-950/80 hover:bg-rose-900 text-[10px] font-extrabold border border-rose-300/50">หยุด</button>
            </div>

            <div id="peaVoiceExpandedCard" class="hidden w-[345px] sm:w-[378px] max-w-[calc(100vw-1.25rem)] bg-slate-900/95 text-white rounded-3xl shadow-2xl border-2 border-pink-400/60 backdrop-blur-xl overflow-hidden touch-auto">
                <div id="peaVoiceExpandedDragHeader" class="cursor-move px-4 py-3 bg-gradient-to-r from-fuchsia-700 via-pink-600 to-indigo-800 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="text-sm font-extrabold truncate">🌸 น้องพีอา AI</span>
                            <span id="peaVoiceGroupLabel" class="text-[10px] font-extrabold bg-black/30 text-amber-300 px-2 py-0.5 rounded-full shrink-0">${safeEsc(getVoiceScopeDisplayLabel())}</span>
                            <span id="peaVoiceModeBadge" class="text-[10px] font-extrabold bg-white/15 text-pink-100 px-2 py-0.5 rounded-full border border-white/20 shrink-0">${safeEsc(acc.modeBadgeText)}</span>
                        </div>
                        <div id="peaVoiceStatusText" class="text-[11px] text-pink-100 truncate mt-0.5">พร้อมเป็นผู้ช่วยบรรยายตามสิทธิ์หน้าจอ</div>
                    </div>
                    <button type="button" onclick="setDockMinimized(true)" class="px-2.5 py-1 rounded-xl bg-black/25 hover:bg-black/40 text-xs font-extrabold border border-white/25 shrink-0">ย่อลง ▾</button>
                </div>

                <div class="p-3.5 space-y-2.5 text-xs max-h-[80vh] overflow-y-auto">
                    <div class="flex items-center gap-1.5">
                        <button type="button" data-pea-voice-opt="Aoede" onclick="switchPeaFemaleVoice('Aoede')">🌸 นุ่มนวล (Aoede)</button>
                        <button type="button" data-pea-voice-opt="Kore" onclick="switchPeaFemaleVoice('Kore')">✨ สดใส (Kore)</button>
                    </div>

                    <div class="flex gap-1.5">
                        <button id="peaVoiceMainActionBtn" type="button" class="w-full py-2.5 px-4 rounded-2xl font-extrabold text-xs sm:text-sm text-slate-950 bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 shadow-lg">🎙️ เริ่มคุยสดกับน้องพีอา (Gemini Live)</button>
                        <button id="peaVoiceMuteBtn" type="button" onclick="togglePeaLiveMicMute()" class="hidden shrink-0 px-3 py-2 rounded-2xl font-extrabold text-xs bg-slate-700 hover:bg-slate-600 border border-white/20">🎙️ ปิดไมค์</button>
                    </div>

                    <button type="button" onclick="startPeaAutoFullPresentation()" class="w-full py-2 px-3 rounded-2xl font-extrabold text-xs bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110 text-white shadow flex items-center justify-center gap-1.5 border border-emerald-300/40">
                        <span id="peaVoiceAutoPresentText">${acc.isTechPage ? '🎬 พรีเซนต์หน้าช่างครบทุกฟีเจอร์ (Auto-Scroll)' : '🎬 พรีเซนต์ศูนย์สั่งการครบทุกฟีเจอร์ (Auto-Scroll)'}</span>
                    </button>

                    <div class="rounded-2xl bg-slate-800/90 border border-cyan-400/30 p-2.5 space-y-1.5">
                        <div class="flex items-center justify-between gap-1.5">
                            <div class="min-w-0 flex items-center gap-1.5">
                                <span class="text-[10px] font-bold text-cyan-300 shrink-0">จอปัจจุบัน:</span>
                                <span id="peaVoiceDetectedScreenBadge" class="text-[11px] font-extrabold text-white bg-cyan-500/20 border border-cyan-300/30 px-2 py-0.5 rounded-lg truncate">กำลังตรวจจับ...</span>
                            </div>
                            <button id="peaVoiceAutoSyncToggleBtn" type="button" onclick="togglePeaVoiceAutoScreenSync()" aria-pressed="true" class="px-2.5 py-1.5 rounded-xl text-[10px] font-extrabold bg-cyan-500/25 hover:bg-cyan-500/35 text-cyan-100 border border-cyan-300/45 transition shrink-0">👁️ ซิงค์ตามจออัตโนมัติ: เปิด</button>
                        </div>

                        <div class="flex items-center gap-1.5">
                            <button id="peaVoiceScreenShareBtn" type="button" onclick="togglePeaLiveScreenShare()" aria-pressed="false" class="flex-1 py-2 px-3 rounded-xl font-extrabold text-[11px] bg-gradient-to-r from-amber-400 via-orange-400 to-pink-500 hover:brightness-105 text-slate-950 shadow border border-amber-200/70 flex items-center justify-center gap-1.5 transition">🖥️ แชร์จอสดให้ AI (โต้ตอบจากจอ)</button>
                            <button id="peaVoiceAppCanvasShareBtn" type="button" onclick="startPeaLiveScreenShare({ preferAppCanvas: true, forceModeSwitch: true })" title="แชร์ภาพหน้าจอแอปโดยตรง รองรับทั้งมือถือ แท็บเล็ต และคอมพิวเตอร์" class="shrink-0 py-2 px-2.5 rounded-xl font-bold text-[10px] bg-white/10 hover:bg-white/20 text-cyan-100 border border-cyan-300/35 transition">📱 โหมดจอแอป</button>
                        </div>

                        <div id="peaVoiceScreenSharePreviewWrap" class="hidden rounded-xl bg-slate-950/90 border border-emerald-400/45 p-2 space-y-1.5">
                            <div class="flex items-center justify-between gap-1.5">
                                <span class="inline-flex items-center gap-1 text-[10px] font-extrabold text-emerald-300">
                                    <span class="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                                    LIVE 1 FPS
                                </span>
                                <span id="peaVoiceScreenShareMetaText" class="text-[10px] font-bold text-slate-300 truncate">กำลังเตรียมภาพสด...</span>
                            </div>
                            <div class="relative rounded-lg overflow-hidden border border-white/15 bg-black aspect-[16/10]">
                                <img id="peaVoiceScreenShareThumb" alt="ตัวอย่างภาพหน้าจอสดที่ส่งให้ AI" class="w-full h-full object-contain" />
                            </div>
                            <button type="button" onclick="askAiAboutCurrentSharedScreenNow()" class="w-full py-1.5 px-2.5 rounded-lg font-extrabold text-[10px] bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-100 border border-emerald-400/40">🔍 ให้น้องพีอาอ่านและสรุปข้อมูลบนจอนี้ทันที</button>
                        </div>

                        <button id="peaVoicePresentCurrentBtn" type="button" onclick="presentCurrentDetectedScreen()" class="w-full py-1.5 px-3 rounded-xl font-extrabold text-[11px] bg-gradient-to-r from-sky-500 to-indigo-600 hover:brightness-110 text-white shadow border border-sky-300/40 flex items-center justify-center gap-1.5">
                            <span>🎯 บรรยายเฉพาะหน้าจอที่เปิดอยู่ตอนนี้</span>
                        </button>
                    </div>

                    <div id="peaVoiceQuickTopicsGrid" class="grid grid-cols-2 gap-1.5 pt-0.5">
                        ${buildQuickTopicButtonsHtml(acc)}
                    </div>

                    <div class="flex items-center justify-between pt-1 border-t border-white/10 text-[10px] text-slate-300">
                        <span id="peaVoiceMemBadge">✨ เซสชันใหม่</span>
                        <div class="flex items-center gap-2">
                            <button type="button" onclick="clearPeaVoiceConversationMemory()" class="hover:text-white underline">ล้างความจำ</button>
                            <button id="peaVoiceKeySetupBtn" type="button" onclick="openKeySetupModalFallback()" class="text-amber-300 hover:text-amber-200 font-bold">🔑 ตั้งค่าคีย์</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(dock);
        bindFloatingDockDragSupport(dock);
        bindLiveDomScreenWatcher();
        attachIframeScreenHooksIfNeeded();
        updateVoiceDockStatusUI();
        syncVoiceDockModalClearance();

        if (!stateMonitorInterval) {
            stateMonitorInterval = setInterval(() => {
                bindCoreRealtimeEventsIfNeeded();
                attachIframeScreenHooksIfNeeded();
                syncRuntimeAuthAndGroupChanges();
                syncVoiceDockModalClearance();
            }, 1800);
        }
    }

    window.togglePeaLiveVoiceDock = togglePeaLiveVoiceDock;
    window.setPeaLiveDockMinimized = setDockMinimized;
    window.setDockMinimized = setDockMinimized;
    window.startPeaLiveVoiceSession = startPeaLiveVoiceSession;
    window.stopPeaLiveVoiceSession = stopPeaLiveVoiceSession;
    window.togglePeaLiveMicMute = togglePeaLiveMicMute;
    window.switchPeaFemaleVoice = switchPeaFemaleVoice;
    window.sendPeaVoiceQuickTopic = sendPeaVoiceQuickTopic;
    window.startPeaAutoFullPresentation = startPeaAutoFullPresentation;
    window.presentCurrentDetectedScreen = presentCurrentDetectedScreen;
    window.togglePeaVoiceAutoScreenSync = togglePeaVoiceAutoScreenSync;
    window.startPeaLiveScreenShare = startPeaLiveScreenShare;
    window.stopPeaLiveScreenShare = stopPeaLiveScreenShare;
    window.togglePeaLiveScreenShare = togglePeaLiveScreenShare;
    window.askAiAboutCurrentSharedScreenNow = askAiAboutCurrentSharedScreenNow;
    window.clearPeaVoiceConversationMemory = clearPeaVoiceConversationMemory;
    window.openKeySetupModalFallback = openKeySetupModalFallback;
    window.copyPeaLivePublicRadarLink = copyPeaLivePublicRadarLink;
    window.openPeaLivePublicRadarPreview = openPeaLivePublicRadarPreview;
    window.closePeaLivePublicRadarPreview = closePeaLivePublicRadarPreview;
    window.closePeaVoiceSubToolModal = closePeaVoiceSubToolModal;
    window.__peaVoiceRunDemoTool = (name, args) => executeVoiceToolCall(name, args || {});
    window.__peaVoiceGetDeclaredToolNames = () => (buildVoiceToolsDeclaration()?.[0]?.functionDeclarations || []).map(d => d.name);
    window.__peaVoiceGetToolDeclarations = () => buildVoiceToolsDeclaration();
    window.__peaVoiceBuildFullPresentationPrompt = buildAutoFullPresentationPrompt;
    window.__peaVoiceDetectScreen = detectCurrentVisibleScreenState;
    window.__peaVoiceGetScreenShareState = () => ({
        active: isScreenShareActive,
        mode: screenShareMode,
        framesSent: screenShareFramesSent,
        lastFrameAtMs: screenShareLastFrameAtMs,
        hasPreviewDataUrl: Boolean(screenShareLastDataUrl)
    });
    window.__peaVoiceInternals = {
        formatLocalTodayIsoVoice,
        normalizeVoiceDateIso,
        parseVoicePmQueryRangeObj,
        getVoiceJobDateThai,
        stripCodeFilenamesForVoiceSpeech,
        sanitizePayloadCodeNamesForVoice,
        formatScadaPinViewportLabel,
        collectVisibleScadaMapViewportSnapshot,
        cleanupStaleVoiceModalOverridesIfHidden,
        rawGet,
        rawSet,
        syncRuntimeAuthAndGroupChanges,
        getSessionDiagState: () => ({
            sessionEpoch,
            isUserSessionActive,
            isLiveConnected,
            isLiveConnecting,
            isReconnecting,
            isInteractionInProgress,
            isScreenShareActive,
            screenShareMode,
            screenShareFramesSent,
            pendingToolCallCount,
            pendingAutoPresentAfterConnect,
            pendingTopicCueAfterConnect,
            handoverBufferLen: handoverAudioRingBuffer.length
        })
    };
    window.__peaVoiceGetWakeLockState = () => ({
        isUserSessionActive,
        active: isVoiceScreenWakeLockHeld(),
        mode: (voiceWakeLockSentinel && voiceWakeLockSentinel.released === false)
            ? 'native_wakelock'
            : ((voiceWakeLockFallbackVideo && !voiceWakeLockFallbackVideo.paused) ? 'canvas_video_fallback' : 'none'),
        supported: Boolean(typeof navigator !== 'undefined' && navigator.wakeLock && typeof navigator.wakeLock.request === 'function')
    });

    window.addEventListener('storage', (ev) => {
        if (!ev.key || ev.key === VOICE_DOCK_POS_STORAGE_KEY) {
            const latestPos = loadSavedVoiceDockPos();
            if (latestPos) userManualDockPos = latestPos;
            syncVoiceDockModalClearance();
        }
        if (!ev.key || ev.key === 'elec_app_logged_in' || ev.key === 'elec_app_current_group' || ev.key === 'elec_app_current_role' || ev.key === 'gemini_api_key' || ev.key.startsWith(SHARED_GROUP_AI_KEY_PREFIX)) {
            syncRuntimeAuthAndGroupChanges();
        }
    });

    window.addEventListener('online', () => {
        if (isUserSessionActive && !isLiveConnected && !isLiveConnecting) {
            reconnectAttemptCount = Math.min(reconnectAttemptCount, 1);
            reconnectLiveSessionSeamlessly('network_online');
        }
    });

    window.addEventListener('pagehide', () => {
        try {
            stopPeaLiveScreenShare(true);
            releaseVoiceScreenWakeLock();
            exitVoiceActivatedSimModeIfNeeded();
            restoreTab1DemoBackupIfNeeded();
            closeVoiceOpenedPmDraftOnly();
            stopAiAudioPlaybackImmediately();
            teardownMicrophonePipeline();
            if (outputAudioCtx) {
                try { outputAudioCtx.close().catch(() => {}); } catch (e) {}
                outputAudioCtx = null;
                nextPlayTimeSec = 0;
            }
            if (liveWs) {
                disposeWebSocketCleanly(liveWs, 'pagehide');
                liveWs = null;
            }
        } catch (e) {}
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            injectPeaLiveVoiceDockUI();
            ensureTab1ManualEditGuardBound();
        });
    } else {
        injectPeaLiveVoiceDockUI();
        ensureTab1ManualEditGuardBound();
    }
})();
// ==================== จบไฟล์ pea-live-voice.js (v3.3.0 ครบสมบูรณ์ 100%) ====================
