// ============================================================================
// 📞🔊 PEA SMART GRID — LINE-STYLE FULL-DUPLEX GROUP CALL & ONLINE STANDBY v1.0 (pea-group-call.js)
// ระบบออนไลน์สแตนด์บาย + โทรกลุ่มพูดพร้อมกันได้อิสระ (Full-Duplex WebRTC Mesh)
// เชื่อมระหว่าง "ศูนย์สั่งการ (index.html)" และ "หน้าช่าง / ผัง SCADA (page2.html)"
// - ชั้นที่ 1: ปุ่มออนไลน์ (MQTT WSS + Same-Origin WS Hub) เช็คชื่อคนพร้อมรับสาย ไม่กินไมค์ คนไม่ออนไลน์ไม่ถูกรบกวน
// - ชั้นที่ 2: ปุ่มโทรกลุ่ม (WebRTC Mesh + Perfect Negotiation Glare Guard) คุยสวนกันได้ทันทีผ่าน 4G/5G/Wi-Fi
// ============================================================================
(function () {
    'use strict';

    const pathLower = String(window.location?.pathname || '').toLowerCase();
    if (/(?:outage-map|meter-form|tx-load-form)\.html$/i.test(pathLower)) return;

    function isNestedAppSubframe() {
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

    function formatDurationClock(sec) {
        const total = Math.max(0, Math.floor(Number(sec) || 0));
        const hrs = Math.floor(total / 3600);
        const mins = Math.floor((total % 3600) / 60);
        const secs = total % 60;
        if (hrs > 0) {
            return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
        }
        return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }

    function applyTriggerButtonVisual(btn, compact, st) {
        if (!btn) return;
        const state = st && typeof st === 'object' ? st : {};
        const clockTxt = state.clockTxt || '00:00';
        const activeCount = Number(state.activeInCallCount || 0);
        const totalCount = Number(state.totalOnline || 0);

        if (state.inCall) {
            btn.className = compact
                ? 'bg-emerald-500 hover:bg-emerald-600 text-slate-950 px-2.5 py-1 rounded-lg text-[11px] font-extrabold shadow-sm transition flex items-center gap-1 whitespace-nowrap shrink-0 tabular-nums'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-2.5 py-1.5 rounded-xl text-xs font-extrabold transition shadow-md flex items-center gap-1.5 border border-emerald-200 whitespace-nowrap shrink-0 tabular-nums';
            btn.innerHTML = `${state.isMuted ? '🔇' : '🔊'} <span>ในสาย (${activeCount}) · ${clockTxt}</span>`;
        } else if (state.isRinging) {
            btn.className = compact
                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 px-2.5 py-1 rounded-lg text-[11px] font-extrabold shadow-md transition flex items-center gap-1 whitespace-nowrap shrink-0'
                : 'bg-amber-400 hover:bg-amber-300 text-slate-950 px-2.5 py-1.5 rounded-xl text-xs font-extrabold transition shadow-md flex items-center gap-1.5 border border-white whitespace-nowrap shrink-0';
            btn.innerHTML = `🔔 <span>สายเข้ากลุ่ม!</span>`;
        } else if (state.isOnline) {
            const subText = activeCount > 0 ? `คุยอยู่ ${activeCount}` : `ออนไลน์ ${totalCount}`;
            btn.className = compact
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-sm transition flex items-center gap-1 whitespace-nowrap shrink-0 tabular-nums'
                : 'bg-emerald-600/95 hover:bg-emerald-500 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5 border border-emerald-300/60 whitespace-nowrap shrink-0 tabular-nums';
            btn.innerHTML = `🟢 <span>โทรกลุ่ม (${subText})</span>`;
        } else {
            btn.className = compact
                ? 'bg-slate-700 hover:bg-slate-600 text-slate-100 border border-slate-500 px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-sm transition flex items-center gap-1 whitespace-nowrap shrink-0'
                : 'bg-sky-600/95 hover:bg-sky-500 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-sky-300/45 whitespace-nowrap shrink-0';
            btn.innerHTML = `📞 <span>โทรกลุ่ม</span>`;
        }
    }

    // กรณีเปิด page2.html ซ้อนใน Iframe ฝั่งซ้ายของศูนย์สั่งการ ให้ส่งคำสั่งเปิดหน้าต่างโทรกลุ่มไปที่หน้าหลักตัวแม่ และซิงก์ป้ายสถานะสดตรงกันเสมอ
    if (isNestedAppSubframe()) {
        const delegateOpenToParent = function () {
            try {
                if (window.parent && typeof window.parent.openPeaGroupCallModal === 'function') {
                    window.parent.openPeaGroupCallModal();
                }
            } catch (e) {}
        };
        window.openPeaGroupCallModal = delegateOpenToParent;
        const syncSubframeGroupCallButtons = function () {
            const scadaBar = document.getElementById('scadaControlToolbar');
            const rightGroup = scadaBar ? scadaBar.querySelector('.flex.items-center.gap-1\\.5.flex-wrap:last-child') : null;
            if (rightGroup && !document.getElementById('btnScadaToolbarGroupCall')) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.id = 'btnScadaToolbarGroupCall';
                btn.onclick = delegateOpenToParent;
                rightGroup.insertBefore(btn, rightGroup.firstChild);
            }
            let parentState = null;
            try {
                parentState = window.parent ? window.parent.__peaGroupCallState : null;
            } catch (e) {}
            applyTriggerButtonVisual(document.getElementById('peaGroupCallTechBtn'), false, parentState);
            applyTriggerButtonVisual(document.getElementById('btnScadaToolbarGroupCall'), true, parentState);
        };
        syncSubframeGroupCallButtons();
        setInterval(syncSubframeGroupCallButtons, 1000);
        return;
    }

    const MQTT_BROKERS = [
        'wss://broker.emqx.io:8084/mqtt',
        'wss://broker.hivemq.com:8884/mqtt',
        'wss://mqtt.eclipseprojects.io:443/mqtt'
    ];

    const RTC_CONFIG = {
        iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun.cloudflare.com:3478' }
        ]
    };

    const HEARTBEAT_INTERVAL_MS = 4000;
    const STALE_TIMEOUT_MS = 14000;
    const DISCONNECT_GRACE_MS = 5500;
    const RING_AUTO_STOP_MS = 35000;
    const NICK_SESSION_KEY = 'pea_group_call_nick_v1';
    const AUTO_ONLINE_SESSION_KEY = 'pea_group_call_auto_online_v1';
    const ROOM_STORAGE_KEY = 'pea_group_call_room_code_v1';
    const LOCAL_BC_NAME = 'pea_group_call_local_bus_v1';

    const ROOM_PRESETS = [
        { code: 'MAIN', label: 'ห้องรวมสาขา' },
        { code: 'FAULT', label: 'ชุดแก้ไฟขัดข้อง' },
        { code: 'SCADA', label: 'ชุดสับเปลี่ยนไฟ' }
    ];

    const myId = 'u_' + Math.random().toString(36).slice(2, 8) + '_' + Date.now().toString(36).slice(-4);
    const isTechPage = /page2(?:\.html)?$/i.test(pathLower) || Boolean(document.getElementById('techMainApp'));

    let mqttClient = null;
    let mqttBrokerIdx = 0;
    let mqttConsecutiveErrors = 0;
    let mqttFailoverTimer = null;
    let wsClient = null;
    let wsReconnectTimer = null;
    let localBc = null;
    try {
        if ('BroadcastChannel' in window) localBc = new BroadcastChannel(LOCAL_BC_NAME);
    } catch (e) {}

    let isOnline = false;
    let isConnectingOnline = false;
    let pendingSilentOnlineToast = false;
    let inCall = false;
    let isJoiningCall = false;
    let callJoinEpoch = 0;
    let isMuted = false;
    let isListenOnlyMode = false;
    let isSelfSpeaking = false;
    let activeConnectedBranch = '';
    let activeRoomKey = '';
    let activeMqttSignalTopic = '';
    let activeMqttDirectTopic = '';
    let callStartedAtMs = 0;
    let callClockTimer = null;
    let heartbeatTimer = null;
    let ringTimer = null;
    let ringAutoStopTimer = null;
    let activeRingCallerName = '';
    let wakeLockSentinel = null;

    let sharedAudioCtx = null;
    let localStream = null;
    let micAnalyserTimer = null;
    let micAnalyserSource = null;
    let lastKnownLoggedIn = false;
    let lastAutoSyncedUser = '';

    // Map<peerId, MemberObj>
    const remoteUsers = new Map();
    // Map<peerId, { pc, makingOffer, ignoreOffer, disconnectTimer, analyserTimer }>
    const peerSessions = new Map();
    // Map<peerId, RTCIceCandidateInit[]>
    const pendingIceQueues = new Map();
    // Bounded deduplication set for dual MQTT + WS + BroadcastChannel delivery
    const seenMessageIds = new Set();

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

    function escHtml(str) {
        if (typeof window.escapeHtmlStr === 'function') return window.escapeHtmlStr(str);
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function sanitizeText(raw, maxLen = 48) {
        return String(raw ?? '')
            .replace(/[\u0000-\u001F\u007F]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, maxLen);
    }

    function fnv1aSlug(str) {
        let h = 0x811c9dc5;
        const s = String(str || '');
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 0x01000193);
        }
        return (h >>> 0).toString(36);
    }

    function isAppLoggedIn() {
        return rawGet('elec_app_logged_in') === 'true';
    }

    function getActiveBranchName() {
        let raw = '';
        if (typeof window.getCurrentUserGroup === 'function') {
            raw = window.getCurrentUserGroup() || '';
        }
        if (!raw) raw = rawGet('elec_app_current_group') || rawGet('elec_last_logged_group_name') || '';
        if (typeof window.normalizePeaGroupName === 'function') {
            raw = window.normalizePeaGroupName(raw) || '';
        }
        const cleaned = sanitizeText(raw, 40);
        if (!cleaned || cleaned.toLowerCase() === 'admin' || cleaned.toUpperCase() === 'ALL' || cleaned === '__ADMIN_ALL__') {
            return 'กฟส.บึง';
        }
        return cleaned
            .replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/, '$1.')
            .replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/, '$1.')
            .replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/, '$1.')
            .trim() || 'กฟส.บึง';
    }

    function getCurrentRoleLabel() {
        const role = String(rawGet('elec_app_current_role') || 'user').trim().toLowerCase();
        if (isTechPage) return role === 'admin' ? 'Admin หน้าช่าง' : 'ช่างหน้างาน';
        return role === 'admin' ? 'Admin ศูนย์สั่งการ' : 'ศูนย์สั่งการ';
    }

    function getDefaultDisplayName() {
        try {
            const savedNick = sessionStorage.getItem(NICK_SESSION_KEY);
            if (savedNick && savedNick.trim()) return sanitizeText(savedNick, 36);
        } catch (e) {}
        const rawUser = sanitizeText(rawGet('elec_app_current_user') || '', 32);
        if (rawUser) {
            const formatted = typeof window.formatTechDisplayName === 'function'
                ? sanitizeText(window.formatTechDisplayName(rawUser), 36)
                : rawUser;
            if (formatted) return formatted;
        }
        return (isTechPage ? 'ช่าง-' : 'ศูนย์-') + myId.slice(2, 6).toUpperCase();
    }

    function normalizeRoomCode(rawCode) {
        const cleaned = sanitizeText(rawCode, 28)
            .replace(/[/+#?\\]+/g, '-')
            .replace(/\s+/g, '-')
            .toUpperCase();
        return cleaned || 'MAIN';
    }

    function buildRoomKey(branch, roomCode) {
        const normBranch = sanitizeText(branch, 40) || 'กฟส.บึง';
        const normCode = normalizeRoomCode(roomCode);
        if (normCode.startsWith('GLOBAL:') || normCode.startsWith('ALL-')) {
            const shared = normCode.replace(/^GLOBAL:/, '') || 'HQ';
            return `global__${fnv1aSlug(shared)}_${shared.replace(/[^A-Z0-9_-]/g, '').slice(0, 16)}`;
        }
        const bSlug = fnv1aSlug(normBranch);
        const rAscii = normCode.replace(/[^A-Z0-9_-]/g, '') || fnv1aSlug(normCode);
        return `b_${bSlug}__r_${rAscii.slice(0, 18)}_${fnv1aSlug(normCode).slice(0, 5)}`;
    }

    function buildMqttTopics(roomKey) {
        const safeRoom = String(roomKey || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
        const safePeer = String(myId).replace(/[^a-zA-Z0-9_-]/g, '_');
        const baseTopic = `pea-smartgrid-call-v1/${safeRoom}`;
        return {
            baseTopic,
            signalTopic: `${baseTopic}/signal`,
            directTopic: `${baseTopic}/direct/${safePeer}`
        };
    }

    function markAndCheckDuplicateMsgId(mid) {
        const clean = String(mid || '').trim();
        if (!clean) return false;
        if (seenMessageIds.has(clean)) return true;
        seenMessageIds.add(clean);
        if (seenMessageIds.size > 600) {
            const first = seenMessageIds.values().next().value;
            if (first !== undefined) seenMessageIds.delete(first);
        }
        return false;
    }

    function makeMessageId() {
        return `${myId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    }

    function notifyToast(msg) {
        if (typeof window.showToast === 'function') {
            window.showToast(msg);
        }
    }

    // ========================================================================
    // 1. เสียงกริ่งเรียกเข้า & เสียงแจ้งเตือนวางสาย/รับสาย (Web Audio API)
    // ========================================================================
    function resumePausedRemoteAudios() {
        const container = document.getElementById('peaGroupCallRemoteAudios');
        if (!container || !Array.isArray(container.children) && !container.querySelectorAll) return;
        try {
            const list = container.querySelectorAll ? container.querySelectorAll('audio') : container.children;
            Array.from(list || []).forEach((aud) => {
                if (aud && aud.paused && typeof aud.play === 'function') {
                    aud.play().catch(() => {});
                }
            });
        } catch (e) {}
    }

    function ensureAudioContextUnlocked() {
        resumePausedRemoteAudios();
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return null;
            if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
                sharedAudioCtx = new Ctx();
            }
            if (sharedAudioCtx.state === 'suspended') {
                sharedAudioCtx.resume().catch(() => {});
            }
            return sharedAudioCtx;
        } catch (e) {
            return null;
        }
    }

    function playRingChime() {
        const ctx = sharedAudioCtx;
        if (!ctx || ctx.state !== 'running') return;
        try {
            const now = ctx.currentTime;
            [659.25, 880, 1046.5].forEach((freq, idx) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.value = freq;
                const t0 = now + idx * 0.14;
                gain.gain.setValueAtTime(0.075, t0);
                gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(t0);
                osc.stop(t0 + 0.3);
            });
        } catch (e) {}
        try {
            if (navigator.userActivation?.hasBeenActive && typeof navigator.vibrate === 'function') {
                navigator.vibrate([160, 90, 160]);
            }
        } catch (e) {}
    }

    function playSoftCallTone(isJoin) {
        const ctx = sharedAudioCtx;
        if (!ctx || ctx.state !== 'running') return;
        try {
            const now = ctx.currentTime;
            const freqs = isJoin ? [523.25, 783.99] : [659.25, 440];
            freqs.forEach((f, i) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.value = f;
                const t0 = now + i * 0.09;
                gain.gain.setValueAtTime(0.05, t0);
                gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(t0);
                osc.stop(t0 + 0.16);
            });
        } catch (e) {}
    }

    function startIncomingRing(callerName, callerRole) {
        if (!isOnline || inCall) return;
        activeRingCallerName = sanitizeText(callerName || 'สมาชิกในกลุ่ม', 36);
        const roleSuffix = callerRole ? ` (${sanitizeText(callerRole, 24)})` : '';
        const label = `${activeRingCallerName}${roleSuffix} เรียกโทรกลุ่ม!`;

        const modalRingTxt = document.getElementById('peaGcModalRingText');
        const floatRingTxt = document.getElementById('peaGcGlobalRingText');
        if (modalRingTxt) modalRingTxt.textContent = label;
        if (floatRingTxt) floatRingTxt.textContent = label;

        document.getElementById('peaGcModalRingBox')?.classList.remove('hidden');
        const modalOpen = !document.getElementById('peaGroupCallModal')?.classList.contains('hidden');
        if (!modalOpen) {
            document.getElementById('peaGroupCallRingBanner')?.classList.remove('hidden');
        }

        stopRingSoundOnly();
        playRingChime();
        ringTimer = setInterval(playRingChime, 2300);
        ringAutoStopTimer = setTimeout(stopIncomingRingAll, RING_AUTO_STOP_MS);
        updateAllTriggerButtonsUI();
    }

    function stopRingSoundOnly() {
        if (ringTimer) {
            clearInterval(ringTimer);
            ringTimer = null;
        }
        if (ringAutoStopTimer) {
            clearTimeout(ringAutoStopTimer);
            ringAutoStopTimer = null;
        }
    }

    function stopIncomingRingAll() {
        activeRingCallerName = '';
        stopRingSoundOnly();
        document.getElementById('peaGcModalRingBox')?.classList.add('hidden');
        document.getElementById('peaGroupCallRingBanner')?.classList.add('hidden');
        updateAllTriggerButtonsUI();
    }

    // ========================================================================
    // 2. ท่อส่งสัญญาณ Dual-Transport (MQTT WSS + Same-Origin WS + BroadcastChannel)
    // ========================================================================
    function getCurrentNameValue() {
        const inp = document.getElementById('peaGcNameInput');
        const val = sanitizeText(inp ? inp.value : '', 36);
        return val || getDefaultDisplayName();
    }

    function getCurrentRoomInputValue() {
        const inp = document.getElementById('peaGcRoomInput');
        return normalizeRoomCode(inp ? inp.value : (localStorage.getItem(ROOM_STORAGE_KEY) || 'MAIN'));
    }

    function dispatchEnvelope(envelope, targetPeerId = '') {
        if (!envelope || !activeRoomKey) return;
        markAndCheckDuplicateMsgId(envelope.mid);
        const rawJson = JSON.stringify(envelope);

        // 1) Same-Origin WebSocket Hub (สำหรับ Localhost / Cloud Run ทะลุไฟร์วอลล์ทันที)
        if (wsClient && wsClient.readyState === WebSocket.OPEN) {
            try {
                wsClient.send(rawJson);
            } catch (e) {}
        }

        // 2) MQTT over WSS (สำหรับ GitHub Pages / 4G / 5G / Wi-Fi ข้ามเครือข่ายทั่วโลก)
        if (mqttClient && mqttClient.connected) {
            try {
                if (targetPeerId) {
                    const safePeer = String(targetPeerId).replace(/[^a-zA-Z0-9_-]/g, '_');
                    const base = activeMqttSignalTopic.replace(/\/signal$/, '');
                    mqttClient.publish(`${base}/direct/${safePeer}`, rawJson);
                } else if (activeMqttSignalTopic) {
                    mqttClient.publish(activeMqttSignalTopic, rawJson);
                }
            } catch (e) {}
        }

        // 3) BroadcastChannel (สำหรับทดสอบเปิดหลายแท็บในเบราว์เซอร์เดียวกันแบบความหน่วง 0ms)
        if (localBc) {
            try {
                localBc.postMessage(envelope);
            } catch (e) {}
        }
    }

    function publishRoomSignal(type, extra = {}) {
        if (!activeRoomKey) return;
        const env = {
            v: 1,
            mid: makeMessageId(),
            type,
            from: myId,
            roomKey: activeRoomKey,
            name: getCurrentNameValue(),
            roleLabel: getCurrentRoleLabel(),
            branch: activeConnectedBranch || getActiveBranchName(),
            inCall,
            muted: isMuted || isListenOnlyMode,
            listenOnly: Boolean(inCall && isListenOnlyMode),
            speaking: inCall && !isMuted && !isListenOnlyMode && isSelfSpeaking,
            ts: Date.now(),
            ...extra
        };
        dispatchEnvelope(env, '');
    }

    function publishDirectPeerSignal(targetPeerId, type, extra = {}) {
        if (!activeRoomKey || !targetPeerId) return;
        const env = {
            v: 1,
            mid: makeMessageId(),
            type,
            from: myId,
            to: targetPeerId,
            roomKey: activeRoomKey,
            ts: Date.now(),
            ...extra
        };
        dispatchEnvelope(env, targetPeerId);
    }

    function connectSameOriginWsHub() {
        if ((!isOnline && !isConnectingOnline) || !activeRoomKey) return;
        if (wsReconnectTimer) {
            clearTimeout(wsReconnectTimer);
            wsReconnectTimer = null;
        }
        if (!/^https?:$/i.test(window.location.protocol)) return;

        try {
            const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
            const wsUrl = `${wsProto}//${window.location.host}/ws/group-call`;
            const sock = new WebSocket(wsUrl);
            wsClient = sock;

            sock.onopen = () => {
                if (wsClient !== sock || (!isOnline && !isConnectingOnline)) {
                    try { sock.close(); } catch (e) {}
                    return;
                }
                if (isConnectingOnline) {
                    finalizeOnlineConnectedState();
                } else {
                    publishRoomSignal('hello');
                }
            };

            sock.onmessage = (ev) => {
                if (wsClient !== sock || (!isOnline && !isConnectingOnline)) return;
                try {
                    const parsed = JSON.parse(String(ev.data || '{}'));
                    handleIncomingEnvelope(parsed);
                } catch (e) {}
            };

            sock.onerror = () => {};

            sock.onclose = () => {
                if (wsClient === sock) wsClient = null;
                if (isOnline && activeRoomKey) {
                    wsReconnectTimer = setTimeout(() => {
                        if (isOnline) connectSameOriginWsHub();
                    }, 5000);
                }
            };
        } catch (e) {}
    }

    function disconnectTransports(sendBye) {
        if (wsReconnectTimer) {
            clearTimeout(wsReconnectTimer);
            wsReconnectTimer = null;
        }
        if (mqttFailoverTimer) {
            clearTimeout(mqttFailoverTimer);
            mqttFailoverTimer = null;
        }
        if (sendBye && activeRoomKey) {
            publishRoomSignal('offline');
        }
        if (wsClient) {
            try { wsClient.close(); } catch (e) {}
            wsClient = null;
        }
        if (mqttClient) {
            try { mqttClient.end(true); } catch (e) {}
            mqttClient = null;
        }
    }

    if (localBc) {
        localBc.onmessage = (ev) => {
            if (!isOnline && !isConnectingOnline) return;
            handleIncomingEnvelope(ev.data);
        };
    }

    // ========================================================================
    // 3. การจัดการสมาชิกออนไลน์ + ซ่อมสาย WebRTC Mesh อัตโนมัติ (Perfect Negotiation)
    // ========================================================================
    function upsertRemoteMember(raw) {
        if (!raw || !raw.id || raw.id === myId) return;
        const memberInCall = Boolean(raw.inCall);
        remoteUsers.set(raw.id, {
            id: String(raw.id),
            name: sanitizeText(raw.name || raw.id, 36) || 'ผู้ใช้งาน',
            roleLabel: sanitizeText(raw.roleLabel || '', 24),
            branch: sanitizeText(raw.branch || '', 32),
            inCall: memberInCall,
            muted: memberInCall ? Boolean(raw.muted) : false,
            listenOnly: memberInCall ? Boolean(raw.listenOnly) : false,
            speaking: Boolean(memberInCall && !raw.muted && !raw.listenOnly && raw.speaking),
            lastSeen: Date.now()
        });
    }

    function reconcileActiveCallMesh() {
        if (!inCall || !isOnline) return;
        for (const [peerId, member] of remoteUsers.entries()) {
            if (!member.inCall) continue;
            const existing = peerSessions.get(peerId);
            const connState = existing?.pc?.connectionState || '';
            const needsFreshSession = !existing || connState === 'closed' || connState === 'failed';
            if (needsFreshSession && myId < peerId) {
                initiateOfferToPeer(peerId).catch(() => {});
            }
        }
    }

    async function handleIncomingEnvelope(data) {
        if (!data || typeof data !== 'object') return;
        if (data.from === myId) return;
        if (data.roomKey && activeRoomKey && data.roomKey !== activeRoomKey) return;
        if (data.to && data.to !== myId) return;
        if (markAndCheckDuplicateMsgId(data.mid)) return;

        const t = String(data.type || '');

        if (t === 'room-snapshot' && Array.isArray(data.members)) {
            data.members.forEach((m) => {
                if (m && m.id && m.id !== myId) upsertRemoteMember(m);
            });
            reconcileActiveCallMesh();
            renderGroupCallUI();
            return;
        }

        if (t === 'offline') {
            closePeerSession(data.from);
            remoteUsers.delete(data.from);
            renderGroupCallUI();
            return;
        }

        if (t === 'hello' || t === 'ping' || t === 'presence' || t === 'call-join' || t === 'call-leave') {
            upsertRemoteMember({
                id: data.from,
                name: data.name,
                roleLabel: data.roleLabel,
                branch: data.branch,
                inCall: t === 'call-leave' ? false : data.inCall,
                muted: data.muted,
                listenOnly: data.listenOnly,
                speaking: data.speaking
            });

            if (t === 'hello') {
                publishRoomSignal('presence');
            }
            if (t === 'call-leave') {
                closePeerSession(data.from);
            }
            renderGroupCallUI();

            if (t === 'call-join' && inCall) {
                // ผู้ที่อยู่ในสายอยู่แล้วเป็นฝ่ายยิง Offer รับสมาชิกที่เพิ่งกดเข้าร่วม
                const existing = peerSessions.get(data.from);
                if (!existing || existing.pc.connectionState === 'closed' || existing.pc.connectionState === 'failed') {
                    await initiateOfferToPeer(data.from);
                }
            } else if ((t === 'presence' || t === 'ping') && inCall && data.inCall) {
                reconcileActiveCallMesh();
            }
            return;
        }

        if (t === 'ring') {
            upsertRemoteMember({
                id: data.from,
                name: data.name,
                roleLabel: data.roleLabel,
                branch: data.branch,
                inCall: true,
                muted: Boolean(data.muted),
                listenOnly: Boolean(data.listenOnly)
            });
            renderGroupCallUI();
            if (!inCall && !isJoiningCall && isOnline) {
                startIncomingRing(data.name || 'เพื่อนร่วมงาน', data.roleLabel || '');
            }
            return;
        }

        if (t === 'offer' || t === 'answer' || t === 'ice') {
            await handleWebRtcDirectSignal(data);
        }
    }

    function ensurePeerSession(peerId) {
        const existing = peerSessions.get(peerId);
        if (existing && existing.pc.connectionState !== 'closed') return existing;

        const pc = new RTCPeerConnection(RTC_CONFIG);
        const session = {
            pc,
            makingOffer: false,
            ignoreOffer: false,
            disconnectTimer: null
        };
        peerSessions.set(peerId, session);
        if (!pendingIceQueues.has(peerId)) pendingIceQueues.set(peerId, []);

        if (localStream && localStream.getAudioTracks().length > 0) {
            localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
        }

        pc.onicecandidate = (ev) => {
            if (ev.candidate) {
                publishDirectPeerSignal(peerId, 'ice', {
                    candidate: typeof ev.candidate.toJSON === 'function' ? ev.candidate.toJSON() : ev.candidate
                });
            }
        };

        pc.ontrack = (ev) => {
            const container = document.getElementById('peaGroupCallRemoteAudios');
            if (!container) return;
            const audioId = 'peaGcRemoteAudio_' + peerId.replace(/[^a-zA-Z0-9_-]/g, '_');
            let audioEl = document.getElementById(audioId);
            if (!audioEl) {
                audioEl = document.createElement('audio');
                audioEl.id = audioId;
                audioEl.autoplay = true;
                audioEl.playsInline = true;
                container.appendChild(audioEl);
            }
            const stream = (ev.streams && ev.streams[0]) ? ev.streams[0] : new MediaStream([ev.track]);
            if (audioEl.srcObject !== stream) {
                audioEl.srcObject = stream;
            }
            audioEl.play().catch(() => {});
        };

        pc.onconnectionstatechange = () => {
            const st = pc.connectionState;
            if (st === 'connected') {
                if (session.disconnectTimer) {
                    clearTimeout(session.disconnectTimer);
                    session.disconnectTimer = null;
                }
                renderGroupCallUI();
            } else if (st === 'disconnected') {
                // ผ่อนผัน 5.5 วินาทีเมื่อมือถือสลับเสาสัญญาณ 4G/5G/Wi-Fi ก่อนตัดสายและต่อใหม่อัตโนมัติ
                if (!session.disconnectTimer) {
                    session.disconnectTimer = setTimeout(() => {
                        session.disconnectTimer = null;
                        if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
                            closePeerSession(peerId);
                            reconcileActiveCallMesh();
                            renderGroupCallUI();
                        }
                    }, DISCONNECT_GRACE_MS);
                }
            } else if (st === 'failed' || st === 'closed') {
                closePeerSession(peerId);
                reconcileActiveCallMesh();
                renderGroupCallUI();
            }
        };

        return session;
    }

    async function flushPendingIce(peerId, pc) {
        const queue = pendingIceQueues.get(peerId);
        if (!queue || !queue.length || !pc.remoteDescription) return;
        while (queue.length > 0) {
            const cand = queue.shift();
            if (!cand) continue;
            try {
                await pc.addIceCandidate(new RTCIceCandidate(cand));
            } catch (e) {}
        }
    }

    async function initiateOfferToPeer(peerId) {
        if (!inCall || !peerId || peerId === myId) return;
        const session = ensurePeerSession(peerId);
        const { pc } = session;
        if (session.makingOffer || pc.signalingState !== 'stable') return;
        try {
            session.makingOffer = true;
            if ((!localStream || !localStream.getAudioTracks().length) &&
                (typeof pc.getTransceivers !== 'function' || pc.getTransceivers().length === 0)) {
                try {
                    pc.addTransceiver('audio', { direction: 'recvonly' });
                } catch (e) {}
            }
            const offer = await pc.createOffer();
            if (pc.signalingState !== 'stable') return;
            await pc.setLocalDescription(offer);
            publishDirectPeerSignal(peerId, 'offer', { sdp: pc.localDescription });
        } catch (e) {
        } finally {
            session.makingOffer = false;
        }
    }

    async function handleWebRtcDirectSignal(data) {
        if (!inCall) return;
        const peerId = String(data.from || '');
        if (!peerId || peerId === myId) return;

        const isPolite = myId > peerId;
        const session = ensurePeerSession(peerId);
        const { pc } = session;

        try {
            if (data.type === 'offer' && data.sdp) {
                const offerCollision = session.makingOffer || pc.signalingState !== 'stable';
                session.ignoreOffer = !isPolite && offerCollision;
                if (session.ignoreOffer) return;

                if (offerCollision) {
                    await Promise.all([
                        pc.setLocalDescription({ type: 'rollback' }).catch(() => {}),
                        pc.setRemoteDescription(new RTCSessionDescription(data.sdp))
                    ]);
                } else {
                    await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
                }
                await flushPendingIce(peerId, pc);
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                publishDirectPeerSignal(peerId, 'answer', { sdp: pc.localDescription });
                renderGroupCallUI();
            } else if (data.type === 'answer' && data.sdp) {
                if (pc.signalingState === 'have-local-offer') {
                    await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
                    await flushPendingIce(peerId, pc);
                    renderGroupCallUI();
                }
            } else if (data.type === 'ice' && data.candidate) {
                if (session.ignoreOffer) return;
                if (pc.remoteDescription && pc.remoteDescription.type) {
                    await pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
                } else {
                    if (!pendingIceQueues.has(peerId)) pendingIceQueues.set(peerId, []);
                    pendingIceQueues.get(peerId).push(data.candidate);
                }
            }
        } catch (e) {}
    }

    function closePeerSession(peerId) {
        const session = peerSessions.get(peerId);
        if (session) {
            if (session.disconnectTimer) clearTimeout(session.disconnectTimer);
            try { session.pc.onconnectionstatechange = null; session.pc.close(); } catch (e) {}
            peerSessions.delete(peerId);
        }
        pendingIceQueues.delete(peerId);
        const audioId = 'peaGcRemoteAudio_' + String(peerId).replace(/[^a-zA-Z0-9_-]/g, '_');
        const audioEl = document.getElementById(audioId);
        if (audioEl) {
            try { audioEl.pause?.(); } catch (e) {}
            try { audioEl.srcObject = null; } catch (e) {}
            audioEl.remove();
        }
    }

    // ========================================================================
    // 4. คำสั่งหลัก: ออนไลน์ / ออฟไลน์ / โทรกลุ่ม / รับสาย / ปิดไมค์ / วางสาย
    // ========================================================================
    function startMicVoiceActivityMonitor(stream) {
        stopMicVoiceActivityMonitor();
        const ctx = ensureAudioContextUnlocked();
        if (!ctx || !stream || !stream.getAudioTracks().length) return;
        try {
            const src = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            src.connect(analyser);
            micAnalyserSource = src;
            const bins = new Uint8Array(analyser.frequencyBinCount);
            micAnalyserTimer = setInterval(() => {
                if (!inCall || isMuted || isListenOnlyMode) {
                    if (isSelfSpeaking) {
                        isSelfSpeaking = false;
                        renderGroupCallUI();
                    }
                    return;
                }
                analyser.getByteFrequencyData(bins);
                let sum = 0;
                for (let i = 0; i < bins.length; i++) sum += bins[i];
                const avg = sum / (bins.length || 1);
                const nowSpeaking = avg > 16;
                if (nowSpeaking !== isSelfSpeaking) {
                    isSelfSpeaking = nowSpeaking;
                    publishRoomSignal('presence');
                    renderGroupCallUI();
                }
            }, 450);
        } catch (e) {}
    }

    function stopMicVoiceActivityMonitor() {
        if (micAnalyserTimer) {
            clearInterval(micAnalyserTimer);
            micAnalyserTimer = null;
        }
        if (micAnalyserSource) {
            try { micAnalyserSource.disconnect(); } catch (e) {}
            micAnalyserSource = null;
        }
        isSelfSpeaking = false;
    }

    function finalizeOnlineConnectedState() {
        if (isOnline) return;
        isConnectingOnline = false;
        isOnline = true;
        const suppressToast = pendingSilentOnlineToast;
        pendingSilentOnlineToast = false;
        publishRoomSignal('hello');

        if (heartbeatTimer) clearInterval(heartbeatTimer);
        heartbeatTimer = setInterval(() => {
            if (!isOnline) return;
            publishRoomSignal('ping');
            const now = Date.now();
            let changed = false;
            for (const [uid, member] of remoteUsers.entries()) {
                if (now - Number(member.lastSeen || 0) > STALE_TIMEOUT_MS) {
                    closePeerSession(uid);
                    remoteUsers.delete(uid);
                    changed = true;
                }
            }
            if (inCall) reconcileActiveCallMesh();
            if (changed) renderGroupCallUI();
        }, HEARTBEAT_INTERVAL_MS);

        renderGroupCallUI();
        if (!suppressToast) notifyToast('🟢 ออนไลน์พร้อมรับสายโทรกลุ่มแล้ว');
    }

    function goOnlinePeaGroupCall(silentToast = false) {
        if (isOnline || isConnectingOnline) return;
        if (!isAppLoggedIn()) {
            if (!silentToast) notifyToast('🔒 กรุณาเข้าสู่ระบบก่อนใช้งานโทรกลุ่มออนไลน์');
            return;
        }

        if (!silentToast) ensureAudioContextUnlocked();
        const nameInp = document.getElementById('peaGcNameInput');
        const roomInp = document.getElementById('peaGcRoomInput');
        const chosenName = sanitizeText(nameInp ? nameInp.value : '', 36) || getDefaultDisplayName();
        const chosenRoom = normalizeRoomCode(roomInp ? roomInp.value : (localStorage.getItem(ROOM_STORAGE_KEY) || 'MAIN'));

        if (nameInp) nameInp.value = chosenName;
        if (roomInp) roomInp.value = chosenRoom;
        try { sessionStorage.setItem(NICK_SESSION_KEY, chosenName); } catch (e) {}
        try { sessionStorage.setItem(AUTO_ONLINE_SESSION_KEY, '1'); } catch (e) {}
        try { localStorage.setItem(ROOM_STORAGE_KEY, chosenRoom); } catch (e) {}

        const branch = getActiveBranchName();
        activeConnectedBranch = branch;
        activeRoomKey = buildRoomKey(branch, chosenRoom);
        const topics = buildMqttTopics(activeRoomKey);
        activeMqttSignalTopic = topics.signalTopic;
        activeMqttDirectTopic = topics.directTopic;

        remoteUsers.clear();
        seenMessageIds.clear();
        pendingSilentOnlineToast = Boolean(silentToast);
        isConnectingOnline = true;
        renderGroupCallUI();

        // เปิดท่อ Same-Origin WebSocket ควบคู่ทันที (เชื่อมต่อสำเร็จภายใน < 10ms บนเซิร์ฟเวอร์เดียวกัน)
        connectSameOriginWsHub();

        // เปิดท่อ MQTT over WSS สำหรับออนไลน์ข้ามมือถือ 4G/5G/Wi-Fi และบน GitHub Pages
        connectMqttSignalBus();

        // กรณีใช้งานในเครือข่ายออฟไลน์ภายในหรือเปิดหลายแท็บโดยไม่มีอินเทอร์เน็ตออกนอก ให้พร้อมใช้งานภายใน 1.8 วินาที
        setTimeout(() => {
            if (isConnectingOnline && activeRoomKey) {
                finalizeOnlineConnectedState();
            }
        }, 1800);
    }

    function connectMqttSignalBus() {
        if ((!isOnline && !isConnectingOnline) || !activeRoomKey) return;
        if (typeof window.mqtt === 'undefined' || typeof window.mqtt.connect !== 'function') return;

        if (mqttFailoverTimer) {
            clearTimeout(mqttFailoverTimer);
            mqttFailoverTimer = null;
        }
        if (mqttClient) {
            try { mqttClient.end(true); } catch (e) {}
            mqttClient = null;
        }

        const brokerUrl = MQTT_BROKERS[mqttBrokerIdx % MQTT_BROKERS.length];
        try {
            const willPayload = JSON.stringify({
                v: 1,
                mid: makeMessageId(),
                type: 'offline',
                from: myId,
                roomKey: activeRoomKey,
                ts: Date.now()
            });
            const client = window.mqtt.connect(brokerUrl, {
                clientId: `peacall_${myId}_${Math.random().toString(36).slice(2, 6)}`,
                clean: true,
                connectTimeout: 7000,
                reconnectPeriod: 4000,
                will: {
                    topic: activeMqttSignalTopic,
                    payload: willPayload,
                    qos: 0,
                    retain: false
                }
            });
            mqttClient = client;

            client.on('connect', () => {
                if (mqttClient !== client) return;
                mqttConsecutiveErrors = 0;
                client.subscribe([activeMqttSignalTopic, activeMqttDirectTopic], { qos: 0 }, () => {
                    if (isConnectingOnline) {
                        finalizeOnlineConnectedState();
                    } else {
                        publishRoomSignal('hello');
                    }
                });
            });

            client.on('message', (_topic, payloadBuf) => {
                if (mqttClient !== client) return;
                try {
                    const data = JSON.parse(payloadBuf.toString());
                    handleIncomingEnvelope(data);
                } catch (e) {}
            });

            client.on('error', () => {
                if (mqttClient !== client) return;
                mqttConsecutiveErrors++;
                if (mqttConsecutiveErrors >= 2 && !mqttFailoverTimer && (isOnline || isConnectingOnline)) {
                    mqttFailoverTimer = setTimeout(() => {
                        mqttFailoverTimer = null;
                        mqttConsecutiveErrors = 0;
                        mqttBrokerIdx = (mqttBrokerIdx + 1) % MQTT_BROKERS.length;
                        if (isOnline || isConnectingOnline) connectMqttSignalBus();
                    }, 2500);
                }
            });
        } catch (e) {}
    }

    function goOfflinePeaGroupCall(silent = false, keepAutoOnlineSession = false) {
        callJoinEpoch++;
        isJoiningCall = false;
        pendingSilentOnlineToast = false;
        if (!keepAutoOnlineSession) {
            try { sessionStorage.removeItem(AUTO_ONLINE_SESSION_KEY); } catch (e) {}
        }
        leavePeaGroupCall(true);
        stopIncomingRingAll();
        if (heartbeatTimer) {
            clearInterval(heartbeatTimer);
            heartbeatTimer = null;
        }
        disconnectTransports(isOnline);
        remoteUsers.clear();
        seenMessageIds.clear();
        activeConnectedBranch = '';
        activeRoomKey = '';
        activeMqttSignalTopic = '';
        activeMqttDirectTopic = '';
        isOnline = false;
        isConnectingOnline = false;
        renderGroupCallUI();
        if (!silent) notifyToast('⚪ ปิดสถานะออนไลน์รับสายแล้ว');
    }

    async function joinPeaGroupCall(shouldRingOthers = false, forceListenOnly = false) {
        if (inCall || isJoiningCall) return;
        if (!isOnline) {
            if (!isConnectingOnline) goOnlinePeaGroupCall(false);
            if (!isOnline && activeRoomKey) finalizeOnlineConnectedState();
        }
        if (!isOnline) return;
        ensureAudioContextUnlocked();
        stopIncomingRingAll();

        isJoiningCall = true;
        const myJoinEpoch = ++callJoinEpoch;
        renderGroupCallUI();

        let nextListenOnly = false;
        let acquiredStream = null;

        try {
            if (!forceListenOnly && navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
                try {
                    acquiredStream = await navigator.mediaDevices.getUserMedia({
                        audio: {
                            echoCancellation: true,
                            noiseSuppression: true,
                            autoGainControl: true
                        },
                        video: false
                    });
                } catch (err) {
                    if (myJoinEpoch !== callJoinEpoch || !isOnline || inCall) {
                        renderGroupCallUI();
                        return;
                    }
                    const errName = String(err?.name || '');
                    if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
                        // เครื่องคอมพิวเตอร์ศูนย์สั่งการที่ไม่ได้เสียบไมค์ ให้เข้าร่วมรับฟังเสียงทีมงานอัตโนมัติ
                        nextListenOnly = true;
                        notifyToast('🎧 ไม่พบไมโครโฟนในเครื่อง เข้าสู่โหมดรับฟังเสียงกลุ่มอัตโนมัติ');
                    } else {
                        const errBox = document.getElementById('peaGcMicErrorBox');
                        if (errBox) errBox.classList.remove('hidden');
                        notifyToast('⚠️ กรุณาอนุญาตสิทธิ์ไมโครโฟน หรือกดปุ่มเข้าร่วมแบบรับฟังอย่างเดียว');
                        return;
                    }
                }
            } else {
                nextListenOnly = true;
            }

            if (myJoinEpoch !== callJoinEpoch || !isOnline || inCall) {
                if (acquiredStream) {
                    acquiredStream.getTracks().forEach((t) => {
                        try { t.stop(); } catch (e) {}
                    });
                }
                renderGroupCallUI();
                return;
            }
        } finally {
            if (myJoinEpoch === callJoinEpoch) {
                isJoiningCall = false;
            }
        }

        localStream = acquiredStream;
        isListenOnlyMode = nextListenOnly;

        document.getElementById('peaGcMicErrorBox')?.classList.add('hidden');
        inCall = true;
        isMuted = isListenOnlyMode;
        callStartedAtMs = Date.now();

        if (localStream) {
            startMicVoiceActivityMonitor(localStream);
        }

        if ('wakeLock' in navigator && navigator.wakeLock?.request) {
            navigator.wakeLock.request('screen').then((w) => { wakeLockSentinel = w; }).catch(() => {});
        }

        if (callClockTimer) clearInterval(callClockTimer);
        callClockTimer = setInterval(() => {
            if (!inCall) return;
            updateCallClockLabels();
        }, 1000);

        playSoftCallTone(true);

        if (shouldRingOthers) {
            publishRoomSignal('ring', { inCall: true, muted: isMuted, listenOnly: isListenOnlyMode });
        }
        publishRoomSignal('call-join', { inCall: true, muted: isMuted, listenOnly: isListenOnlyMode });

        // เชื่อมสายทันทีกับสมาชิกที่อยู่ในสายอยู่ก่อนแล้ว
        for (const [peerId, member] of remoteUsers.entries()) {
            if (member.inCall && myId < peerId) {
                initiateOfferToPeer(peerId).catch(() => {});
            }
        }

        renderGroupCallUI();
    }

    function leavePeaGroupCall(silent = false) {
        callJoinEpoch++;
        isJoiningCall = false;
        if (!inCall) {
            renderGroupCallUI();
            return;
        }
        inCall = false;
        isMuted = false;
        isListenOnlyMode = false;
        callStartedAtMs = 0;

        if (callClockTimer) {
            clearInterval(callClockTimer);
            callClockTimer = null;
        }
        stopMicVoiceActivityMonitor();

        Array.from(peerSessions.keys()).forEach(closePeerSession);

        if (localStream) {
            localStream.getTracks().forEach((t) => {
                try { t.stop(); } catch (e) {}
            });
            localStream = null;
        }
        if (wakeLockSentinel) {
            try { wakeLockSentinel.release().catch(() => {}); } catch (e) {}
            wakeLockSentinel = null;
        }

        if (isOnline) {
            publishRoomSignal('call-leave', { inCall: false, muted: false, listenOnly: false, speaking: false });
        }
        if (!silent) {
            playSoftCallTone(false);
            notifyToast('📴 วางสายโทรกลุ่มแล้ว (ยังออนไลน์รอรับสายต่อ)');
        }
        renderGroupCallUI();
    }

    function togglePeaGroupCallMute() {
        if (!inCall) return;
        if (isListenOnlyMode || !localStream || !localStream.getAudioTracks().length) {
            notifyToast('🎧 เครื่องนี้อยู่ในโหมดรับฟังอย่างเดียว (ไม่พบไมโครโฟน)');
            return;
        }
        isMuted = !isMuted;
        localStream.getAudioTracks().forEach((track) => {
            track.enabled = !isMuted;
        });
        if (isMuted) isSelfSpeaking = false;
        publishRoomSignal('presence');
        renderGroupCallUI();
    }

    function selectPeaGroupCallPresetRoom(code) {
        if (isOnline || isConnectingOnline) {
            notifyToast('ℹ️ กรุณากดออฟไลน์ก่อนเปลี่ยนรหัสห้องสนทนา');
            return;
        }
        const inp = document.getElementById('peaGcRoomInput');
        if (inp) inp.value = normalizeRoomCode(code);
        renderPresetButtonsState();
    }

    // ========================================================================
    // 5. สร้าง UI Modal + แบนเนอร์สายเรียกเข้า + แถบลอยขณะคุยสาย + ปุ่มทั้งสองหน้า
    // ========================================================================
    function renderPresetButtonsState() {
        const cur = getCurrentRoomInputValue();
        ROOM_PRESETS.forEach((p) => {
            const btn = document.getElementById('peaGcPreset_' + p.code);
            if (!btn) return;
            const active = cur === p.code;
            btn.className = active
                ? 'px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 text-white shadow-sm transition whitespace-nowrap'
                : 'px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition whitespace-nowrap';
        });
    }

    function updateCallClockLabels() {
        const sec = inCall && callStartedAtMs > 0 ? Math.floor((Date.now() - callStartedAtMs) / 1000) : 0;
        const txt = formatDurationClock(sec);
        const modalClock = document.getElementById('peaGcCallTimerText');
        const floatClock = document.getElementById('peaGcFloatTimerText');
        if (modalClock) modalClock.textContent = txt;
        if (floatClock) floatClock.textContent = txt;
        updateAllTriggerButtonsUI();
    }

    function getActiveCounts() {
        const totalOnline = isOnline ? (1 + remoteUsers.size) : 0;
        let activeInCallCount = inCall ? 1 : 0;
        for (const m of remoteUsers.values()) {
            if (m.inCall) activeInCallCount++;
        }
        return { totalOnline, activeInCallCount };
    }

    function updateAllTriggerButtonsUI() {
        const { totalOnline, activeInCallCount } = getActiveCounts();
        const sec = inCall && callStartedAtMs > 0 ? Math.floor((Date.now() - callStartedAtMs) / 1000) : 0;
        const clockTxt = formatDurationClock(sec);
        const isRinging = Boolean(ringTimer);
        const effectiveBranch = (isOnline || isConnectingOnline) && activeConnectedBranch
            ? activeConnectedBranch
            : getActiveBranchName();

        const sharedState = {
            isOnline,
            inCall,
            isJoiningCall,
            isRinging,
            isMuted: isMuted || isListenOnlyMode,
            isListenOnly: isListenOnlyMode,
            totalOnline,
            activeInCallCount,
            clockTxt,
            roomCode: getCurrentRoomInputValue(),
            branch: effectiveBranch
        };
        window.__peaGroupCallState = sharedState;

        const btnConfigs = [
            { id: 'peaGroupCallMainBtn', compact: false },
            { id: 'peaGroupCallLeftHeroBtn', compact: false },
            { id: 'peaGroupCallTechBtn', compact: false },
            { id: 'btnScadaToolbarGroupCall', compact: true }
        ];

        btnConfigs.forEach(({ id, compact }) => {
            applyTriggerButtonVisual(document.getElementById(id), compact, sharedState);
        });
    }

    function renderGroupCallUI() {
        const modal = document.getElementById('peaGroupCallModal');
        const branchLabelEl = document.getElementById('peaGcBranchScopeText');
        const nameInp = document.getElementById('peaGcNameInput');
        const roomInp = document.getElementById('peaGcRoomInput');
        const onlineBtn = document.getElementById('peaGcOnlineToggleBtn');
        const statusBar = document.getElementById('peaGcStatusBar');
        const onlinePanel = document.getElementById('peaGcOnlinePanel');
        const userListEl = document.getElementById('peaGcUserList');
        const callBtn = document.getElementById('peaGcStartOrJoinCallBtn');
        const inCallControls = document.getElementById('peaGcInCallControls');
        const muteBtn = document.getElementById('peaGcMuteBtn');
        const floatBar = document.getElementById('peaGroupCallFloatingBar');
        const floatMuteBtn = document.getElementById('peaGcFloatMuteBtn');
        const floatCountEl = document.getElementById('peaGcFloatCountText');

        const effectiveBranch = (isOnline || isConnectingOnline) && activeConnectedBranch
            ? activeConnectedBranch
            : getActiveBranchName();
        const roleLbl = getCurrentRoleLabel();
        if (branchLabelEl) {
            branchLabelEl.textContent = `${effectiveBranch} · ${roleLbl}`;
        }

        if (nameInp && !isOnline && !isConnectingOnline && !nameInp.value.trim()) {
            nameInp.value = getDefaultDisplayName();
        }
        if (roomInp && !isOnline && !isConnectingOnline && !roomInp.value.trim()) {
            roomInp.value = localStorage.getItem(ROOM_STORAGE_KEY) || 'MAIN';
        }
        if (nameInp) nameInp.disabled = isOnline || isConnectingOnline;
        if (roomInp) roomInp.disabled = isOnline || isConnectingOnline;
        renderPresetButtonsState();

        const { totalOnline, activeInCallCount } = getActiveCounts();
        if (activeInCallCount === 0 && ringTimer) {
            stopIncomingRingAll();
        }

        if (onlineBtn) {
            if (isConnectingOnline) {
                onlineBtn.textContent = '⏳ กำลังเชื่อมต่อห้องออนไลน์...';
                onlineBtn.className = 'w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-bold bg-slate-700 text-slate-200 cursor-wait transition';
            } else if (isOnline) {
                onlineBtn.textContent = '⚪ ออฟไลน์ (กดเพื่อปิดรับสาย)';
                onlineBtn.className = 'w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-bold bg-slate-700 hover:bg-slate-600 text-slate-100 border border-slate-600 transition';
            } else {
                onlineBtn.textContent = '🟢 กดเพื่อออนไลน์ (พร้อมรับสาย)';
                onlineBtn.className = 'w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-bold bg-[#06c755] hover:bg-[#05b34c] text-white shadow-md transition';
            }
        }

        if (!isOnline) {
            if (statusBar) {
                statusBar.textContent = isConnectingOnline
                    ? '⏳ กำลังเชื่อมต่อสัญญาณออนไลน์...'
                    : 'สถานะ: ออฟไลน์ · จะไม่เห็นสายเรียกเข้าและไม่มีเสียงกริ่งรบกวน';
                statusBar.className = 'mt-3 px-3 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-400 text-center';
            }
            if (userListEl) userListEl.innerHTML = '';
            document.getElementById('peaGcMicErrorBox')?.classList.add('hidden');
            document.getElementById('peaGcModalRingBox')?.classList.add('hidden');
            onlinePanel?.classList.add('hidden');
            floatBar?.classList.add('hidden');
            updateAllTriggerButtonsUI();
            return;
        }

        onlinePanel?.classList.remove('hidden');

        if (userListEl) {
            const allMembers = [
                {
                    id: myId,
                    name: getCurrentNameValue(),
                    roleLabel: roleLbl,
                    isSelf: true,
                    inCall,
                    muted: isMuted || isListenOnlyMode,
                    listenOnly: isListenOnlyMode,
                    speaking: inCall && !isMuted && !isListenOnlyMode && isSelfSpeaking
                },
                ...Array.from(remoteUsers.values()).map((u) => ({ ...u, isSelf: false }))
            ];

            userListEl.innerHTML = allMembers.map((u) => {
                let stateLabel = 'พร้อมรับสาย';
                let stateColorCls = 'text-emerald-400';
                if (u.inCall) {
                    if (u.listenOnly) {
                        stateLabel = '🎧 รับฟังในสาย';
                        stateColorCls = 'text-sky-300 font-semibold';
                    } else if (u.muted) {
                        stateLabel = '🔇 ปิดไมค์';
                        stateColorCls = 'text-amber-300 font-semibold';
                    } else if (u.speaking) {
                        stateLabel = '🔊 กำลังพูด...';
                        stateColorCls = 'text-emerald-300 font-bold';
                    } else {
                        stateLabel = '📞 อยู่ในสาย';
                        stateColorCls = 'text-emerald-300 font-semibold';
                    }
                }
                const selfTag = u.isSelf ? ' (คุณ)' : '';
                const subMeta = u.roleLabel ? ` · ${escHtml(u.roleLabel)}` : '';
                const rowBorder = u.speaking ? 'border-emerald-400/70 bg-emerald-950/35' : 'border-slate-800 bg-slate-900/90';
                return `<li class="px-3 py-2.5 rounded-xl border ${rowBorder} flex items-center justify-between gap-2 text-xs">
                    <div class="min-w-0 truncate">
                        <span class="font-semibold text-slate-100">${escHtml(u.name)}${selfTag}</span>
                        <span class="text-slate-400">${subMeta}</span>
                    </div>
                    <span class="shrink-0 whitespace-nowrap ${stateColorCls}">${stateLabel}</span>
                </li>`;
            }).join('');
        }

        if (inCall) {
            callBtn?.classList.add('hidden');
            inCallControls?.classList.remove('hidden');
            inCallControls?.classList.add('grid');
            if (statusBar) {
                statusBar.innerHTML = `🔊 กำลังคุยสายกลุ่มสด (${activeInCallCount} คนในสาย) · <span id="peaGcCallTimerText" class="font-mono font-bold text-emerald-300 tabular-nums">00:00</span>`;
                statusBar.className = 'mt-3 px-3 py-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200 text-center tabular-nums';
                updateCallClockLabels();
            }
            const muteLabel = isListenOnlyMode
                ? '🎧 โหมดรับฟัง'
                : (isMuted ? '🔇 เปิดไมค์พูด' : '🎙️ ปิดไมค์ชั่วคราว');
            const muteCls = isMuted
                ? 'min-h-[46px] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-slate-700 hover:bg-slate-600 text-amber-300 border border-amber-400/40 transition'
                : 'min-h-[46px] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition';
            if (muteBtn) {
                muteBtn.textContent = muteLabel;
                muteBtn.className = muteCls;
            }
            if (floatMuteBtn) {
                floatMuteBtn.textContent = isListenOnlyMode ? '🎧 รับฟัง' : (isMuted ? '🔇 เปิดไมค์' : '🎙️ ปิดไมค์');
            }
            if (floatCountEl) {
                floatCountEl.textContent = `สายกลุ่ม (${activeInCallCount} คน)`;
            }
            const isModalHidden = !modal || modal.classList.contains('hidden');
            if (floatBar) floatBar.classList.toggle('hidden', !isModalHidden);
        } else {
            callBtn?.classList.remove('hidden');
            inCallControls?.classList.add('hidden');
            inCallControls?.classList.remove('grid');
            floatBar?.classList.add('hidden');
            if (callBtn) {
                callBtn.disabled = isJoiningCall;
                if (isJoiningCall) {
                    callBtn.textContent = '⏳ กำลังเปิดไมโครโฟนเชื่อมต่อสาย...';
                } else {
                    callBtn.textContent = activeInCallCount > 0
                        ? `📞 เข้าร่วมสายกลุ่มทันที (คุยอยู่ ${activeInCallCount} คน)`
                        : '📞 โทรกลุ่ม (เรียกคนที่ออนไลน์ในห้อง)';
                }
            }
            if (statusBar) {
                statusBar.textContent = `🟢 ออนไลน์พร้อมรับสาย · สมาชิกในห้อง ${totalOnline} คน`;
                statusBar.className = 'mt-3 px-3 py-2.5 rounded-xl bg-slate-950/80 border border-emerald-500/30 text-xs text-emerald-300 text-center tabular-nums';
            }
        }

        updateAllTriggerButtonsUI();
    }

    function openPeaGroupCallModal() {
        if (!isAppLoggedIn()) {
            notifyToast('🔒 กรุณาเข้าสู่ระบบก่อนใช้งานโทรกลุ่มออนไลน์');
            return;
        }
        injectPeaGroupCallDOM();
        const modal = document.getElementById('peaGroupCallModal');
        if (!modal) return;
        modal.classList.remove('hidden');
        document.getElementById('peaGroupCallRingBanner')?.classList.add('hidden');
        document.getElementById('peaGroupCallFloatingBar')?.classList.add('hidden');
        renderGroupCallUI();
    }

    function closePeaGroupCallModal() {
        document.getElementById('peaGroupCallModal')?.classList.add('hidden');
        if (ringTimer) {
            document.getElementById('peaGroupCallRingBanner')?.classList.remove('hidden');
        }
        renderGroupCallUI();
    }

    function injectPeaGroupCallDOM() {
        if (!document.getElementById('peaGroupCallRemoteAudios')) {
            const audWrap = document.createElement('div');
            audWrap.id = 'peaGroupCallRemoteAudios';
            audWrap.className = 'hidden';
            document.body.appendChild(audWrap);
        }

        // แบนเนอร์สายเรียกเข้าลอยด้านบน (แสดงเฉพาะผู้ที่กดออนไลน์ไว้แล้วเท่านั้น)
        if (!document.getElementById('peaGroupCallRingBanner')) {
            const ringBar = document.createElement('div');
            ringBar.id = 'peaGroupCallRingBanner';
            ringBar.className = 'hidden fixed top-3 left-1/2 -translate-x-1/2 z-[1460] w-[calc(100vw-1.25rem)] max-w-sm bg-emerald-950/95 backdrop-blur-md text-white border border-emerald-400/70 rounded-2xl shadow-2xl px-4 py-3';
            ringBar.innerHTML = `
                <div class="flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <div class="text-[11px] font-semibold text-emerald-300">📞 สายโทรกลุ่มเรียกเข้า</div>
                        <div id="peaGcGlobalRingText" class="text-xs sm:text-sm font-bold text-white truncate">มีสายเรียกเข้ากลุ่ม!</div>
                    </div>
                    <button type="button" onclick="openPeaGroupCallModal()" class="text-[11px] text-emerald-200 hover:text-white underline shrink-0">ดูรายชื่อ</button>
                </div>
                <div class="grid grid-cols-2 gap-2 mt-2.5">
                    <button type="button" onclick="joinPeaGroupCall(false, false)" class="min-h-[42px] rounded-xl bg-[#06c755] hover:bg-[#05b34c] text-white text-xs font-extrabold shadow transition">📞 กดรับสาย</button>
                    <button type="button" onclick="stopPeaGroupCallRinging()" class="min-h-[42px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs font-bold transition">🔕 ปิดเสียงกริ่ง</button>
                </div>
            `;
            document.body.appendChild(ringBar);
        }

        // แถบควบคุมสายขนาดกะทัดรัดเมื่อย่อหน้าต่างโทรกลุ่มไปดูแผนที่ SCADA หรือใบงานซ่อม
        if (!document.getElementById('peaGroupCallFloatingBar')) {
            const floatBar = document.createElement('div');
            floatBar.id = 'peaGroupCallFloatingBar';
            floatBar.className = 'hidden fixed top-3 left-1/2 -translate-x-1/2 z-[1455] flex items-center gap-2 bg-slate-900/95 backdrop-blur-md text-white border border-emerald-400/60 rounded-2xl shadow-2xl px-3 py-2 max-w-[calc(100vw-1rem)]';
            floatBar.innerHTML = `
                <button type="button" onclick="openPeaGroupCallModal()" class="flex items-center gap-1.5 text-left min-w-0 pr-1">
                    <span class="text-emerald-400 text-sm">🔊</span>
                    <span id="peaGcFloatCountText" class="text-xs font-bold text-emerald-200 whitespace-nowrap">สายกลุ่ม</span>
                    <span class="text-slate-500">·</span>
                    <span id="peaGcFloatTimerText" class="text-xs font-mono font-bold text-white tabular-nums">00:00</span>
                </button>
                <button type="button" id="peaGcFloatMuteBtn" onclick="togglePeaGroupCallMute()" class="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-extrabold whitespace-nowrap shrink-0">🎙️ ปิดไมค์</button>
                <button type="button" onclick="leavePeaGroupCall(false)" class="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-extrabold whitespace-nowrap shrink-0">📴 วางสาย</button>
            `;
            document.body.appendChild(floatBar);
        }

        // หน้าต่างหลักระบบโทรกลุ่มออนไลน์แบบ LINE
        if (!document.getElementById('peaGroupCallModal')) {
            const modal = document.createElement('div');
            modal.id = 'peaGroupCallModal';
            modal.className = 'hidden fixed inset-0 z-[1450] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4';
            modal.addEventListener('click', (ev) => {
                if (ev.target === modal) closePeaGroupCallModal();
            });

            const presetButtonsHtml = ROOM_PRESETS.map((p) =>
                `<button type="button" id="peaGcPreset_${p.code}" onclick="selectPeaGroupCallPresetRoom('${p.code}')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-800 text-slate-300 border border-slate-700 transition whitespace-nowrap">${escHtml(p.label)}</button>`
            ).join('');

            modal.innerHTML = `
                <div role="dialog" aria-modal="true" aria-labelledby="peaGcDialogTitle" class="w-full max-w-md bg-[#161c26] text-slate-100 rounded-2xl border border-slate-700/80 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
                    <div class="px-4 py-3.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
                        <div class="min-w-0">
                            <h3 id="peaGcDialogTitle" class="text-base font-bold text-[#06c755] flex items-center gap-2 truncate">📞 โทรกลุ่มออนไลน์ (ศูนย์สั่งการ ↔ ช่าง)</h3>
                            <p id="peaGcBranchScopeText" class="text-[11px] text-slate-400 truncate mt-0.5">กฟส.บึง</p>
                        </div>
                        <button type="button" aria-label="ย่อหน้าต่างโทรกลุ่ม" onclick="closePeaGroupCallModal()" class="min-w-[38px] min-h-[38px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-sm font-bold flex items-center justify-center shrink-0">✕</button>
                    </div>

                    <div class="p-4 overflow-y-auto space-y-3">
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div class="sm:col-span-2">
                                <label for="peaGcNameInput" class="block text-[11px] font-semibold text-slate-300 mb-1">ชื่อที่แสดงในสาย</label>
                                <input type="text" id="peaGcNameInput" maxlength="36" placeholder="เช่น ศูนย์สั่งการ / ช่างสมชาย" class="w-full px-3 py-2 text-xs sm:text-sm rounded-xl !bg-slate-950 !text-slate-100 !border-slate-700 focus:!bg-slate-950 focus:!text-white focus:outline-none">
                            </div>
                            <div>
                                <label for="peaGcRoomInput" class="block text-[11px] font-semibold text-slate-300 mb-1">รหัสห้อง</label>
                                <input type="text" id="peaGcRoomInput" maxlength="24" placeholder="MAIN" oninput="this.value = this.value.toUpperCase();" class="w-full px-3 py-2 text-xs sm:text-sm font-mono font-bold rounded-xl !bg-slate-950 !text-slate-100 !border-slate-700 focus:!bg-slate-950 focus:!text-white focus:outline-none">
                            </div>
                        </div>

                        <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="text-[11px] text-slate-400 mr-0.5">เลือกห้องด่วน:</span>
                            ${presetButtonsHtml}
                        </div>

                        <button type="button" id="peaGcOnlineToggleBtn" onclick="togglePeaGroupCallOnline()" class="w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-bold bg-[#06c755] hover:bg-[#05b34c] text-white shadow-md transition">
                            🟢 กดเพื่อออนไลน์ (พร้อมรับสาย)
                        </button>

                        <div id="peaGcStatusBar" class="mt-3 px-3 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-400 text-center">
                            สถานะ: ออฟไลน์ · จะไม่เห็นสายเรียกเข้าและไม่มีเสียงกริ่งรบกวน
                        </div>

                        <div id="peaGcOnlinePanel" class="hidden pt-3 border-t border-slate-800 space-y-3">
                            <div class="flex items-center justify-between text-xs text-slate-300">
                                <span class="font-semibold">สมาชิกที่กดออนไลน์ในห้องขณะนี้</span>
                                <span class="text-[11px] text-slate-400">พูดสวนกันได้ทันทีไม่ต้องกดค้าง</span>
                            </div>

                            <ul id="peaGcUserList" class="space-y-1.5 max-h-44 overflow-y-auto pr-0.5"></ul>

                            <div id="peaGcModalRingBox" class="hidden p-3 rounded-xl bg-emerald-950/90 border border-emerald-400/70 text-center space-y-2.5">
                                <div id="peaGcModalRingText" class="text-sm font-bold text-emerald-200">🔔 มีสายเรียกเข้ากลุ่ม!</div>
                                <div class="grid grid-cols-2 gap-2">
                                    <button type="button" onclick="joinPeaGroupCall(false, false)" class="min-h-[44px] rounded-xl bg-[#06c755] hover:bg-[#05b34c] text-white text-xs sm:text-sm font-extrabold shadow transition">รับสาย</button>
                                    <button type="button" onclick="stopPeaGroupCallRinging()" class="min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 text-xs sm:text-sm font-bold transition">ปิดเสียงกริ่ง</button>
                                </div>
                            </div>

                            <div id="peaGcMicErrorBox" class="hidden p-3 rounded-xl bg-amber-950/70 border border-amber-500/50 space-y-2 text-xs text-amber-200">
                                <div>⚠️ เบราว์เซอร์ยังไม่ได้อนุญาตไมโครโฟน หรือเครื่องไม่มีไมค์</div>
                                <button type="button" onclick="joinPeaGroupCall(false, true)" class="w-full min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-400/40 font-bold text-xs transition">🎧 เข้าร่วมสายแบบรับฟังอย่างเดียว</button>
                            </div>

                            <button type="button" id="peaGcStartOrJoinCallBtn" onclick="startOrJoinPeaGroupCall()" class="w-full min-h-[48px] px-4 py-3 rounded-xl text-sm font-extrabold bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-md transition">
                                📞 โทรกลุ่ม (เรียกคนที่ออนไลน์ในห้อง)
                            </button>

                            <div id="peaGcInCallControls" class="hidden grid-cols-2 gap-2">
                                <button type="button" id="peaGcMuteBtn" onclick="togglePeaGroupCallMute()" class="min-h-[46px] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition">🎙️ ปิดไมค์ชั่วคราว</button>
                                <button type="button" onclick="leavePeaGroupCall(false)" class="min-h-[46px] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold bg-rose-600 hover:bg-rose-500 text-white shadow transition">📴 วางสาย</button>
                            </div>

                            <p class="text-[11px] text-slate-400 leading-relaxed text-center">
                                ย่อหน้าต่างนี้เพื่อเปิดดูแผนที่ SCADA หรือใบงานซ่อมไปพร้อมกับคุยสายได้ทันที · กดวางสายเพื่อปิดไมค์แต่ยังคงออนไลน์รอรับสายรอบถัดไป
                            </p>
                        </div>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);
        }
    }

    function injectGroupCallTriggerButtons() {
        // 1) หน้าศูนย์สั่งการ (index.html) — แถบปุ่มบนเฮดเดอร์หลัก & แผงซ้าย Desktop
        const mainHeaderBar = document.getElementById('mainHeaderActionBtns');
        if (mainHeaderBar && !document.getElementById('peaGroupCallMainBtn')) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'peaGroupCallMainBtn';
            btn.onclick = openPeaGroupCallModal;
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
            heroBtn.onclick = openPeaGroupCallModal;
            leftHeroQuickWrap.appendChild(heroBtn);
        }

        // 2) หน้าช่างตรวจสอบหน้างาน (page2.html) — แถบปุ่มบนเฮดเดอร์หลัก & แถบควบคุมผัง SCADA
        const gpsBtn = document.getElementById('gpsToggleBtn');
        const techHeaderBar = gpsBtn ? gpsBtn.parentElement : null;
        if (techHeaderBar && !document.getElementById('peaGroupCallTechBtn')) {
            const tBtn = document.createElement('button');
            tBtn.type = 'button';
            tBtn.id = 'peaGroupCallTechBtn';
            tBtn.onclick = openPeaGroupCallModal;
            techHeaderBar.insertBefore(tBtn, gpsBtn);
        }

        const scadaBar = document.getElementById('scadaControlToolbar');
        const scadaRightGroup = scadaBar ? scadaBar.querySelector('.flex.items-center.gap-1\\.5.flex-wrap:last-child') : null;
        if (scadaRightGroup && !document.getElementById('btnScadaToolbarGroupCall')) {
            const sBtn = document.createElement('button');
            sBtn.type = 'button';
            sBtn.id = 'btnScadaToolbarGroupCall';
            sBtn.onclick = openPeaGroupCallModal;
            scadaRightGroup.insertBefore(sBtn, scadaRightGroup.firstChild);
        }

        updateAllTriggerButtonsUI();
    }

    function togglePeaGroupCallOnline() {
        if (isOnline || isConnectingOnline) {
            goOfflinePeaGroupCall(false);
        } else {
            goOnlinePeaGroupCall();
        }
    }

    function startOrJoinPeaGroupCall() {
        let someoneAlreadyInCall = false;
        for (const m of remoteUsers.values()) {
            if (m.inCall) {
                someoneAlreadyInCall = true;
                break;
            }
        }
        joinPeaGroupCall(!someoneAlreadyInCall, false);
    }

    Object.assign(window, {
        openPeaGroupCallModal,
        closePeaGroupCallModal,
        togglePeaGroupCallOnline,
        goOnlinePeaGroupCall,
        goOfflinePeaGroupCall,
        startOrJoinPeaGroupCall,
        joinPeaGroupCall,
        leavePeaGroupCall,
        togglePeaGroupCallMute,
        stopPeaGroupCallRinging: stopIncomingRingAll,
        selectPeaGroupCallPresetRoom
    });

    function bootstrapPeaGroupCall() {
        injectPeaGroupCallDOM();
        injectGroupCallTriggerButtons();
        lastKnownLoggedIn = isAppLoggedIn();
        lastAutoSyncedUser = String(rawGet('elec_app_current_user') || '').trim();

        const onUserGestureUnlockAudio = () => {
            if (isOnline || inCall || ringTimer) {
                ensureAudioContextUnlocked();
            }
        };
        try {
            window.addEventListener('pointerdown', onUserGestureUnlockAudio, { passive: true });
            window.addEventListener('keydown', onUserGestureUnlockAudio, { passive: true });
        } catch (e) {}

        // กู้คืนสถานะออนไลน์สแตนด์บายอัตโนมัติเมื่อสลับหน้าระหว่าง index.html ↔ page2.html ในแท็บเดิม
        try {
            if (lastKnownLoggedIn && sessionStorage.getItem(AUTO_ONLINE_SESSION_KEY) === '1') {
                goOnlinePeaGroupCall(true);
            }
        } catch (e) {}

        setInterval(() => {
            injectGroupCallTriggerButtons();
            const nowLogged = isAppLoggedIn();
            const curUser = String(rawGet('elec_app_current_user') || '').trim();

            if (lastKnownLoggedIn && !nowLogged) {
                // ออกจากระบบแล้วให้ตัดสายและล้างสถานะออนไลน์ทันที ไม่ค้างชื่อผีในห้อง
                if (isOnline || isConnectingOnline || inCall || isJoiningCall) {
                    goOfflinePeaGroupCall(true, false);
                } else {
                    try { sessionStorage.removeItem(AUTO_ONLINE_SESSION_KEY); } catch (e) {}
                }
                closePeaGroupCallModal();
            } else if (nowLogged && curUser !== lastAutoSyncedUser && !isOnline && !isConnectingOnline) {
                const nameInp = document.getElementById('peaGcNameInput');
                if (nameInp) nameInp.value = getDefaultDisplayName();
            } else if (nowLogged && isOnline && !inCall && !isJoiningCall && activeConnectedBranch) {
                // กรณี Admin เปลี่ยนตัวเลือกสาขาในหน้าหลักขณะสแตนด์บาย (ไม่ได้คุยสายอยู่) ให้สลับห้องตามสาขาใหม่อัตโนมัติ
                const curRoom = getCurrentRoomInputValue();
                const isGlobalShared = curRoom.startsWith('GLOBAL:') || curRoom.startsWith('ALL-');
                const currentBranch = getActiveBranchName();
                if (!isGlobalShared && currentBranch !== activeConnectedBranch) {
                    goOfflinePeaGroupCall(true, true);
                    goOnlinePeaGroupCall(true);
                }
            }
            lastKnownLoggedIn = nowLogged;
            lastAutoSyncedUser = curUser;
        }, 1200);

        window.addEventListener('pagehide', () => {
            if (isOnline || inCall || isJoiningCall) goOfflinePeaGroupCall(true, true);
        });
        window.addEventListener('beforeunload', () => {
            if (isOnline || inCall || isJoiningCall) goOfflinePeaGroupCall(true, true);
        });
    }

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', bootstrapPeaGroupCall);
    } else {
        bootstrapPeaGroupCall();
    }
})();
