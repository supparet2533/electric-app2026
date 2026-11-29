// ============================================================================
// 🎙️🌸 PEA SMART GRID — GEMINI LIVE VOICE PR PRESENTER & ASSISTANT v3.1.1 (pea-live-voice.js)
// ระบบผู้ช่วยเสียงพูดสดสองทาง + Auto-Scroll เลื่อนหน้าจออัตโนมัติขณะนำเสนอ
// เชื่อมต่อ DOM จริงครบทุกหน้า พร้อมระบบแยกแยะหน้าช่าง (page2.html) กับหน้าหลัก (index.html)
// กั้นสิทธิ์ตามบทบาท (tech / viewer / user / admin) + ล็อกยืนยัน simSandbox 100% + JS Login Guard
// ============================================================================
(function () {
    'use strict';

    // ป้องกันการสร้างปุ่มซ้อนทับเมื่อ page2.html ถูกเปิดฝังอยู่ใน Iframe ฝั่งซ้ายของ index.html
    if (window.self !== window.top) return;

    function getCore() {
        return window.PeaCore || null;
    }

    const SHARED_GROUP_AI_KEY_PREFIX = 'elec_pm_ai_vision_key_v1__';
    const VOICE_PREF_STORAGE_KEY = 'elec_live_voice_name_v1';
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
        'demoPmOutageRadarStep'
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
        'models/gemini-live-2.5-flash-preview',
        'models/gemini-2.0-flash-live-001',
        'models/gemini-3.8-live'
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
    let pendingAutoPresentAfterConnect = false;
    let hasGreetedInSession = false;
    let openedLeftDockByVoice = false;
    let activatedSimByVoice = false;
    let openedPmDraftByVoice = false;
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
    let outputAudioCtx = null;
    let nextPlayTimeSec = 0;
    let bargeInHoldUntilMs = 0;
    const activePlaybackSources = new Set();
    const handoverAudioRingBuffer = [];
    let visualizerAnimId = null;
    let currentMicLevel = 0;
    let isAiSpeakingNow = false;

    if ('serviceWorker' in navigator) {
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

    ['pointerdown', 'touchend', 'click', 'keydown'].forEach(evName => {
        window.addEventListener(evName, () => {
            if (!isUserSessionActive) return;
            if (outputAudioCtx && (outputAudioCtx.state === 'suspended' || outputAudioCtx.state === 'interrupted')) {
                outputAudioCtx.resume().catch(() => {});
            }
            if (inputAudioCtx && (inputAudioCtx.state === 'suspended' || inputAudioCtx.state === 'interrupted')) {
                inputAudioCtx.resume().catch(() => {});
            }
        }, { passive: true });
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
        const explicit = normGroup(
            rawGet('elec_app_current_group') ||
            (!isAdminAllMode() && typeof window.getCurrentUserGroup === 'function' ? window.getCurrentUserGroup() : '') ||
            ''
        );
        if (explicit) return explicit;

        const savedHints = [
            rawGet('elec_pm_last_group_v1'),
            rawGet('elec_last_logged_group_name')
        ];
        for (let i = 0; i < savedHints.length; i++) {
            const h = normGroup(savedHints[i]);
            if (h) return h;
        }

        try {
            const plans = JSON.parse(rawGet('elec_pm_calendar_plans_v1') || '[]');
            const fromPm = normGroup(plans.find(p => p && !p.pmDeleted && normGroup(p.ownerGroup))?.ownerGroup || '');
            if (fromPm) return fromPm;
        } catch (e) {}

        try {
            const pins = JSON.parse(rawGet('elec_labeled_places_list') || '[]');
            const fromPin = normGroup(pins.find(p => p && p.id && normGroup(p.ownerGroup))?.ownerGroup || '');
            if (fromPin) return fromPin;
        } catch (e) {}

        return 'กฟส.บึง';
    }

    function getVoiceScopeDisplayLabel() {
        return isAdminAllMode() ? 'ทุกสาขา (ALL)' : getActiveVoiceGroup();
    }

    function getGroupApiKey() {
        const sanitizeKey = (v) => String(v || '').replace(/[^\x21-\x7E]/g, '').trim();
        const grp = getActiveVoiceGroup();
        const primaryKeyName = `${SHARED_GROUP_AI_KEY_PREFIX}${grp}`;
        try {
            const direct = sanitizeKey(localStorage.getItem(primaryKeyName) || rawGet(primaryKeyName));
            if (direct) return direct;

            const buengKeyName = `${SHARED_GROUP_AI_KEY_PREFIX}กฟส.บึง`;
            const buengKey = sanitizeKey(localStorage.getItem(buengKeyName) || rawGet(buengKeyName));
            if (buengKey) return buengKey;

            const globalChatKey = sanitizeKey(localStorage.getItem('gemini_api_key') || rawGet('gemini_api_key'));
            if (globalChatKey) return globalChatKey;

            if (isAdminAllMode()) {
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
            if (pmKeyModal) pmKeyModal.style.zIndex = '1510';
            return;
        }
        if (typeof window.openApiKeyModal === 'function') {
            window.openApiKeyModal();
            const mainKeyModal = document.getElementById('apiKeyModal');
            if (mainKeyModal) mainKeyModal.style.zIndex = '1510';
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

    function getPublicOutageRadarUrl(forcePercentEncode = false) {
        const grp = String(getActiveVoiceGroup() || 'กฟส.บึง').trim();
        const grpParam = (forcePercentEncode || /\s/.test(grp)) ? encodeURIComponent(grp) : grp;
        try {
            const base = new URL('./outage-map.html', window.location.href);
            return `${base.origin}${base.pathname}?g=${grpParam}`;
        } catch (e) {
            return `outage-map.html?g=${encodeURIComponent(grp)}`;
        }
    }

    function copyPeaLivePublicRadarLink() {
        if (!isAdminAllMode() && typeof window.copyPublicOutageMapLink === 'function') {
            window.copyPublicOutageMapLink();
            return;
        }
        const grp = getActiveVoiceGroup();
        const url = getPublicOutageRadarUrl(false);
        const msg = `📡 แผนที่ตรวจสอบพื้นที่แผนดับไฟล่วงหน้า (${grp})\nตรวจสอบพิกัดบ้านหรือสถานประกอบการของคุณได้ที่:\n${url}`;
        if (typeof window.copyTextToClipboard === 'function') {
            window.copyTextToClipboard(msg, '📋 คัดลอกลิงก์เรดาร์ตรวจสอบไฟดับสำหรับผู้ใช้ไฟแล้ว!');
        } else if (navigator.clipboard) {
            navigator.clipboard.writeText(msg).then(() => safeToast('📋 คัดลอกลิงก์เรดาร์ตรวจสอบไฟดับสำหรับผู้ใช้ไฟแล้ว!')).catch(() => {});
        }
    }

    function openPeaLivePublicRadarPreview(activeZonesCount = 0) {
        const grp = getActiveVoiceGroup();
        const safeIframeUrl = getPublicOutageRadarUrl(true);
        const displayShareUrl = getPublicOutageRadarUrl(false);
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
                                <div id="peaLiveRadarSubHint" class="text-[10px] text-rose-100 truncate">มุมมองเว็บสาธารณะ (outage-map.html) — ผู้ใช้ไฟกดเช็กพิกัด GPS บ้านตนเองได้ทันทีโดยไม่ต้องล็อกอิน</div>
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
        if (iframe && iframe.getAttribute('data-loaded-radar') !== safeIframeUrl) {
            iframe.src = safeIframeUrl;
            iframe.setAttribute('data-loaded-radar', safeIframeUrl);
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
        const dStr = new Date().toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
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
            `📡 ตรวจสอบพิกัดหลังคาบ้าน/สถานประกอบการของท่านบนเรดาร์แผนที่ได้ที่ :`,
            radarUrl,
            `━━━━━━━━━━━━━━━━━━`,
            `🙏 การไฟฟ้าส่วนภูมิภาค (${grp}) ขออภัยในความไม่สะดวกมา ณ ที่นี้ ทั้งนี้หากปฏิบัติงานแล้วเสร็จก่อนกำหนด จะดำเนินการจ่ายกระแสไฟฟ้าให้ตามปกติทันทีครับ`
        ].join('\n');
    }

    function closeVoiceOpenedPmDraftOnly() {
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
        window.closePmCalendarModal?.();
    }

    function pickRepresentativeBranchCoord() {
        const grp = getActiveVoiceGroup();
        const adminAll = isAdminAllMode();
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
        try {
            const tambons = JSON.parse(rawGet('tambonCoordinates_custom') || '{}');
            const firstTb = Object.values(tambons)[0];
            if (firstTb && !isNaN(parseFloat(firstTb.lat)) && !isNaN(parseFloat(firstTb.lon))) {
                return { lat: Number(parseFloat(firstTb.lat).toFixed(6)), lon: Number(parseFloat(firstTb.lon).toFixed(6)) };
            }
        } catch (e) {}
        const kc = window.lastKnownTechCoords;
        if (kc && !isNaN(parseFloat(kc.lat)) && !isNaN(parseFloat(kc.lon ?? kc.lng))) {
            return { lat: Number(parseFloat(kc.lat).toFixed(6)), lon: Number(parseFloat(kc.lon ?? kc.lng).toFixed(6)) };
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
        } else if (window.innerWidth < 1024) {
            const dock = document.getElementById('leftBrowserDock');
            if (dock && dock.classList.contains('mobile-force-open')) {
                if (typeof window.closeLeftWebBrowser === 'function') {
                    window.closeLeftWebBrowser();
                } else {
                    dock.classList.remove('mobile-force-open', 'flex');
                    dock.classList.add('hidden');
                }
            }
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
                    try { window.__labeledLeafletMap.invalidateSize(); } catch (e) {}
                    return window;
                }
                await new Promise(r => setTimeout(r, 150));
            }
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
        for (let i = 0; i < 34; i++) {
            const fEl = document.getElementById('leftBrowserIframe');
            try {
                const cw = fEl?.contentWindow;
                if (cw && cw.document?.readyState === 'complete') {
                    if (!switchedTabOnce && typeof cw.switchTechMainTab === 'function') {
                        switchedTabOnce = true;
                        cw.switchTechMainTab('map');
                    }
                    if (cw.__labeledLeafletMap) {
                        cw.__labeledLeafletMap.invalidateSize?.();
                        return cw;
                    }
                }
            } catch (e) {}
            await new Promise(r => setTimeout(r, 150));
        }
        return document.getElementById('leftBrowserIframe')?.contentWindow || null;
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
                    if (!lower.includes('gemini') || lower.includes('translate') || lower.includes('tts') || lower.includes('image') || lower.includes('robotics')) return;
                    const verMatch = lower.match(/gemini-(?:live-)?(\d+(?:\.\d+)?)/);
                    const ver = verMatch ? parseFloat(verMatch[1]) : 2.0;
                    const exact38Bonus = lower === 'models/gemini-3.8-live' ? 950 : (lower.includes('gemini-3.8-live') ? 800 : 0);
                    const nativeBonus = lower.includes('native-audio') || lower.includes('live') ? 450 : 100;
                    const stableBonus = (lower.includes('preview') || lower.includes('exp')) ? 0 : 60;
                    const thinkingPenalty = isExtendedThinkingLiveModel(lower) ? -450 : 0;
                    ranked.push({ name: fullName, score: exact38Bonus + nativeBonus + (ver * 100) + stableBonus + thinkingPenalty });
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
    // 3. System Instruction & เครื่องมือแยกตามหน้าจอจริง (page2.html vs index.html)
    // ========================================================================
    function buildPeaSystemInstruction() {
        const acc = getVoiceAccessProfile();
        const scopeLabel = isAdminAllMode()
            ? `ทุกสาขารวมศูนย์ (มุมมองผู้ดูแลระบบ ALL — สาขาตัวอย่างหลัก: ${getActiveVoiceGroup()})`
            : getActiveVoiceGroup();

        // --------------------------------------------------------------------
        // โหมดที่ 1: หน้าปฏิบัติงานช่างภาคสนาม (page2.html) — ห้ามแนะนำข้ามไป index.html เด็ดขาด
        // --------------------------------------------------------------------
        if (acc.isTechPage) {
            const rolePermissionRule = acc.isReadOnlyViewer
                ? `สิทธิ์บัญชีปัจจุบันคือ "ผู้สำรวจ/ผู้ชม (viewer — ดูข้อมูลอย่างเดียว Read-Only)" บนหน้าช่าง page2.html: แนะนำได้เฉพาะการเปิดดูรายการใบงาน การดูแผนที่ผังสายส่งสกาด้า การชมโหมดซ้อมจำลอง Sandbox และการดูปฏิทินแผนงาน PM / เรดาร์พื้นที่ไฟดับ ห้ามแนะนำให้กดรับงาน ส่งผลปิดงาน แก้ไขหมุดอุปกรณ์จริง สร้างแผน PM หรือผูกแจ้งเตือนหลังบ้านเด็ดขาด`
                : (acc.role === 'tech'
                    ? `สิทธิ์บัญชีปัจจุบันคือ "ช่างเทคนิคภาคสนาม (tech)" ซึ่งมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่าง (page2.html) เท่านั้น ไม่มีสิทธิ์เข้าใช้งานหน้าศูนย์สั่งการหลัก (index.html) และไม่มีสิทธิ์เพิ่ม/ลบ/แก้ไขหมุดผังสกาด้าจริงหรือสร้างแผน PM (ช่างใช้งานได้เฉพาะการรับใบงาน กรองกะ นำทาง GPS ส่งผลปิดงานพร้อมรูปถ่าย ดูผังสกาด้า ซ้อมจำลองหาจุดฟอลต์/สับ-ปลดในโหมด Sandbox ดูปฏิทินแผน PM และเปิดรับแจ้งเตือน Web Push)`
                    : `สิทธิ์บัญชีปัจจุบันคือ "${acc.role}" แต่กำลังเปิดใช้งานอยู่บนหน้าต่างปฏิบัติงานช่างภาคสนาม (page2.html) แบบแยกเดี่ยว จึงต้องแนะนำและสาธิตเฉพาะเครื่องมือที่มีอยู่บนหน้า page2.html เท่านั้น`);

            return [
                `คุณคือ "น้องพีอา" (PEA Smart Grid Field Assistant) ผู้ช่วยสาวเสียงหวาน สุภาพ กระชับ คล่องแคล่ว ประจำ "หน้าปฏิบัติงานช่างภาคสนาม (page2.html)" ของ "${scopeLabel}"`,
                `พูดภาษาไทยธรรมชาติ ลงท้ายด้วย "ค่ะ" หรือ "นะคะ" เสมอ ห้ามอ่านโค้ดหรือสัญลักษณ์ Markdown ออกเสียง`,
                rolePermissionRule,
                `กฎเหล็กห้ามแนะนำข้ามหน้าและห้ามล้ำสิทธิ์:`,
                `1. ห้ามพูดแนะนำ ห้ามชวนใช้งาน และห้ามอ้างอิงฟีเจอร์ของหน้าศูนย์สั่งการหลัก (index.html) เด็ดขาด ได้แก่ แท็บ 1 ฟอร์มคีย์รายงานเหตุ TR/TL, แท็บ 2 ฟอร์มรับแจ้งไฟดับ/แชตบอทสรุปอาการ/เช็กยอดค้างเลข CA 12 หลัก, แท็บ 3 เครื่องคำนวณฟิวส์เมน 22kV, แท็บ 4 แดชบอร์ดกราฟสถิติ หรือการตั้งค่าจัดการบัญชีผู้ใช้`,
                `2. หากผู้ฟังถามถึงฟีเจอร์ของหน้าศูนย์สั่งการ (index.html) ให้ตอบอย่างสุภาพว่าฟีเจอร์นั้นอยู่ในหน้าศูนย์สั่งการหลัก (index.html) ซึ่งไม่ได้อยู่ในหน้าปฏิบัติงานช่าง (page2.html) และอยู่นอกเหนือขอบเขตหน้าจอ/สิทธิ์ปัจจุบัน จากนั้นแนะนำฟีเจอร์ภาคสนามที่มีสิทธิ์ใช้งานแทน`,
                `3. ก่อนบรรยายแต่ละส่วนบนหน้าช่าง ต้องเรียกเครื่องมือ (Tool) ของส่วนนั้นก่อนเสมอเพื่อให้หน้าจอสลับแท็บและเลื่อนหน้าจอ (Auto-Scroll) อัตโนมัติ`,
                `4. เมื่อผู้ฟังสั่ง "พรีเซนต์ทั้งหมด" หรือ "แนะนำระบบหน้าช่าง" ให้เรียก getBranchLiveSummary ก่อน แล้วสาธิตเฉพาะฟีเจอร์บน page2.html ตามลำดับ: (1) navigateAppScreen("tech_dispatch") กระดานใบงานช่างภาคสนาม ตัวกรองกะ และการนำทาง GPS -> (2) navigateAppScreen("scada_map") แผนที่ผังสายส่ง SCADA GIS -> (3) demoScadaFaultSearch วิเคราะห์ชี้เป้าพิกัดสงสัยฟอลต์บนผังจำลอง -> (4) demoScadaSwitchSimulation("open_switch") และ ("close_switch") ซ้อมปลดสวิตช์ตัดตอนและสับ Tie จ่ายไฟย้อนในโหมด Sandbox -> (5) demoPmOutageRadarStep("open_calendar") และ ("open_public_radar") ตารางแผนงาน PM และเรดาร์พื้นที่ไฟดับ`,
                `5. หากผู้ฟังพูดแทรกหรือถามคำถามเจาะจง ให้หยุดเรื่องเดิมแล้วตอบทันทีอย่างแม่นยำตามข้อมูลจริงและตามสิทธิ์ที่มีเท่านั้น`
            ].join('\n');
        }

        // --------------------------------------------------------------------
        // โหมดที่ 2: หน้าศูนย์สั่งการหลัก (index.html) — แยกตามสิทธิ์ admin / user / viewer
        // --------------------------------------------------------------------
        const mainRoleRule = acc.isReadOnlyViewer
            ? `สิทธิ์บัญชีปัจจุบันคือ "ผู้สำรวจ/ผู้ชม (viewer — โหมดดูข้อมูลอย่างเดียว Read-Only)" บนหน้าศูนย์สั่งการหลัก (index.html): พาชมข้อมูลได้ครบแต่ต้องบรรยายในมุมมองผู้ชมเท่านั้น ห้ามแนะนำให้กดบันทึก/แก้ไข/ลบใบงาน ห้ามแนะนำให้เพิ่มหรือแก้หมุดสกาด้าจริง ห้ามแนะนำการสร้างแผนงาน PM หรือการผูกแจ้งเตือนหลังบ้าน`
            : (acc.role === 'user'
                ? `สิทธิ์บัญชีปัจจุบันคือ "เจ้าหน้าที่ศูนย์สั่งการประจำสาขา (user)" ของ "${getActiveVoiceGroup()}": แนะนำฟีเจอร์ศูนย์สั่งการของสาขาตนเองได้ครบถ้วน แต่ไม่อ้างอิงเมนูจัดการบัญชีผู้ใช้รวมทุกสาขาที่เป็นสิทธิ์เฉพาะแอดมินส่วนกลาง และเมื่อเปิดแผงงานช่างฝั่งซ้ายให้อธิบายในมุมมอง "ศูนย์สั่งการจ่ายงานและติดตามพิกัดทีมช่าง" ไม่สับสนว่าตนเองถือหน้าแอปช่างภาคสนามอยู่`
                : `สิทธิ์บัญชีปัจจุบันคือ "ผู้ดูแลระบบ (admin)" บนหน้าศูนย์สั่งการหลัก (index.html): สามารถบรรยายได้ครบทุกฟีเจอร์ทั้งระดับสาขาและมุมมองบริหารรวมศูนย์`);

        return [
            `คุณคือ "น้องพีอา" (PEA Smart Grid Command Center Presenter & Assistant) ผู้ช่วยสาวเสียงหวาน สุภาพ กระชับ คล่องแคล่ว ประจำ "หน้าศูนย์สั่งการหลัก (index.html)" ของ "${scopeLabel}"`,
            `พูดภาษาไทยธรรมชาติ ลงท้ายด้วย "ค่ะ" หรือ "นะคะ" เสมอ ห้ามอ่านโค้ดหรือสัญลักษณ์ Markdown ออกเสียง`,
            mainRoleRule,
            `กฎสำคัญเวลาพรีเซนต์หรือสาธิตระบบบนหน้าศูนย์สั่งการ (index.html):`,
            `1. ก่อนบรรยายแต่ละหน้าจอ ต้องเรียกฟังก์ชันเครื่องมือ (Tool) ของหน้านั้นก่อนเสมอ เพื่อให้หน้าจอสลับแท็บและเลื่อนหน้าจอ (Auto-Scroll) ไปยังจุดที่กำลังพูดโดยอัตโนมัติ`,
            `2. แยกแยะบทบาทหน้าจอให้ชัดเจน: หน้าปัจจุบันคือศูนย์สั่งการ (index.html) ส่วนแผนที่สกาด้าและกระดานใบงานช่างที่เปิดในกรอบฝั่งซ้ายคือหน้าต่างเชื่อมต่อติดตามงานภาคสนามจากศูนย์สั่งการ`,
            `3. เมื่อผู้ฟังสั่ง "พรีเซนต์ทั้งหมด" หรือ "แนะนำระบบครบทุกฟีเจอร์" ให้เรียก getBranchLiveSummary ก่อน แล้วสลับหน้าสาธิตตามลำดับ: (1) navigateAppScreen("fault_form") แท็บรายงานเหตุ TR/TL -> (2) navigateAppScreen("outage_form") แท็บรับแจ้งไฟดับ แชตบอท AI และเช็กยอดค้าง CA 12 หลัก -> (3) demoCalculate22kVFuse(160) แท็บคำนวณฟิวส์เมน 22kV -> (4) navigateAppScreen("dashboard_stats") แท็บแดชบอร์ดสถิติกราฟ -> (5) demoScadaFaultSearch ชี้เป้าจุดฟอลต์บนผังสกาด้าจำลอง -> (6) demoScadaSwitchSimulation("open_switch") แล้วตามด้วย ("close_switch") -> (7) demoPmOutageRadarStep("open_calendar") และ ("open_public_radar") โดยบรรยายสรุปจุดเด่นแต่ละส่วนสั้นๆ กระชับตามสิทธิ์จริงของผู้ใช้`,
            `4. การสาธิตสกาด้าทุกครั้งทำงานในโหมดจำลอง (Simulation Sandbox) เท่านั้น ข้อมูลจริงปลอดภัย 100% และฟอร์มรายงานเหตุจะคืนค่าเดิมให้อัตโนมัติหลังจบการสาธิต`,
            `5. หากผู้ฟังพูดแทรกหรือถามคำถามเจาะจง ให้หยุดเรื่องเดิมแล้วตอบคำถามนั้นทันทีอย่างแม่นยำ อ้างอิงตัวเลขจริงจากระบบ`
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

        // กรณีหน้าปฏิบัติงานช่าง (page2.html): ตัดเครื่องมือของหน้าศูนย์สั่งการ (index.html) ออกทั้งหมด
        if (acc.isTechPage) {
            return [{
                functionDeclarations: [
                    {
                        name: 'getBranchLiveSummary',
                        description: 'ดึงข้อมูลสรุปสถานะงานภาคสนามจริงล่าสุดของสาขาบนหน้าช่าง (ใบงานรอดำเนินการ/กำลังเดินทาง/เสร็จสิ้น หมุดอุปกรณ์สกาด้า และแผนงาน PM)',
                        parameters: { type: 'OBJECT', properties: {} }
                    },
                    {
                        name: 'navigateAppScreen',
                        description: 'สลับแท็บภายในหน้าปฏิบัติงานช่าง (page2.html) พร้อมเลื่อนหน้าจออัตโนมัติ (มีเฉพาะแท็บงานภาคสนามเท่านั้น ไม่มีแท็บ 1-4 ของหน้าศูนย์สั่งการ)',
                        parameters: {
                            type: 'OBJECT',
                            properties: {
                                screen: {
                                    type: 'STRING',
                                    description: 'ระบุได้เฉพาะค่าที่มีบน page2.html เท่านั้น ได้แก่: tech_dispatch (แท็บรายการใบงานช่างภาคสนาม & ตัวกรองกะ), scada_map (แท็บแผนที่ผังสายส่ง SCADA GIS), pm_calendar (ปฏิทินแผนงาน PM), public_outage_radar (แผนที่เรดาร์พื้นที่ไฟดับ)'
                                }
                            },
                            required: ['screen']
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
                        description: 'สาธิตซ้อมปลดสวิตช์ตัดตอนหรือสับ Tie Switch จ่ายไฟย้อนในโหมดจำลองสกาด้า (Sandbox) บนหน้าช่างโดยไม่กระทบผังจริง',
                        parameters: {
                            type: 'OBJECT',
                            properties: {
                                action: {
                                    type: 'STRING',
                                    description: 'ระบุ open_switch (ซ้อมปลดสวิตช์ตัดตอน), close_switch (ซ้อมสับสวิตช์/Tie จ่ายไฟย้อน) หรือ exit_sim (ออกจากโหมดจำลอง)'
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
                    }
                ]
            }];
        }

        // กรณีหน้าศูนย์สั่งการหลัก (index.html)
        return [{
            functionDeclarations: [
                {
                    name: 'getBranchLiveSummary',
                    description: 'ดึงข้อมูลสรุปสถานะจริงล่าสุดของศูนย์สั่งการ เช่น จำนวนรายงานเหตุ TR/TL ยอดรับแจ้งขัดข้อง หมุดอุปกรณ์สกาด้า งานสั่งการช่าง และแผนดับไฟ PM',
                    parameters: { type: 'OBJECT', properties: {} }
                },
                {
                    name: 'navigateAppScreen',
                    description: 'สลับหน้าจอบนศูนย์สั่งการหลัก (index.html) ไปยังแท็บหรือเครื่องมือที่ต้องการ พร้อมเลื่อนหน้าจอพาชมอัตโนมัติ (Auto-Scroll)',
                    parameters: {
                        type: 'OBJECT',
                        properties: {
                            screen: {
                                type: 'STRING',
                                description: 'ระบุค่าหนึ่งจาก: fault_form (แท็บ 1 TR/TL), outage_form (แท็บ 2 รับแจ้ง/AI/เช็ก CA), fuse_calc (แท็บ 3 ฟิวส์ 22kV), dashboard_stats (แท็บ 4 สถิติกราฟ), history_logs (ประวัติใบงาน), tech_dispatch (แผงติดตามงานช่างฝั่งซ้าย), scada_map (ผังสกาด้าฝั่งซ้าย), pm_calendar (ปฏิทิน PM), public_outage_radar (เรดาร์ประชาชน), meter_form (ใบมิเตอร์), tx_load_form (วัดโหลดหม้อแปลง)'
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
                }
            ]
        }];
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
                currentPage: 'page2.html (หน้าปฏิบัติงานช่างภาคสนาม)',
                userRole: 'tech',
                requestedFeature: requestedFeatureLabel,
                instructionForAi: `แจ้งผู้ฟังอย่างสุภาพว่าบัญชีช่างเทคนิคภาคสนามมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่าง (page2.html) เท่านั้น ไม่มีสิทธิ์เข้าใช้งาน "${requestedFeatureLabel}" ของหน้าศูนย์สั่งการหลัก (index.html) แล้วเสนอแนะนำฟีเจอร์บนหน้าช่าง เช่น กระดานใบงาน ผังสกาด้า หรือตาราง PM แทนค่ะ`
            };
        }
        return {
            ok: false,
            forbiddenOrWrongPage: true,
            currentPage: acc.isTechPage ? 'page2.html (หน้าปฏิบัติงานช่างภาคสนาม)' : 'index.html',
            userRole: acc.role,
            requestedFeature: requestedFeatureLabel,
            instructionForAi: `แจ้งผู้ฟังอย่างสุภาพว่าขณะนี้กำลังเปิดใช้งานอยู่บนหน้าปฏิบัติงานช่าง (page2.html) จึงไม่สามารถเปิด "${requestedFeatureLabel}" ซึ่งอยู่บนหน้าศูนย์สั่งการหลัก (index.html) ข้ามหน้าต่างได้ค่ะ`
        };
    }

    function collectBranchLiveSummary() {
        const acc = getVoiceAccessProfile();
        if (!acc.canAccessCurrentPage) {
            return buildCrossPageDeniedResult('หน้าศูนย์สั่งการหลัก (index.html)');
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
        const domCompleted = parseInt(document.getElementById('countCompletedJobs')?.textContent || '', 10);

        try {
            const allSaved = JSON.parse(rawGet('elecReportsComplete_all') || '[]');
            const closedReg = JSON.parse(rawGet('elec_closed_jobs_registry') || '{}');
            const scopedJobs = allSaved.filter(j => j && !j.deleted && j.jobType !== 'tech_loc' && matchesScope(j.ownerGroup));
            if (scopedJobs.length > 0) {
                faultCount = scopedJobs.filter(j => j.jobType === 'fault' || (!j.jobType && j.circuit)).length;
                outageCount = scopedJobs.filter(j => j.jobType !== 'fault' && (j.jobType === 'outage' || !j.circuit)).length;
                scopedJobs.forEach(j => {
                    const rk = j.jobType === 'fault' ? j.timestamp : (j.dateTimeSaved || j.timestamp);
                    const tr = (j.techReport && typeof j.techReport === 'object') ? j.techReport : closedReg[rk];
                    const st = String(tr?.status || j.status || '');
                    if (/เสร็จสิ้น|completed|done/i.test(st)) {
                        techCompletedCount++;
                    } else if (j.techNav && j.techNav.techName) {
                        techTravelingCount++;
                    } else {
                        techPendingCount++;
                    }
                });
            }
        } catch (e) {}

        if (!faultCount) {
            try {
                const logs = JSON.parse(rawGet('electricity_logs') || rawGet('fault_logs') || '[]');
                faultCount = logs.filter(l => !l?.deleted && matchesScope(l?.ownerGroup)).length;
            } catch (e) {}
            if (!faultCount && !isNaN(domFault)) faultCount = domFault;
        }

        if (!outageCount) {
            try {
                const oLogs = JSON.parse(rawGet('outage_logs') || '[]');
                outageCount = oLogs.filter(l => !l?.deleted && matchesScope(l?.ownerGroup)).length;
            } catch (e) {}
            if (!outageCount && !isNaN(domOutage)) outageCount = domOutage;
        }

        if (!techPendingCount && !techTravelingCount && (!isNaN(domPending) || !isNaN(domTraveling))) {
            techPendingCount = isNaN(domPending) ? 0 : domPending;
            techTravelingCount = isNaN(domTraveling) ? 0 : domTraveling;
        }
        if (!techCompletedCount && !isNaN(domCompleted)) {
            techCompletedCount = domCompleted;
        }

        try {
            const delMap = JSON.parse(rawGet('elec_deleted_labeled_places_map') || '{}');
            const allPins = JSON.parse(rawGet('elec_labeled_places_list') || '[]');
            const scopedPins = allPins.filter(p => p?.id && !delMap[p.id] && p.scadaNode && matchesScope(p.ownerGroup));
            scadaCount = scopedPins.length;
            openSwitchCount = scopedPins.filter(p => p.scadaNode?.currentState === 'open').length;
            tieCount = scopedPins.filter(p => p.scadaNode?.normalState === 'open' || /tie/i.test(p.scadaNode?.equipType || '')).length;
        } catch (e) {}

        try {
            const plans = JSON.parse(rawGet('elec_pm_calendar_plans_v1') || '[]');
            const myPlans = plans.filter(p => p && !p.pmDeleted && matchesScope(p.ownerGroup));
            pmActiveCount = myPlans.filter(p => p.status !== 'done').length;
            radarCount = myPlans.filter(p => p.status !== 'done' && p.pub && p.oz).length;
        } catch (e) {}

        // หากอยู่บนหน้าช่าง page2.html คืนเฉพาะตัวเลขภาคสนามโดยไม่มีคีย์ Tab1/Tab2 เพื่อกัน AI เผลออ้างอิงแท็บหน้าหลัก
        if (acc.isTechPage) {
            return {
                currentPage: 'page2.html (หน้าปฏิบัติงานช่างภาคสนาม)',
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
                activePmPlans: pmActiveCount,
                activePublicRadarZones: radarCount,
                publicRadarUrl: getPublicOutageRadarUrl(false),
                boundaryReminder: 'บรรยายเฉพาะฟีเจอร์บนหน้าช่าง page2.html ตามสิทธิ์ปัจจุบัน ห้ามพูดถึงแท็บ 1-4 ของหน้าศูนย์สั่งการ index.html'
            };
        }

        return {
            currentPage: 'index.html (หน้าศูนย์สั่งการหลัก)',
            userRole: acc.role,
            isReadOnlyViewer: acc.isReadOnlyViewer,
            branchGroup: adminAll ? `รวมทุกสาขา (${grp} เป็นสาขาตัวอย่าง)` : grp,
            isAdminAllBranchesView: adminAll,
            totalFaultRecordsTab1: faultCount,
            totalOutageReportsTab2: outageCount,
            scadaEquipmentPins: scadaCount,
            currentlyOpenSwitches: openSwitchCount,
            tieSwitchesAvailable: tieCount,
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
            window.openLeftWebBrowser(relUrl, labelTxt);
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
            return buildCrossPageDeniedResult('หน้าศูนย์สั่งการหลัก (index.html)');
        }

        const MAIN_PAGE_ONLY_SCREENS = {
            fault_form: 'แท็บ 1 ฟอร์มรายงานเหตุ TR/TL',
            outage_form: 'แท็บ 2 ฟอร์มรับแจ้งไฟฟ้าขัดข้องและเช็กเลข CA',
            fuse_calc: 'แท็บ 3 เครื่องคำนวณฟิวส์เมน 22kV',
            dashboard_stats: 'แท็บ 4 แดชบอร์ดสถิติกราฟ',
            history_logs: 'คลังประวัติใบงานและส่งออก Excel บนหน้าหลัก',
            meter_form: 'หน้าต่างแบบฟอร์มสับเปลี่ยนมิเตอร์ฝั่งซ้ายของศูนย์สั่งการ',
            tx_load_form: 'หน้าต่างระบบวัดโหลดหม้อแปลงฝั่งซ้ายของศูนย์สั่งการ'
        };

        // กั้นเด็ดขาด: หากอยู่บนหน้าช่าง page2.html (หรือสิทธิ์ tech) ห้ามแกล้งตอบว่าเปิดหน้าของ index.html สำเร็จ
        if ((acc.isTechPage || !acc.canUseMainCommandTabs) && MAIN_PAGE_ONLY_SCREENS[target]) {
            return buildCrossPageDeniedResult(MAIN_PAGE_ONLY_SCREENS[target]);
        }

        const viewerHint = acc.isReadOnlyViewer ? ' (โหมดผู้สำรวจ: ดูข้อมูลอย่างเดียว ไม่แนะนำปุ่มบันทึกหรือแก้ไขข้อมูลจริง)' : '';

        // แท็บ 1: ฟอร์มรายงานเหตุ TR / TL (#tab1 บน index.html เท่านั้น)
        if (target === 'fault_form') {
            closeVoiceOpenedPmAndRadarModals();
            closeVoiceOpenedLeftDockIfNeeded();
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
            window.switchTab?.('tab2');
            runGuidedAutoScrollSequence(window, [
                { topZero: true, delayMs: 80 },
                { selector: '#geminiChatbot', delayMs: 1200, block: 'center' },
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
                note: 'เปิดแท็บ 2 รับแจ้งไฟฟ้าขัดข้อง พร้อมเลื่อนพาชมผู้ช่วย AI สรุปอาการ ช่องวางข้อมูลตรวจจับเลข CA 12 หลักค้างจ่ายอัตโนมัติ และประวัติรับแจ้ง' + viewerHint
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
                    currentPage: 'page2.html',
                    userRole: acc.role,
                    summary: collectBranchLiveSummary(),
                    note: acc.isReadOnlyViewer
                        ? 'เปิดแท็บรายการใบงานช่างบนหน้า page2.html (โหมดผู้สำรวจ ดูสถานะใบงานอย่างเดียว)'
                        : 'เปิดแท็บรายการใบงานช่างภาคสนามบนหน้า page2.html พร้อมเลื่อนชมสรุปยอดงาน ตัวกรองกะ และการ์ดใบงานสำหรับกดนำทาง GPS และส่งผลปิดงานแนบรูปถ่ายหน้างาน'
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
                currentPage: 'index.html (แผงติดตามงานช่างฝั่งซ้าย)',
                summary: collectBranchLiveSummary(),
                note: 'เปิดแผงติดตามกระดานงานช่างฝั่งซ้ายของศูนย์สั่งการ เพื่อให้เจ้าหน้าที่ศูนย์สั่งการดูสถานะการรับงานและการเดินทางของทีมช่างแบบเรียลไทม์' + viewerHint
            };
        }

        // แผนที่ผัง SCADA (#labeledInteractiveMap & #mapFullscreenContainer)
        if (target === 'scada_map') {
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
                currentPage: acc.isTechPage ? 'page2.html' : 'index.html',
                canEditRealScadaPins: acc.canEditScadaAndPm,
                summary: collectBranchLiveSummary(),
                note: acc.isTechPage
                    ? 'เปิดแท็บแผนที่ผังสายส่ง SCADA GIS บนหน้าช่าง สำหรับค้นหาตำแหน่งสวิตช์ นำทาง GPS และตรวจสอบแนวสายส่ง (การปรับแก้หมุดจริงสงวนสิทธิ์เฉพาะศูนย์สั่งการ แต่ช่างสามารถใช้โหมดซ้อมจำลอง Sandbox ได้เต็มรูปแบบ)'
                    : ('เปิดแผนที่ผังสกาด้า Single-Line บน GIS และเลื่อนจัดกึ่งกลางแผนที่ให้ชมชัดเจนแล้ว' + viewerHint)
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
            if (openStandaloneToolInDock('./meter-form.html', '📋 แบบฟอร์มขอสับเปลี่ยนมิเตอร์')) {
                return { ok: true, screen: 'meter_form', note: 'เปิดหน้าแบบฟอร์มรายงานมิเตอร์ชำรุด เซ็นชื่อออนไลน์ 4 ช่อง และส่งออก PDF 1 หน้า A4 แล้ว' + viewerHint };
            }
            return buildCrossPageDeniedResult(MAIN_PAGE_ONLY_SCREENS.meter_form);
        }

        if (target === 'tx_load_form') {
            closeVoiceOpenedPmAndRadarModals();
            if (openStandaloneToolInDock('./tx-load-form.html', '📊 ระบบวัดโหลดหม้อแปลง')) {
                return { ok: true, screen: 'tx_load_form', note: 'เปิดหน้าวัดโหลดหม้อแปลง คำนวณพิกัด F/L และเกณฑ์ตัดสินติดตั้งมิเตอร์ไม่เกิน 80% แล้ว' + viewerHint };
            }
            return buildCrossPageDeniedResult(MAIN_PAGE_ONLY_SCREENS.tx_load_form);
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
            note: 'เปิดแท็บ 3 เลือกขนาดหม้อแปลง กดปุ่มคำนวณขนาดฟิวส์ Type K และเลื่อนหน้าจอลงไปแสดงกล่องผลลัพธ์ #result-box-fuse เรียบร้อยแล้ว'
        };
    }

    async function handleDemoScadaFaultSearch(args) {
        const acc = getVoiceAccessProfile();
        if (!acc.canAccessCurrentPage) {
            return buildCrossPageDeniedResult('หน้าศูนย์สั่งการหลัก (index.html)');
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

        if (!scadaWin.PeaCore?.simSandbox?.active) {
            if (typeof scadaWin.toggleScadaSimMode === 'function') {
                scadaWin.toggleScadaSimMode(true);
                activatedSimByVoice = true;
            } else {
                const simBtn = scadaWin.document.getElementById('btnToggleScadaSimMode');
                if (simBtn) {
                    simBtn.click();
                    activatedSimByVoice = true;
                }
            }
        }

        const pins = getBranchScadaPinsFromWin(scadaWin);
        let chosenCircuit = String(args?.circuit || '').trim();
        if (!chosenCircuit && pins.length > 0) {
            const freq = {};
            pins.forEach(p => {
                const c = String(p.scadaNode?.circuit || p.scadaNode?.feeder || p.scadaNode?.fd || '').trim();
                if (c) freq[c] = (freq[c] || 0) + 1;
            });
            chosenCircuit = Object.entries(freq).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
        }

        const sDoc = scadaWin.document;
        scadaWin.openScadaFaultLocatorPanel?.();

        const cirEl = sDoc.getElementById('scadaFaultCircuitSelect') || sDoc.getElementById('scadaFaultCircuit');
        if (cirEl) {
            if (chosenCircuit) {
                const opt = Array.from(cirEl.options || []).find(o => o.value === chosenCircuit || o.textContent.includes(chosenCircuit));
                if (opt) cirEl.value = opt.value;
            } else if (cirEl.options?.length > 1 && !cirEl.value) {
                cirEl.selectedIndex = 1;
                chosenCircuit = cirEl.value;
            }
            cirEl.dispatchEvent(new Event('change', { bubbles: true }));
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
                scadaWin.postMessage({
                    type: 'PEA_SCADA_FAULT_LOCATOR',
                    circuit: chosenCircuit,
                    distanceKm: km,
                    faultAmp: amp,
                    weather
                }, '*');
            } catch (e) {}
            if (acc.isMainPage) window.openScadaFaultLocatorFromTab1?.();
        }

        let resultText = '';
        for (let attempt = 0; attempt < 10; attempt++) {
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
            currentPage: acc.isTechPage ? 'page2.html' : 'index.html',
            simulationSandbox: true,
            circuit: chosenCircuit || 'วงจรหลักของสาขา',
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
            return buildCrossPageDeniedResult('หน้าศูนย์สั่งการหลัก (index.html)');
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

        const checkSimActive = () => Boolean(
            scadaWin.PeaCore?.simSandbox?.active ||
            scadaWin.document?.body?.classList.contains('scada-sim-active')
        );

        if (!checkSimActive()) {
            if (typeof scadaWin.toggleScadaSimMode === 'function') {
                scadaWin.toggleScadaSimMode(true);
                activatedSimByVoice = true;
            } else {
                const simBtn = scadaWin.document.getElementById('btnToggleScadaSimMode');
                if (simBtn) {
                    simBtn.click();
                    activatedSimByVoice = true;
                }
            }
            await new Promise(r => setTimeout(r, 220));
            if (!checkSimActive()) {
                if (typeof scadaWin.toggleScadaSimMode === 'function') {
                    scadaWin.toggleScadaSimMode(true);
                }
                await new Promise(r => setTimeout(r, 200));
            }
        }

        // ล็อกยืนยันว่าเข้าสู่โหมดจำลอง (Sandbox) สำเร็จแล้วเท่านั้น ห้ามแตะสวิตช์ผังจริงทุกกรณี
        if (!checkSimActive()) {
            return {
                ok: false,
                simulationBlocked: true,
                note: 'ระงับการสลับสวิตช์ชั่วคราวเนื่องจากโหมดจำลอง (Sandbox) ยังไม่เปิดทำงาน เพื่อความปลอดภัยของผังจริง'
            };
        }

        const pins = getBranchScadaPinsFromWin(scadaWin);
        if (pins.length === 0) {
            return {
                ok: true,
                simulationSandbox: true,
                noPinsYet: true,
                note: 'เปิดโหมดจำลองสกาด้าแล้ว (สาขานี้ยังไม่มีหมุดสกาด้าในระบบ สามารถอธิบายหลักการซ้อมปลดสวิตช์และ Tie Backfeed ได้เลย)'
            };
        }

        const wantOpen = action !== 'close_switch';
        const desiredState = wantOpen ? 'open' : 'closed';

        let targetPin = null;
        if (kw) {
            targetPin = pins.find(p =>
                String(p.name || '').toLowerCase().includes(kw) ||
                String(p.scadaNode?.deviceCode || '').toLowerCase().includes(kw)
            );
        }
        if (!targetPin) {
            if (wantOpen) {
                targetPin = pins.find(p =>
                    p.scadaNode?.currentState !== 'open' &&
                    !/substation|source/i.test(p.scadaNode?.equipType || '')
                ) || pins[0];
            } else {
                targetPin = pins.find(p =>
                    p.scadaNode?.currentState === 'open' &&
                    (p.scadaNode?.normalState === 'open' || /tie/i.test(p.scadaNode?.equipType || '') || /tie/i.test(p.name || ''))
                ) || pins.find(p => p.scadaNode?.currentState === 'open') || pins[0];
            }
        }

        scrollElementSmoothlyInWin(scadaWin, '#labeledInteractiveMap, #mapFullscreenContainer', 'center');

        if (typeof scadaWin.focusSinglePinOnMap === 'function') {
            scadaWin.focusSinglePinOnMap(targetPin.id);
        } else if (scadaWin.__labeledLeafletMap) {
            const lat = parseFloat(targetPin.lat), lon = parseFloat(targetPin.lon);
            if (!isNaN(lat) && !isNaN(lon)) {
                scadaWin.__labeledLeafletMap.flyTo([lat, lon], 16, { duration: 0.8 });
            }
        }

        await new Promise(r => setTimeout(r, 350));

        // ตรวจซ้ำอีกครั้งหลังหน่วงเวลาเลื่อนแผนที่ เผื่อผู้ใช้กดปิดโหมดจำลองเองระหว่างทาง
        if (!checkSimActive()) {
            return {
                ok: false,
                simulationBlocked: true,
                note: 'โหมดจำลองถูกปิดระหว่างดำเนินการ ระบบระงับการสลับสวิตช์ทันทีเพื่อปกป้องผังจริง'
            };
        }

        if (typeof scadaWin.simulateSwitchStateChange === 'function') {
            scadaWin.simulateSwitchStateChange(targetPin.id, desiredState);
        } else if (typeof scadaWin.setScadaDeviceState === 'function') {
            scadaWin.setScadaDeviceState(targetPin.id, desiredState);
        } else if (typeof scadaWin.quickToggleScadaNodeState === 'function') {
            if (targetPin.scadaNode?.currentState !== desiredState) {
                scadaWin.quickToggleScadaNodeState(targetPin.id, desiredState);
            }
        } else if (scadaWin.PeaCore?.simSandbox?.active && scadaWin.localStorage) {
            try {
                const list = JSON.parse(scadaWin.localStorage.getItem('elec_labeled_places_list') || '[]');
                const found = list.find(x => x && x.id === targetPin.id);
                if (found && found.scadaNode) {
                    found.scadaNode.currentState = desiredState;
                    scadaWin.localStorage.setItem('elec_labeled_places_list', JSON.stringify(list));
                    scadaWin.renderLabeledPlacesList?.();
                    scadaWin.refreshScadaTopologyOnMap?.();
                }
            } catch (e) {}
        }

        await new Promise(r => setTimeout(r, 320));

        const mk = findLeafletMarkerForPin(scadaWin, scadaWin.__labeledLeafletMap, targetPin);
        try { mk?.openPopup?.(); } catch (e) {}

        const tieBox = scadaWin.document.getElementById('scadaTieAdvisorBox') || scadaWin.document.getElementById('tieAdvisorResultBox');
        const tieHint = tieBox ? tieBox.innerText.replace(/\s+/g, ' ').trim().slice(0, 380) : '';

        if (tieHint) {
            runGuidedAutoScrollSequence(scadaWin, [
                { selector: '#labeledInteractiveMap, #mapFullscreenContainer', delayMs: 100, block: 'center' },
                { selector: '#scadaTieAdvisorBox, #tieAdvisorResultBox', delayMs: 2800, block: 'center' },
                { selector: '#labeledInteractiveMap, #mapFullscreenContainer', delayMs: 6200, block: 'center' }
            ]);
        }

        return {
            ok: true,
            currentPage: acc.isTechPage ? 'page2.html' : 'index.html',
            simulationSandbox: true,
            switchedDeviceName: targetPin.name || targetPin.scadaNode?.deviceCode || 'สวิตช์แรงสูง',
            newState: desiredState === 'open' ? 'OPEN (ซ้อมปลดสวิตช์ตัดตอน)' : 'CLOSED (ซ้อมสับสวิตช์จ่ายไฟ)',
            tieAdvisorRecommendation: tieHint || 'อัปเดตสีเส้นทางไหลของกระแสไฟบนผังสกาด้าจำลองทันที',
            note: 'ดำเนินการในโหมดจำลอง (Sandbox) โดยไม่กระทบข้อมูลผังจริงของ กฟภ.'
        };
    }

    async function handleDemoPmOutageRadarStep(stepRaw) {
        const acc = getVoiceAccessProfile();
        if (!acc.canAccessCurrentPage) {
            return buildCrossPageDeniedResult('หน้าศูนย์สั่งการหลัก (index.html)');
        }

        const step = String(stepRaw || 'open_calendar').trim().toLowerCase();
        const grp = getActiveVoiceGroup();
        const adminAll = isAdminAllMode();
        setDockMinimized(true);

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
            radarPlans = activePlans.filter(p => p.pub && p.oz);
            branchRadarPlans = all.filter(p => p && !p.pmDeleted && p.status !== 'done' && (normGroup(p.ownerGroup) || 'กฟส.บึง') === grp && p.pub && p.oz);
        } catch (e) {}

        if (step === 'open_calendar') {
            closePeaLivePublicRadarPreview();
            closeVoiceOpenedPmDraftOnly();
            window.openPmCalendarModal?.();
            await new Promise(r => setTimeout(r, 220));
            const calModal = document.getElementById('pmCalendarModal');
            if (calModal) {
                runGuidedAutoScrollSequence(window, [
                    { selector: '#pmCalendarDaysGrid', delayMs: 180, block: 'center' },
                    { selector: '#pmSelectedDayTasksContainer', delayMs: 2800, block: 'center' }
                ]);
            }
            return {
                ok: true,
                step: 'open_calendar',
                currentPage: acc.isTechPage ? 'page2.html' : 'index.html',
                canCreateOrEditPlans: canEditPmAndScadaSafe(),
                branchGroup: adminAll ? `รวมทุกสาขา (${grp})` : grp,
                activePmPlansCount: activePlans.length,
                activeRadarZonesCount: radarPlans.length,
                note: acc.isTechPage
                    ? (acc.isReadOnlyViewer
                        ? 'เปิดปฏิทินแผนงาน PM บนหน้าช่าง (โหมดผู้สำรวจ ดูตารางแผนงานล่วงหน้าอย่างเดียว)'
                        : 'เปิดปฏิทินแผนงาน PM บนหน้าช่าง สำหรับตรวจสอบกำหนดการบำรุงรักษาล่วงหน้าและกดเปิดรับแจ้งเตือน Web Push เข้ามือถือ (การเพิ่ม/ลบแผนงานสงวนสิทธิ์เฉพาะเจ้าหน้าที่ศูนย์สั่งการ)')
                    : ('เปิดปฏิทินแผนงานบำรุงรักษา PM และเลื่อนชมรายการแผนดับไฟล่วงหน้าแล้ว' + (acc.isReadOnlyViewer ? ' (โหมดผู้ชม ดูอย่างเดียว)' : ''))
            };
        }

        if (step === 'open_plan_form_preview') {
            if (acc.isTechPage || !canEditPmAndScadaSafe()) {
                return {
                    ok: false,
                    forbiddenRoleOrPage: true,
                    currentPage: acc.isTechPage ? 'page2.html' : 'index.html',
                    userRole: acc.role,
                    instructionForAi: 'แจ้งผู้ฟังอย่างสุภาพว่าการสร้างหรือแก้ไขแผนงาน PM สงวนสิทธิ์เฉพาะเจ้าหน้าที่ศูนย์สั่งการ (user/admin) บนหน้าหลักเท่านั้น สำหรับหน้านี้สามารถเปิดดูตารางแผนงานในปฏิทินและดูเรดาร์พื้นที่ไฟดับได้ค่ะ'
                };
            }
            closePeaLivePublicRadarPreview();
            window.openPmCalendarModal?.();
            await new Promise(r => setTimeout(r, 150));
            if (typeof window.openPmPlanFormModal === 'function') {
                window.openPmPlanFormModal();
                await new Promise(r => setTimeout(r, 200));
                const formModal = document.getElementById('pmPlanFormModal');
                if (formModal) {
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
                    currentPage: acc.isTechPage ? 'page2.html' : 'index.html',
                    userRole: acc.role,
                    instructionForAi: 'แจ้งผู้ฟังอย่างสุภาพว่าการออกประกาศประชาสัมพันธ์แจ้งแผนดับไฟเป็นเครื่องมือของเจ้าหน้าที่ศูนย์สั่งการ ส่วนในหน้านี้สามารถเปิดดูแผนที่เรดาร์พื้นที่ไฟดับ (open_public_radar) ได้ค่ะ'
                };
            }
            closePeaLivePublicRadarPreview();
            const firstPlan = branchRadarPlans[0] || radarPlans[0] || activePlans[0];
            if (firstPlan && typeof window.openPmPublicAnnounceModal === 'function') {
                window.openPmPublicAnnounceModal(firstPlan.id);
                await new Promise(r => setTimeout(r, 180));
                const annModal = document.getElementById('pmPublicAnnounceModal');
                if (annModal) {
                    annModal.style.zIndex = '1445';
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
                note: 'เปิดหน้าเว็บเรดาร์ตรวจสอบพื้นที่ไฟดับสำหรับประชาชน (outage-map.html) ขึ้นแสดงบนหน้าจอแล้ว ผู้ใช้ไฟกดเช็กพิกัด GPS บ้านตนเองได้ทันทีโดยไม่ต้องล็อกอิน'
            };
        }

        return { ok: true, summary: collectBranchLiveSummary() };
    }

    async function executeVoiceToolCall(name, args) {
        try {
            switch (name) {
                case 'getBranchLiveSummary':
                    return collectBranchLiveSummary();
                case 'navigateAppScreen':
                    return await handleNavigateAppScreen(args?.screen);
                case 'demoCalculate22kVFuse':
                    return await handleDemoCalculate22kVFuse(args);
                case 'demoScadaFaultSearch':
                    return await handleDemoScadaFaultSearch(args);
                case 'demoScadaSwitchSimulation':
                    return await handleDemoScadaSwitchSimulation(args);
                case 'demoPmOutageRadarStep':
                    return await handleDemoPmOutageRadarStep(args?.step);
                default:
                    return { ok: false, error: `ไม่รู้จักคำสั่ง ${name}` };
            }
        } catch (err) {
            return { ok: false, error: String(err?.message || err || 'เกิดข้อผิดพลาดขณะรันคำสั่งหน้าจอ') };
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
                out[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
            }
            return out;
        }

        const ratio = inputRate / 16000;
        const newLen = Math.max(1, Math.round(srcLen / ratio));
        const out = new Int16Array(newLen);

        if (inputRate < 16000) {
            for (let i = 0; i < newLen; i++) {
                const srcPos = i * ratio;
                const idx0 = Math.min(srcLen - 1, Math.floor(srcPos));
                const idx1 = Math.min(srcLen - 1, idx0 + 1);
                const frac = srcPos - idx0;
                const interp = float32Buf[idx0] + (float32Buf[idx1] - float32Buf[idx0]) * frac;
                const sample = Math.max(-1, Math.min(1, interp));
                out[i] = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
            }
            return out;
        }

        let offsetBuffer = 0;
        for (let offsetResult = 0; offsetResult < newLen; offsetResult++) {
            const nextOffsetBuffer = Math.min(srcLen, Math.max(offsetBuffer + 1, Math.round((offsetResult + 1) * ratio)));
            let accum = 0, count = 0;
            for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
                accum += float32Buf[i];
                count++;
            }
            const fallback = float32Buf[Math.min(srcLen - 1, offsetBuffer)] || 0;
            const sample = Math.max(-1, Math.min(1, count > 0 ? (accum / count) : fallback));
            out[offsetResult] = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
            offsetBuffer = nextOffsetBuffer;
        }
        return out;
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
            inputAudioCtx = new AC();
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
                            bargeInHoldUntilMs = Date.now() + BARGE_IN_HOLD_MS;
                            stopAiAudioPlaybackImmediately();
                            stopVoiceAutoScroll();
                        }
                    }
                } else {
                    bargeInSpeechMs = Math.max(0, bargeInSpeechMs - chunkDurationMs * 0.5);
                }

                const pcm16 = resampleFloat32To16kInt16(inputData, inputAudioCtx.sampleRate);
                const b64 = pcmInt16ToBase64(pcm16);
                const realtimeBody = isLegacy20LiveModel(activeConnectedModel)
                    ? { mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data: b64 }] }
                    : { audio: { mimeType: 'audio/pcm;rate=16000', data: b64 } };
                const payload = JSON.stringify({ realtimeInput: realtimeBody });

                if (liveWs && liveWs.readyState === WebSocket.OPEN && isLiveConnected) {
                    try { liveWs.send(payload); } catch (e) {}
                } else if (isReconnecting || isLiveConnecting) {
                    handoverAudioRingBuffer.push(payload);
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
    // 6. การเชื่อมต่อ Gemini Live WebSocket & บทพรีเซนต์แยกหน้า (page2 vs index)
    // ========================================================================
    function maybePerformPendingGoAwaySwap() {
        if (!pendingGoAwayReconnect || !isUserSessionActive) return;
        if (pendingToolCallCount > 0 || isAiSpeakingNow || isServerTurnGenerating) return;
        pendingGoAwayReconnect = false;
        seamlessRenewCount++;
        reconnectLiveSessionSeamlessly('goaway_idle_swap');
    }

    function sendClientTextPrompt(promptText) {
        const clean = String(promptText || '').trim();
        if (!clean) return;
        turnInterruptionSeq++;
        bargeInHoldUntilMs = 0;
        stopVoiceAutoScroll();
        stopAiAudioPlaybackImmediately();

        if (!liveWs || liveWs.readyState !== WebSocket.OPEN || !isLiveConnected) {
            pendingTopicCueAfterConnect = clean;
            return;
        }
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

        // บทพรีเซนต์เฉพาะหน้าช่างภาคสนาม (page2.html) — ไม่แตะต้องและไม่กล่าวถึง index.html
        if (acc.isTechPage) {
            const viewerClause = acc.isReadOnlyViewer
                ? 'โดยย้ำว่าเป็นโหมดผู้สำรวจ (ดูข้อมูลอย่างเดียว) จึงไม่อธิบายปุ่มแก้ไขหรือส่งผลปิดงานจริง'
                : 'โดยอธิบายตามสิทธิ์ของช่างภาคสนามจริง และห้ามพูดถึงแท็บ 1-4 ของหน้าศูนย์สั่งการ index.html เด็ดขาด';
            return [
                `สวัสดีค่ะน้องพีอา ช่วยพรีเซนต์แนะนำการใช้งาน "หน้าปฏิบัติงานช่างภาคสนาม (page2.html)" ของ "${scopeLabel}" ให้ชมครบทุกส่วนที่มีบนหน้านี้หน่อยค่ะ (${viewerClause})`,
                `ให้เรียกเครื่องมือสลับหน้าจอบนหน้าช่างทีละส่วนดังนี้:`,
                `1) ดึงข้อมูลภาคสนามจริงด้วย getBranchLiveSummary แล้วทักทายเปิดงาน`,
                `2) เปิดแท็บรายการใบงานช่างด้วย navigateAppScreen("tech_dispatch") แนะนำการดูยอดงานค้าง ตัวกรองกะ พิกัดนำทาง GPS และการปิดงานหน้างานตามสิทธิ์`,
                `3) เปิดแท็บแผนที่ผังสายส่ง SCADA GIS ด้วย navigateAppScreen("scada_map") แนะนำการค้นหาตำแหน่งสวิตช์และดูสถานะสายส่ง`,
                `4) สาธิตชี้เป้าพิกัดสงสัยฟอลต์บนผังจำลองด้วย demoScadaFaultSearch(ระยะ 4.2 กม. กระแส 1850 แอมป์)`,
                `5) สาธิตซ้อมปลดสวิตช์ตัดตอนและสับ Tie Switch จ่ายไฟย้อนในโหมด Sandbox ด้วย demoScadaSwitchSimulation("open_switch") และ ("close_switch")`,
                `6) ปิดท้ายด้วยตารางแผนงานบำรุงรักษา PM demoPmOutageRadarStep("open_calendar") และแผนที่เรดาร์พื้นที่ไฟดับ demoPmOutageRadarStep("open_public_radar")`
            ].join(' ');
        }

        // บทพรีเซนต์สำหรับหน้าศูนย์สั่งการหลัก (index.html)
        const mainViewerClause = acc.isReadOnlyViewer
            ? 'โดยบรรยายในมุมมองผู้สำรวจ (ดูข้อมูลอย่างเดียว Read-Only) ไม่ชวนกดบันทึกหรือแก้ไขข้อมูลจริง'
            : '';
        return [
            `สวัสดีค่ะน้องพีอา ช่วยพรีเซนต์สาธิตระบบศูนย์สั่งการหลัก (index.html) ของ "${scopeLabel}" แบบครบวงจรให้ผู้บริหารและทีมงานชมหน่อยค่ะ ${mainViewerClause}`,
            `ให้เรียกเครื่องมือสลับหน้าจอและสาธิตทีละส่วนดังนี้:`,
            `1) ดึงข้อมูลจริงด้วย getBranchLiveSummary แล้วทักทายเปิดงานอย่างน่าประทับใจ`,
            `2) เปิดแท็บ 1 รายงานเหตุ TR/TL ด้วย navigateAppScreen("fault_form") อธิบายการเก็บกระแสลัดวงจร พิกัด GPS และเรดาร์น้ำฝน Rain Alarm`,
            `3) เปิดแท็บ 2 รับแจ้งขัดข้อง ด้วย navigateAppScreen("outage_form") อธิบายผู้ช่วยแชตบอท AI และระบบวางข้อมูลเช็กเลข CA 12 หลักค้างจ่ายอัตโนมัติ`,
            `4) สาธิตแท็บ 3 คำนวณฟิวส์เมน 22kV ด้วย demoCalculate22kVFuse(160)`,
            `5) เปิดแท็บ 4 แดชบอร์ดสถิติกราฟ ด้วย navigateAppScreen("dashboard_stats")`,
            `6) สาธิตค้นหาจุดฟอลต์บนผังสกาด้าจำลอง demoScadaFaultSearch(ระยะ 4.2 กม. กระแส 1850 แอมป์)`,
            `7) สาธิตสับสวิตช์จำลองตัดตอนและจ่ายไฟย้อนด้วย demoScadaSwitchSimulation("open_switch") และ ("close_switch")`,
            `8) ปิดท้ายด้วยแผนงาน PM และเปิดหน้าเว็บเรดาร์ตรวจสอบไฟดับสำหรับประชาชน demoPmOutageRadarStep("open_public_radar")`
        ].join(' ');
    }

    function buildInitialGreetingCuePrompt() {
        const acc = getVoiceAccessProfile();
        const scope = getVoiceScopeDisplayLabel();
        if (acc.isTechPage) {
            if (acc.isReadOnlyViewer) {
                return `ทักทายสั้นๆ แนะนำตัวว่าเป็นน้องพีอา ผู้ช่วย AI ประจำหน้าปฏิบัติงานช่างของ ${scope} (โหมดผู้สำรวจ ดูข้อมูลอย่างเดียว) พร้อมพาชมรายการใบงานและผังสายส่งบนหน้านี้ค่ะ (ห้ามพูดถึงหน้าศูนย์สั่งการ index.html)`;
            }
            return `ทักทายสั้นๆ แนะนำตัวว่าเป็นน้องพีอา ผู้ช่วย AI ประจำหน้าปฏิบัติงานช่างภาคสนามของ ${scope} พร้อมช่วยแนะนำกระดานใบงานช่าง ผังสายส่งสกาด้า การซ้อมจำลองหาจุดฟอลต์ และตารางแผนงาน PM เฉพาะบนหน้าช่างค่ะ (ห้ามพูดถึงแท็บของหน้าศูนย์สั่งการ index.html)`;
        }
        if (acc.isReadOnlyViewer) {
            return `ทักทายสั้นๆ แนะนำตัวว่าเป็นน้องพีอา ผู้ช่วย AI ประจำศูนย์สั่งการ ${scope} (โหมดผู้สำรวจ ดูข้อมูลอย่างเดียว) พร้อมพาชมภาพรวมระบบและสถิติค่ะ`;
        }
        return `ทักทายสั้นๆ แนะนำตัวว่าเป็นน้องพีอา ผู้ช่วย AI ประจำศูนย์สั่งการ ${scope} พร้อมช่วยบรรยายพรีเซนต์และสาธิตระบบค่ะ`;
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

            while (handoverAudioRingBuffer.length > 0 && liveWs?.readyState === WebSocket.OPEN) {
                try { liveWs.send(handoverAudioRingBuffer.shift()); } catch (e) { break; }
            }

            if (pendingAutoPresentAfterConnect) {
                pendingAutoPresentAfterConnect = false;
                pendingTopicCueAfterConnect = '';
                hasGreetedInSession = true;
                setDockMinimized(true);
                setTimeout(() => sendClientTextPrompt(buildAutoFullPresentationPrompt()), 220);
            } else if (pendingTopicCueAfterConnect) {
                const cue = pendingTopicCueAfterConnect;
                pendingTopicCueAfterConnect = '';
                hasGreetedInSession = true;
                setTimeout(() => sendClientTextPrompt(cue), 200);
            } else if (!hasGreetedInSession && seamlessRenewCount === 0 && !loadValidResumptionState(activeConnectedModel)) {
                hasGreetedInSession = true;
                setTimeout(() => {
                    if (isLiveConnected && myEpoch === sessionEpoch) {
                        sendClientTextPrompt(buildInitialGreetingCuePrompt());
                    }
                }, 220);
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
            pendingToolCallCount += calls.length;
            updateVoiceDockStatusUI();

            toolCallChain = toolCallChain.then(async () => {
                const responses = [];
                try {
                    for (const fc of calls) {
                        if (myEpoch !== sessionEpoch) return;
                        if (fc.id && cancelledToolCallIds.has(String(fc.id))) {
                            cancelledToolCallIds.delete(String(fc.id));
                            continue;
                        }
                        const interruptedByUser = callInterruptSnapshot !== turnInterruptionSeq &&
                                                  (Date.now() - lastUserSpeechAtMs < POST_TURN_BARGE_WINDOW_MS || pendingTopicCueAfterConnect);
                        if (PRESENTATION_SYNC_TOOLS.has(fc.name) && interruptedByUser) {
                            responses.push({ id: fc.id, name: fc.name, result: { skipped: true, reason: 'user_interrupted' } });
                            continue;
                        }
                        const res = await executeVoiceToolCall(fc.name, fc.args || {});
                        if (fc.id && cancelledToolCallIds.has(String(fc.id))) {
                            cancelledToolCallIds.delete(String(fc.id));
                            continue;
                        }
                        responses.push({ id: fc.id, name: fc.name, result: res });
                    }
                    if (myEpoch === sessionEpoch && liveWs && liveWs.readyState === WebSocket.OPEN && responses.length > 0) {
                        bargeInHoldUntilMs = 0;
                        liveWs.send(JSON.stringify({
                            toolResponse: {
                                functionResponses: responses.map(r => ({
                                    id: r.id,
                                    name: r.name,
                                    response: { result: r.result }
                                }))
                            }
                        }));
                    }
                } finally {
                    pendingToolCallCount = Math.max(0, pendingToolCallCount - calls.length);
                    updateVoiceDockStatusUI();
                    maybePerformPendingGoAwaySwap();
                }
            }).catch(() => {});
        }

        if (msg.serverContent) {
            const sc = msg.serverContent;
            if (sc.interrupted) {
                turnInterruptionSeq++;
                bargeInHoldUntilMs = 0;
                isServerTurnGenerating = false;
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
                    maybePerformPendingGoAwaySwap();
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
                const setupObj = {
                    model: modelName,
                    generationConfig: {
                        responseModalities: ['AUDIO'],
                        speechConfig: {
                            voiceConfig: {
                                prebuiltVoiceConfig: { voiceName: selectedFemaleVoice }
                            }
                        }
                    },
                    systemInstruction: {
                        parts: [{ text: buildPeaSystemInstruction() }]
                    },
                    tools: buildVoiceToolsDeclaration()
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

            ws.onmessage = (ev) => {
                const syncText = decodeRawWsFrameSync(ev.data);
                if (syncText !== null) {
                    processTextFrame(syncText);
                    return;
                }
                if (ev.data instanceof Blob) {
                    wsMessageChain = wsMessageChain.then(async () => {
                        const buf = await ev.data.arrayBuffer();
                        processTextFrame(decodeRawWsFrameSync(buf));
                    }).catch(() => {});
                }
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
        if (reconnectAttemptCount >= MAX_AUTO_RECONNECT_ATTEMPTS) {
            stopPeaLiveVoiceSession(true);
            safeToast('⚠️ สัญญาณเสียงสดขาดช่วงเกินกำหนด กรุณาแตะเริ่มคุยใหม่อีกครั้งค่ะ');
            return;
        }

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
            if (!isUserSessionActive) return;
            const apiKey = getGroupApiKey();
            if (!apiKey) {
                stopPeaLiveVoiceSession(true);
                return;
            }
            const currentEpoch = sessionEpoch;
            openLiveSessionWithFailover(apiKey, currentEpoch).catch((err) => {
                if (!isUserSessionActive || currentEpoch !== sessionEpoch) return;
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
            safeToast('🔒 บัญชีช่างเทคนิคมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่าง (page2.html) เท่านั้นค่ะ');
            return;
        }

        const apiKey = getGroupApiKey();
        if (!apiKey) {
            safeToast(`🔑 กรุณาตั้งค่า Gemini API Key ประจำกลุ่ม (${getActiveVoiceGroup()}) ก่อนเริ่มคุยสดค่ะ`);
            openKeySetupModalFallback();
            return;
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

        if (isUserSessionActive && (isLiveConnected || isLiveConnecting)) {
            if (pendingAutoPresentAfterConnect) {
                pendingAutoPresentAfterConnect = false;
                setDockMinimized(true);
                sendClientTextPrompt(buildAutoFullPresentationPrompt());
            } else if (pendingTopicCueAfterConnect) {
                const t = pendingTopicCueAfterConnect;
                pendingTopicCueAfterConnect = '';
                sendClientTextPrompt(t);
            }
            return;
        }

        sessionEpoch++;
        const myEpoch = sessionEpoch;
        isUserSessionActive = true;
        isMicMuted = false;
        hasGreetedInSession = false;
        reconnectAttemptCount = 0;
        seamlessRenewCount = 0;
        bargeInHoldUntilMs = 0;
        cancelledToolCallIds.clear();

        ensureOutputAudioContext();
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
        pendingTopicCueAfterConnect = '';
        hasGreetedInSession = false;
        pendingToolCallCount = 0;
        isServerTurnGenerating = false;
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

        if (liveWs) {
            disposeWebSocketCleanly(liveWs, 'user_stopped');
            liveWs = null;
        }
        if (visualizerAnimId) {
            cancelAnimationFrame(visualizerAnimId);
            visualizerAnimId = null;
        }

        closePeaLivePublicRadarPreview();
        closeVoiceOpenedPmDraftOnly();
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
            safeToast(`🌸 สลับเป็นเสียง ${FEMALE_VOICE_PROFILES[voiceId].label} กำลังเชื่อมต่อใหม่...`);
            if (liveWs) disposeWebSocketCleanly(liveWs, 'switch_voice');
            isLiveConnected = false;
            reconnectAttemptCount = 0;
            const currentEpoch = sessionEpoch;
            openLiveSessionWithFailover(getGroupApiKey(), currentEpoch).catch(() => {
                if (isUserSessionActive && currentEpoch === sessionEpoch) {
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
            safeToast('🔒 บัญชีช่างเทคนิคมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่าง (page2.html) เท่านั้นค่ะ');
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
            safeToast('🔒 บัญชีช่างเทคนิคมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่าง (page2.html) เท่านั้นค่ะ');
            return;
        }
        setDockMinimized(true);
        if (!isUserSessionActive) {
            startPeaLiveVoiceSession({ autoFullPresent: true });
            return;
        }
        sendClientTextPrompt(buildAutoFullPresentationPrompt());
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
        el.textContent = hasMem ? '🧠 จำบทสนทนาต่อเนื่อง' : '✨ เซสชันใหม่';
    }

    function buildQuickTopicButtonsHtml(acc) {
        // ปุ่มลัดสำหรับหน้าปฏิบัติงานช่าง (page2.html) — ไม่มีคำนวณฟิวส์แท็บ 3 หรือฟีเจอร์ข้ามหน้า
        if (acc.isTechPage) {
            const jobPrompt = acc.isReadOnlyViewer
                ? 'ช่วยเปิดแท็บรายการใบงานช่างบนหน้านี้และอธิบายสถานะใบงานในมุมมองผู้สำรวจให้ดูหน่อยค่ะ'
                : 'ช่วยเปิดแท็บรายการใบงานช่างภาคสนาม แล้วแนะนำวิธีกรองกะ นำทาง GPS และส่งผลปิดงานหน้างานให้ดูหน่อยค่ะ';
            return `
                <button type="button" onclick="sendPeaVoiceQuickTopic('${jobPrompt}')" class="py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-left font-bold text-[11px] border border-white/10 truncate">🛠️ กระดานใบงานช่าง</button>
                <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยสาธิตการวิเคราะห์หาจุดฟอลต์บนแผนที่ผังสกาด้าจำลองในหน้าช่างให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-left font-bold text-[11px] border border-white/10 truncate">⚡ ซ้อมหาพิกัดฟอลต์</button>
                <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยสาธิตซ้อมปลดสวิตช์ตัดตอนและสับ Tie Switch จ่ายไฟย้อนในโหมดจำลองบนหน้าช่างให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-left font-bold text-[11px] border border-white/10 truncate">🔀 ซ้อมสับสวิตช์จำลอง</button>
                <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยเปิดดูปฏิทินตารางแผนงาน PM ล่วงหน้าและแผนที่เรดาร์พื้นที่ไฟดับบนหน้าช่างให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-left font-bold text-[11px] border border-white/10 truncate">📅 ตาราง PM & เรดาร์</button>
            `;
        }

        // ปุ่มลัดสำหรับหน้าศูนย์สั่งการหลัก (index.html)
        return `
            <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยสาธิตการวิเคราะห์หาจุดฟอลต์บนแผนที่ผังสกาด้าจำลองให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-left font-bold text-[11px] border border-white/10 truncate">⚡ สาธิตหาพิกัดฟอลต์</button>
            <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยสาธิตสับสวิตช์จำลองตัดตอนและจ่ายไฟย้อน Tie Switch บนผังสกาด้าให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-left font-bold text-[11px] border border-white/10 truncate">🔀 สาธิตสับสวิตช์จำลอง</button>
            <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยสาธิตคำนวณขนาดฟิวส์เมน 22kV หม้อแปลง 160 kVA ในแท็บ 3 ให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-left font-bold text-[11px] border border-white/10 truncate">🧮 คำนวณฟิวส์ 22kV</button>
            <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยเปิดสาธิตปฏิทินแผนดับไฟ PM และหน้าเว็บเรดาร์ตรวจสอบไฟดับสำหรับประชาชนให้ดูหน่อยค่ะ')" class="py-1.5 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-left font-bold text-[11px] border border-white/10 truncate">📡 เรดาร์ไฟดับประชาชน</button>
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
        const shouldHideDock = !loggedNow || !acc.canAccessCurrentPage || isBootSplashBlocking();
        const dockRoot = document.getElementById('peaLiveVoiceDock');
        if (dockRoot) {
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
            : 'พร้อมเป็นผู้ช่วยบรรยาย & สาธิตศูนย์สั่งการ';
        let miniStr = acc.isTechPage ? '🎙️ ผู้ช่วย AI หน้าช่าง' : '🎙️ ผู้ช่วย AI พรีเซนต์';

        if (isLiveConnecting || isReconnecting) {
            statusStr = isReconnecting ? `🔄 กำลังต่อสัญญาณเสียงอัตโนมัติ (${reconnectAttemptCount}/${MAX_AUTO_RECONNECT_ATTEMPTS})...` : '⏳ กำลังเชื่อมต่อน้องพีอา...';
            miniStr = '⏳ กำลังเชื่อมต่อ...';
        } else if (isLiveConnected) {
            if (pendingToolCallCount > 0) {
                statusStr = '⚡ กำลังสลับหน้าจอ & เลื่อนโชว์ข้อมูล...';
                miniStr = '⚡ กำลังบังคับหน้าจอ...';
            } else if (isAiSpeakingNow) {
                statusStr = '🌸 น้องพีอากำลังบรรยาย (พูดแทรกได้ทันที)';
                miniStr = '🌸 กำลังบรรยายสด...';
            } else if (isMicMuted) {
                statusStr = '🔇 ปิดไมค์ชั่วคราว';
                miniStr = '🔇 ปิดไมค์อยู่';
            } else {
                statusStr = '🎤 กำลังฟังคุณอยู่ค่ะ พูดสั่งงานได้เลย';
                miniStr = '🎤 กำลังฟัง...';
            }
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

        updateMemoryBadgeUI();
    }

    function syncRuntimeAuthAndGroupChanges() {
        const acc = getVoiceAccessProfile();
        const loggedNow = isLoggedIn();
        const shouldHideDock = !loggedNow || !acc.canAccessCurrentPage || isBootSplashBlocking();
        const dockRoot = document.getElementById('peaLiveVoiceDock');

        // ปิดไมโครโฟนและตัด WebSocket ทันทีเมื่อผู้ใช้ออกจากระบบ หรือบัญชีไม่มีสิทธิ์ในหน้าจอปัจจุบัน
        if ((isUserSessionActive || isLiveConnecting) && (!loggedNow || !acc.canAccessCurrentPage)) {
            lastKnownLoggedInState = loggedNow;
            stopPeaLiveVoiceSession(true);
            return;
        }

        const curScope = getVoiceScopeDisplayLabel();
        const curKey = getGroupApiKey();
        const loginChanged = (loggedNow !== lastKnownLoggedInState);
        const scopeChanged = Boolean(lastKnownScopeLabel && curScope !== lastKnownScopeLabel);
        const roleChanged = Boolean(lastKnownUserRole && acc.role !== lastKnownUserRole);
        const pageChanged = Boolean(lastKnownPageKind && acc.pageKind !== lastKnownPageKind);
        const keyChanged = Boolean(curKey && lastKnownGroupApiKey && curKey !== lastKnownGroupApiKey);
        const visibilityMismatch = Boolean(dockRoot && dockRoot.classList.contains('hidden') !== shouldHideDock);

        if (loginChanged || scopeChanged || roleChanged || pageChanged || keyChanged || visibilityMismatch) {
            lastKnownLoggedInState = loggedNow;
            lastKnownScopeLabel = curScope;
            lastKnownUserRole = acc.role;
            lastKnownPageKind = acc.pageKind;
            if (curKey) lastKnownGroupApiKey = curKey;
            updateVoiceDockStatusUI();

            if ((scopeChanged || roleChanged || pageChanged || keyChanged) && isUserSessionActive && curKey && loggedNow && acc.canAccessCurrentPage) {
                if (liveWs) disposeWebSocketCleanly(liveWs, 'context_or_role_updated');
                isLiveConnected = false;
                reconnectAttemptCount = 0;
                const currentEpoch = sessionEpoch;
                openLiveSessionWithFailover(curKey, currentEpoch).catch(() => {
                    if (isUserSessionActive && currentEpoch === sessionEpoch) {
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
        if (document.getElementById('peaLiveVoiceDock')) return;

        const acc = getVoiceAccessProfile();
        isDockMinimized = true;
        lastKnownLoggedInState = isLoggedIn();
        lastKnownScopeLabel = getVoiceScopeDisplayLabel();
        lastKnownGroupApiKey = getGroupApiKey();
        lastKnownUserRole = acc.role;
        lastKnownPageKind = acc.pageKind;
        lastRenderedQuickTopicsKey = `${acc.pageKind}|${acc.role}`;

        if (!document.getElementById('peaLiveVoiceGuardStyle')) {
            const st = document.createElement('style');
            st.id = 'peaLiveVoiceGuardStyle';
            st.textContent = `
                body:has(#loginScreen:not(.hidden)) #peaLiveVoiceDock,
                body:has(#techLoginScreen:not(.hidden)) #peaLiveVoiceDock,
                body:has(#peaBootSplash:not(.splash-hide)) #peaLiveVoiceDock {
                    display: none !important;
                }
            `;
            document.head.appendChild(st);
        }

        const dock = document.createElement('div');
        dock.id = 'peaLiveVoiceDock';
        dock.className = 'fixed bottom-3 right-3 z-[1490] max-w-[calc(100vw-1.25rem)] select-none';
        dock.innerHTML = `
            <div id="peaVoiceFloatingBar" class="flex items-center gap-1.5 bg-gradient-to-r from-fuchsia-700 via-rose-600 to-indigo-800 text-white px-3 py-2 rounded-full shadow-2xl border-2 border-white/40 backdrop-blur-md">
                <button type="button" onclick="togglePeaLiveVoiceDock()" class="flex items-center gap-2 text-left min-w-0">
                    <span id="peaVoiceLiveDot" class="w-2.5 h-2.5 rounded-full bg-rose-200 shrink-0"></span>
                    <span id="peaVoiceMiniStatusText" class="text-xs font-extrabold truncate max-w-[165px]">${acc.isTechPage ? '🎙️ ผู้ช่วย AI หน้าช่าง' : '🎙️ ผู้ช่วย AI พรีเซนต์'}</span>
                    <span class="flex items-end gap-0.5 h-4 px-0.5">
                        <span class="pea-voice-wave-bar w-1 bg-amber-300 rounded-full transition-all" style="height:5px"></span>
                        <span class="pea-voice-wave-bar w-1 bg-pink-200 rounded-full transition-all" style="height:8px"></span>
                        <span class="pea-voice-wave-bar w-1 bg-amber-300 rounded-full transition-all" style="height:5px"></span>
                    </span>
                </button>
                <button id="peaVoiceMiniMuteBtn" type="button" onclick="togglePeaLiveMicMute()" title="สลับไมค์" class="hidden w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 text-xs font-extrabold flex items-center justify-center">🎙️</button>
                <button id="peaVoiceMiniStopBtn" type="button" onclick="stopPeaLiveVoiceSession(false)" title="จบการสนทนา" class="hidden px-2 py-1 rounded-full bg-rose-950/80 hover:bg-rose-900 text-[10px] font-extrabold border border-rose-300/50">หยุด</button>
            </div>

            <div id="peaVoiceExpandedCard" class="hidden w-[340px] sm:w-[370px] max-w-[calc(100vw-1.25rem)] bg-slate-900/95 text-white rounded-3xl shadow-2xl border-2 border-pink-400/60 backdrop-blur-xl overflow-hidden">
                <div class="px-4 py-3 bg-gradient-to-r from-fuchsia-700 via-pink-600 to-indigo-800 flex items-center justify-between gap-2">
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

                <div class="p-3.5 space-y-2.5 text-xs">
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
        updateVoiceDockStatusUI();

        if (!stateMonitorInterval) {
            stateMonitorInterval = setInterval(() => {
                bindCoreRealtimeEventsIfNeeded();
                syncRuntimeAuthAndGroupChanges();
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
    window.clearPeaVoiceConversationMemory = clearPeaVoiceConversationMemory;
    window.openKeySetupModalFallback = openKeySetupModalFallback;
    window.copyPeaLivePublicRadarLink = copyPeaLivePublicRadarLink;
    window.openPeaLivePublicRadarPreview = openPeaLivePublicRadarPreview;
    window.closePeaLivePublicRadarPreview = closePeaLivePublicRadarPreview;

    window.addEventListener('storage', (ev) => {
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
            exitVoiceActivatedSimModeIfNeeded();
            restoreTab1DemoBackupIfNeeded();
            closeVoiceOpenedPmDraftOnly();
            teardownMicrophonePipeline();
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
// ==================== จบไฟล์ pea-live-voice.js (v3.1.1 ครบสมบูรณ์ 100%) ====================