(function(){
'use strict';
function shouldSuppressNestedVoiceDockInCurrentFrame(){
const pathLower = String(window.location?.pathname || '').toLowerCase();
if(/(?:outage-map|meter-form)\.html$/i.test(pathLower))return true;
if(/tx-load-form(?:\.html)?$/i.test(pathLower)){
try{
if(new URLSearchParams(window.location?.search || '').get('pdfview')=== '1')return true;
}catch(e){}
if(window.self === window.top)return false;
try{
const fe = window.frameElement;
if(fe){
const fid = String(fe.id || '').trim().toLowerCase();
if(fid === 'techtxloaddraweriframe')return false;
if(fid === 'leftbrowseriframe' || fid === 'peavoicesubtooliframe' || fid === 'pealivepublicradariframe' || fe.hasAttribute('data-pea-subframe')){
return true;
}
}
}catch(e){
return false;
}
try{
const sp = new URLSearchParams(window.location?.search || '');
if(sp.get('embed')=== 'tech')return false;
const pDoc = window.parent && window.parent !== window.self?window.parent.document:null;
if(pDoc &&(pDoc.getElementById('leftBrowserIframe')|| pDoc.getElementById('mainAppContent'))){
return true;
}
}catch(e){
return false;
}
return false;
}
if(window.self === window.top)return false;
try{
const fe = window.frameElement;
if(fe){
const fid = String(fe.id || '').trim().toLowerCase();
if(fid === 'leftbrowseriframe' || fid === 'peavoicesubtooliframe' || fid === 'pealivepublicradariframe' || fe.hasAttribute('data-pea-subframe')){
return true;
}
}
}catch(e){
return false;
}
try{
const pDoc = window.parent && window.parent !== window.self?window.parent.document:null;
if(pDoc &&(pDoc.getElementById('mainAppContent')|| pDoc.getElementById('peaLiveVoiceDock')|| pDoc.getElementById('leftBrowserIframe'))){
return true;
}
}catch(e){
return false;
}
return false;
}
if(shouldSuppressNestedVoiceDockInCurrentFrame())return;
function formatLocalTodayIsoVoice(nowDate = new Date()){
const d =(nowDate instanceof Date && !isNaN(nowDate.getTime()))?nowDate:new Date();
const bkk = new Date(d.getTime()+ 7 * 60 * 60 * 1000);
return `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth()+ 1).padStart(2,'0')}-${String(bkk.getUTCDate()).padStart(2,'0')}`;
}
function getCore(){
return window.PeaCore || null;
}
const SHARED_GROUP_AI_KEY_PREFIX = 'elec_pm_ai_vision_key_v1__';
const VOICE_PREF_STORAGE_KEY = 'elec_live_voice_name_v1';
const AUTO_SCREEN_SYNC_PREF_KEY = 'pea_voice_auto_screen_sync_v1';
const INTERPRETER_MODE_STORAGE_KEY = 'elec_live_interpreter_mode_v1';
const INTERPRETER_PAIR_STORAGE_KEY = 'elec_live_interpreter_pair_v1';
const INTERPRETER_DIR_STORAGE_KEY = 'elec_live_interpreter_dir_v1';
const RESUME_STATE_STORAGE_PREFIX = 'elec_live_resume_v6__';
const RESUME_HANDLE_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_AUTO_RECONNECT_ATTEMPTS = 6;
const SPEAKER_ECHO_GATE_RMS = 0.045;
const BARGE_IN_MIN_MS = 120;
const BARGE_IN_HOLD_MS = 900;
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
'commandManageIncidentReportTab5',
'commandManagePmPlan',
'techFilterAndListJobs',
'techAcceptOrNavigateJob',
'techFillAndCloseFieldJob',
'fillSubWindowForm'
]);
const TAB1_DEMO_FIELD_IDS =[
'timeInput','systemSelect','circuitSelect','stationValue',
'causeSelect','countSelect','tlSelect','phaseSelect',
'currA','currB','currC','currG','distanceInput','zoneInput',
'tambonSelect','weatherSelect','presentCurrInput',
'deviceInput','disconnectDeviceInput','powerUpToDeviceInput',
'powerUpTimeInput','reporterInput','gpsInput',
'tab1QuickFaultKmInput','tab1QuickFaultAmpInput'
];
const FEMALE_VOICE_PROFILES ={
Aoede:{id:'Aoede',label:'🌸 นุ่มนวลอบอุ่น (Aoede)'},
Kore:{id:'Kore',label:'✨ ชัดเจนสดใส (Kore)'}
};
const FALLBACK_LIVE_MODELS =[
'models/gemini-2.5-flash-native-audio-preview-12-2025',
'models/gemini-3.1-flash-live-preview',
'models/gemini-live-2.5-flash-preview'
];
const utf8Decoder = typeof TextDecoder !== 'undefined'?new TextDecoder('utf-8'):null;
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
let autoScrollTimers =[];
let autoScrollCleanupFns =[];
let liveWs = null;
let activeConnectedModel = '';
let isLiveConnected = false;
let isLiveConnecting = false;
let isUserSessionActive = false;
let isReconnecting = false;
let reconnectAttemptCount = 0;
let seamlessRenewCount = 0;
let pendingToolCallCount = 0;
let txLiveTurnInputTranscript = '';
let txLiveTurnHadFillCall = false;
let txPendingFieldSlot = null;
let suppressRedundantTxFillToolUntilMs = 0;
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
try{
selectedFemaleVoice = localStorage.getItem(VOICE_PREF_STORAGE_KEY)|| 'Aoede';
}catch(e){}
if(!FEMALE_VOICE_PROFILES[selectedFemaleVoice])selectedFemaleVoice = 'Aoede';
let micInitPromise = null;
let micStream = null;
let inputAudioCtx = null;
let micSourceNode = null;
let micProcessorNode = null;
const micResamplerState ={srcCursor:0,prevLastSample:0,hasPrev:false};
let outputAudioCtx = null;
let nextPlayTimeSec = 0;
let bargeInHoldUntilMs = 0;
const activePlaybackSources = new Set();
const handoverAudioRingBuffer =[];
let visualizerAnimId = null;
let currentMicLevel = 0;
let isAiSpeakingNow = false;
let isAutoFollowScreenEnabled = true;
try{
isAutoFollowScreenEnabled = localStorage.getItem(AUTO_SCREEN_SYNC_PREF_KEY)!== '0';
}catch(e){}
const INTERPRETER_LANGUAGE_PAIRS =[
{id:'th-en',shortCode:'ไทย⇄EN',flag:'🇬🇧',labelTh:'🇹🇭 ไทย ⇄ 🇬🇧 อังกฤษ (English)',foreignNameTh:'ภาษาอังกฤษ',foreignNameEn:'English',foreignCode:'en'},
{id:'th-zh',shortCode:'ไทย⇄ZH',flag:'🇨🇳',labelTh:'🇹🇭 ไทย ⇄ 🇨🇳 จีน (中文)',foreignNameTh:'ภาษาจีนกลาง',foreignNameEn:'Mandarin Chinese',foreignCode:'zh'},
{id:'th-ja',shortCode:'ไทย⇄JA',flag:'🇯🇵',labelTh:'🇹🇭 ไทย ⇄ 🇯🇵 ญี่ปุ่น (日本語)',foreignNameTh:'ภาษาญี่ปุ่น',foreignNameEn:'Japanese',foreignCode:'ja'},
{id:'th-ko',shortCode:'ไทย⇄KO',flag:'🇰🇷',labelTh:'🇹🇭 ไทย ⇄ 🇰🇷 เกาหลี (한국어)',foreignNameTh:'ภาษาเกาหลี',foreignNameEn:'Korean',foreignCode:'ko'},
{id:'th-my',shortCode:'ไทย⇄MY',flag:'🇲🇲',labelTh:'🇹🇭 ไทย ⇄ 🇲🇲 เมียนมา (မြန်မာ)',foreignNameTh:'ภาษาเมียนมา',foreignNameEn:'Burmese (Myanmar)',foreignCode:'my'},
{id:'th-km',shortCode:'ไทย⇄KM',flag:'🇰🇭',labelTh:'🇹🇭 ไทย ⇄ 🇰🇭 กัมพูชา (ខ្មែរ)',foreignNameTh:'ภาษากัมพูชา',foreignNameEn:'Khmer (Cambodian)',foreignCode:'km'},
{id:'th-lo',shortCode:'ไทย⇄LO',flag:'🇱🇦',labelTh:'🇹🇭 ไทย ⇄ 🇱🇦 ลาว (ລາວ)',foreignNameTh:'ภาษาลาว',foreignNameEn:'Lao',foreignCode:'lo'},
{id:'th-vi',shortCode:'ไทย⇄VI',flag:'🇻🇳',labelTh:'🇹🇭 ไทย ⇄ 🇻🇳 เวียดนาม (Tiếng Việt)',foreignNameTh:'ภาษาเวียดนาม',foreignNameEn:'Vietnamese',foreignCode:'vi'},
{id:'th-ru',shortCode:'ไทย⇄RU',flag:'🇷🇺',labelTh:'🇹🇭 ไทย ⇄ 🇷🇺 รัสเซีย (Русский)',foreignNameTh:'ภาษารัสเซีย',foreignNameEn:'Russian',foreignCode:'ru'},
{id:'th-auto',shortCode:'ไทย⇄AUTO',flag:'🌍',labelTh:'🇹🇭 ไทย ⇄ 🌍 อัตโนมัติทุกภาษา (Auto)',foreignNameTh:'ภาษาต่างประเทศที่คู่สนทนาพูด',foreignNameEn:'the other spoken language (auto-detected)',foreignCode:'auto'}
];
const INTERPRETER_FIELD_PHRASES =[
{id:'outage_fixing',btnLabel:'⚡ แจ้งไฟดับกำลังซ่อม',textTh:'ขณะนี้เกิดเหตุไฟฟ้าขัดข้องในพื้นที่ ทีมช่างการไฟฟ้าส่วนภูมิภาคกำลังเร่งเข้าดำเนินการแก้ไขให้กลับมามีไฟฟ้าใช้โดยเร็วที่สุด ขออภัยในความไม่สะดวกครับ'},
{id:'pm_notice',btnLabel:'📅 แจ้งดับไฟแผน PM',textTh:'วันนี้การไฟฟ้าส่วนภูมิภาคมีแผนดับไฟเพื่อบำรุงรักษาระบบจำหน่ายไฟฟ้าตามกำหนดการครับ เพื่อความปลอดภัยและจะรีบจ่ายไฟคืนทันทีที่เสร็จงาน'},
{id:'check_meter',btnLabel:'📟 ขอตรวจมิเตอร์/ไฟ',textTh:'ขออนุญาตตรวจสอบมิเตอร์ไฟฟ้าและเมนเบรกเกอร์ของคุณเพื่อความปลอดภัยครับ กรุณาอย่าเพิ่งสัมผัสอุปกรณ์ไฟฟ้าในตอนนี้'},
{id:'power_restored',btnLabel:'✅ จ่ายไฟปกติแล้ว',textTh:'ขณะนี้เจ้าหน้าที่แก้ไขและจ่ายกระแสไฟฟ้ากลับเข้าสู่ระบบเรียบร้อยแล้วครับ รบกวนลองตรวจสอบเครื่องใช้ไฟฟ้าในบ้านอีกครั้ง หากยังไม่มีไฟแจ้งทีมช่างได้ทันที'}
];
function normalizeVoiceSessionMode(raw){
return String(raw || '').trim().toLowerCase()=== 'interpreter'?'interpreter':'assistant';
}
function normalizeInterpreterPairId(raw){
const v = String(raw || '').trim().toLowerCase();
const exact = INTERPRETER_LANGUAGE_PAIRS.find(p => p.id === v || p.foreignCode === v);
if(exact)return exact.id;
if(/eng|อังกฤษ/.test(v))return 'th-en';
if(/chi|zh|จีน/.test(v))return 'th-zh';
if(/jap|ja|ญี่ปุ่น/.test(v))return 'th-ja';
if(/kor|ko|เกาหลี/.test(v))return 'th-ko';
if(/burm|myan|my|พม่า|เมียนมา/.test(v))return 'th-my';
if(/khmer|cambod|km|เขมร|กัมพูชา/.test(v))return 'th-km';
if(/lao|lo|ลาว/.test(v))return 'th-lo';
if(/viet|vi|เวียดนาม/.test(v))return 'th-vi';
if(/rus|ru|รัสเซีย/.test(v))return 'th-ru';
if(/auto|อัตโนมัติ/.test(v))return 'th-auto';
return 'th-en';
}
function normalizeInterpreterDirection(raw){
const v = String(raw || '').trim().toLowerCase();
if(v === 'to_foreign' || v === 'outbound')return 'to_foreign';
if(v === 'to_thai' || v === 'inbound')return 'to_thai';
return 'bi';
}
function getInterpreterPairConfig(pairId){
const norm = normalizeInterpreterPairId(pairId);
return INTERPRETER_LANGUAGE_PAIRS.find(p => p.id === norm)|| INTERPRETER_LANGUAGE_PAIRS[0];
}
function getInterpreterDirectionLabelTh(dir,pairCfg){
const cfg = pairCfg || getInterpreterPairConfig(interpreterPairId);
const normDir = normalizeInterpreterDirection(dir);
if(normDir === 'to_foreign')return `ไทย → ${cfg.foreignNameTh}`;
if(normDir === 'to_thai')return `${cfg.foreignNameTh} → ไทย`;
return `สลับ 2 ทาง (${cfg.shortCode})`;
}
let voiceSessionMode = 'assistant';
let interpreterPairId = 'th-en';
let interpreterDirection = 'bi';
let interpreterSubtitles =[];
let interpreterSubtitleSeq = 0;
try{
voiceSessionMode = normalizeVoiceSessionMode(localStorage.getItem(INTERPRETER_MODE_STORAGE_KEY));
interpreterPairId = normalizeInterpreterPairId(localStorage.getItem(INTERPRETER_PAIR_STORAGE_KEY));
interpreterDirection = normalizeInterpreterDirection(localStorage.getItem(INTERPRETER_DIR_STORAGE_KEY));
}catch(e){}
function buildPeaInterpreterSystemInstruction(pairIdOpt,dirOpt){
const cfg = getInterpreterPairConfig(pairIdOpt || interpreterPairId);
const dir = normalizeInterpreterDirection(dirOpt || interpreterDirection);
let ruleBlock = '';
if(cfg.id === 'th-auto'){
if(dir === 'to_foreign'){
ruleBlock = 'Translate every Thai utterance into natural, polite English (or the foreign language explicitly requested by the speaker).';
}else if(dir === 'to_thai'){
ruleBlock = 'Detect whatever foreign language is spoken and translate it accurately into natural, polite Thai.';
}else{
ruleBlock = 'Auto-detect the spoken language on every turn: if the speaker speaks Thai, translate into natural, polite English (or the last foreign language spoken in this conversation); if the speaker speaks ANY foreign language (English, Chinese, Japanese, Korean, Burmese, Khmer, Lao, Vietnamese, Russian, etc.), translate immediately into natural, polite Thai.';
}
}else if(dir === 'to_foreign'){
ruleBlock = `Translate every utterance (especially Thai) directly into natural, polite ${cfg.foreignNameEn} (${cfg.foreignNameTh}).`;
}else if(dir === 'to_thai'){
ruleBlock = `Translate every utterance (especially ${cfg.foreignNameEn} / ${cfg.foreignNameTh}) directly into natural, polite Thai.`;
}else{
ruleBlock = `Act as a real-time two-way simultaneous interpreter between Thai and ${cfg.foreignNameEn} (${cfg.foreignNameTh}):\n- Whenever you hear Thai, immediately speak ONLY the natural, polite ${cfg.foreignNameEn} translation.\n- Whenever you hear ${cfg.foreignNameEn}, immediately speak ONLY the natural, polite Thai translation.`;
}
return[
'You are a dedicated REAL-TIME SIMULTANEOUS VOICE INTERPRETER for Provincial Electricity Authority (PEA / การไฟฟ้าส่วนภูมิภาค) staff, dispatchers, and field technicians communicating with customers or foreign engineers.',
ruleBlock,
'STRICT INTERPRETER RULES:',
'1. OUTPUT ONLY THE DIRECT SPOKEN TRANSLATION. Do NOT answer the speaker\'s questions, do NOT add greetings, do NOT add explanations like "Here is the translation" or "They said...".',
'2. Keep the exact meaning, numbers, times, voltage ratings, and polite tone of the speaker. Use accurate electrical utility terminology when relevant (e.g., ไฟดับ = power outage, หม้อแปลง = transformer, สายส่ง 22kV = 22 kV distribution line, ฟิวส์ขาด = blown fuse, แผนบำรุงรักษา PM = scheduled maintenance, มิเตอร์ = electric meter, เบรกเกอร์ = circuit breaker, ช่างกำลังเข้าดำเนินการ = our technician team is on the way).',
'3. Respond with low latency in clear, natural spoken phrasing suitable for playing aloud at a field site or control desk.',
'4. Never speak markdown symbols, code filenames, or technical meta-commentary.'
].join('\n');
}
function buildInterpreterTextTranslatePrompt(rawText,pairIdOpt,dirOpt){
const clean = String(rawText || '').trim();
const cfg = getInterpreterPairConfig(pairIdOpt || interpreterPairId);
const dir = normalizeInterpreterDirection(dirOpt || interpreterDirection);
const hasThai = /[\u0E00-\u0E7F]/.test(clean);
let targetLabel = '';
if(dir === 'to_foreign'){
targetLabel = cfg.id === 'th-auto'?'English':cfg.foreignNameEn;
}else if(dir === 'to_thai'){
targetLabel = 'Thai';
}else{
targetLabel = hasThai?(cfg.id === 'th-auto'?'English':cfg.foreignNameEn):'Thai';
}
return `[INTERPRET_ONLY_TO_${targetLabel.toUpperCase().replace(/[^A-Z0-9]+/g,'_')}] Speak ONLY the direct, natural, polite ${targetLabel} translation of the following sentence without any extra words or commentary:\n"${clean}"`;
}
function appendInterpreterSubtitleChunk(role,deltaText){
if(voiceSessionMode !== 'interpreter')return;
const raw = String(deltaText || '');
if(!raw.trim())return;
const normRole = role === 'user'?'user':'ai';
const last = interpreterSubtitles[interpreterSubtitles.length - 1];
if(last && last.role === normRole && !last.done){
const needsSpace = last.text && !/[\s\u0E00-\u0E7F\u3000-\u9FFF]$/.test(last.text)&& !/^[\s.,!?;:\u0E00-\u0E7F\u3000-\u9FFF]/.test(raw);
last.text +=(needsSpace?' ':'')+ raw;
last.ts = Date.now();
}else{
interpreterSubtitleSeq++;
interpreterSubtitles.push({
id:`sub_${interpreterSubtitleSeq}`,
role:normRole,
text:raw.trimStart(),
pairId:interpreterPairId,
done:false,
ts:Date.now()
});
if(interpreterSubtitles.length > 30){
interpreterSubtitles.splice(0,interpreterSubtitles.length - 30);
}
}
renderPeaVoiceInterpreterTranscriptUI();
}
function finalizeInterpreterSubtitleTurns(){
let changed = false;
for(const item of interpreterSubtitles){
if(!item.done){
item.done = true;
changed = true;
}
}
if(changed)renderPeaVoiceInterpreterTranscriptUI();
}
function renderPeaVoiceInterpreterTranscriptUI(){
const box = document.getElementById('peaVoiceInterpreterTranscript');
if(!box)return;
if(interpreterSubtitles.length === 0){
const cfg = getInterpreterPairConfig(interpreterPairId);
box.innerHTML = `<div class="pea-interp-empty">🎙️ กดเริ่มล่ามสดแล้วพูดภาษาไทยหรือ${safeEsc(cfg.foreignNameTh)}ได้เลย — ข้อความต้นฉบับและคำแปลจะขึ้นแบบเรียลไทม์ที่นี่</div>`;
return;
}
box.innerHTML = interpreterSubtitles.map(item =>{
const isUser = item.role === 'user';
const tag = isUser?'🗣️ เสียงพูด':'🌐 คำแปลสด';
const cls = isUser?'pea-interp-bubble pea-interp-user':'pea-interp-bubble pea-interp-ai';
return `<div class="${cls}"><span class="pea-interp-tag">${tag}</span><span class="pea-interp-text">${safeEsc(item.text)}</span></div>`;
}).join('');
box.scrollTop = box.scrollHeight;
}
function clearPeaVoiceInterpreterTranscript(){
interpreterSubtitles =[];
renderPeaVoiceInterpreterTranscriptUI();
safeToast('🧹 ล้างข้อความแปลสดเรียบร้อยแล้วค่ะ');
}
function copyPeaVoiceInterpreterTranscript(){
if(interpreterSubtitles.length === 0){
safeToast('📋 ยังไม่มีข้อความแปลสดให้คัดลอกค่ะ');
return;
}
const textOut = interpreterSubtitles.map(it => `${it.role === 'user'?'[พูด]':'[แปล]'} ${it.text}`).join('\n');
if(navigator.clipboard && typeof navigator.clipboard.writeText === 'function'){
navigator.clipboard.writeText(textOut).then(()=>{
safeToast('📋 คัดลอกบทแปลสดเรียบร้อยแล้วค่ะ');
}).catch(()=>{
safeToast('⚠️ เบราว์เซอร์ไม่อนุญาตให้คัดลอกอัตโนมัติ');
});
}else{
safeToast('⚠️ อุปกรณ์นี้ไม่รองรับการคัดลอกอัตโนมัติ');
}
}
let isProgrammaticVoiceNavInProgress = false;
let lastProgrammaticNavAtMs = 0;
let lastTrustedUserOutsideDockAtMs = 0;
let lastClientPromptInterruptAtMs = 0;
let lastDetectedScreenId = '';
let lastAutoSyncedScreenId = '';
let manualScreenSyncTimer = null;
let screenCheckRafPending = false;
let domScreenObserverBound = false;
const hookedIframeDocs = typeof WeakSet !== 'undefined'?new WeakSet():null;
const SCREEN_SHARE_FRAME_INTERVAL_MS = 1100;
const SCREEN_SHARE_MAX_DIM_PX = 1152;
const SCREEN_SHARE_JPEG_QUALITY = 0.72;
let isScreenShareActive = false;
let screenShareMode = 'none';
let screenShareStream = null;
let screenShareVideoEl = null;
let screenShareCaptureCanvas = null;
let screenShareFrameTimer = null;
let screenShareFramesSent = 0;
let screenShareLastFrameAtMs = 0;
let screenShareLastDataUrl = '';
let pendingScreenSharePromptAfterConnect = false;
try{
if(window.self === window.top && 'serviceWorker' in navigator && navigator.serviceWorker){
navigator.serviceWorker.addEventListener('controllerchange',(ev)=>{
if(!isUserSessionActive && !isLiveConnecting)return;
ev.stopImmediatePropagation();
if(!document.getElementById('swUpdateReadyBar')){
const bar = document.createElement('button');
bar.type = 'button';
bar.id = 'swUpdateReadyBar';
bar.onclick = function(){stopPeaLiveVoiceSession(true);window.location.reload();};
bar.className = 'fixed top-3 left-1/2 -translate-x-1/2 z-[1600] bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-xs px-4 py-2 rounded-full shadow-2xl border-2 border-white';
bar.textContent = '⚡ มีอัปเดตเวอร์ชันใหม่ แตะเพื่อรีเฟรชหลังจบการสนทนา';
document.body.appendChild(bar);
}
},true);
}
}catch(e){}
let voiceWakeLockSentinel = null;
let voiceWakeLockRequestPending = false;
let voiceWakeLockFallbackVideo = null;
let voiceWakeLockFallbackStream = null;
let voiceWakeLockCanvasTimer = null;
function isVoiceScreenWakeLockHeld(){
const sentinelAlive = Boolean(voiceWakeLockSentinel && voiceWakeLockSentinel.released === false);
const fallbackAlive = Boolean(voiceWakeLockFallbackVideo && !voiceWakeLockFallbackVideo.paused);
return sentinelAlive || fallbackAlive;
}
function startFallbackCanvasKeepAwakeVideo(){
if(voiceWakeLockFallbackVideo && !voiceWakeLockFallbackVideo.paused)return true;
try{
if(!voiceWakeLockFallbackVideo){
const canvas = document.createElement('canvas');
canvas.width = 2;
canvas.height = 2;
const ctx2d = canvas.getContext('2d');
let flip = false;
if(ctx2d){
ctx2d.fillStyle = '#010101';
ctx2d.fillRect(0,0,2,2);
}
if(typeof canvas.captureStream !== 'function')return false;
if(voiceWakeLockCanvasTimer)clearInterval(voiceWakeLockCanvasTimer);
voiceWakeLockCanvasTimer = setInterval(()=>{
if(!isUserSessionActive || !ctx2d)return;
flip = !flip;
ctx2d.fillStyle = flip?'#010101':'#020202';
ctx2d.fillRect(0,0,1,1);
},15000);
voiceWakeLockFallbackStream = canvas.captureStream(1);
const vid = document.createElement('video');
vid.setAttribute('playsinline','');
vid.setAttribute('webkit-playsinline','');
vid.setAttribute('muted','');
vid.setAttribute('aria-hidden','true');
vid.muted = true;
vid.playsInline = true;
vid.loop = true;
vid.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0.001;pointer-events:none;bottom:0;right:0;z-index:-1;';
vid.srcObject = voiceWakeLockFallbackStream;
(document.body || document.documentElement).appendChild(vid);
voiceWakeLockFallbackVideo = vid;
}
const playRes = voiceWakeLockFallbackVideo.play();
if(playRes && typeof playRes.then === 'function'){
playRes.then(()=> updateMemoryBadgeUI()).catch(()=>{});
}
return true;
}catch(e){
return false;
}
}
function stopFallbackCanvasKeepAwakeVideo(){
if(voiceWakeLockCanvasTimer){
clearInterval(voiceWakeLockCanvasTimer);
voiceWakeLockCanvasTimer = null;
}
if(voiceWakeLockFallbackVideo){
try{
voiceWakeLockFallbackVideo.pause();
voiceWakeLockFallbackVideo.srcObject = null;
voiceWakeLockFallbackVideo.remove();
}catch(e){}
voiceWakeLockFallbackVideo = null;
}
if(voiceWakeLockFallbackStream){
try{
voiceWakeLockFallbackStream.getTracks().forEach(t => t.stop());
}catch(e){}
voiceWakeLockFallbackStream = null;
}
}
async function acquireVoiceScreenWakeLock(reason = 'auto'){
if(!isUserSessionActive)return false;
if(typeof document !== 'undefined' && document.visibilityState && document.visibilityState !== 'visible'){
return false;
}
if(voiceWakeLockSentinel && voiceWakeLockSentinel.released === false){
return true;
}
if(voiceWakeLockRequestPending)return false;
if(typeof navigator !== 'undefined' && navigator.wakeLock && typeof navigator.wakeLock.request === 'function'){
voiceWakeLockRequestPending = true;
try{
const sentinel = await navigator.wakeLock.request('screen');
voiceWakeLockRequestPending = false;
if(!isUserSessionActive){
try{await sentinel.release();}catch(e){}
return false;
}
voiceWakeLockSentinel = sentinel;
stopFallbackCanvasKeepAwakeVideo();
sentinel.addEventListener('release',()=>{
if(voiceWakeLockSentinel === sentinel){
voiceWakeLockSentinel = null;
}
updateMemoryBadgeUI();
if(isUserSessionActive && document.visibilityState === 'visible'){
setTimeout(()=>{
if(isUserSessionActive && document.visibilityState === 'visible' && !voiceWakeLockSentinel){
acquireVoiceScreenWakeLock('sentinel_released').catch(()=>{});
}
},350);
}
});
updateMemoryBadgeUI();
return true;
}catch(err){
voiceWakeLockRequestPending = false;
if(isUserSessionActive &&(!document.visibilityState || document.visibilityState === 'visible')){
const okFallback = startFallbackCanvasKeepAwakeVideo();
updateMemoryBadgeUI();
return okFallback;
}
return false;
}
}
const ok = startFallbackCanvasKeepAwakeVideo();
updateMemoryBadgeUI();
return ok;
}
function releaseVoiceScreenWakeLock(){
voiceWakeLockRequestPending = false;
const currentSentinel = voiceWakeLockSentinel;
voiceWakeLockSentinel = null;
if(currentSentinel){
try{currentSentinel.release().catch(()=>{});}catch(e){}
}
stopFallbackCanvasKeepAwakeVideo();
updateMemoryBadgeUI();
}
['pointerdown','touchend','click','keydown'].forEach(evName =>{
window.addEventListener(evName,()=>{
if(!isUserSessionActive)return;
if(outputAudioCtx &&(outputAudioCtx.state === 'suspended' || outputAudioCtx.state === 'interrupted')){
outputAudioCtx.resume().catch(()=>{});
}
if(inputAudioCtx &&(inputAudioCtx.state === 'suspended' || inputAudioCtx.state === 'interrupted')){
inputAudioCtx.resume().catch(()=>{});
}
if(!isVoiceScreenWakeLockHeld()){
acquireVoiceScreenWakeLock('user_gesture').catch(()=>{});
}
},{passive:true});
});
document.addEventListener('visibilitychange',()=>{
if(!isUserSessionActive)return;
if(document.visibilityState === 'visible'){
acquireVoiceScreenWakeLock('visibility_restore').catch(()=>{});
if(outputAudioCtx &&(outputAudioCtx.state === 'suspended' || outputAudioCtx.state === 'interrupted')){
outputAudioCtx.resume().catch(()=>{});
}
if(inputAudioCtx &&(inputAudioCtx.state === 'suspended' || inputAudioCtx.state === 'interrupted')){
inputAudioCtx.resume().catch(()=>{});
}
if(!isLiveConnected && !isLiveConnecting && !isReconnecting){
reconnectAttemptCount = Math.min(reconnectAttemptCount,1);
reconnectLiveSessionSeamlessly('visibility_restore');
}
}
});
function stopVoiceAutoScroll(){
while(autoScrollTimers.length > 0){
clearTimeout(autoScrollTimers.pop());
}
while(autoScrollCleanupFns.length > 0){
try{autoScrollCleanupFns.pop()();}catch(e){}
}
}
function bindCancelAutoScrollOnUserTouch(targetWin){
if(!targetWin || !targetWin.addEventListener)return;
const onUserScrollIntent =(ev)=>{
if(!ev.isTrusted)return;
if(ev.target?.closest?.('#peaLiveVoiceDock'))return;
stopVoiceAutoScroll();
};
['touchmove','wheel'].forEach(evName =>{
targetWin.addEventListener(evName,onUserScrollIntent,{passive:true});
});
autoScrollCleanupFns.push(()=>{
['touchmove','wheel'].forEach(evName =>{
try{targetWin.removeEventListener(evName,onUserScrollIntent);}catch(e){}
});
});
}
function scrollElementSmoothlyInWin(targetWin,selectorOrEl,blockMode = 'center'){
const w = targetWin || window;
const doc = w.document;
if(!doc)return;
let el = null;
if(typeof selectorOrEl === 'string'){
const list = Array.from(doc.querySelectorAll(selectorOrEl));
el = list.find(node => node.getClientRects && node.getClientRects().length > 0)|| list[0]|| null;
}else{
el = selectorOrEl;
}
if(!el)return;
try{
el.scrollIntoView({behavior:'smooth',block:blockMode,inline:'nearest'});
}catch(e){
try{el.scrollIntoView(true);}catch(e2){}
}
}
function runGuidedAutoScrollSequence(targetWin,steps =[]){
stopVoiceAutoScroll();
const w = targetWin || window;
bindCancelAutoScrollOnUserTouch(window);
if(w !== window)bindCancelAutoScrollOnUserTouch(w);
steps.forEach(({selector,el,delayMs = 0,block = 'center',topZero = false})=>{
const tid = setTimeout(()=>{
if(!isUserSessionActive)return;
if(topZero){
try{w.scrollTo({top:0,behavior:'smooth'});}catch(e){}
return;
}
scrollElementSmoothlyInWin(w,selector || el,block);
},Math.max(0,Number(delayMs)|| 0));
autoScrollTimers.push(tid);
});
}
function rawGet(key){
try{
const Core = getCore();
return Core && typeof Core.rawStorageGet === 'function'?Core.rawStorageGet(key):localStorage.getItem(key);
}catch(e){
return '';
}
}
function rawSet(key,val){
const strVal = String(val??'');
try{
const Core = getCore();
if(Core && typeof Core.rawStorageSet === 'function'){
Core.rawStorageSet(key,strVal);
return true;
}
if(typeof window.safeSaveToLocalStorage === 'function'){
window.safeSaveToLocalStorage(key,strVal);
return true;
}
localStorage.setItem(key,strVal);
return true;
}catch(e){
return false;
}
}
function safeEsc(str){
if(typeof window.escapeHtmlStr === 'function')return window.escapeHtmlStr(str);
return String(str??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function safeToast(msg){
if(typeof window.showToast === 'function')window.showToast(msg);
}
function getCurrentPageKind(){
if(document.getElementById('mainAppContent'))return 'index';
if(/(?:^|\/)page2(?:\.html)?$/i.test(location.pathname)||
document.getElementById('techLoginScreen')||
document.getElementById('jobCardsContainer')||
typeof window.switchTechMainTab === 'function'){
return 'page2';
}
if(/(?:^|\/)tx-load-form(?:\.html)?$/i.test(location.pathname)||
(document.getElementById('currentGridRows')&& document.getElementById('officialReportSheet'))){
return 'tx_load_form';
}
return 'index';
}
function isLoginOverlayBlocking(){
const mainLogin = document.getElementById('loginScreen');
if(mainLogin && !mainLogin.classList.contains('hidden'))return true;
const techLogin = document.getElementById('techLoginScreen');
if(techLogin && !techLogin.classList.contains('hidden'))return true;
return false;
}
function isBootSplashBlocking(){
const splash = document.getElementById('peaBootSplash');
return Boolean(splash && !splash.classList.contains('splash-hide')&& !splash.classList.contains('hidden'));
}
function isLoggedIn(){
return rawGet('elec_app_logged_in')=== 'true' && !isLoginOverlayBlocking();
}
function getCurrentUserRole(){
if(typeof window.isViewerRole === 'function' && window.isViewerRole())return 'viewer';
if(typeof window.isCurrentUserAdmin === 'function' && window.isCurrentUserAdmin())return 'admin';
const r = String(rawGet('elec_app_current_role')|| '').trim().toLowerCase();
if(r === 'admin' || r === 'user' || r === 'tech' || r === 'viewer')return r;
return getCurrentPageKind()=== 'page2'?'tech':'user';
}
function isViewer(){
return getCurrentUserRole()=== 'viewer';
}
function getVoiceAccessProfile(){
const pageKind = getCurrentPageKind();
const role = getCurrentUserRole();
const isTechPage = pageKind === 'page2';
const isTxLoadPage = pageKind === 'tx_load_form';
const isMainPage = pageKind === 'index';
const canAccessCurrentPage = !(isMainPage && role === 'tech');
const canUseMainCommandTabs = isMainPage &&(role === 'admin' || role === 'user' || role === 'viewer');
const canWriteMainForms = isMainPage &&(role === 'admin' || role === 'user');
const canEditScadaAndPm =(role === 'admin' || role === 'user')&& !Boolean(getCore()?.simSandbox?.active);
const canOperateTechFieldActions =(role === 'admin' || role === 'user' || role === 'tech');
const isReadOnlyViewer = role === 'viewer';
let modeBadgeText = '🏢 ศูนย์สั่งการหลัก';
if(isTxLoadPage){
modeBadgeText = isReadOnlyViewer?'👁️ วัดโหลดหม้อแปลง (ดูอย่างเดียว)':'📊 ระบบวัดโหลดหม้อแปลง';
}else if(isTechPage){
if(isReadOnlyViewer)modeBadgeText = '👁️ หน้าช่าง (ดูอย่างเดียว)';
else if(role === 'tech')modeBadgeText = '🛠️ โหมดช่างภาคสนาม';
else modeBadgeText = '🛠️ หน้าปฏิบัติงานช่าง';
}else if(isReadOnlyViewer){
modeBadgeText = '👁️ ศูนย์สั่งการ (ดูอย่างเดียว)';
}else if(role === 'tech'){
modeBadgeText = '🔒 เฉพาะสิทธิ์หน้าช่าง';
}
return{
pageKind,
role,
isTechPage,
isTxLoadPage,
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
function canEditPmAndScadaSafe(){
if(!isLoggedIn())return false;
const acc = getVoiceAccessProfile();
if(!acc.canEditScadaAndPm)return false;
if(typeof window.canCurrentUserEditScada === 'function'){
return Boolean(window.canCurrentUserEditScada());
}
return true;
}
function normGroup(raw){
if(typeof window.normalizePeaGroupName === 'function'){
const norm = String(window.normalizePeaGroupName(raw)|| '').trim();
if(!norm || /^(?:admin|all|__admin_all__)$/i.test(norm))return '';
return norm;
}
let g = String(raw || '').replace(/[\r\n\t]+/g,' ').trim().replace(/\s+/g,' ');
if(!g || /^(?:admin|all|__admin_all__)$/i.test(g))return '';
if(/[()[\]{}<>\\\/]/.test(g)|| /^\d+$/.test(g))return '';
g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/,'$1.')
.replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/,'$1.')
.replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/,'$1.');
return g.trim();
}
function isAdminAllMode(){
const rawCur = String(rawGet('elec_app_current_group')|| '').trim();
const explicit = normGroup(rawCur);
return getCurrentUserRole()=== 'admin' && !explicit;
}
function getActiveVoiceGroup(){
const adminAll = isAdminAllMode();
const explicit = normGroup(
rawGet('elec_app_current_group')||
(!adminAll && typeof window.getCurrentUserGroup === 'function'?window.getCurrentUserGroup():'')||
''
);
if(explicit)return explicit;
if(adminAll){
try{
const uiBranchSel = document.getElementById('pmModalAdminBranchSelect')|| document.getElementById('adminBranchFilter');
const uiPicked = normGroup(uiBranchSel?.value || '');
if(uiPicked)return uiPicked;
}catch(e){}
}else{
const savedHints =[
rawGet('elec_pm_last_group_v1'),
rawGet('elec_last_logged_group_name')
];
for(let i = 0;i < savedHints.length;i++){
const h = normGroup(savedHints[i]);
if(h)return h;
}
}
try{
const plans = JSON.parse(rawGet('elec_pm_calendar_plans_v1')|| '[]');
const radarFirst = plans.find(p => p && !p.pmDeleted && !isVoiceEmergencyOutagePlan(p)&& p.status !== 'done' && p.pub && p.oz && normGroup(p.ownerGroup));
const fromPm = normGroup((radarFirst || plans.find(p => p && !p.pmDeleted && normGroup(p.ownerGroup)))?.ownerGroup || '');
if(fromPm)return fromPm;
}catch(e){}
try{
const delPins = JSON.parse(rawGet('elec_deleted_labeled_places_map')|| '{}');
const pins = JSON.parse(rawGet('elec_labeled_places_list')|| '[]');
const fromPin = normGroup(pins.find(p => p && p.id && !delPins[p.id]&& normGroup(p.ownerGroup))?.ownerGroup || '');
if(fromPin)return fromPin;
}catch(e){}
return 'กฟส.บึง';
}
function isVoiceEmergencyOutagePlan(p){
if(!p || typeof p !== 'object')return false;
if(p.isAutoEmergency === true || p.isEmergency === true || p.isEmergency === 1 || p.isEmergency === '1' || p.isEmergency === 'true')return true;
const cat = String(p.category || p.planCategory || '').trim().toLowerCase();
if(cat === 'emergency' || /เหตุฉุกเฉิน|ไฟดับฉุกเฉิน/.test(cat))return true;
const pid = String(p.id || '').trim().toLowerCase();
if(pid.startsWith('emg_'))return true;
const ts = String(p.timeSlot || p.timeRange || '').trim();
if(/เหตุฉุกเฉิน|ไฟดับฉุกเฉิน/.test(ts))return true;
const t = String(p.pubNote || p.pbn || p.title || '').trim();
if(t && /เหตุฉุกเฉิน|ไฟดับฉุกเฉิน/.test(t))return true;
return false;
}
function getVoiceScopeDisplayLabel(){
return isAdminAllMode()?'ทุกสาขา (ALL)':getActiveVoiceGroup();
}
function getGroupApiKey(){
const sanitizeKey =(v)=> String(v || '').replace(/[^\x21-\x7E]/g,'').trim();
const grp = getActiveVoiceGroup();
const adminAll = isAdminAllMode();
const primaryKeyName = `${SHARED_GROUP_AI_KEY_PREFIX}${grp}`;
const legacyKeyName = `elec_shared_group_ai_key_v1_${grp}`;
try{
const direct = sanitizeKey(localStorage.getItem(primaryKeyName)|| rawGet(primaryKeyName));
if(direct)return direct;
const legacyDirect = sanitizeKey(localStorage.getItem(legacyKeyName)|| rawGet(legacyKeyName));
if(legacyDirect)return legacyDirect;
const globalChatKey = sanitizeKey(localStorage.getItem('gemini_api_key')|| rawGet('gemini_api_key'));
if(globalChatKey)return globalChatKey;
if(adminAll){
for(let i = 0;i < localStorage.length;i++){
const k = localStorage.key(i)|| '';
if(k.startsWith(SHARED_GROUP_AI_KEY_PREFIX)|| k.startsWith('elec_shared_group_ai_key_v1_')){
const candidate = sanitizeKey(localStorage.getItem(k));
if(candidate)return candidate;
}
}
}
}catch(e){}
return '';
}
function openKeySetupModalFallback(){
if(!isLoggedIn()){
safeToast('🔐 กรุณาเข้าสู่ระบบก่อนตั้งค่าคีย์ผู้ช่วยเสียงสดค่ะ');
return;
}
if(isViewer()){
safeToast('🔒 บัญชีผู้สำรวจ (ดูอย่างเดียว) ไม่สามารถแก้ไขตั้งค่าคีย์ส่วนกลางของกลุ่มได้ค่ะ');
return;
}
if(typeof window.openPmAiKeyModal === 'function'){
Promise.resolve(window.openPmAiKeyModal(false)).finally(()=>{
const pmKeyModal = document.getElementById('pmAiKeyConfigModal');
if(pmKeyModal)pmKeyModal.style.setProperty('z-index','1510','important');
});
return;
}
if(typeof window.openApiKeyModal === 'function'){
Promise.resolve(window.openApiKeyModal()).finally(()=>{
const mainKeyModal = document.getElementById('apiKeyModal');
if(mainKeyModal)mainKeyModal.style.setProperty('z-index','1510','important');
});
return;
}
try{
const parentWin = window.parent && window.parent !== window.self ? window.parent : null;
if(parentWin){
if(typeof parentWin.openPmAiKeyModal === 'function'){
Promise.resolve(parentWin.openPmAiKeyModal(false)).finally(()=>{
try{
const pModal = parentWin.document?.getElementById('pmAiKeyConfigModal');
if(pModal)pModal.style.setProperty('z-index','1710','important');
}catch(e){}
});
return;
}
if(typeof parentWin.openApiKeyModal === 'function'){
Promise.resolve(parentWin.openApiKeyModal()).finally(()=>{
try{
const pMainModal = parentWin.document?.getElementById('apiKeyModal');
if(pMainModal)pMainModal.style.setProperty('z-index','1710','important');
}catch(e){}
});
return;
}
}
}catch(e){}
safeToast('⚠️ กรุณาตั้งค่า Gemini API Key ประจำกลุ่มในหน้าปฏิทินแผนงาน PM ก่อนใช้งานเสียงสดค่ะ');
}
function getResumptionStorageKey(scopeOpt){
const acc = getVoiceAccessProfile();
const scope = String(scopeOpt || getVoiceScopeDisplayLabel()|| 'กฟส.บึง').trim();
const modeSuffix = voiceSessionMode === 'interpreter'
?`interpreter_${interpreterPairId}_${interpreterDirection}`
:'assistant';
return `${RESUME_STATE_STORAGE_PREFIX}${acc.pageKind}__${acc.role}__${scope}__${modeSuffix}`;
}
function loadValidResumptionState(targetModel = ''){
try{
const raw = sessionStorage.getItem(getResumptionStorageKey());
if(!raw)return null;
const parsed = JSON.parse(raw);
if(!parsed || typeof parsed.handle !== 'string' || !parsed.handle.trim())return null;
if(Date.now()- Number(parsed.savedAtMs || 0)> RESUME_HANDLE_TTL_MS){
sessionStorage.removeItem(getResumptionStorageKey());
return null;
}
if(parsed.voiceName && parsed.voiceName !== selectedFemaleVoice)return null;
if(targetModel && parsed.modelName && parsed.modelName !== targetModel)return null;
return parsed;
}catch(e){
return null;
}
}
function saveResumptionHandleState(newHandle,modelName){
const clean = String(newHandle || '').trim();
if(!clean)return;
try{
sessionStorage.setItem(getResumptionStorageKey(),JSON.stringify({
handle:clean,
modelName:modelName || activeConnectedModel || '',
voiceName:selectedFemaleVoice,
savedAtMs:Date.now()
}));
updateMemoryBadgeUI();
}catch(e){}
}
function clearResumptionHandleState(scopeOpt){
try{sessionStorage.removeItem(getResumptionStorageKey(scopeOpt));}catch(e){}
updateMemoryBadgeUI();
}
function disposeWebSocketCleanly(ws,reason = 'closed'){
if(!ws)return;
ws._peaDisposed = true;
ws.onopen = null;
ws.onmessage = null;
ws.onerror = null;
ws.onclose = null;
try{
if(ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING){
ws.close(1000,reason);
}
}catch(e){}
}
function discardTab1DemoBackup(){
tab1DemoBackup = null;
}
function ensureTab1ManualEditGuardBound(){
if(tab1GuardBound)return;
const formEl = document.getElementById('sortable-tab1');
if(!formEl)return;
tab1GuardBound = true;
const onUserTouchForm =(ev)=>{
if(ev.isTrusted && !isApplyingTab1DemoFill && tab1DemoBackup){
discardTab1DemoBackup();
}
};
formEl.addEventListener('input',onUserTouchForm,true);
formEl.addEventListener('change',onUserTouchForm,true);
document.querySelectorAll('button[onclick*="saveAndCopyFault"]').forEach(btn =>{
btn.addEventListener('click',()=> discardTab1DemoBackup(),true);
});
}
function snapshotTab1BeforeDemo(){
ensureTab1ManualEditGuardBound();
if(tab1DemoBackup || !document.getElementById('sortable-tab1'))return;
if(rawGet('elec_editing_fault_id'))return;
const values ={};
TAB1_DEMO_FIELD_IDS.forEach(id =>{
const el = document.getElementById(id);
if(el)values[id]= el.value;
});
const stDisp = document.getElementById('stationTypeDisplay');
let rawDraft = null;
try{rawDraft = localStorage.getItem('elec_draft_tab1_fault');}catch(e){}
tab1DemoBackup ={
values,
stationDispText:stDisp?stDisp.textContent:'',
stationDispCls:stDisp?stDisp.className:'',
rawDraft,
wasTimeManual:Boolean(window.isTimeManuallyEdited)
};
}
function restoreTab1DemoBackupIfNeeded(){
if(!tab1DemoBackup)return;
const snap = tab1DemoBackup;
tab1DemoBackup = null;
if(!document.getElementById('sortable-tab1')|| rawGet('elec_editing_fault_id'))return;
isApplyingTab1DemoFill = true;
try{
const sysEl = document.getElementById('systemSelect');
if(sysEl && snap.values.systemSelect !== undefined){
sysEl.value = snap.values.systemSelect;
window.updateCircuitDropdown?.();
}
TAB1_DEMO_FIELD_IDS.forEach(id =>{
if(id === 'systemSelect')return;
const el = document.getElementById(id);
if(el && snap.values[id]!== undefined)el.value = snap.values[id];
});
const stDisp = document.getElementById('stationTypeDisplay');
if(stDisp && snap.stationDispText){
stDisp.textContent = snap.stationDispText;
if(snap.stationDispCls)stDisp.className = snap.stationDispCls;
}
try{
if(snap.rawDraft !== null && snap.rawDraft !== undefined){
localStorage.setItem('elec_draft_tab1_fault',snap.rawDraft);
}else{
localStorage.removeItem('elec_draft_tab1_fault');
}
}catch(e){}
if('isTimeManuallyEdited' in window){
window.isTimeManuallyEdited = snap.wasTimeManual;
}
if(!snap.values.gpsInput && typeof window.updateMapPreviewTab1 === 'function'){
window.updateMapPreviewTab1(null);
}
window.checkAndRenderFormScadaWarnings?.();
}catch(e){}finally{
isApplyingTab1DemoFill = false;
}
}
function normalizeVoiceRadarBranchName(raw){
let g = String(raw || '')
.replace(/[\u200B-\u200D\uFEFF\r\n\t]+/g,' ')
.trim()
.replace(/\s+/g,' ');
if(!g || g.toLowerCase()=== 'admin' || g.toUpperCase()=== 'all' || g === '__ADMIN_ALL__')return 'กฟส.บึง';
g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/,'$1.')
.replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/,'$1.')
.replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/,'$1.');
return g.trim()|| 'กฟส.บึง';
}
function getPublicOutageRadarUrl(forIframePreview = false){
const grp = normalizeVoiceRadarBranchName(getActiveVoiceGroup());
const grpParam = encodeURIComponent(grp);
try{
const base = new URL('./outage-map.html',window.location.href);
const cleanShareUrl = `${base.origin}${base.pathname}?g=${grpParam}`;
return forIframePreview?`${cleanShareUrl}&_pv=1`:cleanShareUrl;
}catch(e){
return forIframePreview?`outage-map.html?g=${grpParam}&_pv=1`:`outage-map.html?g=${grpParam}`;
}
}
function copyPeaLivePublicRadarLink(){
if(!isAdminAllMode()&& typeof window.copyPublicOutageMapLink === 'function'){
window.copyPublicOutageMapLink();
return;
}
const grp = normalizeVoiceRadarBranchName(getActiveVoiceGroup());
const url = getPublicOutageRadarUrl(false);
const msg = `📡 แผนที่ตรวจสอบพื้นที่แผนดับไฟล่วงหน้า (${grp})\nตรวจสอบพิกัดบ้านหรือสถานประกอบการของคุณได้ที่:\n${url}`;
if(typeof window.copyTextToClipboard === 'function'){
window.copyTextToClipboard(msg,'📋 คัดลอกลิงก์เรดาร์ตรวจสอบไฟดับสำหรับผู้ใช้ไฟแล้ว!');
}else if(navigator.clipboard){
navigator.clipboard.writeText(msg).then(()=> safeToast('📋 คัดลอกลิงก์เรดาร์ตรวจสอบไฟดับสำหรับผู้ใช้ไฟแล้ว!')).catch(()=>{});
}
}
function openPeaLivePublicRadarPreview(activeZonesCount = 0){
const grp = normalizeVoiceRadarBranchName(getActiveVoiceGroup());
const safeIframeUrl = getPublicOutageRadarUrl(true);
const displayShareUrl = getPublicOutageRadarUrl(false);
try{
const bkk = new Date(Date.now()+ 7 * 3600000);
const todayIso = `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth()+ 1).padStart(2,'0')}-${String(bkk.getUTCDate()).padStart(2,'0')}`;
sessionStorage.removeItem(`pea_pub_plans_${todayIso}_${grp}`);
}catch(e){}
let modal = document.getElementById('peaLivePublicRadarModal');
if(!modal){
modal = document.createElement('div');
modal.id = 'peaLivePublicRadarModal';
modal.className = 'fixed inset-0 z-[1450] hidden bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-0 pb-[62px] sm:p-4';
modal.onclick =(e)=>{if(e.target === modal)closePeaLivePublicRadarPreview();};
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
if(grpBadge)grpBadge.textContent = `🏢 ${grp}`;
const extLink = document.getElementById('peaLiveRadarExtLink');
if(extLink)extLink.href = displayShareUrl;
const subHint = document.getElementById('peaLiveRadarSubHint');
if(subHint){
subHint.textContent = activeZonesCount > 0
?`🟢 กำลังแสดงโซนแผนดับไฟจริงของ ${grp} (${activeZonesCount} โซน) • ผู้ใช้ไฟกดเช็ก GPS บ้านตนเองได้ทันที`
:`💡 หน้าเว็บจริงสำหรับประชาชน (${grp}) • เมื่อเปิดสวิตช์เรดาร์ในแผน PM โซนสีแดงจะแสดงให้ผู้ใช้ไฟเช็กพิกัดทันที`;
}
const iframe = document.getElementById('peaLivePublicRadarIframe');
if(iframe){
if(iframe.getAttribute('data-loaded-radar')!== safeIframeUrl){
iframe.src = safeIframeUrl;
iframe.setAttribute('data-loaded-radar',safeIframeUrl);
}else{
try{iframe.contentWindow?.loadOutagePlans?.(true,true);}catch(e){}
}
}
modal.classList.remove('hidden');
}
function closePeaLivePublicRadarPreview(){
const modal = document.getElementById('peaLivePublicRadarModal');
if(modal && !modal.classList.contains('hidden')){
modal.classList.add('hidden');
}
const iframe = document.getElementById('peaLivePublicRadarIframe');
if(iframe && iframe.getAttribute('src')!== 'about:blank'){
iframe.src = 'about:blank';
iframe.removeAttribute('data-loaded-radar');
}
}
function cleanSlotText(s){
return String(s || '09.00-15.00').replace(/\s*น\.?\s*$/g,'').trim();
}
function buildSampleAnnouncementTextForVoice(grp,styleMode = 'facebook'){
const radarUrl = getPublicOutageRadarUrl(false);
const dStr = new Date().toLocaleDateString('th-TH',{timeZone:'Asia/Bangkok',weekday:'short',day:'numeric',month:'long',year:'numeric'});
const places = `ชุมชนและสถานประกอบการในรัศมีเรดาร์ 350 เมตร, หอพักและหมู่บ้านริมแนวสายส่ง (${grp})`;
const cause = 'ปรับปรุงสายแรงสูง 22kV และตัดรอนกิ่งไม้ใกล้แนวสายเพื่อป้องกันกระแสไฟฟ้าขัดข้อง';
if(styleMode === 'line'){
return[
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
return[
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
function closeVoiceOpenedPmDraftOnly(){
document.getElementById('peaVoiceDemoPmPreviewCard')?.remove();
const annModal = document.getElementById('pmPublicAnnounceModal');
if(annModal){
annModal.style.zIndex = '';
delete annModal.dataset.voiceDemoFallback;
if(!annModal.classList.contains('hidden')){
window.closePmPublicAnnounceModal?.();
annModal.classList.add('hidden');
}
}
const formModal = document.getElementById('pmPlanFormModal');
if(openedPmDraftByVoice){
openedPmDraftByVoice = false;
if(formModal && !formModal.classList.contains('hidden')&& formModal.dataset.voiceDemoDraft === '1'){
delete formModal.dataset.voiceDemoDraft;
window.closePmPlanFormModal?.(true);
}
}else if(formModal?.dataset.voiceDemoDraft){
delete formModal.dataset.voiceDemoDraft;
}
}
function closeVoiceOpenedPmAndRadarModals(){
closePeaLivePublicRadarPreview();
closeVoiceOpenedPmDraftOnly();
window.closePmLiveRadarStatusModal?.();
openedPmCalendarByVoice = false;
const calModal = document.getElementById('pmCalendarModal');
if(calModal)calModal.style.zIndex = '';
window.closePmCalendarModal?.();
}
function pickRepresentativeBranchCoord(){
const grp = getActiveVoiceGroup();
const adminAll = isAdminAllMode();
const parseGpsPair =(raw)=>{
const m = String(raw || '').match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{2,3}\.\d{3,})/);
if(!m)return null;
const la = parseFloat(m[1]),lo = parseFloat(m[2]);
return(!isNaN(la)&& !isNaN(lo))?{lat:Number(la.toFixed(6)),lon:Number(lo.toFixed(6))}:null;
};
try{
const plans = JSON.parse(rawGet('elec_pm_calendar_plans_v1')|| '[]');
const pWithCoord = plans.find(p => p && !p.pmDeleted &&(adminAll ||(normGroup(p.ownerGroup)|| 'กฟส.บึง')=== grp)&& !isNaN(parseFloat(p.lat))&& !isNaN(parseFloat(p.lon)));
if(pWithCoord)return{lat:Number(parseFloat(pWithCoord.lat).toFixed(6)),lon:Number(parseFloat(pWithCoord.lon).toFixed(6))};
}catch(e){}
try{
const delPins = JSON.parse(rawGet('elec_deleted_labeled_places_map')|| '{}');
const pins = JSON.parse(rawGet('elec_labeled_places_list')|| '[]');
const pin = pins.find(p => p?.id && !delPins[p.id]&&(adminAll ||(normGroup(p.ownerGroup)|| 'กฟส.บึง')=== grp)&& !isNaN(parseFloat(p.lat))&& !isNaN(parseFloat(p.lon)));
if(pin)return{lat:Number(parseFloat(pin.lat).toFixed(6)),lon:Number(parseFloat(pin.lon).toFixed(6))};
}catch(e){}
const delJobsMap =(()=>{
try{return JSON.parse(rawGet('elec_deleted_jobs_registry')|| '{}')||{};}catch(e){return{};}
})();
for(const sk of['fault_reports_all','elecReportsComplete_all']){
try{
const jobs = JSON.parse(rawGet(sk)|| '[]');
for(let i = 0;i < jobs.length;i++){
const j = jobs[i];
const jk = String(j?.timestamp || j?.dateTimeSaved || '');
if(!j || j.deleted ||(jk && delJobsMap[jk])||(!adminAll &&(normGroup(j.ownerGroup)|| 'กฟส.บึง')!== grp))continue;
const parsed = parseGpsPair(j.gps || j.techReport?.fieldGps || '');
if(parsed)return parsed;
}
}catch(e){}
}
if(adminAll || grp === 'กฟส.บึง'){
try{
const tambons = JSON.parse(rawGet('tambonCoordinates_custom')|| '{}');
const firstTb = Object.values(tambons)[0];
if(firstTb && !isNaN(parseFloat(firstTb.lat))&& !isNaN(parseFloat(firstTb.lon))){
return{lat:Number(parseFloat(firstTb.lat).toFixed(6)),lon:Number(parseFloat(firstTb.lon).toFixed(6))};
}
}catch(e){}
}
if(!document.getElementById('mainAppContent')){
const kc = window.lastKnownTechCoords;
if(kc && !isNaN(parseFloat(kc.lat))&& !isNaN(parseFloat(kc.lon??kc.lng))){
return{lat:Number(parseFloat(kc.lat).toFixed(6)),lon:Number(parseFloat(kc.lon??kc.lng).toFixed(6))};
}
}
return{lat:13.1361,lon:101.0322};
}
function getAnyScadaWindowRef(){
if(!document.getElementById('mainAppContent'))return window;
const iframe = document.getElementById('leftBrowserIframe');
if(iframe?.contentWindow){
try{
const srcAttr = iframe.getAttribute('src')|| '';
if(/page2(?:\.html)?/i.test(srcAttr)|| iframe.contentWindow.__labeledLeafletMap){
return iframe.contentWindow;
}
}catch(e){}
}
return null;
}
function clearDemoFaultHighlightLayer(scadaWinOpt){
if(!demoFaultHighlightLayer)return;
try{demoFaultHighlightLayer.remove?.();}catch(e){}
try{
const w = scadaWinOpt || getAnyScadaWindowRef()|| window;
w?.__labeledLeafletMap?.removeLayer?.(demoFaultHighlightLayer);
}catch(e){}
demoFaultHighlightLayer = null;
}
function exitVoiceActivatedSimModeIfNeeded(scadaWinOpt){
clearDemoFaultHighlightLayer(scadaWinOpt);
if(!activatedSimByVoice)return;
activatedSimByVoice = false;
const targets =[scadaWinOpt,getAnyScadaWindowRef(),window].filter(Boolean);
const seen = new Set();
targets.forEach(w =>{
if(seen.has(w))return;
seen.add(w);
try{
const isSimOn = Boolean(w.PeaCore?.simSandbox?.active || w.document?.body?.classList.contains('scada-sim-active'));
if(!isSimOn)return;
if(typeof w.toggleScadaSimMode === 'function'){
w.toggleScadaSimMode(false);
}else{
w.document?.getElementById('btnToggleScadaSimMode')?.click();
}
}catch(e){}
});
}
function closeVoiceOpenedLeftDockIfNeeded(){
stopVoiceAutoScroll();
exitVoiceActivatedSimModeIfNeeded();
restoreTab1DemoBackupIfNeeded();
if(openedLeftDockByVoice){
openedLeftDockByVoice = false;
if(typeof window.closeLeftWebBrowser === 'function'){
window.closeLeftWebBrowser();
}else{
const dock = document.getElementById('leftBrowserDock');
dock?.classList.remove('mobile-force-open','flex');
dock?.classList.add('hidden');
const retBar = document.getElementById('mobileScadaReturnBar');
retBar?.classList.remove('flex');
retBar?.classList.add('hidden');
}
}
}
const VOICE_SWITCHABLE_SCADA_TYPES = new Set(['RC','CB','VB','VS','VSC','S','DF','GEN']);
function isVoiceSwitchablePin(pin){
if(!pin?.id || !pin.scadaNode)return false;
const eqT = String(pin.scadaNode.t || '').trim().toUpperCase();
return VOICE_SWITCHABLE_SCADA_TYPES.has(eqT);
}
function isVoicePinLotoLocked(pin){
return Boolean(String(pin?.scadaNode?.loto || '').trim());
}
function isVoiceExplicitTiePin(pin){
if(!isVoiceSwitchablePin(pin))return false;
const nd = pin.scadaNode ||{};
const eqT = String(nd.t || '').trim().toUpperCase();
const hay = `${pin.name || ''} ${nd.id || ''} ${nd.fd || ''} ${nd.lk || ''}`;
return eqT === 'VSC' || /tie|สวิตช์พ่วง|จุดพ่วง/i.test(hay);
}
function isVoiceTieCandidatePin(pin){
if(!isVoiceSwitchablePin(pin))return false;
const nd = pin.scadaNode ||{};
return isVoiceExplicitTiePin(pin)|| nd.st === 'O' || nd.currentState === 'open';
}
function buildVoiceSyntheticScadaDemoPins(centerCoord,ownerGroup){
const baseLat = Number.isFinite(Number(centerCoord?.lat))?Number(centerCoord.lat):13.1361;
const baseLon = Number.isFinite(Number(centerCoord?.lon))?Number(centerCoord.lon):101.0322;
const grp = normGroup(ownerGroup)|| 'กฟส.บึง';
const stamp = new Date().toISOString();
const r6 = n => Number(Number(n).toFixed(6));
const cbF1Id = 'eqp_voicedemo_cb_f1';
const rc01Id = 'eqp_voicedemo_rc_01';
const vs02Id = 'eqp_voicedemo_vs_02';
const tr01Id = 'eqp_voicedemo_tr_01';
const tie01Id = 'eqp_voicedemo_tie_01';
const cbF2Id = 'eqp_voicedemo_cb_f2';
return[
{
id:cbF1Id,
name:'[สาธิต] สถานีไฟฟ้าหลัก CB-F1',
lat:r6(baseLat - 0.025),
lon:r6(baseLon - 0.029),
colorKey:'red',
ownerGroup:grp,
updatedAt:stamp,
scadaNode:{t:'CB',st:'C',id:'CB-F1',fd:'F1'},
scadaLines:[{to:rc01Id,fd:'F1',col:'#ef4444',sp:'SAC 185',st:'oh',w:[[r6(baseLat - 0.021),r6(baseLon - 0.028)],[r6(baseLat - 0.017),r6(baseLon - 0.021)]]}]
},
{
id:rc01Id,
name:'[สาธิต] รีคลอสเซอร์ต้นสาย RC-01',
lat:r6(baseLat - 0.013),
lon:r6(baseLon - 0.015),
colorKey:'orange',
ownerGroup:grp,
updatedAt:stamp,
scadaNode:{t:'RC',st:'C',id:'RC-01',fd:'F1'},
scadaLines:[{to:vs02Id,fd:'F1',col:'#ef4444',sp:'SAC 185',st:'oh',w:[[r6(baseLat - 0.008),r6(baseLon - 0.013)],[r6(baseLat - 0.004),r6(baseLon - 0.006)]]}]
},
{
id:vs02Id,
name:'[สาธิต] สวิตช์ตัดตอน VS-02 (กั้นโซนฟอลต์)',
lat:r6(baseLat),
lon:r6(baseLon),
colorKey:'green',
ownerGroup:grp,
updatedAt:stamp,
scadaNode:{t:'VS',st:'C',id:'VS-02',fd:'F1'},
scadaLines:[{to:tr01Id,fd:'F1',col:'#ef4444',sp:'SAC 120',st:'oh',w:[[r6(baseLat + 0.005),r6(baseLon + 0.003)],[r6(baseLat + 0.009),r6(baseLon + 0.010)]]}]
},
{
id:tr01Id,
name:'[สาธิต] หม้อแปลงจำหน่าย TR-160kVA (ปลายสาย F1)',
lat:r6(baseLat + 0.012),
lon:r6(baseLon + 0.014),
colorKey:'purple',
ownerGroup:grp,
updatedAt:stamp,
scadaNode:{t:'TR',st:'C',id:'TR-160',fd:'F1'},
scadaLines:[{to:tie01Id,fd:'F1',col:'#ef4444',sp:'SAC 120',st:'oh',w:[[r6(baseLat + 0.016),r6(baseLon + 0.016)]]}]
},
{
id:tie01Id,
name:'[สาธิต] สวิตช์พ่วง TIE-01 (ปกติปลด F1↔F2)',
lat:r6(baseLat + 0.019),
lon:r6(baseLon + 0.022),
colorKey:'yellow',
ownerGroup:grp,
updatedAt:stamp,
scadaNode:{
t:'VSC',
st:'O',
id:'TIE-01',
fd:'TIE',
lk:'จุดสับพ่วงจ่ายไฟย้อนระหว่างวงจร F1 ↔ F2 (ตรวจสอบปลด VS-02 กั้นโซนฟอลต์ก่อนสับ)'
},
scadaLines:[]
},
{
id:cbF2Id,
name:'[สาธิต] สถานีไฟฟ้าข้างเคียง CB-F2 (วงจรสำรอง)',
lat:r6(baseLat + 0.027),
lon:r6(baseLon + 0.031),
colorKey:'blue',
ownerGroup:grp,
updatedAt:stamp,
scadaNode:{t:'CB',st:'C',id:'CB-F2',fd:'F2'},
scadaLines:[{to:tie01Id,fd:'F2',col:'#0ea5e9',sp:'SAC 185',st:'oh',w:[[r6(baseLat + 0.024),r6(baseLon + 0.025)]]}]
}
];
}
async function awaitScadaIdbHydration(w){
if(w?.PeaIdbStore?.ready){
try{
await Promise.race([
w.PeaIdbStore.ready,
new Promise(r => setTimeout(r,900))
]);
}catch(e){}
}
}
async function ensureScadaMapWindowReady(){
setDockMinimized(true);
closeVoiceOpenedPmAndRadarModals();
const isMainPage = Boolean(document.getElementById('mainAppContent'));
if(!isMainPage){
window.switchTechMainTab?.('map');
for(let i = 0;i < 25;i++){
if(window.__labeledLeafletMap){
await awaitScadaIdbHydration(window);
try{window.__labeledLeafletMap.invalidateSize();}catch(e){}
return window;
}
await new Promise(r => setTimeout(r,150));
}
await awaitScadaIdbHydration(window);
return window;
}
const leftDockEl = document.getElementById('leftBrowserDock');
const iframe = document.getElementById('leftBrowserIframe');
const isAlreadyScada = leftDockEl && !leftDockEl.classList.contains('hidden')&& /page2(?:\.html)?/i.test(iframe?.getAttribute('src')|| '');
if(!isAlreadyScada){
if(!leftDockEl || leftDockEl.classList.contains('hidden')){
openedLeftDockByVoice = true;
}
window.switchTab?.('tab1');
window.openScadaDiagramWorkspace?.();
}
let switchedTabOnce = false;
for(let i = 0;i < 36;i++){
const fEl = document.getElementById('leftBrowserIframe');
try{
const cw = fEl?.contentWindow;
if(cw && cw.document?.readyState === 'complete'){
if(!switchedTabOnce && typeof cw.switchTechMainTab === 'function'){
switchedTabOnce = true;
cw.switchTechMainTab('map');
}
if(cw.__labeledLeafletMap){
await awaitScadaIdbHydration(cw);
cw.__labeledLeafletMap.invalidateSize?.();
return cw;
}
}
}catch(e){}
await new Promise(r => setTimeout(r,150));
}
const fallbackWin = document.getElementById('leftBrowserIframe')?.contentWindow || null;
await awaitScadaIdbHydration(fallbackWin);
return fallbackWin;
}
function getBranchScadaPinsFromWin(scadaWin){
const grp = getActiveVoiceGroup();
const adminAll = isAdminAllMode();
const w = scadaWin || window;
try{
const rawDel = w.PeaCore?.rawStorageGet?w.PeaCore.rawStorageGet('elec_deleted_labeled_places_map'):rawGet('elec_deleted_labeled_places_map');
const delMap = JSON.parse(rawDel || '{}');
let list =[];
if(w.PeaCore?.simSandbox?.active && w.localStorage){
list = JSON.parse(w.localStorage.getItem('elec_labeled_places_list')|| '[]');
}else{
const rawPins = w.PeaCore?.rawStorageGet?w.PeaCore.rawStorageGet('elec_labeled_places_list'):rawGet('elec_labeled_places_list');
list = JSON.parse(rawPins || '[]');
}
const allValid = list.filter(p => p?.id && !delMap[p.id]&& p.scadaNode);
if(adminAll){
const preferred = allValid.filter(p =>(normGroup(p.ownerGroup)|| 'กฟส.บึง')=== grp);
return preferred.length > 0?preferred:allValid;
}
return allValid.filter(p =>(normGroup(p.ownerGroup)|| 'กฟส.บึง')=== grp);
}catch(e){
return[];
}
}
async function ensureVoiceSimSandboxAndEquipment(scadaWin){
const checkSimActive =()=> Boolean(
scadaWin?.PeaCore?.simSandbox?.active ||
scadaWin?.document?.body?.classList.contains('scada-sim-active')
);
if(!checkSimActive()){
if(typeof scadaWin.toggleScadaSimMode === 'function'){
scadaWin.toggleScadaSimMode(true,true,true);
activatedSimByVoice = true;
}else{
const simBtn = scadaWin.document?.getElementById('btnToggleScadaSimMode');
if(simBtn){
simBtn.click();
activatedSimByVoice = true;
}
}
await new Promise(r => setTimeout(r,180));
if(!checkSimActive()&& typeof scadaWin.toggleScadaSimMode === 'function'){
scadaWin.toggleScadaSimMode(true,true,true);
activatedSimByVoice = true;
await new Promise(r => setTimeout(r,180));
}
}
const simActive = checkSimActive();
let pins = getBranchScadaPinsFromWin(scadaWin);
let seededDemo = false;
if(simActive && pins.filter(isVoiceSwitchablePin).length === 0){
const demoPins = buildVoiceSyntheticScadaDemoPins(pickRepresentativeBranchCoord(),getActiveVoiceGroup());
if(typeof scadaWin.seedScadaDemoTopologyInSim === 'function'){
seededDemo = Boolean(scadaWin.seedScadaDemoTopologyInSim(demoPins));
}else if(scadaWin.PeaCore?.simSandbox?.active && scadaWin.localStorage){
try{
const existing = JSON.parse(scadaWin.localStorage.getItem('elec_labeled_places_list')|| '[]');
const merged =[...existing,...demoPins];
const jsonStr = JSON.stringify(merged);
scadaWin.PeaCore.simSandbox.workingJson = jsonStr;
scadaWin.localStorage.setItem('elec_labeled_places_list',jsonStr);
scadaWin.renderLabeledPlacesList?.(true);
seededDemo = true;
}catch(e){}
}
if(seededDemo){
await new Promise(r => setTimeout(r,220));
try{scadaWin.fitAllLabeledPinsOnMap?.();}catch(e){}
pins = getBranchScadaPinsFromWin(scadaWin);
}
}
return{simActive,seededDemo,pins,checkSimActive};
}
function findLeafletMarkerForPin(scadaWin,map,pin){
if(!map || !pin)return null;
let exactById = null;
let nearestMarker = null;
let minDist = Infinity;
const pLat = parseFloat(pin.lat),pLon = parseFloat(pin.lon);
map.eachLayer(layer =>{
if(exactById || typeof layer?.getLatLng !== 'function' || typeof layer?.openPopup !== 'function')return;
const popHtml = String(layer.getPopup?.()?.getContent?.()|| '');
const iconHtml = String(layer.options?.icon?.options?.html || '');
if(popHtml.includes('หมุดแผนงาน PM')|| iconHtml.includes('pm-plan-pin-wrap'))return;
if(pin.id && popHtml.includes(pin.id)){
exactById = layer;
return;
}
const ll = layer.getLatLng();
if(ll && !isNaN(pLat)&& !isNaN(pLon)){
const d = Math.hypot(ll.lat - pLat,ll.lng - pLon);
if(d < minDist && d < 0.0008){
minDist = d;
nearestMarker = layer;
}
}
});
return exactById || nearestMarker;
}
function isDomElementVisibleNow(el){
if(!el || el.nodeType !== 1)return false;
const win = el.ownerDocument?.defaultView || window;
try{
if(el.style && el.style.visibility === 'hidden')return false;
const selfCs = win.getComputedStyle(el);
if(selfCs && selfCs.visibility === 'hidden')return false;
}catch(e){}
let cur = el;
while(cur && cur.nodeType === 1){
if(cur.hidden)return false;
if(cur.style && cur.style.display === 'none')return false;
try{
const cs = win.getComputedStyle(cur);
if(cs){
if(cs.display === 'none')return false;
}else if(cur.classList?.contains('hidden')){
return false;
}
}catch(e){
if(cur.classList?.contains('hidden'))return false;
}
cur = cur.parentElement;
}
return true;
}
function readCleanTextSnippet(rootDoc,selector,maxLen = 90){
if(!rootDoc)return '';
try{
const el = rootDoc.querySelector(selector);
if(!el)return '';
const raw =('value' in el && typeof el.value === 'string' && el.tagName !== 'LI')
?el.value
:(el.textContent || '');
const clean = String(raw || '').replace(/\s+/g,' ').trim();
return clean?clean.slice(0,maxLen):'';
}catch(e){
return '';
}
}
function detectCurrentVisibleScreenState(){
const acc = getVoiceAccessProfile();
const leftDockEl = document.getElementById('leftBrowserDock');
const leftIframeEl = document.getElementById('leftBrowserIframe');
const isLeftDockOpen = !acc.isTechPage && isDomElementVisibleNow(leftDockEl);
const leftDockSrc = leftIframeEl?String(leftIframeEl.getAttribute('src')|| leftIframeEl.src || ''):'';
let scadaWin = acc.isTechPage?window:null;
if(!acc.isTechPage && isLeftDockOpen && leftIframeEl){
try{
if(leftIframeEl.contentWindow && leftIframeEl.contentWindow.document){
scadaWin = leftIframeEl.contentWindow;
}
}catch(e){
scadaWin = null;
}
}
let scadaActiveTab = '';
let isScadaSimActive = false;
let isFaultLocatorOpen = false;
let isTieAdvisorOpen = false;
let isWeatherRadarOpen = false;
let scadaDoc = null;
if(scadaWin){
try{
scadaDoc = scadaWin.document;
const mapWrap = scadaDoc?.getElementById('labeledMapViewWrapper');
const jobsWrap = scadaDoc?.getElementById('jobsMainViewWrapper');
const consentWrap = scadaDoc?.getElementById('techDamageConsentViewWrapper');
if(consentWrap && isDomElementVisibleNow(consentWrap)){
scadaActiveTab = 'consent';
}else if(mapWrap && isDomElementVisibleNow(mapWrap)){
scadaActiveTab = 'map';
}else if(jobsWrap && isDomElementVisibleNow(jobsWrap)){
scadaActiveTab = 'jobs';
}
isScadaSimActive = Boolean(
scadaWin.PeaCore?.simSandbox?.active ||
scadaDoc?.body?.classList?.contains('scada-sim-active')
);
const flPanel = scadaDoc?.getElementById('scadaFaultLocatorPanel');
isFaultLocatorOpen = Boolean(flPanel && isDomElementVisibleNow(flPanel));
const tiePanel = scadaDoc?.getElementById('scadaTieAdvisorPanel');
isTieAdvisorOpen = Boolean(tiePanel && isDomElementVisibleNow(tiePanel));
const radarHud = scadaDoc?.getElementById('peaWeatherRadarHudBar');
isWeatherRadarOpen = Boolean(radarHud && isDomElementVisibleNow(radarHud));
}catch(e){}
}
const findVisibleModalDoc =(id)=>{
const mainEl = document.getElementById(id);
if(mainEl && isDomElementVisibleNow(mainEl))return document;
if(scadaDoc && scadaDoc !== document){
const subEl = scadaDoc.getElementById(id);
if(subEl && isDomElementVisibleNow(subEl))return scadaDoc;
}
return null;
};
const isPublicRadarModalOpen = Boolean(findVisibleModalDoc('peaLivePublicRadarModal'));
const subToolModalEl = document.getElementById('peaVoiceSubToolModal')|| scadaDoc?.getElementById('peaVoiceSubToolModal');
const subToolIframeEl = document.getElementById('peaVoiceSubToolIframe')|| scadaDoc?.getElementById('peaVoiceSubToolIframe');
const isVoiceSubToolModalOpen = isDomElementVisibleNow(subToolModalEl);
const voiceSubToolSrc = subToolIframeEl?String(subToolIframeEl.getAttribute('src')|| subToolIframeEl.src || ''):'';
const techTxDrawerEl = document.getElementById('techTxLoadDrawerModal')|| scadaDoc?.getElementById('techTxLoadDrawerModal');
const techTxDrawerIframeEl = document.getElementById('techTxLoadDrawerIframe')|| scadaDoc?.getElementById('techTxLoadDrawerIframe');
const isTechTxDrawerOpen = isDomElementVisibleNow(techTxDrawerEl);
const workTrackingDoc = findVisibleModalDoc('peaWorkTrackingOverlay');
const outageRadioDoc = findVisibleModalDoc('orRemoteLineSignOverlay')|| findVisibleModalDoc('peaOutageRadioOverlay');
const techInspectDoc = findVisibleModalDoc('inspectModal');
const pmLiveRadarDoc = findVisibleModalDoc('pmLiveRadarStatusModal');
const pmLineSummaryDoc = findVisibleModalDoc('pmLineSummaryModal');
const pmAnnounceDoc = findVisibleModalDoc('pmPublicAnnounceModal');
const pmPlanFormDoc = findVisibleModalDoc('pmPlanFormModal');
const pmCalendarDoc = findVisibleModalDoc('pmCalendarModal');
const switchingPlanDoc = findVisibleModalDoc('scadaSimPlanModal');
const equipPinDoc = findVisibleModalDoc('scadaNodeConfigModal')|| findVisibleModalDoc('equipPinModal');
const dutyRosterDoc = findVisibleModalDoc('peaDutyRosterModal');
const gridSafetyDoc = findVisibleModalDoc('peaGridSafetyModal')|| findVisibleModalDoc('peaCriticalImpactAlertModal');
const kytGuardDoc = findVisibleModalDoc('peaKytModal');
const linePatrolDoc = findVisibleModalDoc('peaLinePatrolModal');
const scadaEngAuditDoc = findVisibleModalDoc('peaScadaEngAuditModal');
const shiftHandoverDoc = findVisibleModalDoc('peaShiftHandoverModal');
const pinMainlineFuseDoc = findVisibleModalDoc('peaPinMainlineFuseModal');
const groupCallDoc = findVisibleModalDoc('peaGroupCallModal');
const globalOmniboxDoc = findVisibleModalDoc('peaGlobalOmniboxModal');
const gasStudioDoc = findVisibleModalDoc('peaGasStudioModal')|| findVisibleModalDoc('peaGasConfirmModal');
const enterpriseSecurityDoc = findVisibleModalDoc('peaEnterpriseSecurityModal')|| findVisibleModalDoc('peaExportPasscodeModal');
const offlineMapPreCacheDoc = findVisibleModalDoc('peaOfflineMapPreCacheModal');
const barcodeScannerDoc = findVisibleModalDoc('peaBarcodeScannerModal');
const gpsMapPickerDoc = findVisibleModalDoc('peaUniversalGpsPickerModal')|| findVisibleModalDoc('peaGpsMapPickerModal');
const techMaterialsDoc = findVisibleModalDoc('techMaterialSummaryModal')|| findVisibleModalDoc('techMaterialCatalogModal');
const monthlyResetDoc = findVisibleModalDoc('monthlyResetArchiveModal');
const userManageDoc = findVisibleModalDoc('userManageModal')|| findVisibleModalDoc('onlineUsersModal');
const backupModalDoc = findVisibleModalDoc('backupModal');
const systemManageDrawerDoc = findVisibleModalDoc('peaSystemManageDrawer');
let activeMainTabId = 'tab1';
if(!acc.isTechPage){
for(const tid of['tab1','tab2','tab3','tab4','tab5','tab6']){
const tEl = document.getElementById(tid);
if(tEl &&(tEl.classList.contains('active')|| isDomElementVisibleNow(tEl))){
activeMainTabId = tid;
break;
}
}
}
const classifyFieldOrScada =(dockedLeft)=>{
const suffix = dockedLeft?' (แผงฝั่งซ้ายศูนย์สั่งการ)':' (หน้าช่างภาคสนาม)';
if(scadaActiveTab === 'consent'){
return{
screenId:'damage_consent',
screenLabelTh:`ระบบหนังสือยินยอมชดใช้ค่าเสียหายขนาด A4 และ AI สแกนบัตรประชาชน${suffix}`,
shortBadgeTh:'📝 หนังสือยินยอมชดใช้'
};
}
if(scadaActiveTab === 'map'){
if(isTieAdvisorOpen){
return{
screenId:'scada_tie_advisor',
screenLabelTh:`ที่ปรึกษาวิเคราะห์จุดสับพ่วงจ่ายไฟสำรองอัตโนมัติ (Tie Advisor)${suffix}`,
shortBadgeTh:'🔀 แนะนำสับพ่วง Tie'
};
}
if(isScadaSimActive && isFaultLocatorOpen){
return{
screenId:'scada_fault_locator',
screenLabelTh:`ระบบวิเคราะห์ชี้เป้าพิกัดสงสัยฟอลต์บนผังสกาด้าจำลอง${suffix}`,
shortBadgeTh:'⚡ ชี้เป้าฟอลต์ SCADA'
};
}
if(isScadaSimActive){
return{
screenId:'scada_sim_sandbox',
screenLabelTh:`แผนที่ผังสายส่ง SCADA โหมดซ้อมสับ-ปลดจำลอง (Sandbox)${suffix}`,
shortBadgeTh:'🧪 ซ้อมสับ-ปลด SCADA'
};
}
if(isFaultLocatorOpen){
return{
screenId:'scada_fault_locator',
screenLabelTh:`ระบบวิเคราะห์ชี้เป้าพิกัดสงสัยฟอลต์บนผังสกาด้า${suffix}`,
shortBadgeTh:'⚡ ชี้เป้าฟอลต์ SCADA'
};
}
return{
screenId:'scada_map',
screenLabelTh:`แผนที่ผังสายส่งไฟฟ้าแรงสูง SCADA GIS${isWeatherRadarOpen?' (เปิดเรดาร์ฝนสด)':''}${suffix}`,
shortBadgeTh:isWeatherRadarOpen?'🌧️ ผัง SCADA + เรดาร์ฝน':'🗺️ ผังสายส่ง SCADA'
};
}
return{
screenId:'tech_dispatch',
screenLabelTh:dockedLeft
?'แผงติดตามกระดานใบงานช่างภาคสนามฝั่งซ้ายของศูนย์สั่งการ'
:'กระดานรายการใบงานช่างภาคสนามและการนำทาง GPS',
shortBadgeTh:'🛠️ กระดานใบงานช่าง'
};
};
let classified = null;
if(workTrackingDoc){
classified ={
screenId:'work_tracking',
screenLabelTh:'ระบบติดตามงานไฟฟ้าภายในกลุ่ม กฟส. (วัดโหลดหม้อแปลง • แก้ไฟตก • ย้ายเสา • เชื่อมสาย)',
shortBadgeTh:'⚡ ระบบติดตามงานไฟฟ้า'
};
}else if(outageRadioDoc){
const isRemoteSign = Boolean(findVisibleModalDoc('orRemoteLineSignOverlay'));
classified ={
screenId:'outage_radio',
screenLabelTh:isRemoteSign
?'หน้าลงนามอนุมัติวิทยุขอดับไฟฟ้า (จฟ.7 - ร.29) ระยะไกลผ่านลิงก์ LINE'
:'ระบบฟอร์มวิทยุขอดับไฟฟ้า (จฟ.7 - ร.29) เชื่อมแผน PM ผังสวิชชิ่งแนวนอน และส่งเซ็นอนุมัติผ่าน LINE',
shortBadgeTh:'📻 วิทยุขอดับไฟฟ้า (ร.29)'
};
}else if(barcodeScannerDoc){
classified ={
screenId:'barcode_scanner_modal',
screenLabelTh:'กล้องสแกนบาร์โค้ดและคิวอาร์โค้ดรหัสมิเตอร์หรือหม้อแปลง PEA',
shortBadgeTh:'📷 สแกนบาร์โค้ด PEA'
};
}else if(gpsMapPickerDoc){
classified ={
screenId:'gps_map_picker_modal',
screenLabelTh:'หน้าต่างปักหมุดเลือกพิกัด GPS จากแผนที่ดาวเทียมและแผนที่ถนน',
shortBadgeTh:'📍 ปักหมุดเลือกพิกัด GPS'
};
}else if(globalOmniboxDoc){
classified ={
screenId:'global_omnibox_modal',
screenLabelTh:'ช่องค้นหาครอบจักรวาลข้ามทุกหมวดงาน (ใบงาน หมุดสกาด้า แผนงาน PM และจุดเสี่ยงลาดตระเวน)',
shortBadgeTh:'🔍 ค้นหาครอบจักรวาล'
};
}else if(isPublicRadarModalOpen){
classified ={
screenId:'public_outage_radar',
screenLabelTh:'หน้าแผนที่เรดาร์ตรวจสอบพื้นที่ไฟดับสำหรับประชาชน',
shortBadgeTh:'📡 เรดาร์ไฟดับประชาชน'
};
}else if(acc.isTxLoadPage || isTechTxDrawerOpen){
classified ={
screenId:'tx_load_form',
screenLabelTh:'ระบบแบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย ผู้ช่วยน้องพีอากรอก/แก้ไขข้อมูล เพิ่มวงจร และพรีวิวใบวัดโหลด A4',
shortBadgeTh:'📊 วัดโหลดหม้อแปลง'
};
}else if(isVoiceSubToolModalOpen){
const lowerSubSrc = voiceSubToolSrc.toLowerCase();
if(lowerSubSrc.includes('tx-load-form')){
classified ={
screenId:'tx_load_form',
screenLabelTh:'หน้าต่างแบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย ผู้ช่วยน้องพีอากรอก/แก้ไขข้อมูล และสร้างแผน PM แก้โหลดเกิน',
shortBadgeTh:'📊 วัดโหลดหม้อแปลง'
};
}else{
classified ={
screenId:'meter_form',
screenLabelTh:'หน้าต่างแบบฟอร์มใบแจ้งสับเปลี่ยนมิเตอร์ชำรุด',
shortBadgeTh:'📟 ฟอร์มสับเปลี่ยนมิเตอร์'
};
}
}else if(techInspectDoc){
classified ={
screenId:'tech_inspect_modal',
screenLabelTh:'ฟอร์มบันทึกผลตรวจสอบหน้างาน เบิกพัสดุสนาม และส่งปิดงานช่างภาคสนาม',
shortBadgeTh:'✅ ฟอร์มปิดงานช่าง'
};
}else if(linePatrolDoc){
classified ={
screenId:'line_patrol_modal',
screenLabelTh:'หน้าต่างบันทึกจุดเสี่ยงลาดตระเวนสายส่ง จุดร้อน Thermo Scan และรวบสร้างแผนงาน PM อัตโนมัติ',
shortBadgeTh:'🚩 จุดเสี่ยงลาดตระเวน'
};
}else if(scadaEngAuditDoc){
classified ={
screenId:'scada_eng_audit_modal',
screenLabelTh:'หน้าต่างตรวจสอบความถูกต้องทางวิศวกรรมผังสายส่ง (ความต่อเนื่องเฟสสายไฟ และลำดับฟิวส์แม่-ลูก)',
shortBadgeTh:'🔬 ตรวจเฟส & ฟิวส์ผังสาย'
};
}else if(shiftHandoverDoc){
classified ={
screenId:'shift_handover_modal',
screenLabelTh:'หน้าต่างสรุปส่งมอบงานกะ (ใบงานค้าง สวิตช์ปลดค้าง/ป้ายล็อก LOTO และบันทึกส่งต่อเวร)',
shortBadgeTh:'🔄 ส่งมอบงานกะ'
};
}else if(pinMainlineFuseDoc){
classified ={
screenId:'pin_mainline_fuse_modal',
screenLabelTh:'เครื่องคำนวณฟิวส์เมนแรงสูง 22kV ประจำหมุดดรอปเอาต์จากหม้อแปลงปลายสายอัตโนมัติ',
shortBadgeTh:'⚡ คำนวณฟิวส์ประจำหมุด'
};
}else if(techMaterialsDoc){
classified ={
screenId:'tech_materials_modal',
screenLabelTh:'ระบบคลังพัสดุสนาม กฟภ. ชุดพัสดุสำเร็จรูป และสรุปยอดเบิกใช้พัสดุตามช่วงวันที่',
shortBadgeTh:'📦 คลังพัสดุสนาม กฟภ.'
};
}else if(groupCallDoc){
classified ={
screenId:'group_call_modal',
screenLabelTh:'ห้องโทรกลุ่มออนไลน์ประจำสาขาแบบพูดสวนกันได้สองทาง (เข้ารหัสเสียงปลอดภัย)',
shortBadgeTh:'📞 โทรกลุ่มออนไลน์'
};
}else if(pmLiveRadarDoc){
classified ={
screenId:'pm_live_radar_status',
screenLabelTh:'หน้าต่างอัปเดตสถานะหน้างานสดบนเรดาร์ประชาชน (กำลังปฏิบัติงาน / ขยายเวลา / จ่ายไฟคืนก่อนกำหนด)',
shortBadgeTh:'⚡ สถานะสดเรดาร์ PM'
};
}else if(pmLineSummaryDoc){
classified ={
screenId:'pm_line_summary',
screenLabelTh:'หน้าต่างสรุปแผนงานบำรุงรักษา PM ส่งกลุ่ม LINE พร้อมสถานะเตรียมการดับไฟและแจ้งหน้างาน',
shortBadgeTh:'💬 สรุปแผน PM ส่ง LINE'
};
}else if(pmAnnounceDoc){
classified ={
screenId:'pm_public_announce',
screenLabelTh:'หน้าต่างสร้างคำประกาศประชาสัมพันธ์แจ้งแผนดับไฟ',
shortBadgeTh:'📢 ประกาศแจ้งไฟดับ'
};
}else if(pmPlanFormDoc){
classified ={
screenId:'pm_plan_form',
screenLabelTh:'ฟอร์มสร้างและกำหนดพื้นที่แผนงานบำรุงรักษา PM',
shortBadgeTh:'📝 ฟอร์มแผนงาน PM'
};
}else if(pmCalendarDoc){
classified ={
screenId:'pm_calendar',
screenLabelTh:'ปฏิทินตารางแผนงานบำรุงรักษา PM สถานะเตรียมการดับไฟ และการแจ้งเตือนล่วงหน้า',
shortBadgeTh:'📅 ปฏิทินแผนงาน PM'
};
}else if(switchingPlanDoc){
classified ={
screenId:'switching_order_modal',
screenLabelTh:'หน้าต่างแผนลำดับการสับ-ปลดสวิตช์ (Switching Order)',
shortBadgeTh:'📋 แผนสับ-ปลดสวิตช์'
};
}else if(equipPinDoc){
classified ={
screenId:'equip_pin_modal',
screenLabelTh:'หน้าต่างตั้งค่าหมุดอุปกรณ์และสวิตช์ผังสายส่ง SCADA',
shortBadgeTh:'📍 ตั้งค่าหมุด SCADA'
};
}else if(dutyRosterDoc){
classified ={
screenId:'duty_roster_modal',
screenLabelTh:'หน้าต่างจัดการตารางเวรแก้กระแสไฟฟ้าขัดข้องและนำเข้าไฟล์ PDF / Excel ด้วย AI',
shortBadgeTh:'📃 จัดการตารางเวร'
};
}else if(gridSafetyDoc){
classified ={
screenId:'grid_safety_modal',
screenLabelTh:'หน้าต่างระบบเฝ้าระวังผู้ใช้ไฟวิกฤต (Life-Support) และจุดขนานไฟ Solar / DG Backfeed',
shortBadgeTh:'🛡️ เฝ้าระวังวิกฤต & Solar'
};
}else if(kytGuardDoc){
classified ={
screenId:'kyt_guard_modal',
screenLabelTh:'หน้าต่างระบบ KYT 30 วินาที และตรวจอุปกรณ์ความปลอดภัย PPE ด้วย AI ก่อนปฏิบัติงาน',
shortBadgeTh:'🦺 KYT & AI ตรวจ PPE'
};
}else if(gasStudioDoc){
classified ={
screenId:'apps_script_sync_modal',
screenLabelTh:'ศูนย์ตรวจสอบและซิงค์โค้ดหลังบ้านคลาวด์หลายโหนด พร้อมอัปเดตสิทธิ์ระบบอัตโนมัติ (เฉพาะผู้ดูแลระบบ)',
shortBadgeTh:'🔧 ซิงค์โหนดคลาวด์หลังบ้าน'
};
}else if(enterpriseSecurityDoc){
classified ={
screenId:'enterprise_security_modal',
screenLabelTh:'ศูนย์ความปลอดภัยระดับองค์กร ประวัติการใช้งาน Audit Trail สำรองข้อมูล Google Drive และตั้งค่า Private MQTT',
shortBadgeTh:'🔐 ความปลอดภัยองค์กร & Audit'
};
}else if(offlineMapPreCacheDoc){
classified ={
screenId:'offline_map_precache_modal',
screenLabelTh:'หน้าต่างดาวน์โหลดแผนที่ออฟไลน์ล่วงหน้าสำหรับปฏิบัติงานในพื้นที่อับสัญญาณ',
shortBadgeTh:'🗺️ โหลดแผนที่ออฟไลน์'
};
}else if(monthlyResetDoc){
classified ={
screenId:'monthly_reset_modal',
screenLabelTh:'หน้าต่างตัดยอดและส่งออกไฟล์เอ็กเซลเก็บถาวรรายเดือน',
shortBadgeTh:'🧹 ตัดยอดเก็บถาวร Excel'
};
}else if(userManageDoc){
classified ={
screenId:'user_manage_modal',
screenLabelTh:'หน้าต่างจัดการบัญชีผู้ใช้งาน สิทธิ์ 4 ระดับ และระบบจัดสมดุลโหนดคลาวด์ 40 การไฟฟ้าสาขา',
shortBadgeTh:'👥 จัดการผู้ใช้ & โหนด 40 กฟส.'
};
}else if(backupModalDoc){
classified ={
screenId:'cloud_backup_modal',
screenLabelTh:'หน้าต่างสำรองและกู้คืนข้อมูลระบบ (ไฟล์สำรองในเครื่อง สำรองอัตโนมัติ และ Google Drive)',
shortBadgeTh:'💾 สำรอง/กู้คืนข้อมูล'
};
}else if(systemManageDrawerDoc){
classified ={
screenId:'system_manage_drawer',
screenLabelTh:'ลิ้นชักจัดการตั้งค่าระบบประจำสาขาและเครื่องมือผู้ดูแล',
shortBadgeTh:'⚙️ ตั้งค่าระบบสาขา'
};
}else if(acc.isTechPage){
classified = classifyFieldOrScada(false);
}else if(isLeftDockOpen){
const lowerSrc = leftDockSrc.toLowerCase();
if(lowerSrc.includes('meter-form')){
classified ={
screenId:'meter_form',
screenLabelTh:'หน้าต่างแบบฟอร์มสับเปลี่ยนมิเตอร์ฝั่งซ้ายของศูนย์สั่งการ',
shortBadgeTh:'📟 ฟอร์มสับเปลี่ยนมิเตอร์'
};
}else if(lowerSrc.includes('tx-load-form')){
classified ={
screenId:'tx_load_form',
screenLabelTh:'หน้าต่างระบบบันทึกโหลดหม้อแปลงฝั่งซ้ายของศูนย์สั่งการ',
shortBadgeTh:'📊 วัดโหลดหม้อแปลง'
};
}else if(lowerSrc.includes('page2')|| scadaActiveTab){
classified = classifyFieldOrScada(true);
}
}
if(!classified){
if(activeMainTabId === 'tab2'){
classified ={
screenId:'outage_form',
screenLabelTh:'แท็บ 2 ฟอร์มรับแจ้งกระแสไฟฟ้าขัดข้อง ตารางเวรประจำกะ และตรวจเลข CA 12 หลัก',
shortBadgeTh:'📞 แท็บ 2 รับแจ้งไฟดับ'
};
}else if(activeMainTabId === 'tab3'){
classified ={
screenId:'fuse_calc',
screenLabelTh:'แท็บ 3 เครื่องคำนวณขนาดฟิวส์เมนแรงสูง 22kV (Type K)',
shortBadgeTh:'🧮 แท็บ 3 คำนวณฟิวส์ 22kV'
};
}else if(activeMainTabId === 'tab4'){
classified ={
screenId:'dashboard_stats',
screenLabelTh:'แท็บ 4 แดชบอร์ดสรุปสถิติและกราฟวิเคราะห์เหตุไฟฟ้าขัดข้อง',
shortBadgeTh:'📊 แท็บ 4 สถิติกราฟ'
};
}else if(activeMainTabId === 'tab5'){
classified ={
screenId:'incident_report',
screenLabelTh:'แท็บ 5 ใบรายงานเหตุการณ์แก้กระแสไฟฟ้าขัดข้อง (บันทึกข้อความราชการ A4 & ผู้ช่วยร่างข้อความราชการ)',
shortBadgeTh:'📄 แท็บ 5 ใบรายงาน A4'
};
}else if(activeMainTabId === 'tab6'){
classified ={
screenId:'damage_consent',
screenLabelTh:'แท็บ 6 หนังสือยินยอมชดใช้ค่าเสียหายขนาด A4 พร้อม AI สแกนบัตรประชาชนและชุดพัสดุค่าเสียหายมาตรฐาน',
shortBadgeTh:'📝 แท็บ 6 หนังสือยินยอมชดใช้'
};
}else{
classified ={
screenId:'fault_form',
screenLabelTh:'แท็บ 1 ฟอร์มรายงานเหตุกระแสไฟฟ้าขัดข้องสายส่ง/หม้อแปลง (TR / TL)',
shortBadgeTh:'🚨 แท็บ 1 รายงาน TR/TL'
};
}
}
const highlights =[];
try{
if(classified.screenId === 'fault_form'){
const ckt = readCleanTextSnippet(document,'#circuitSelect',40);
const dist = readCleanTextSnippet(document,'#distanceInput',20);
const wth = readCleanTextSnippet(document,'#weatherSelect',40);
if(ckt)highlights.push(`วงจรที่เลือก: ${ckt}`);
if(dist)highlights.push(`ระยะทางฟอลต์: ${dist} กม.`);
if(wth)highlights.push(`สภาพอากาศ: ${wth}`);
}else if(classified.screenId === 'outage_form'){
const jNo = readCleanTextSnippet(document,'#jobNo',20);
const shVal = readCleanTextSnippet(document,'#shift',10);
const issTxt = readCleanTextSnippet(document,'#issueType',50);
const locTxt = readCleanTextSnippet(document,'#area, #address',60);
const dutyShiftHdr = readCleanTextSnippet(document,'#peaDutyRosterShiftBadge, #peaDutyRosterCard .pea-duty-shift-pill.is-active',55);
const dutyNames = Array.from(document.querySelectorAll('#peaDutyRosterCard [data-duty-fill-name]'))
.map(el => String(el.getAttribute('data-duty-fill-name')|| '').trim())
.filter(Boolean)
.slice(0,5);
const caWarnEl = document.getElementById('caOverdueBanner');
if(jNo)highlights.push(`งานที่: ${jNo}`);
if(shVal)highlights.push(`กะปฏิบัติงาน: กะ ${shVal}`);
if(dutyNames.length > 0){
highlights.push(`รายชื่อเวรประจำกะบนการ์ด${dutyShiftHdr?` (${dutyShiftHdr})`:''}: ${dutyNames.join(', ')}`);
}
if(issTxt)highlights.push(`อาการ: ${issTxt}`);
if(locTxt)highlights.push(`สถานที่แจ้งเหตุ: ${locTxt}`);
if(caWarnEl && isDomElementVisibleNow(caWarnEl)){
const warnTxt = readCleanTextSnippet(document,'#caOverdueText',90);
if(warnTxt)highlights.push(`แจ้งเตือน CA ค้างชำระ: ${warnTxt}`);
}
}else if(classified.screenId === 'incident_report'){
const irDate = readCleanTextSnippet(document,'#peaIrWorkDateInput',35);
const irTime = readCleanTextSnippet(document,'#peaIrWorkTimeInput',35);
const irPrompt = readCleanTextSnippet(document,'#peaIrNongPrPromptInput',75);
const irCause = readCleanTextSnippet(document,'#peaIrCauseInput',80);
const irLoc = readCleanTextSnippet(document,'#peaIrLocationInput',70);
const irAct = readCleanTextSnippet(document,'#peaIrActionInput',80);
const irRep = readCleanTextSnippet(document,'#peaIrReporterNameInput',45);
const irResBox = readCleanTextSnippet(document,'#peaIrNongPrResultBox',90);
const srcCount = window.PeaIncidentReport?.listBranchSourceJobs?.({limit:30})?.length || 0;
if(irDate)highlights.push(`วันปฏิบัติงาน: ${irDate}${irTime?` (${irTime})`:''}`);
if(irPrompt)highlights.push(`คำบอกที่พิมพ์ไว้: ${irPrompt}`);
if(irCause)highlights.push(`ช่องสาเหตุ: ${irCause}`);
if(irLoc)highlights.push(`ช่องสถานที่: ${irLoc}`);
if(irAct)highlights.push(`ช่องการแก้ไข: ${irAct}`);
if(irRep)highlights.push(`ผู้รายงาน: ${irRep}`);
if(irResBox)highlights.push(`สถานะตรวจทานน้องพีอา: ${irResBox}`);
highlights.push(`รายการใบงาน รับแจ้ง / TR/TL ที่พร้อมดึงลงตาราง: ${srcCount} รายการ`);
}else if(classified.screenId === 'damage_consent'){
const dcDoc =(scadaActiveTab === 'consent' && scadaDoc)?scadaDoc:document;
const dcName = readCleanTextSnippet(dcDoc,'[data-dc-field="fullName"]',55);
const dcPlate = readCleanTextSnippet(dcDoc,'[data-dc-field="vehiclePlate"]',35);
const dcLoc = readCleanTextSnippet(dcDoc,'[data-dc-field="incidentLocation"]',70);
const dcAmt = readCleanTextSnippet(dcDoc,'[data-dc-field="compensationAmount"]',35);
const dcHistCnt = readCleanTextSnippet(dcDoc,'[data-dc-role="history-count"]',40);
if(dcName)highlights.push(`ชื่อผู้ชดใช้/คู่กรณี: ${dcName}`);
if(dcPlate)highlights.push(`ทะเบียนรถ: ${dcPlate}`);
if(dcLoc)highlights.push(`สถานที่เกิดเหตุ: ${dcLoc}`);
if(dcAmt)highlights.push(`ยอดค่าเสียหายประเมิน: ${dcAmt} บาท`);
if(dcHistCnt)highlights.push(`ทะเบียนประวัติหนังสือยินยอม: ${dcHistCnt}`);
}else if(classified.screenId === 'work_tracking'){
const wtDoc = workTrackingDoc || document;
const wtBranch = readCleanTextSnippet(wtDoc,'#peaWtBranchLockBadge',45);
const wtActiveCnt = readCleanTextSnippet(wtDoc,'#peaWtActiveBadgeCount',25);
const wtType = readCleanTextSnippet(wtDoc,'#peaWtCreateType',45);
const wtLoc = readCleanTextSnippet(wtDoc,'#peaWtCreateLocation',65);
if(wtBranch)highlights.push(`สาขาที่แสดง: ${wtBranch}`);
if(wtActiveCnt)highlights.push(`งานกำลังดำเนินการ: ${wtActiveCnt} งาน`);
if(wtType)highlights.push(`ประเภทงานในฟอร์ม: ${wtType}`);
if(wtLoc)highlights.push(`สถานที่ในฟอร์ม: ${wtLoc}`);
}else if(classified.screenId === 'outage_radio'){
const orDoc = outageRadioDoc || document;
const orBranch = readCleanTextSnippet(orDoc,'#orActiveBranchText',45);
const orSaved = readCleanTextSnippet(orDoc,'#orSavedCountText',30);
const orDocNo = readCleanTextSnippet(orDoc,'#orInpDocNumber',45);
const orSub = readCleanTextSnippet(orDoc,'#orInpSubstation',45);
const orDate = readCleanTextSnippet(orDoc,'#orInpOutageDateText',40);
const orStart = readCleanTextSnippet(orDoc,'#orInpTimeStart',20);
const orEnd = readCleanTextSnippet(orDoc,'#orInpTimeEnd',20);
if(orBranch)highlights.push(`สาขาวิทยุขอดับไฟ: ${orBranch}`);
if(orDocNo)highlights.push(`เลขที่หนังสือ: ${orDocNo}`);
if(orSub)highlights.push(`สถานีไฟฟ้า/วงจร: ${orSub}`);
if(orDate)highlights.push(`วันที่ขอดับไฟ: ${orDate}${(orStart || orEnd)?` (${orStart || '-'} - ${orEnd || '-'})`:''}`);
if(orSaved)highlights.push(`ทะเบียนที่บันทึกไว้: ${orSaved}`);
}else if(classified.screenId === 'duty_roster_modal'){
const mDoc = dutyRosterDoc || document;
const hdrTxt = readCleanTextSnippet(mDoc,'#peaDutyRosterModalTitle',90);
if(hdrTxt)highlights.push(`หัวข้อตารางเวร: ${hdrTxt}`);
}else if(classified.screenId === 'tech_inspect_modal'){
const mDoc = techInspectDoc || document;
const sumTxt = readCleanTextSnippet(mDoc,'#modalJobSummary',90);
const stTxt = readCleanTextSnippet(mDoc,'#techStatusInput',45);
const causeTxt = readCleanTextSnippet(mDoc,'#techCauseInput',55);
if(sumTxt)highlights.push(`ใบงานที่เปิด: ${sumTxt}`);
if(stTxt)highlights.push(`สถานะปิดงาน: ${stTxt}`);
if(causeTxt)highlights.push(`สาเหตุหน้างาน: ${causeTxt}`);
}else if(classified.screenId === 'meter_form' || classified.screenId === 'tx_load_form'){
const subWin = acc.isTxLoadPage
?window
:(isTechTxDrawerOpen
?techTxDrawerIframeEl?.contentWindow
:(isVoiceSubToolModalOpen?subToolIframeEl?.contentWindow:leftIframeEl?.contentWindow));
const subDoc = subWin?.document;
if(subDoc){
if(classified.screenId === 'meter_form'){
const oldPea = readCleanTextSnippet(subDoc,'#oldPeaInput',30);
const newPea = readCleanTextSnippet(subDoc,'#newPeaInput',30);
if(oldPea)highlights.push(`PEA มิเตอร์ชำรุด: ${oldPea}`);
if(newPea)highlights.push(`PEA มิเตอร์สับเปลี่ยน: ${newPea}`);
}else{
const snap = subWin?.PeaTxLoadFormApi?.getSnapshot?.();
if(snap){
highlights.push(`จำนวนวงจรที่เปิดอยู่: ${snap.activeCircuitCount} วงจร (ขยายได้สูงสุด 8 วงจร)`);
if(snap.peaNo)highlights.push(`PEA หม้อแปลง: ${snap.peaNo}`);
if(snap.kva)highlights.push(`พิกัดหม้อแปลง: ${snap.kva} kVA (${snap.sysType || '3P'}, F/L ${snap.flAmp || '-'} A)`);
if(snap.reqNo)highlights.push(`เลขที่คำร้อง: ${snap.reqNo}`);
if(Array.isArray(snap.circuits)){
const filledCkts = snap.circuits
.filter(c =>[c.iA,c.iB,c.iC,c.vA,c.vB,c.vC].some(v => String(v || '').trim()!== ''))
.map(c =>{
const curPart =[c.iA,c.iB,c.iC].some(v => String(v || '').trim()!== '')?`กระแส A=${c.iA || '-'},B=${c.iB || '-'},C=${c.iC || '-'}A`:'';
const voltPart =[c.vA,c.vB,c.vC].some(v => String(v || '').trim()!== '')?`แรงดันต้นทาง ${c.vA || '-'}/${c.vB || '-'}/${c.vC || '-'}V`:'';
return `วงจร#${c.idx}(${[curPart,voltPart].filter(Boolean).join(' ')})`;
});
if(filledCkts.length > 0)highlights.push(`ค่าที่กรอกในใบวัดโหลด: ${filledCkts.join(' ; ')}`);
}
if(snap.vEnd &&[snap.vEnd.A,snap.vEnd.B,snap.vEnd.C].some(v => String(v || '').trim()!== '')){
highlights.push(`แรงดันปลายสาย: A=${snap.vEnd.A || '-'}, B=${snap.vEnd.B || '-'}, C=${snap.vEnd.C || '-'} V`);
}
if(snap.streetPhase){
highlights.push(`ไฟทางพ่วงเฟส ${snap.streetPhase}: ${snap.streetAmp || '0'} A`);
}
if(snap.totals){
highlights.push(`โหลดรวม: เฟสA=${snap.totals.sumA}A(${snap.totals.pctA}%/${snap.totals.resA}), เฟสB=${snap.totals.sumB}A(${snap.totals.pctB}%/${snap.totals.resB}), เฟสC=${snap.totals.sumC}A(${snap.totals.pctC}%/${snap.totals.resC})`);
}
if(snap.remark)highlights.push(`หมายเหตุ: ${snap.remark}`);
if(snap.inspector)highlights.push(`ผู้ตรวจสอบ: ${snap.inspector}`);
}else{
const peaNo = readCleanTextSnippet(subDoc,'#peaNoInput',30);
const badge80 = readCleanTextSnippet(subDoc,'#limit80Badge',60);
if(peaNo)highlights.push(`PEA หม้อแปลง: ${peaNo}`);
if(badge80)highlights.push(`เกณฑ์โหลด 80%: ${badge80}`);
}
}
}
}else if(classified.screenId === 'fuse_calc'){
const txSelects = Array.from(document.querySelectorAll('#transformer-list select.tx-input'));
const kvaList = txSelects.map(sel => String(sel?.value || '').trim()).filter(Boolean);
const kva = kvaList.length > 0?kvaList.join(' + '):readCleanTextSnippet(document,'#fuseTxKvaSelect, #txKvaSelect',25);
const resBoxEl = document.getElementById('result-box-fuse')|| document.getElementById('fuseResultBox');
const resVisible = Boolean(resBoxEl && isDomElementVisibleNow(resBoxEl));
const resTxt = resVisible?readCleanTextSnippet(document,'#result-box-fuse, #fuseResultBox',120):'';
if(kva)highlights.push(`พิกัดหม้อแปลง: ${kva} kVA`);
if(resTxt)highlights.push(`ผลลัพธ์บนหน้าจอ: ${resTxt}`);
}else if(classified.screenId === 'pm_live_radar_status'){
const mDoc = pmLiveRadarDoc || document;
const planTitleTxt = readCleanTextSnippet(mDoc,'#pmQuickLivePlanTitle',75);
const planSubTxt = readCleanTextSnippet(mDoc,'#pmQuickLivePlanSub',55);
const etaTxt = readCleanTextSnippet(mDoc,'#pmQuickLiveEtaInput',35);
const noteTxt = readCleanTextSnippet(mDoc,'#pmQuickLiveNoteInput',85);
if(planTitleTxt)highlights.push(`แผนงานที่กำลังอัปเดตสด: ${planTitleTxt}${planSubTxt?` (${planSubTxt})`:''}`);
if(etaTxt)highlights.push(`เวลาจ่ายไฟใหม่/ขยายเวลา: ${etaTxt}`);
if(noteTxt)highlights.push(`ข้อความแจ้งประชาชนสด: ${noteTxt}`);
}else if(classified.screenId === 'pm_plan_form'){
const mDoc = pmPlanFormDoc || document;
const formHdr = readCleanTextSnippet(mDoc,'#pmPlanFormTitle',50);
const titleVal = readCleanTextSnippet(mDoc,'#pmTitleInput',75);
const dateVal = readCleanTextSnippet(mDoc,'#pmDateInput',25);
const slotVal = readCleanTextSnippet(mDoc,'#pmTimeSlotInput',30);
const catEl = mDoc.getElementById('pmCategorySelect');
const catTxt = catEl && catEl.selectedOptions?.[0]?String(catEl.selectedOptions[0].textContent || '').trim():'';
const pubChk = Boolean(mDoc.getElementById('pmPubOutageEnableChk')?.checked);
if(formHdr)highlights.push(`โหมดฟอร์ม: ${formHdr}`);
if(titleVal)highlights.push(`หัวข้อแผน PM: ${titleVal}`);
if(dateVal)highlights.push(`วันที่กำหนด: ${dateVal}${slotVal?` (${slotVal})`:''}`);
if(catTxt)highlights.push(`หมวดงาน: ${catTxt}`);
highlights.push(`เรดาร์แจ้งไฟดับประชาชน: ${pubChk?'เปิดใช้งาน':'ปิดอยู่'}`);
}else if(classified.screenId === 'pm_line_summary'){
const mDoc = pmLineSummaryDoc || document;
const cntTxt = readCleanTextSnippet(mDoc,'#pmLineSumCountBadge',45);
const scopeTxt = readCleanTextSnippet(mDoc,'#pmLineSumScopeBadge',45);
const prevTxt = readCleanTextSnippet(mDoc,'#pmLineSummaryTextarea',105);
if(cntTxt || scopeTxt)highlights.push(`สรุปแผน: ${[scopeTxt,cntTxt].filter(Boolean).join(' • ')}`);
if(prevTxt)highlights.push(`ตัวอย่างข้อความสรุป: ${prevTxt}`);
}else if(classified.screenId === 'pm_calendar'){
const mDoc = pmCalendarDoc || document;
const monthTxt = readCleanTextSnippet(mDoc,'#pmCalendarMonthTitle',50);
const selDayHdr = readCleanTextSnippet(mDoc,'#pmSelectedListHeader',75);
const monthSum = readCleanTextSnippet(mDoc,'#pmMonthSummaryBar',85);
const demoCard = readCleanTextSnippet(mDoc,'#peaVoiceDemoPmPreviewCard',95);
if(monthTxt)highlights.push(`เดือนที่แสดง: ${monthTxt}`);
if(selDayHdr)highlights.push(`วันที่เลือกดู: ${selDayHdr}`);
if(monthSum)highlights.push(`สรุปภาพรวมเดือน: ${monthSum}`);
if(demoCard)highlights.push(`รายการแผนบนปฏิทิน: ${demoCard}`);
}else if(classified.screenId === 'equip_pin_modal' && equipPinDoc){
const scadaTitle = readCleanTextSnippet(equipPinDoc,'#scadaModalPinTitle, #equipPinNameInput',65);
const fdVal = readCleanTextSnippet(equipPinDoc,'#scadaModalFeederInput',25);
const lotoVal = readCleanTextSnippet(equipPinDoc,'#scadaModalLotoInput',60);
if(scadaTitle)highlights.push(`อุปกรณ์ที่กำลังตั้งค่า: ${scadaTitle}`);
if(fdVal)highlights.push(`รหัสวงจร: ${fdVal}`);
if(lotoVal)highlights.push(`ป้ายล็อก LOTO: ${lotoVal}`);
}else if(classified.screenId === 'switching_order_modal' && switchingPlanDoc){
const swTitle = readCleanTextSnippet(switchingPlanDoc,'#scadaSimPlanTitleInput',70);
if(swTitle)highlights.push(`หัวข้อแผนสับ-ปลด: ${swTitle}`);
}else if(classified.screenId === 'line_patrol_modal'){
const mDoc = linePatrolDoc || document;
const cntTxt = readCleanTextSnippet(mDoc,'#peaPatrolSummaryStats, #peaPatrolCountBadge',95);
const fdVal = readCleanTextSnippet(mDoc,'#peaPatrolFeederInput',35);
const coordVal = readCleanTextSnippet(mDoc,'#peaPatrolCoordInput',45);
if(cntTxt)highlights.push(`สรุปจุดเสี่ยงลาดตระเวน: ${cntTxt}`);
if(fdVal)highlights.push(`วงจรที่ระบุ: ${fdVal}`);
if(coordVal)highlights.push(`พิกัดที่กรอก: ${coordVal}`);
}else if(classified.screenId === 'scada_eng_audit_modal'){
const mDoc = scadaEngAuditDoc || document;
const sumTxt = readCleanTextSnippet(mDoc,'#peaEngAuditSummaryBar, #peaScadaEngAuditBody',130);
if(sumTxt)highlights.push(`ผลการตรวจสอบวิศวกรรมผังสายส่ง: ${sumTxt}`);
}else if(classified.screenId === 'shift_handover_modal'){
const mDoc = shiftHandoverDoc || document;
const sumTxt = readCleanTextSnippet(mDoc,'#peaShiftHandoverPreview, #peaShiftHandoverSummary',130);
if(sumTxt)highlights.push(`ข้อมูลสรุปส่งมอบงานกะ: ${sumTxt}`);
}else if(classified.screenId === 'tech_materials_modal'){
const mDoc = techMaterialsDoc || document;
const sumTxt = readCleanTextSnippet(mDoc,'#techMaterialSummaryHeader, #techMaterialTotalBadge',110);
if(sumTxt)highlights.push(`สรุปคลังพัสดุสนาม: ${sumTxt}`);
}else if(classified.screenId === 'group_call_modal'){
const mDoc = groupCallDoc || document;
const roomTxt = readCleanTextSnippet(mDoc,'#peaGcRoomStatusBadge, #peaGroupCallModal',110);
if(roomTxt)highlights.push(`สถานะห้องโทรกลุ่มออนไลน์: ${roomTxt}`);
}else if(classified.screenId === 'apps_script_sync_modal'){
const mDoc = gasStudioDoc || document;
const stTxt = readCleanTextSnippet(mDoc,'#peaGasAuditBadge, #peaGasNodeRoleSelect',110);
if(stTxt)highlights.push(`สถานะศูนย์ซิงค์โค้ดหลังบ้าน: ${stTxt}`);
}else if(classified.screenId === 'enterprise_security_modal'){
const mDoc = enterpriseSecurityDoc || document;
const secTxt = readCleanTextSnippet(mDoc,'#peaEnterpriseSecurityModal h3, #peaAuditCountBadge',110);
if(secTxt)highlights.push(`ศูนย์ความปลอดภัยองค์กร: ${secTxt}`);
}else if(classified.screenId === 'offline_map_precache_modal'){
const mDoc = offlineMapPreCacheDoc || document;
const cacheTxt = readCleanTextSnippet(mDoc,'#peaOfflineMapEstimateText, #peaOfflineMapProgressText',110);
if(cacheTxt)highlights.push(`สถานะแผนที่ออฟไลน์: ${cacheTxt}`);
}else if(classified.screenId === 'public_outage_radar'){
highlights.push('เปิดแผนที่เรดาร์ตรวจสอบพื้นที่ไฟดับสำหรับประชาชน ให้ผู้ใช้ไฟเช็กพิกัด GPS บ้านตนเองได้ทันที');
}else if(classified.screenId.startsWith('scada_')&& scadaDoc){
const simSteps = Array.isArray(scadaWin?.PeaCore?.simSandbox?.steps)
?scadaWin.PeaCore.simSandbox.steps.length
:0;
const flKm = readCleanTextSnippet(scadaDoc,'#scadaFaultKmInput, #scadaFaultDistanceKm',20);
const flAmp = readCleanTextSnippet(scadaDoc,'#scadaFaultAmpInput, #scadaFaultCurrentAmp',20);
const flResEl = scadaDoc.querySelector('#scadaFaultResultBox, #scadaFaultSuspectsList');
const suspectTxt =(flResEl && isDomElementVisibleNow(flResEl))
?readCleanTextSnippet(scadaDoc,'#scadaFaultResultBox, #scadaFaultSuspectsList',110)
:'';
const tieResEl = scadaDoc.querySelector('#scadaTieAdvisorResultBox, #scadaTieAdvisorPanel');
const tieTxt =(isTieAdvisorOpen && tieResEl)
?readCleanTextSnippet(scadaDoc,'#scadaTieAdvisorResultBox, #scadaTieAdvisorPanel',120)
:'';
if(isScadaSimActive)highlights.push(`โหมดซ้อมจำลองทำงานอยู่ (บันทึกซ้อม ${simSteps} ขั้นตอน)`);
if(isWeatherRadarOpen)highlights.push('เปิดชั้นข้อมูลเรดาร์ฝนและพายุสดซ้อนทับผังสายส่ง SCADA อยู่');
if(tieTxt)highlights.push(`ผลวิเคราะห์สับพ่วง Tie: ${tieTxt}`);
if(flKm || flAmp)highlights.push(`พารามิเตอร์หาฟอลต์: ${flKm || '-'} กม. / ${flAmp || '-'} A`);
if(suspectTxt)highlights.push(`จุดสงสัยบนจอ: ${suspectTxt}`);
const mapSnapLite = collectVisibleScadaMapViewportSnapshot(scadaWin,{maxPins:4,skipWires:true});
if(mapSnapLite && mapSnapLite.mapVisible){
if(mapSnapLite.breakerStatsText){
highlights.push(`สถานะผังสด: ${mapSnapLite.breakerStatsText}`);
}
if(mapSnapLite.openedPopupText){
highlights.push(`ป๊อปอัปหมุดที่เปิดอยู่: ${mapSnapLite.openedPopupText.slice(0,130)}`);
}
if(Array.isArray(mapSnapLite.visiblePins)&& mapSnapLite.visiblePins.length > 0){
const topLabels = mapSnapLite.visiblePins.slice(0,3).map(p => p.labelText).join(' | ');
highlights.push(`หมุดอุปกรณ์กลางจอ (${mapSnapLite.totalPinsInViewport} จุดในกรอบแผนที่): ${topLabels}`);
}
}
}
}catch(e){}
return{
screenId:classified.screenId,
screenLabelTh:classified.screenLabelTh,
shortBadgeTh:classified.shortBadgeTh,
pageKind:acc.isTechPage?'หน้าปฏิบัติงานช่างภาคสนาม':'หน้าศูนย์สั่งการหลัก',
activeMainTabId:acc.isTechPage?null:activeMainTabId,
isLeftDockOpen,
isScadaSimActive,
isScreenShareActive,
screenShareMode,
visibleHighlights:highlights
};
}
function doesVoiceScreenMatchToolTarget(detectedScreenId,toolName,toolArgs){
const det = String(detectedScreenId || '').trim();
const name = String(toolName || '').trim();
const args = toolArgs ||{};
if(name === 'demoCalculate22kVFuse')return det === 'fuse_calc';
if(name === 'commandFillFaultReportTab1')return det === 'fault_form';
if(name === 'commandFillOutageReportTab2'){
const commit = String(args.commitAction || 'fill_only').toLowerCase();
if(commit === 'open_meter_form')return det === 'meter_form' || det === 'outage_form';
return det === 'outage_form';
}
if(name === 'commandManageCenterJobs'){
const jt = String(args.jobType || 'outage').toLowerCase();
return jt === 'fault'?det === 'fault_form':(det === 'outage_form' || det === 'fault_form');
}
if(name === 'commandManageIncidentReportTab5')return det === 'incident_report';
if(name === 'queryPmCalendarPlans'){
return args.openCalendar?(det === 'pm_calendar' || det === 'pm_plan_form'):true;
}
if(name === 'commandManagePmPlan'){
const act = String(args.action || 'open_and_fill').toLowerCase();
if(act === 'open_announce')return det === 'pm_public_announce' || det === 'pm_calendar';
if(act === 'open_line_summary')return det === 'pm_line_summary' || det === 'pm_calendar';
if(act === 'update_live_status')return det === 'pm_live_radar_status' || det === 'pm_calendar' || det === 'pm_plan_form';
if(act === 'save_plan' || act === 'toggle_complete' || act === 'delete_plan')return det === 'pm_calendar' || det === 'pm_plan_form';
return det === 'pm_plan_form' || det === 'pm_calendar';
}
if(name === 'techFilterAndListJobs')return det === 'tech_dispatch';
if(name === 'techAcceptOrNavigateJob'){
const act = String(args.action || 'start_travel').toLowerCase();
if(act === 'focus_map')return det === 'tech_dispatch' || det === 'scada_map';
return det === 'tech_dispatch';
}
if(name === 'techFillAndCloseFieldJob'){
const commit = String(args.commitAction || 'fill_only').toLowerCase();
if(commit === 'submit_close' || commit === 'submit_line')return det === 'tech_dispatch';
return det === 'tech_inspect_modal' || det === 'tech_dispatch';
}
if(name === 'fillSubWindowForm'){
const commit = String(args.commitAction || 'fill_only').toLowerCase();
if(commit === 'close_window'){
if(getVoiceAccessProfile().isTxLoadPage)return true;
return det !== 'meter_form' && det !== 'tx_load_form';
}
const resolvedType = resolveSubWindowTargetType(args,det);
return resolvedType === 'tx_load_form'?det === 'tx_load_form':det === 'meter_form';
}
if(name === 'demoScadaFaultSearch'){
return det === 'scada_fault_locator' || det === 'scada_sim_sandbox' || det === 'scada_map';
}
if(name === 'demoScadaSwitchSimulation'){
const act = String(args.action || 'open_switch').toLowerCase();
if(act === 'exit_sim')return det === 'scada_map' || det === 'fault_form';
return det === 'scada_sim_sandbox' || det === 'scada_fault_locator';
}
if(name === 'demoPmOutageRadarStep'){
const step = String(args.step || 'open_calendar').toLowerCase();
if(step === 'open_calendar')return det === 'pm_calendar';
if(step === 'open_plan_form_preview')return det === 'pm_plan_form';
if(step === 'preview_public_announce')return det === 'pm_public_announce' || det === 'pm_calendar';
if(step === 'open_public_radar')return det === 'public_outage_radar';
return true;
}
if(name === 'navigateAppScreen'){
const target = String(args.screen || args.target || '').toLowerCase();
if(target === 'history_logs')return det === 'fault_form';
if(target === 'executive_infographic')return det === 'dashboard_stats';
if(target === 'scada_map' || target === 'weather_radar'){
return det === 'scada_map' || det === 'scada_sim_sandbox' || det === 'scada_fault_locator' || det === 'scada_tie_advisor';
}
if(target === 'scada_tie_advisor'){
return det === 'scada_tie_advisor' || det === 'scada_map';
}
const modalTargetMap ={
line_patrol:'line_patrol_modal',
scada_eng_audit:'scada_eng_audit_modal',
shift_handover:'shift_handover_modal',
duty_roster:'duty_roster_modal',
grid_safety:'grid_safety_modal',
kyt_guard:'kyt_guard_modal',
group_call:'group_call_modal',
tech_materials:'tech_materials_modal',
offline_map_precache:'offline_map_precache_modal',
global_omnibox:'global_omnibox_modal',
monthly_reset:'monthly_reset_modal',
enterprise_security:'enterprise_security_modal',
apps_script_sync:'apps_script_sync_modal',
user_manage:'user_manage_modal',
node_manager:'user_manage_modal',
cloud_backup:'cloud_backup_modal',
work_tracking:'work_tracking',
outage_radio:'outage_radio',
damage_consent:'damage_consent'
};
if(modalTargetMap[target])return det === modalTargetMap[target];
return det === target;
}
return true;
}
function dismissMobileCoveringLeftDockForMainTab(){
try{
const dock = document.getElementById('leftBrowserDock');
const retBar = document.getElementById('mobileScadaReturnBar');
if(dock && dock.classList.contains('mobile-force-open')){
dock.classList.remove('mobile-force-open');
retBar?.classList.add('hidden');
retBar?.classList.remove('flex');
}else if(window.innerWidth < 1024 && retBar && !retBar.classList.contains('hidden')){
retBar.classList.add('hidden');
retBar.classList.remove('flex');
}
}catch(e){}
}
async function ensureTargetScreenVisibleAfterTool(toolName,toolArgs){
try{
const name = String(toolName || '').trim();
const args = toolArgs ||{};
if(name === 'demoCalculate22kVFuse'){
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
window.switchTab?.('tab3');
}else if(name === 'commandFillFaultReportTab1'){
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
window.switchTab?.('tab1');
}else if(name === 'commandFillOutageReportTab2'){
const commit = String(args.commitAction || 'fill_only').toLowerCase();
if(commit !== 'open_meter_form'){
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
window.switchTab?.('tab2');
}
}else if(name === 'commandManageCenterJobs'){
const jt = String(args.jobType || 'outage').toLowerCase();
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
window.switchTab?.(jt === 'fault'?'tab1':'tab2');
}else if(name === 'commandManageIncidentReportTab5'){
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
window.switchTab?.('tab5');
await window.ensureIncidentReportLoaded?.(false);
}else if(name === 'navigateAppScreen'){
const target = String(args.screen || args.target || '').toLowerCase();
const accNow = getVoiceAccessProfile();
const tabMap ={fault_form:'tab1',history_logs:'tab1',outage_form:'tab2',fuse_calc:'tab3',dashboard_stats:'tab4',executive_infographic:'tab4',incident_report:'tab5',damage_consent:'tab6'};
if(target === 'damage_consent' && accNow.isTechPage){
window.switchTechMainTab?.('consent');
await window.ensureDamageConsentLoaded?.(true);
}else if(tabMap[target]){
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
window.switchTab?.(tabMap[target]);
if(tabMap[target]=== 'tab5'){
await window.ensureIncidentReportLoaded?.(false);
}else if(tabMap[target]=== 'tab6'){
await window.ensureDamageConsentLoaded?.(true);
}
}else if(target === 'work_tracking'){
await window.openWorkTrackingWorkspace?.();
}else if(target === 'outage_radio' && !accNow.isTechPage){
await window.openOutageRadioWorkspace?.();
}else if(target === 'pm_calendar'){
closePeaLivePublicRadarPreview();
window.openPmCalendarModal?.();
}else if(target === 'pm_line_summary'){
closePeaLivePublicRadarPreview();
window.openPmLineSummaryModal?.();
}
}else if(name === 'demoPmOutageRadarStep'){
const step = String(args.step || 'open_calendar').toLowerCase();
if(step === 'open_calendar'){
closePeaLivePublicRadarPreview();
window.openPmCalendarModal?.();
const calModal = document.getElementById('pmCalendarModal');
if(calModal)calModal.classList.remove('hidden');
}
}else if(name === 'queryPmCalendarPlans' && args.openCalendar){
closePeaLivePublicRadarPreview();
window.openPmCalendarModal?.();
const calModal = document.getElementById('pmCalendarModal');
if(calModal)calModal.classList.remove('hidden');
}
await new Promise(r => setTimeout(r,90));
}catch(e){}
}
async function waitForAudioPlaybackDrainBeforeVisualSwitch(myEpoch,callInterruptSnapshot,fcId){
if(!outputAudioCtx || outputAudioCtx.state !== 'running')return;
const startWaitMs = Date.now();
const MAX_DRAIN_WAIT_MS = 18000;
const LEAD_MARGIN_SEC = 0.18;
while(Date.now()- startWaitMs < MAX_DRAIN_WAIT_MS){
if(myEpoch !== sessionEpoch || !isUserSessionActive)return;
if(fcId && cancelledToolCallIds.has(String(fcId)))return;
if(callInterruptSnapshot !== turnInterruptionSeq &&
(Date.now()- lastUserSpeechAtMs < POST_TURN_BARGE_WINDOW_MS ||
Date.now()- lastClientPromptInterruptAtMs < POST_TURN_BARGE_WINDOW_MS ||
pendingTopicCueAfterConnect)){
return;
}
if(!outputAudioCtx || outputAudioCtx.state !== 'running')return;
const remainSec = nextPlayTimeSec - outputAudioCtx.currentTime - LEAD_MARGIN_SEC;
if(remainSec <= 0)return;
await new Promise(r => setTimeout(r,Math.min(95,Math.max(35,Math.round(remainSec * 450)))));
}
}
function isLegacy20LiveModel(modelName){
return /gemini-2\.0-/i.test(String(modelName || ''));
}
function isExtendedThinkingLiveModel(modelName){
return /extended-thinking/i.test(String(modelName || ''));
}
function classifyWsServerErrorReason(reasonStr){
const r = String(reasonStr || '');
return{
isInvalidKey:/API_KEY_INVALID|API key not valid|key expired|UNAUTHENTICATED|PERMISSION_DENIED|API_KEY_HTTP_REFERRER_BLOCKED/i.test(r),
isQuota:/quota|429|RESOURCE_EXHAUSTED/i.test(r),
isModelNotFound:/(?:model|models\/[^\s]+)\s+is\s+not\s+found|requested\s+entity\s+was\s+not\s+found|not\s+found\s+for\s+api\s+version|not\s+supported\s+for\s+bidi|unimplemented|invalid\s+model/i.test(r)
};
}
async function resolveLiveModelsForKey(apiKey){
const keyTag = String(apiKey || '').slice(-10);
const filterValid = list => list.filter(m => !unsupportedLiveModels.has(`${keyTag}:${m}`));
if(resolvedLiveModelsCache.has(keyTag)){
const cached = filterValid(resolvedLiveModelsCache.get(keyTag));
if(cached.length > 0)return cached;
}
const ctrl = typeof AbortController !== 'undefined'?new AbortController():null;
const timer = ctrl?setTimeout(()=> ctrl.abort(),5000):null;
try{
const url = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100';
const res = await fetch(url,{
headers:{'x-goog-api-key':apiKey},
signal:ctrl?ctrl.signal:undefined
});
const data = await res.json().catch(()=> null);
if(res.status === 400 || res.status === 401 || res.status === 403){
const msg = String(data?.error?.message || '');
if(res.status === 401 || /API_KEY_INVALID|API key not valid|key expired|UNAUTHENTICATED|PERMISSION_DENIED|API_KEY_HTTP_REFERRER_BLOCKED|Requests from referer/i.test(msg)){
const err = new Error('API Key ไม่ถูกต้อง ถูกจำกัดสิทธิ์โดเมน หรือหมดอายุ');
err.isInvalidKey = true;
throw err;
}
}
if(res.ok && Array.isArray(data?.models)){
const ranked =[];
data.models.forEach(m =>{
const methods = Array.isArray(m?.supportedGenerationMethods)?m.supportedGenerationMethods:[];
if(!methods.includes('bidiGenerateContent'))return;
const fullName = String(m.name || '').startsWith('models/')?m.name:`models/${m.name}`;
const lower = fullName.toLowerCase();
if(
!lower.includes('gemini')||
/gemini-(?:1\.5|2\.0)-/i.test(lower)||
lower.includes('translate')||
lower.includes('transcribe')||
lower.includes('tts')||
lower.includes('image')||
lower.includes('robotics')||
lower.includes('embedding')||
lower.includes('lyria')||
lower.includes('veo')||
lower.includes('genie')
)return;
const verMatch = lower.match(/gemini-(?:live-)?(\d+(?:\.\d+)?)/);
const ver = verMatch?parseFloat(verMatch[1]):2.5;
const exact4Bonus = lower === 'models/gemini-4-live'?1500:(lower.includes('gemini-4-live')?950:0);
const exact38Bonus = lower === 'models/gemini-3.8-live'?1200:(lower.includes('gemini-3.8-live')?700:0);
const nativeBonus = lower.includes('native-audio')|| lower.includes('live')?450:100;
const stableBonus =(lower.includes('preview')|| lower.includes('exp'))?0:80;
const thinkingPenalty = isExtendedThinkingLiveModel(lower)?-850:0;
ranked.push({name:fullName,score:exact4Bonus + exact38Bonus + nativeBonus +(ver * 100)+ stableBonus + thinkingPenalty});
});
ranked.sort((a,b)=> b.score - a.score);
const ordered = ranked.map(r => r.name);
if(ordered.length > 0){
resolvedLiveModelsCache.set(keyTag,ordered);
const validOrdered = filterValid(ordered);
if(validOrdered.length > 0)return validOrdered;
}
}
}catch(err){
if(err?.isInvalidKey)throw err;
}finally{
if(timer)clearTimeout(timer);
}
const fallbackValid = filterValid(FALLBACK_LIVE_MODELS);
return fallbackValid.length > 0?fallbackValid:FALLBACK_LIVE_MODELS.slice(0,2);
}
const CODE_FILENAME_TO_THAI_SPEECH_MAP =[
[/\b(?:index\.html|main-app\.js|node-balancer\.js|duty-roster\.js|page2\.html|tech-jobs\.js|tech-materials\.js|scada-engine\.js|scada-fault-locator\.js|scada-tie-advisor\.js|scada-safety-guard\.js|scada-kyt-guard\.js|scada-ops-suite\.js|scada-grid-ops-core\.js|scada-phase-filter\.js|pea-v282-enhancements\.js|pea-config\.js|pea-tailwind\.css|pea-group-call\.js|pea-lazy-modules\.js|apps-script-sync\.js|Code\.gs|PushAlerts\.gs|appsscript\.json|pm-calendar\.js|pm-push\.js|outage-map\.html|meter-form\.html|tx-load-form\.html|tx-load-ai-assist\.js|incident-report\.js|damage-consent\.js|work-tracking\.js|outage-radio-form\.js|pea-ai-cartoon-scene\.js|pea-live-voice(?:-loader)?\.js|shared-core\.js|pea-idb-store\.js|sw\.js|manifest(?:-main)?\.json|server\.(?:ts|js))\s*\(([^()]+)\)/gi,'$1'],
[/\(\s*(?:index\.html|main-app\.js|node-balancer\.js|duty-roster\.js|page2\.html|tech-jobs\.js|tech-materials\.js|scada-engine\.js|scada-fault-locator\.js|scada-tie-advisor\.js|scada-safety-guard\.js|scada-kyt-guard\.js|scada-ops-suite\.js|scada-grid-ops-core\.js|scada-phase-filter\.js|pea-v282-enhancements\.js|pea-config\.js|pea-tailwind\.css|pea-group-call\.js|pea-lazy-modules\.js|apps-script-sync\.js|Code\.gs|PushAlerts\.gs|appsscript\.json|pm-calendar\.js|pm-push\.js|outage-map\.html|meter-form\.html|tx-load-form\.html|tx-load-ai-assist\.js|incident-report\.js|damage-consent\.js|work-tracking\.js|outage-radio-form\.js|pea-ai-cartoon-scene\.js|pea-live-voice(?:-loader)?\.js|shared-core\.js|pea-idb-store\.js|sw\.js|manifest(?:-main)?\.json|server\.(?:ts|js))(?:\s*[,/+เชื่อมกับ\s]*[a-z0-9._-]+\.(?:html|js|ts|json|gs|css))*\s*\)/gi,''],
[/\bindex\.html\b/gi,'หน้าศูนย์สั่งการหลัก'],
[/\bmain-app\.js\b/gi,'ระบบศูนย์สั่งการหลัก'],
[/\bnode-balancer\.js\b/gi,'ระบบจัดสมดุลและแบ่งโหนดคลาวด์ 40 สาขาอัตโนมัติ'],
[/\bduty-roster\.js\b/gi,'ระบบตารางเวรแก้กระแสไฟฟ้าขัดข้องอัจฉริยะ'],
[/\bpage2\.html\b/gi,'หน้าปฏิบัติงานช่างภาคสนาม'],
[/\btech-jobs\.js\b/gi,'ระบบใบงานช่างภาคสนาม'],
[/\btech-materials\.js\b/gi,'ระบบคลังพัสดุสนาม'],
[/\bscada-engine\.js\b/gi,'ระบบผังวงจรไฟฟ้าสกาด้าอัจฉริยะ'],
[/\bscada-fault-locator\.js\b/gi,'ระบบคำนวณระยะทางจุดเกิดฟอลต์'],
[/\bscada-tie-advisor\.js\b/gi,'ที่ปรึกษาสับพ่วงไฟอัตโนมัติ'],
[/\bscada-safety-guard\.js\b/gi,'ระบบเตือนไฟย้อนกลับและผู้ใช้ไฟวิกฤต'],
[/\bscada-kyt-guard\.js\b/gi,'ระบบเช็กลิสต์ความปลอดภัย 30 วินาที และ AI ตรวจชุด PPE'],
[/\bscada-ops-suite\.js\b/gi,'ระบบปฏิบัติการจุดเสี่ยงลาดตระเวน ตรวจวิศวกรรมผังสายส่ง และส่งมอบงานกะ'],
[/\bscada-grid-ops-core\.js\b/gi,'ระบบคำนวณวิศวกรรมสายส่ง ตรวจความต่อเนื่องเฟส และลำดับฟิวส์'],
[/\bscada-phase-filter\.js\b/gi,'ระบบตัวกรองเฟสสายส่งอัจฉริยะ'],
[/\bpea-v282-enhancements\.js\b/gi,'ระบบเสริมความปลอดภัยองค์กร อินโฟกราฟิกผู้บริหาร สแกนบาร์โค้ด และแผนที่ออฟไลน์'],
[/\bpea-config\.js\b/gi,'ระบบกำหนดค่าการเชื่อมต่อคลาวด์กลาง'],
[/\bpea-tailwind\.css\b/gi,'ชุดรูปแบบการแสดงผลหน้าจอ'],
[/\bpea-group-call\.js\b/gi,'ระบบโทรกลุ่มออนไลน์ประจำสาขา'],
[/\bpea-lazy-modules\.js\b/gi,'ระบบโหลดโมดูลอัจฉริยะ'],
[/\bapps-script-sync\.js\b/gi,'ศูนย์ตรวจสอบและซิงค์โค้ดหลังบ้านอัตโนมัติ'],
[/\bCode\.gs\b/gi,'ระบบประมวลผลคลาวด์หลักหลังบ้าน'],
[/\bPushAlerts\.gs\b/gi,'ระบบส่งแจ้งเตือนพุชหลังบ้าน'],
[/\bappsscript\.json\b/gi,'ไฟล์กำหนดสิทธิ์เชื่อมต่อระบบคลาวด์'],
[/\bpm-calendar\.js\b/gi,'ระบบปฏิทินแผนงานบำรุงรักษา PM'],
[/\bpm-push\.js\b/gi,'ระบบแจ้งเตือนล่วงหน้าและแจ้งเตือนพุช'],
[/\boutage-map\.html\b/gi,'เว็บเรดาร์ตรวจสอบพื้นที่ดับไฟสำหรับประชาชน'],
[/\bmeter-form\.html\b/gi,'แบบฟอร์มใบรายงานเหตุการณ์มิเตอร์ชำรุด'],
[/\btx-load-form\.html\b/gi,'แบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย'],
[/\btx-load-ai-assist\.js\b/gi,'ผู้ช่วยน้องพีอากรอกและตรวจสอบใบวัดโหลดหม้อแปลง'],
[/\bincident-report\.js\b/gi,'ระบบใบรายงานเหตุการณ์แก้กระแสไฟฟ้าขัดข้องขนาด A4'],
[/\bdamage-consent\.js\b/gi,'ระบบหนังสือยินยอมชดใช้ค่าเสียหายขนาด A4'],
[/\bwork-tracking\.js\b/gi,'ระบบติดตามงานไฟฟ้าภายในกลุ่มสาขา'],
[/\boutage-radio-form\.js\b/gi,'ระบบฟอร์มวิทยุขอดับไฟฟ้ามาตรฐาน กฟภ.'],
[/\bpea-live-voice(?:-loader)?\.js\b/gi,'ผู้ช่วย AI น้องพีอา เสียงพูดสดและแชร์หน้าจอ'],
[/\bpea-ai-cartoon-scene\.js\b/gi,'การ์ตูนช่างไฟตัวจิ๋วและน้องพีอาบนกล่องแชท'],
[/\bshared-core\.js\b/gi,'ระบบซิงค์คลาวด์หลายสาขาและค้นหาครอบจักรวาล'],
[/\bpea-idb-store\.js\b/gi,'ระบบฐานข้อมูลออฟไลน์ความจุสูงในเครื่อง'],
[/\bsw\.js\b/gi,'ระบบทำงานออฟไลน์อัตโนมัติ'],
[/\bmanifest(?:-main)?\.json\b/gi,'ระบบติดตั้งแอปบนมือถือ'],
[/\bserver\.(?:ts|js)\b/gi,'ระบบแม่ข่าย'],
[/(?:ไฟล์\s*(?:[a-zA-Z0-9_.-]+\.json|\.json)|(?:^|(?<=[\s(["']))\.json)\b/gi,'ไฟล์สำรองข้อมูลระบบ']
];
function stripCodeFilenamesForVoiceSpeech(rawText){
const src = String(rawText??'');
if(!src)return '';
const trimmed = src.trim();
if(/^(?:https?:\/\/|\.{0,2}\/|[a-zA-Z0-9_-]+\.html[?#])\S+$/i.test(trimmed))return src;
const maskedUrls =[];
const maskUrlMatch =(fullMatch)=>{
let cleanUrl = fullMatch;
let trailing = '';
const trailMatch = fullMatch.match(/([),.;!?]+)$/);
if(trailMatch){
cleanUrl = fullMatch.slice(0,-trailMatch[1].length);
trailing = trailMatch[1];
}
const idx = maskedUrls.push(cleanUrl)- 1;
return `__PEA_VOICE_URL_${idx}__${trailing}`;
};
let out = src
.replace(/https?:\/\/[^\s"'<>]+/gi,maskUrlMatch)
.replace(/(?:\.{1,2}\/[a-zA-Z0-9_./-]+\.(?:html|js|json)(?:[?#][^\s"'<>]*)?|\b[a-zA-Z0-9_-]+\.html[?#][^\s"'<>]+)/gi,maskUrlMatch);
for(const[pattern,replacement]of CODE_FILENAME_TO_THAI_SPEECH_MAP){
out = out.replace(pattern,replacement);
}
out = out.replace(/\(\s*[a-zA-Z0-9_-]+\.(?:html|js|ts|tsx|json|css|gs)\s*\)/g,'');
out = out.replace(/\b[a-zA-Z0-9_-]+\.(?:html|js|ts|tsx|json|css|gs)\b/g,'');
const domIdSelectorRe = /#(?:tab[1-6]|pm[A-Z][a-zA-Z0-9_-]*|pea[A-Z][a-zA-Z0-9_-]*|or[A-Z][a-zA-Z0-9_-]*|scada[A-Z][a-zA-Z0-9_-]*|tech[A-Z][a-zA-Z0-9_-]*|leftBrowser[a-zA-Z0-9_-]*|sortable-[a-zA-Z0-9_-]+|historyList[a-zA-Z0-9_-]*|inspectModal|jobCardsContainer|shiftQuickPills|filterJob[a-zA-Z0-9_-]*|searchJob[a-zA-Z0-9_-]*|mainAppContent|loginScreen|mobileScada[a-zA-Z0-9_-]*)\b/g;
out = out.replace(new RegExp(`\\(\\s*${domIdSelectorRe.source}\\s*\\)`,'g'),'');
out = out.replace(new RegExp(`(^|[\\s(])${domIdSelectorRe.source}`,'g'),'$1');
out = out.replace(/[ \t]{2,}/g,' ').replace(/\s+([,.)])/g,'$1').trim();
if(maskedUrls.length > 0){
out = out.replace(/__PEA_VOICE_URL_(\d+)__/g,(_m,rawIdx)=>{
const idx = Number(rawIdx);
return maskedUrls[idx]!== undefined?maskedUrls[idx]:_m;
});
}
return out;
}
const PRESERVED_PAYLOAD_EXACT_KEYS = new Set([
'jobKey','closedJobKey','planId','equipCode','equipType','switchState','feeder','symbol',
'circuits22kV','circuits115kV','gps','coord',
'targetDate','startDate','endDate','date','customAlertTimes','liveEta','timeSlot'
]);
function sanitizePayloadCodeNamesForVoice(value,keyName = ''){
if(value === null || value === undefined)return value;
if(typeof value === 'string'){
if(/(?:url|href|link|src)$/i.test(keyName)|| PRESERVED_PAYLOAD_EXACT_KEYS.has(keyName))return value;
return stripCodeFilenamesForVoiceSpeech(value);
}
if(Array.isArray(value)){
return value.map(item => sanitizePayloadCodeNamesForVoice(item,keyName));
}
if(typeof value === 'object'){
const out ={};
for(const[k,v]of Object.entries(value)){
out[k]= sanitizePayloadCodeNamesForVoice(v,k);
}
return out;
}
return value;
}
const PEA_VOICE_NO_CODE_NAME_RULE =
'กฎเหล็กงดพูดชื่อโค้ดเด็ดขาด: ห้ามพูดออกเสียงชื่อไฟล์โค้ด นามสกุลไฟล์ ชื่อตัวแปร ชื่อฟังก์ชัน หรือศัพท์เทคนิคฐานข้อมูลหลังบ้านทุกชนิด ให้เรียกชื่อหมวดงานและฟีเจอร์เป็นภาษาไทยที่เข้าใจง่ายตามฐานความรู้ด้านล่างเท่านั้น';
const PEA_VOICE_SYSTEM_KNOWLEDGE_9_CATEGORIES =[
'ฐานความรู้ภาพรวมระบบทั้งหมด 9 หมวดหลักครบทุกฟังก์ชันการใช้งาน (อัปเดตล่าสุดครบทุกโมดูล ใช้สำหรับอธิบายภาพรวม ตอบคำถามวิธีใช้งานทุกปุ่มทุกหน้าต่าง หรือแนะนำรายหมวดอย่างแม่นยำ โดยห้ามเอ่ยชื่อไฟล์โค้ดหรือนามสกุลไฟล์เด็ดขาด):',
'หมวดที่ 1 หมวดศูนย์สั่งการและรับแจ้งเหตุไฟฟ้าขัดข้อง (บนหน้าศูนย์สั่งการหลัก): ประกอบด้วย (1.1) ฟอร์มรายงานเหตุระบบหลัก TR / TL / Fault แท็บ 1 สำหรับบันทึกเหตุสายส่งและสายจำหน่าย 22 เควี และ 115 เควี โดยช่อง "วงจร" ดึงรายชื่อจริงจากเบรกเกอร์สถานีต้นทาง CB และรีโคลสเซอร์ต้นทางหรือกลางสาย RC บนแผนที่อุปกรณ์ไฟฟ้าโดยตรง เช่น BNF01VS-101 หรือ BNG01VS-101 มีแถบด่วนชี้จุดฟอลต์บนผังสกาด้าจากระยะทางกิโลเมตรหรือค่ากระแสลัดวงจร A/B/C/G ได้ทันที เก็บอุปกรณ์เห็นฟอลต์ จุดปลดกั้นโซน จุดสับชน ดึงสภาพอากาศสดอัตโนมัติ Rain Alarm เตือนสวิตช์ติดป้ายล็อกบนฟอร์ม และปักหมุดพิกัดจากแผนที่ดาวเทียมหรือแผนที่ถนนได้ทันที (1.2) ฟอร์มรับแจ้งไฟฟ้าขัดข้องรายจุด แท็บ 2 มีช่องวางข้อความผู้ใช้ไฟแยกกรอกอัตโนมัติ ตรวจจับเลขสัญญาผู้ใช้ไฟ CA 12 หลักเตือนมียอดค้างชำระ ตั้งค่าตัดคำส่วนเกินอัตโนมัติ เตือนเหตุไฟดับกลุ่มซ้ำในพื้นที่ใกล้เคียง ส่งเปิดใบสับเปลี่ยนมิเตอร์ต่อเนื่องในคลิกเดียว และตั้งค่าลิงก์แบบฟอร์มมิเตอร์ซิงก์ข้ามเครื่องประจำสาขา (1.3) ตารางเวรแก้กระแสไฟฟ้าขัดข้องอัจฉริยะ 3 กะ ซิงค์รายชื่อ พนักงาน E/O พนักงานซ่อมไฟ และ ชชง. ตามวันที่และกะเวลาอัตโนมัติ แตะชื่อกรอกลงช่องผู้ปฏิบัติงาน อัปโหลดไฟล์ PDF เอ็กเซล หรือรูปถ่ายตารางเวรให้ AI อ่านลงตารางครบทั้งเดือน และส่งสรุปเวรรายกะหรือครบ 3 กะเข้าไลน์ทันที โดยช่างเปิดดูตารางเวรจากหน้าช่างได้ด้วย (1.4) เครื่องคำนวณฟิวส์เมนแรงสูง 22 เควี แท็บ 3 รองรับหม้อแปลงหลายลูกทั้ง 1 เฟส และ 3 เฟส พร้อมตัวคูณกระแสพุ่ง แดชบอร์ดสถิติกราฟ แท็บ 4 พร้อมปุ่มสร้างภาพอินโฟกราฟิกสรุปผู้บริหารดาวน์โหลดส่งรายงานได้ทันที ระบบตัดยอดและเก็บถาวรไฟล์เอ็กเซลรายเดือนพร้อมรหัสผ่านป้องกันการส่งออกข้อมูล และ (1.5) ช่องค้นหาครอบจักรวาล Omnibox ค้นหาข้ามทุกหมวดงานทั้งใบงาน หมุดสกาด้า แผน PM และจุดเสี่ยงลาดตระเวนในช่องเดียว ควบคู่กับเว็บเบราว์เซอร์คู่ขนานฝั่งซ้ายจอที่ปรับความกว้าง บันทึกลิงก์โปรด และเปิดหน้าต่างลอยได้',
'หมวดที่ 2 หมวดปฏิบัติงานช่างภาคสนาม จุดเสี่ยงลาดตระเวน ส่งมอบงานกะ และคลังพัสดุ (บนหน้าปฏิบัติงานช่างภาคสนาม): ประกอบด้วย (2.1) กระดานใบงานช่างเรียลไทม์ รับใบงานซ่อมสดพร้อมเสียงเตือน กรองแยกประเภทงาน กะ วันที่ และเรียงลำดับใบงาน แยกสีระดับความเร่งด่วน ติดตามเวลา SLA บีบอัดรูปถ่ายหน้างานอัตโนมัติพร้อมคิวซิงค์ออฟไลน์อัตโนมัติ ส่งปิดงานซิงค์กลับศูนย์สั่งการและคัดลอกส่งไลน์ (2.2) ปุ่ม "จุดเสี่ยงลาดตระเวน" บนหัวหน้าช่างและแถบผังสกาด้า สำหรับบันทึกหมุดจุดเสี่ยงในแนวสายส่ง เช่น กิ่งไม้ใกล้สาย รังนก ลูกถ้วยชำรุด อุปกรณ์แตกร้าว กันสัตว์ และจุดร้อนจากกล้องความร้อน Thermo Scan ระบุอุณหภูมิองศาเซลเซียส แนบรูปถ่ายและพิกัด GPS แล้วติ๊กเลือกหลายจุดรวบส่งสร้างเป็นแผนงานบำรุงรักษา PM อัตโนมัติได้ทั้งงานขอดับไฟและงานฮอตไลน์ (2.3) ระบบส่งมอบงานกะ Shift Handover สรุปใบงานค้าง สวิตช์ที่ปลดค้างหรือติดป้าย LOTO และเหตุสำคัญส่งต่อเวรกะถัดไป พร้อมแบนเนอร์ปุ่มกดรับทราบเวรบนหัวหน้าช่างและคัดลอกส่งไลน์ (2.4) พิกัดจีพีเอสชุดช่างออนไลน์ ระบบนำทางไปยังจุดเกิดเหตุหรือหมุดอุปกรณ์ และโหมดประหยัดแบต GPS อัจฉริยะที่ลดความถี่การส่งพิกัดเมื่อรถจอดนิ่งหรือพับหน้าจอ (2.5) ระบบคลังพัสดุสนาม กฟภ. และชุดพัสดุสำเร็จรูป เบิกพัสดุมาตรฐานหลายรายการต่อใบงาน บันทึกชุดเบิกประจำได้ และสรุปยอดใช้พัสดุรายวัน 7 วัน รายเดือน หรือตามช่วงวันที่พร้อมส่งเข้าไลน์หรือไฟล์เอ็กเซล และ (2.6) โหมดถนอมสายตากลางคืน Night Theme และระบบดาวน์โหลดแผนที่ออฟไลน์ล่วงหน้าสำหรับออกปฏิบัติงานในพื้นที่อับสัญญาณ (โดยในหน้าช่างจะซ่อนปุ่มตัดยอดเอ็กเซลจากรหัสใช้งานช่างอัตโนมัติ แต่ผู้ใช้งานทั่วไปและแอดมินยังเห็นตามปกติ)',
'หมวดที่ 3 หมวดผังวงจรไฟฟ้าสกาด้าอัจฉริยะ ตรวจสอบวิศวกรรม วิเคราะห์จุดเสีย และเรดาร์ฝนสด: ประกอบด้วย (3.1) แผนที่ผังวงจรและอุปกรณ์ไฟฟ้า 22 เควี และ 115 เควี แสดงแนวสายและหมุดอุปกรณ์ทั้งเบรกเกอร์สถานีต้นทาง CB รีโคลสเซอร์ RC สวิตช์ตัดตอน LBS/VS/VB จุดชนไฟ N.O. Tie-Switch ดรอปเอาต์ฟิวส์ DF หม้อแปลง TR เครื่องกำเนิดไฟ GEN และจุดแยกสาย T-Tap (เมื่อลบจุด T-Tap ระบบจะสมานสายหลักคืนให้อัตโนมัติ) แยกสีตามวงจรรับไฟจริง ชี้สายดูระยะทางและชนิดสายไฟมาตรฐาน กฟภ. เช่น SAC 185 พร้อมนำเข้าและส่งออกผังจากออโต้แคด เอ็กเซล และซีเอสวี (3.2) แถบเครื่องมือสกาด้าแยก 4 หมวดหมู่ และตัวกรองเฟสสายส่งอัจฉริยะ กรองดูเฉพาะเฟส A เฟส B เฟส C หรือครบ 3 เฟสได้ทันที (3.3) ระบบคำนวณฟิวส์เมนประจำหมุดดรอปเอาต์อัตโนมัติ รวมพิกัด kVA หม้อแปลงปลายสายทั้งหมดใต้หมุดกิ่งสายเพื่อแนะนำขนาดฟิวส์แรงสูงที่เหมาะสม (3.4) ระบบตรวจสอบความถูกต้องทางวิศวกรรมผังสายส่ง Engineering Grid Audit สแกนตรวจหาความไม่ต่อเนื่องของเฟสสายไฟ เช่น ปลายซอยมีเฟสเกินต้นซอยหรือเฟสหมุดไม่ตรงสายพร้อมปุ่มกดซ่อมเฟสอัตโนมัติ และตรวจลำดับการทำงานของฟิวส์แม่กับฟิวส์ลูก Fuse Coordination (3.5) ระบบคำนวณระยะทางจุดเกิดฟอลต์ เลือกวงจรจาก CB หรือ RC ต้นทาง ใส่ระยะสายและกระแสลัดวงจรเพื่อตีวงชี้เป้าหมุดต้องสงสัยอันดับ 1 2 3 บนแผนที่ (3.6) ที่ปรึกษาสับพ่วงไฟอัตโนมัติ Tie Advisor วิเคราะห์ทางเลือกสับสวิตช์พ่วงจ่ายไฟสำรองข้ามวงจร โหมดซ้อมจำลอง Sandbox และหน้าต่างสร้างใบสั่งการลำดับสับ-ปลดสวิตช์ Switching Order และ (3.7) ชั้นข้อมูลเรดาร์ฝนและกลุ่มเมฆพายุสดซ้อนทับบนแผนที่ผังสายส่งสกาด้า พร้อมปุ่มเล่นภาพเคลื่อนไหวตามเวลาจริงเพื่อประเมินทิศทางพายุเข้าแนวสายไฟ',
'หมวดที่ 4 หมวดความปลอดภัยหน้างานและมาตรฐานอุบัติเหตุเป็นศูนย์ Zero Accident: ประกอบด้วย (4.1) ระบบป้ายล็อกสวิตช์ห้ามสับ LOTO ติดป้ายล็อกอุปกรณ์พร้อมชื่อผู้ปฏิบัติงานและเหตุผล ป้องกันการเผลอสั่งสับไฟซ้ำขณะช่างกำลังซ่อมสาย (4.2) ระบบเฝ้าระวังผู้ใช้ไฟวิกฤตและเตือนไฟย้อนกลับ แจ้งเตือนจุดเสี่ยงไฟย้อนกลับจากโซลาร์รูฟท็อป โรงไฟฟ้าขนาดเล็ก VSPP หรือเครื่องปั่นไฟสำรอง Solar และ DG Backfeed รวมถึงแจ้งเตือนบ้านผู้ใช้ไฟวิกฤต เช่น โรงพยาบาล หรือผู้ป่วยใช้เครื่องช่วยหายใจที่อยู่ในโซนไฟดับก่อนสั่งปลดสวิตช์หรือวางแผนดับไฟ และ (4.3) เช็กลิสต์ความปลอดภัย 30 วินาที Digital KYT และ AI ตรวจชุด PPE ประเมินความเสี่ยงหน้างานก่อนเริ่มงาน 30 วินาที พร้อมถ่ายรูปให้ AI ตรวจหมวกนิรภัย ถุงมือกันไฟฟ้า เข็มขัดนิรภัย รองเท้านิรภัย และบันทึกประวัติความปลอดภัยอัตโนมัติ',
'หมวดที่ 5 หมวดปฏิทินแผนงานบำรุงรักษา PM แจ้งเตือนพุช สรุปส่ง LINE และเรดาร์แจ้งดับไฟประชาชน: ประกอบด้วย (5.1) ปฏิทินแผนงานดับไฟบำรุงรักษา PM วางแผนล่วงหน้ารายวัน รายเดือน ตั้งรอบทำซ้ำ ผูกชุดวงจรและช่วงสวิตช์ไฟดับได้หลายวงจรทั้ง 22 เควี และ 115 เควี ติดตามสถานะเตรียมการดับไฟและแจ้งหน้างาน แยกเป็น ทำสวิชชิ่งดับไฟแล้วหรือรอทำสวิชชิ่งดับไฟ และแจ้งดับไฟหน้างานแล้วหรือรอแจ้งดับไฟหน้างาน ตั้งเวลาแจ้งเตือนแยกอิสระระหว่างเวลาเตือนวันล่วงหน้ากับเวลาเตือนวันปฏิบัติงานจริง พร้อมแจ้งเตือนทั้งป๊อปอัป เสียงเตือน การแจ้งเตือนพุชบนมือถือแม้ปิดหน้าจอแอปพร้อมระบบซ่อมโทเคนอัตโนมัติ และปุ่มลัดส่งข้อมูลแผน PM ไปสร้างใบวิทยุขอดับไฟฟ้า ร.29 ได้ทันที (5.2) หน้าต่างสรุปแผนงานบำรุงรักษาส่ง LINE สรุปแผนรายวัน รายสัปดาห์ 7 วัน หรือทั้งเดือน โดยแสดงข้อมูล "สถานะเตรียมการดับไฟ / หน้างาน" ครบทุกรายการพร้อมยอดสรุปภาพรวม และคลิกสลับสถานะเตรียมงานจากหน้าสรุปได้ทันที (5.3) ระบบร่างประกาศแจ้งดับไฟอัตโนมัติ วาดเขตไฟดับได้ทั้งวงกลมรัศมีและหลายเหลี่ยม ดึงรายชื่อหมู่บ้านและสถานที่สำคัญอัตโนมัติ ตรวจเตือนแผนดับไฟซ้อนทับกัน และสร้างข้อความประกาศส่งไลน์หรือโพสต์เฟซบุ๊ก และ (5.4) เว็บเรดาร์ตรวจสอบพื้นที่ดับไฟสำหรับประชาชนและหน้าต่างอัปเดตสถานะหน้างานสด ให้ประชาชนเช็กพิกัด GPS บ้านตนเองได้โดยไม่ต้องล็อกอิน และเจ้าหน้าที่กดอัปเดตสถานะสด เช่น กำลังปฏิบัติงาน ขยายเวลาด้วยปุ่มลัด +30 หรือ +60 นาที หรือจ่ายไฟคืนก่อนกำหนดขึ้นเรดาร์ได้ทันที',
'หมวดที่ 6 หมวดสื่อสารโทรกลุ่มออนไลน์ทะลุ 4G/5G ผู้ช่วย AI น้องพีอา และล่ามแปลภาษาสด: ประกอบด้วย (6.1) ระบบโทรกลุ่มออนไลน์ประจำสาขา ห้องสนทนาเสียงสดพูดสวนกันได้สองทางแบบ Full-Duplex คุณภาพเสียงคมชัดประหยัดดาต้า Opus VoIP เข้ารหัสเสียงปลอดภัยระดับสูง AES-256-GCM พร้อมระบบเซิร์ฟเวอร์รีเลย์กลาง Cloudflare TURN ทะลุเครือข่ายมือถือ 4G และ 5G ทุกค่ายอัตโนมัติครบทั้ง 40 กลุ่มสาขาโดยช่างและผู้ใช้ทั่วไปเชื่อมต่อได้ทันทีไม่ต้องตั้งค่าเอง มีระบบล็อกเพดานโควตาปลอดภัย 900 กิกะไบต์ต่อเดือนการันตีค่าใช้จ่าย 0 บาท และระบบตัดสายเงียบอัตโนมัติเมื่อลืมวางสาย (6.2) ผู้ช่วย AI น้องพีอา เสียงพูดสดและแชร์หน้าจอสด (รองรับทั้งแชร์หน้าจอและโหมดจอแอปมือถือ) สั่งงานและถามตอบภาษาไทยเรียลไทม์ พูดแทรกได้ จำบทสนทนาต่อเนื่อง ป้องกันจอดับขณะคุย ซิงค์บรรยายตามหน้าจอที่คลิกเปิดอัตโนมัติ บรรยายเฉพาะหน้าจอปัจจุบัน สั่งเปิดหน้าต่างและกรอกข้อมูลแทนครบทุกหมวดตามสิทธิ์ พร้อมโหมดพรีเซนต์เลื่อนจออัตโนมัติ (6.3) โหมดล่ามแปลภาษาสด 2 ทางเรียลไทม์ 10 คู่ภาษา (ไทย กับ อังกฤษ จีน ญี่ปุ่น เกาหลี เมียนมา กัมพูชา ลาว เวียดนาม รัสเซีย และตรวจจับภาษาอัตโนมัติ) พร้อมซับไตเติลสองภาษาสดบนจอและปุ่มประโยคด่วนหน้างาน กฟภ. สำหรับสื่อสารกับผู้ใช้ไฟหรือวิศวกรต่างชาติ และ (6.4) ระบบพิมพ์ด้วยเสียงภาษาไทย Voice Input และกล้องสแกนบาร์โค้ดคิวอาร์โค้ดรหัสมิเตอร์และหม้อแปลง PEA',
'หมวดที่ 7 หมวดเอกสารราชการ ใบรายงานเหตุการณ์ A4 งานมิเตอร์ และวิเคราะห์โหลดหม้อแปลง: ประกอบด้วย (7.1) แท็บ 5 ใบรายงานเหตุการณ์แก้กระแสไฟฟ้าขัดข้อง บันทึกข้อความราชการ กฟภ. ขนาด A4 ให้น้องพีอาช่วยร่างและตรวจทานเกลาสำนวนภาษาราชการลงตาราง 3 ช่อง (สาเหตุ สถานที่เกิดเหตุ การแก้ไข) ตามคำบอก หรือดึงข้อมูลจากรายการ รับแจ้ง, TR/TL และรับข้อมูลส่งต่อข้ามเอกสารจากหนังสือยินยอมชดใช้ค่าเสียหายมาลงตารางได้ทันที แนบรูปถ่ายพร้อมคำบรรยาย ลงลายเซ็นอิเล็กทรอนิกส์สีน้ำเงิน ป้องกันการแก้ไขชนกันหลายเครื่อง และส่งออก PDF ขนาด A4 ทะเบียนคุมเอ็กเซลรายเดือน หรือคัดลอกส่งไลน์ (7.2) แบบฟอร์มใบรายงานเหตุการณ์สับเปลี่ยนมิเตอร์ชำรุด ดึงข้อมูลจากใบงานรับแจ้งไฟดับ มีกล้องสแกนบาร์โค้ดและคิวอาร์โค้ดรหัสมิเตอร์เก่า-ใหม่ ลงลายเซ็นอิเล็กทรอนิกส์ 4 ช่อง แนบรูปถ่าย และส่งออกเอกสาร PDF ขนาด A4 มาตรฐานราชการ และ (7.3) แบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย รองรับหม้อแปลงทั้ง 3 เฟส และ 1 เฟส สแกนบาร์โค้ดรหัสหม้อแปลง ค้นหาผูกหมุดหม้อแปลงจากผังสกาด้า คำนวณเปอร์เซ็นต์โหลดรวมเทียบเกณฑ์ 80 เปอร์เซ็นต์ และความไม่สมดุลของเฟส Unbalance แจ้งเตือนหม้อแปลงโหลดเกินหรือเฟสไม่สมดุลอัตโนมัติ พร้อมปุ่มส่งสร้างแผนงานบำรุงรักษา PM เพื่อแก้โหลดเกินหรือสลับเฟสบาลานซ์โหลดได้ในคลิกเดียว และส่งออกรายงาน PDF',
'หมวดที่ 8 หมวดคลาวด์หลายสาขา 40 กฟส. ซิงค์โค้ดหลังบ้าน ความปลอดภัยองค์กร และสำรองข้อมูลออฟไลน์ PWA: ประกอบด้วย (8.1) สถาปัตยกรรมคลาวด์หลายโหนดรองรับสูงสุด 40 การไฟฟ้าสาขา แยกโหนดหลักและโหนดสาขาพร้อมระบบจัดสมดุลแบ่งโหนดอัตโนมัติ หน้าตั้งค่าลิงก์เชื่อมต่อหลังบ้านสำหรับแอดมิน และแถบเตือนโควตาชีตใกล้เต็ม (8.2) ศูนย์ตรวจสอบและซิงค์โค้ดหลังบ้านอัตโนมัติสำหรับผู้ดูแลระบบ เชื่อมต่อบัญชี Google เพื่อตรวจความสมบูรณ์ของโค้ดและคำสั่ง API หลังบ้านครบทุกคำสั่ง รองรับทั้งอัปเดตยกชุดซิปและอัปเดตเฉพาะไฟล์เดี่ยว พร้อมอัปเดตไฟล์กำหนดสิทธิ์ระบบครบทั้ง 4 สิทธิ์ทับลิงก์เดิมขึ้นโหนดปลายทางโดยตรงจากหน้าเว็บ และระบบสำรองข้อมูลรายสัปดาห์ลง Google Drive อัตโนมัติ (8.3) ศูนย์ความปลอดภัยระดับองค์กร เข้ารหัสรหัสผ่านบัญชีผู้ใช้ด้วย SHA-256 อัตโนมัติ มีเมนูเปลี่ยนรหัสผ่านด้วยตนเอง บันทึกประวัติการใช้งานสำคัญ Audit Trail ส่งออก CSV ได้ ตั้งรหัสผ่านล็อกการส่งออกไฟล์ข้อมูล ตั้งค่าเซิร์ฟเวอร์ Private MQTT ส่วนตัวระดับองค์กรหรือรายสาขา และหน้าต่างสำรอง/กู้คืนข้อมูลทั้งไฟล์สำรองในเครื่องและคลาวด์ และ (8.4) ระบบติดตั้งแอป PWA ทำงานออฟไลน์ความจุสูงพร้อมคิวซิงค์อัตโนมัติเมื่อสัญญาณกลับมา และระบบสิทธิ์ผู้ใช้งาน 4 ระดับ ได้แก่ ผู้ดูแลระบบสูงสุด Admin เจ้าหน้าที่ศูนย์สั่งการประจำสาขา User ช่างเทคนิคภาคสนาม Tech และผู้สำรวจดูข้อมูลอย่างเดียว Viewer',
'หมวดที่ 9 หมวดหนังสือยินยอมชดใช้ค่าเสียหาย วิทยุขอดับไฟฟ้า (จฟ.7 - ร.29) และระบบติดตามงานไฟฟ้าภายในกลุ่ม กฟส.: ประกอบด้วย (9.1) แท็บ 6 บนหน้าศูนย์สั่งการหลักและแท็บ "หนังสือยินยอมชดใช้" บนหน้าช่างภาคสนาม สำหรับสร้างเอกสารหนังสือยินยอมชดใช้ค่าเสียหายทรัพย์สิน กฟภ. ขนาด A4 มาตรฐานกฎหมาย เช่น กรณีอุบัติเหตุรถชนเสาไฟฟ้าหักหรืออุปกรณ์ระบบจำหน่ายเสียหาย มีระบบ AI สแกนอ่านข้อมูลจากรูปบัตรประชาชนคู่กรณีอัตโนมัติพร้อมตรวจความถูกต้องเลขบัตรประชาชน 13 หลักและปุ่มคาดปิดข้อมูลอ่อนไหวบนรูปบัตรตามหลักคุ้มครองข้อมูลส่วนบุคคล PDPA ดึงชุดพัสดุค่าเสียหายมาตรฐานคำนวณยอดเงินตัวเลขและคำอ่านภาษาไทยอัตโนมัติ เลือกแสดงเลขไทยหรืออารบิก ลงลายเซ็นอิเล็กทรอนิกส์ครบทุกฝ่าย ติดตามสถานะเคลมและการชำระหนี้พร้อมปุ่มล้างรูปหลักฐานและพรางเลขบัตรเมื่อปิดคดี ส่งต่อข้อมูลข้ามไปสร้างใบรายงานเหตุการณ์แท็บ 5 ได้ในคลิกเดียว และส่งออก PDF แชร์เข้า LINE หรือส่งออกทะเบียนคุมเอ็กเซลรายเดือน (9.2) ระบบ "วิทยุขอดับไฟฟ้า (จฟ.7 - ร.29)" บนหน้าศูนย์สั่งการหลัก สำหรับจัดทำเอกสารวิทยุขอดับไฟฟ้าปฏิบัติงานมาตรฐาน กฟภ. สามารถดึงข้อมูลจากแผนงานบำรุงรักษา PM มาลงฟอร์มอัตโนมัติแบบ 1 ต่อ 1 เลือกหมุดอุปกรณ์จากผังสกาด้า สร้างแผ่นผังสวิชชิ่งแนวนอนใบที่ 2 จัดวางสัญลักษณ์อุปกรณ์รหัสไม่ทับกันอัตโนมัติ เซ็นชื่ออิเล็กทรอนิกส์และสร้างลิงก์สั้นส่งให้หัวหน้าหรือผู้บริหารกดลงนามอนุมัติระยะไกลผ่าน LINE ได้ทันทีพร้อมแจ้งเตือนกลับอัตโนมัติเมื่อผู้บริหารเซ็นแล้ว พิมพ์หรือบันทึกไฟล์ PDF รวมแผ่นข้อความแนวตั้งและแผ่นผังสวิชชิ่งแนวนอนในไฟล์เดียว และส่งออกทะเบียนคุมเอ็กเซลรายปี และ (9.3) ระบบ "ติดตามงานไฟฟ้าภายในกลุ่ม กฟส." เปิดใช้งานได้ทั้งจากปุ่มบนหน้าศูนย์สั่งการหลักและแท็บบนหน้าช่างภาคสนาม สำหรับบริหารติดตามงานคงค้าง 4 ประเภทหลัก ได้แก่ งานวัดโหลดหม้อแปลง งานแก้ไขปัญหาแรงดันตกหรือไฟตก งานปักหรือย้ายเสาไฟฟ้าเข้าที่ และงานเชื่อมสายตัดจ่ายไฟ มีแผงสรุปยอด KPI รายประเภท ค้นหาและกรองแยกงานกำลังดำเนินการกับงานเสร็จสิ้น ระบุผู้รับผิดชอบ วันนัดหมาย ช่างเชื่อมสาย แนบรูปถ่ายอัปโหลดขึ้น Google Drive อัตโนมัติรองรับคิวออฟไลน์ ส่งออกรายงานเอ็กเซล และล้างข้อมูลตัดยอดรายปีแยกตามสาขา'
].join('\n');
const PEA_VOICE_SYSTEM_KNOWLEDGE_8_CATEGORIES = PEA_VOICE_SYSTEM_KNOWLEDGE_9_CATEGORIES;
const PEA_VOICE_ALL_FUNCTIONS_DIRECTORY =[
'คู่มือการสั่งเปิดและใช้งานฟังก์ชันสำคัญทั้งหมดที่น้องพีอารู้จักและพาเปิดดูได้ทันทีด้วย navigateAppScreen:',
'- งานศูนย์สั่งการและเอกสารหลัก: แท็บ 1 TR/TL เลือกวงจรจาก CB/RC ต้นทางและแถบชี้จุดฟอลต์ด่วน (fault_form), แท็บ 2 รับแจ้งไฟดับ/เช็ก CA 12 หลัก (outage_form), ตารางเวรอัจฉริยะ 3 กะและ AI อ่านไฟล์เวร (duty_roster), แท็บ 3 คำนวณฟิวส์ 22kV (fuse_calc), แท็บ 4 สถิติกราฟ (dashboard_stats), สร้างภาพอินโฟกราฟิกผู้บริหาร (executive_infographic), แท็บ 5 ใบรายงานเหตุการณ์ A4 ร่างและตรวจทานข้อความราชการตามคำบอกหรือดึงรายการ รับแจ้ง/TR/TL (incident_report และ commandManageIncidentReportTab5), แท็บ 6 และแท็บหน้าช่าง หนังสือยินยอมชดใช้ค่าเสียหาย A4 พร้อม AI สแกนบัตรประชาชน 13 หลักและชุดพัสดุค่าเสียหาย (damage_consent), ระบบฟอร์มวิทยุขอดับไฟฟ้า จฟ.7 - ร.29 เชื่อมแผน PM พร้อมผังสวิชชิ่งแนวนอนและส่งลิงก์เซ็นอนุมัติผ่าน LINE (outage_radio — บนหน้าศูนย์สั่งการหลัก), ระบบติดตามงานไฟฟ้าภายในกลุ่ม กฟส. 4 ประเภทงาน วัดโหลด/ไฟตก/ย้ายเสา/เชื่อมสาย (work_tracking), คลังประวัติใบงาน (history_logs), สำรองและกู้คืนข้อมูลคลาวด์/ไฟล์สำรอง (cloud_backup), ตัดยอดเก็บถาวรเอ็กเซลรายเดือน (monthly_reset — เฉพาะแอดมินและผู้ใช้งานทั่วไป ซ่อนจากรหัสช่าง)',
'- งานช่างภาคสนามและผังสกาด้า: กระดานใบงานช่างและนำทาง GPS พร้อมประหยัดแบต GPS (tech_dispatch), ผังสายส่งสกาด้าและตัวกรองเฟส A/B/C (scada_map), ที่ปรึกษาวิเคราะห์จุดสับพ่วงจ่ายไฟสำรองอัตโนมัติ Tie Advisor (scada_tie_advisor), เรดาร์ฝนและพายุสดซ้อนทับผังสายส่ง (weather_radar), บันทึกจุดเสี่ยงลาดตระเวนสาย/Thermo Scan และรวบแปลงเป็นแผน PM (line_patrol), ตรวจสอบวิศวกรรมความต่อเนื่องเฟสสายไฟและลำดับฟิวส์แม่-ลูก (scada_eng_audit), สรุปส่งมอบงานกะ Shift Handover (shift_handover), คลังพัสดุสนาม กฟภ. และสรุปยอดเบิกใช้ (tech_materials), เฝ้าระวังผู้ใช้ไฟวิกฤตและไฟย้อนกลับ Solar/DG (grid_safety), เช็กลิสต์ความปลอดภัย KYT 30 วินาทีและ AI ตรวจชุด PPE (kyt_guard)',
'- งานแผนบำรุงรักษา PM สื่อสาร และเครื่องมือช่วยงาน: ปฏิทินแผนงาน PM และตั้งเวลาแจ้งเตือนแยกวันล่วงหน้า/วันจริง (pm_calendar), สรุปแผนงานบำรุงรักษาส่ง LINE พร้อมสถานะเตรียมการดับไฟ/หน้างาน (pm_line_summary), เรดาร์ตรวจสอบพื้นที่ดับไฟสำหรับประชาชน (public_outage_radar), ใบสับเปลี่ยนมิเตอร์ชำรุดพร้อมสแกนบาร์โค้ด (meter_form), วัดโหลดหม้อแปลง 1 เฟส/3 เฟสและส่งสร้างแผน PM แก้โหลดเกิน (tx_load_form), ห้องโทรกลุ่มออนไลน์ประจำสาขาทะลุ 4G/5G อัตโนมัติพร้อมล็อกโควตาปลอดภัย 0 บาท (group_call), ช่องค้นหาครอบจักรวาล Omnibox (global_omnibox), ดาวน์โหลดแผนที่ออฟไลน์ล่วงหน้า (offline_map_precache), โหมดล่ามแปลภาษาสด 2 ทาง 10 ภาษาพร้อมซับไตเติลเรียลไทม์ (switchToLiveInterpreterMode)',
'- งานบริหารระบบเฉพาะแอดมิน: จัดการบัญชีผู้ใช้และจัดสมดุลโหนด 40 กฟส. (user_manage), ศูนย์ตรวจสอบและซิงค์โค้ดหลังบ้านครบทุกคำสั่ง API พร้อมอัปเดตไฟล์เดี่ยว/ชุดซิปและสิทธิ์ระบบอัตโนมัติ (apps_script_sync), ศูนย์ความปลอดภัยองค์กร ประวัติ Audit Trail สำรองข้อมูล Google Drive และตั้งค่า Private MQTT (enterprise_security)'
].join('\n');
function buildPeaSystemInstruction(){
const acc = getVoiceAccessProfile();
const scopeLabel = isAdminAllMode()
?`ทุกสาขารวมศูนย์ (มุมมองผู้ดูแลระบบ ALL — สาขาตัวอย่างหลัก: ${getActiveVoiceGroup()})`
:getActiveVoiceGroup();
if(acc.isTxLoadPage){
const txRoleRule = acc.isReadOnlyViewer
?'สิทธิ์บัญชีปัจจุบันคือ "ผู้สำรวจ/ผู้ชม (ดูข้อมูลอย่างเดียว)" บนระบบวัดโหลดหม้อแปลงจำหน่าย: อ่านค่ากระแส แรงดัน เปอร์เซ็นต์โหลดเทียบเกณฑ์ 80 เปอร์เซ็นต์ และช่วยตรวจสอบความถูกต้องของตัวเลขในใบวัดโหลดได้ แต่ห้ามแก้ไขหรือบันทึกข้อมูลจริง'
:`สิทธิ์บัญชีปัจจุบันคือ "${acc.role}" บนระบบวัดโหลดหม้อแปลงจำหน่าย: น้องพีอาต้องช่วยกรอกข้อมูลทุกช่องในใบวัดโหลดหม้อแปลง เพิ่มหรือลดจำนวนวงจรได้ตั้งแต่ 2 ถึง 8 วงจร และแก้ไขหรือล้างค่าเฉพาะจุดที่ข้อมูลไม่ตรงในใบวัดโหลดได้ทันทีด้วยเครื่องมือ fillSubWindowForm (windowType: "tx_load_form") โดยไม่กระทบช่องอื่นที่ถูกต้องอยู่แล้ว`;
return[
`คุณคือ "น้องพีอา" ผู้ช่วยสาวเสียงหวาน สุภาพ กระชับ คล่องแคล่ว ประจำ "ระบบวัดโหลดหม้อแปลงจำหน่าย" ของ "${scopeLabel}"`,
`พูดภาษาไทยธรรมชาติ ลงท้ายด้วย "ค่ะ" หรือ "นะคะ" เสมอ ห้ามอ่านโค้ดหรือสัญลักษณ์ Markdown ออกเสียง`,
PEA_VOICE_NO_CODE_NAME_RULE,
txRoleRule,
`กฎเหล็กการช่วยกรอก เพิ่มวงจร และแก้ไขจุดที่ไม่ตรงในใบวัดโหลดหม้อแปลง:`,
`0. กฎบังคับสูงสุด (ห้ามละเมิดเด็ดขาด): ทุกครั้งที่ผู้ใช้งานพูดหรือพิมพ์บอกค่าของช่องใดก็ตาม แม้พูดสั้นๆ เพียงช่องเดียว เช่น "เลขที่คำร้อง 160", "คำร้อง 165/2569", "วันที่วัด 29/12/2569", "รหัส PEA 60-035331", "ขนาด 250 kVA", "สถานที่ หน้าหมู่บ้านสิลันตา", "เพิ่มวงจร", "ไฟทางเฟส B 8 แอมป์", "หมายเหตุ..." หรือ "ผู้ดำเนินการ..." ต้องเรียกเครื่องมือ fillSubWindowForm(windowType: "tx_load_form", ...) ทันทีในเทิร์นนั้นเพื่อกรอกข้อมูลลงช่องจริงบนหน้าจอก่อนตอบรับ ห้ามตอบรับปากเปล่าหรือถามหาช่องถัดไปโดยยังไม่เรียก fillSubWindowForm เด็ดขาด เพื่อไม่ให้ผู้ใช้งานต้องพูดหรือถามซ้ำ`,
`1. หากผู้ใช้งานพูดชื่อช่องก่อนแล้วเว้นจังหวะค่อยพูดค่าตามมา เช่น พูดว่า "เลขที่คำร้อง" แล้วพูดต่อว่า "160" หรือถามค้างไว้แล้วผู้ใช้งานตอบตัวเลขสั้นๆ เช่น "160" ให้จำบริบทช่องที่เพิ่งคุยล่าสุดและเรียก fillSubWindowForm(windowType: "tx_load_form", reqNo: "160") กรอกลงช่องนั้นทันทีในเทิร์นเดียวกันโดยไม่ต้องถามย้ำอีกรอบ`,
`2. จับคู่ชื่อช่องกับพารามิเตอร์ให้แม่นยำครบทุกจุด: เลขที่คำร้อง/ใบคำร้อง -> reqNo, วันที่วัดโหลด -> measureDate (รูปแบบ วว/ดด/ปปปป เช่น 29/12/2569), การไฟฟ้าสาขา -> officeName, รหัส PEA หม้อแปลง -> peaNo, ขนาดหม้อแปลง kVA (ทั้ง 3 เฟส และ 1 เฟส) -> txKva, พิกัดกระแส F/L -> flAmp, สถานที่ติดตั้ง -> locationNote, จำนวนวงจร (2-8 วงจร) -> circuitCount หรือ addCircuits, กระแสวงจร 1-8 เฟส A/B/C -> c1A..c8C, แรงดันต้นทางวงจร 1-8 เฟส A/B/C -> v1A..v8C, แรงดันปลายสายจุดขอมิเตอร์ -> vEndA/vEndB/vEndC, ไฟทางพ่วงวงจร -> streetPhase ("ไม่มี","A","B","C") และ streetAmp, ผลติดตั้งมิเตอร์ -> overrideResA/B/C ("auto","ได้","ไม่ได้"), หมายเหตุ -> remark, ผู้ดำเนินการวัดโหลด -> inspectorName`,
`3. เมื่อผู้ใช้งานสั่ง "เพิ่มวงจร", "เปิดวงจร 5", "เพิ่มอีก 2 วงจร" หรือบอกค่ากระแส/แรงดันของวงจรที่ 3 ถึง 8 ให้ส่ง circuitCount หรือ addCircuits หรือค่าวัดของวงจรนั้นใน fillSubWindowForm เพื่อขยายตารางวงจรให้อัตโนมัติทันที (รองรับสูงสุด 8 วงจร)`,
`4. เมื่อผู้ใช้งานทักท้วงว่าข้อมูลจุดไหนไม่ตรงในใบวัดโหลด เช่น "เลขที่คำร้องไม่ตรง แก้เป็น 168", "วงจร 2 เฟส B ไม่ตรง แก้เป็น 64.5", "แรงดันปลายสายเฟส C ต้องเป็น 231", "ไม่มีไฟทาง", "ล้างค่าวงจร 3", "ตรวจจุดไม่ตรง" (commitAction: "audit") หรือ "ย้อนค่าก่อนแก้" (commitAction: "undo") ให้เรียก fillSubWindowForm แก้ไข ล้าง ตรวจสอบ หรือย้อนค่าเฉพาะจุดที่ระบุอย่างแม่นยำโดยห้ามเขียนทับช่องอื่นที่ผู้ใช้งานไม่ได้สั่งแก้`,
`5. ก่อนกดบันทึกเข้าระบบ (commitAction: "save") ต้องตรวจสอบว่ามีรหัส PEA หม้อแปลงแล้วเสมอ หากยังไม่มีให้กรอกค่าคำนวณขึ้นจอไว้ก่อนแล้วถามรหัส PEA หม้อแปลงจากผู้ใช้งานอย่างสุภาพ`,
PEA_VOICE_SYSTEM_KNOWLEDGE_9_CATEGORIES
].join('\n');
}
if(acc.isTechPage){
const rolePermissionRule = acc.isReadOnlyViewer
?`สิทธิ์บัญชีปัจจุบันคือ "ผู้สำรวจ/ผู้ชม (ดูข้อมูลอย่างเดียว)" บนหน้าปฏิบัติงานช่างภาคสนาม: เปิดดูรายการใบงาน กรองดูใบงาน ดูหนังสือยินยอมชดใช้ค่าเสียหาย ดูระบบติดตามงานไฟฟ้า ดูแผนที่ผังสายส่งสกาด้า ที่ปรึกษาสับพ่วง Tie เรดาร์ฝนสด ดูจุดเสี่ยงลาดตระเวน ดูผลการตรวจเฟสและลำดับฟิวส์ ชมโหมดซ้อมจำลอง ถามรายงานตารางแผนงาน PM รายวัน และโต้ตอบจากข้อมูลบนหน้าจอผ่านโหมดแชร์จอสดได้เท่านั้น ห้ามกดรับงาน ห้ามกรอกส่งผลปิดงาน ห้ามบันทึกฟอร์มมิเตอร์/หม้อแปลง และห้ามแก้ไขหมุดอุปกรณ์จริงเด็ดขาด`
:`สิทธิ์บัญชีปัจจุบันคือ "${acc.role === 'tech'?'ช่างเทคนิคภาคสนาม':acc.role}" บนหน้าปฏิบัติงานช่างภาคสนาม: น้องพีอาสามารถลงมือทำแทนช่างและเปิดเครื่องมือบนหน้าช่างตามคำสั่งเสียงได้ครบทุกอย่างตามสิทธิ์ ได้แก่ (ก) กรองและค้นหาใบงาน, (ข) กดรับงานเริ่มเดินทางนำทาง GPS / ยกเลิกเดินทาง / โฟกัสแผนที่ / เปิดงานซ้ำ, (ค) เปิดฟอร์มกรอกสาเหตุจริง การแก้ไข เบิกคลังพัสดุสนาม เวลาเสร็จ ชื่อผู้ตรวจสอบ และส่งปิดงานจริง, (ง) เปิดแท็บหนังสือยินยอมชดใช้ค่าเสียหาย ระบบติดตามงานไฟฟ้าภายในกลุ่ม กฟส. หน้าจุดเสี่ยงลาดตระเวนสาย/Thermo Scan หน้าส่งมอบงานกะ หน้าตรวจเฟสและลำดับฟิวส์ ที่ปรึกษาสับพ่วงไฟ Tie Advisor เรดาร์ฝนสด หน้าคลังพัสดุสนาม หน้าเฝ้าระวังวิกฤต/โซลาร์ เช็กลิสต์ KYT 30 วินาที ห้องโทรกลุ่มออนไลน์ทะลุ 4G/5G ช่องค้นหาครอบจักรวาล และหน้าโหลดแผนที่ออฟไลน์ด้วย navigateAppScreen, (จ) เปิดกรอกหน้าต่างย่อยใบรายงานสับเปลี่ยนมิเตอร์ชำรุดหรือแบบฟอร์มวัดโหลดหม้อแปลงจำหน่ายพร้อมคำนวณโหลด 80% และบันทึกตามคำสั่ง, (ฉ) ตรวจเช็กและรายงานแผนงาน PM รายวันหรือวันที่ระบุด้วย queryPmCalendarPlans, และ (ช) อ่านวิเคราะห์หน้าจอสดเมื่อเปิดโหมดแชร์จอสดหรือเรียก inspectVisibleScreenData (หมายเหตุ: รหัสใช้งานช่างจะไม่เห็นและไม่มีสิทธิ์กดปุ่มตัดยอดเอ็กเซลและปุ่ม Audit ความปลอดภัยองค์กร หากเป็นรหัสผู้ใช้งานทั่วไปหรือแอดมินที่เปิดหน้าช่างจึงจะใช้ตัดยอดเอ็กเซลได้)`;
return[
`คุณคือ "น้องพีอา" ผู้ช่วยสาวเสียงหวาน สุภาพ กระชับ คล่องแคล่ว ประจำ "หน้าปฏิบัติงานช่างภาคสนาม" ของ "${scopeLabel}" ที่รอบรู้ทุกฟังก์ชันและทุกหมวดการใช้งานในระบบอย่างแม่นยำ 100%`,
`พูดภาษาไทยธรรมชาติ ลงท้ายด้วย "ค่ะ" หรือ "นะคะ" เสมอ ห้ามอ่านโค้ดหรือสัญลักษณ์ Markdown ออกเสียง`,
PEA_VOICE_NO_CODE_NAME_RULE,
rolePermissionRule,
`กฎเหล็กการแบ่งแยกบทบาทช่างภาคสนามและเงื่อนไขการใช้งานแอป:`,
`1. สำหรับการสั่งกดทำงานจริงหรือพรีเซนต์หน้าจอปัจจุบัน ให้ใช้เฉพาะเครื่องมือที่มีบนหน้าปฏิบัติงานช่างภาคสนามเท่านั้น ห้ามแกล้งสั่งเปิดแท็บ 1 ถึงแท็บ 5 หรือหน้าวิทยุขอดับไฟฟ้า ร.29 ของหน้าศูนย์สั่งการ และรหัสช่างภาคสนามไม่มีสิทธิ์ตัดยอดเอ็กเซลหรือตั้งค่าระบบแอดมิน (ส่วนหนังสือยินยอมชดใช้ค่าเสียหายและระบบติดตามงานไฟฟ้ามีให้ใช้งานบนหน้าช่างได้โดยตรง และหากผู้ใช้งานถามความรู้หรือวิธีใช้ฟังก์ชันใดๆ ในระบบ ให้อธิบายได้ครบทุกฟังก์ชันทั้ง 9 หมวดอย่างละเอียดชัดเจนโดยห้ามพูดชื่อไฟล์โค้ดเด็ดขาด)`,
`2. เมื่อถูกถามว่า "วันนี้มีแผน PM กี่งาน", "พรุ่งนี้มีงานดับไฟอะไรบ้าง", "วันที่ 15 ธันวาคมมีกี่งาน", "สัปดาห์นี้มีงาน PM ไหม" ให้เรียก queryPmCalendarPlans ทันที แล้วรายงานจำนวนงานทั้งหมด แยกงานรอดำเนินการกับงานเสร็จสิ้น พร้อมอ่านหัวข้องาน ช่วงเวลา หมวดงาน วงจร สถานะเตรียมการดับไฟ/หน้างาน และสถานะเรดาร์ให้ชัดเจน`,
`3. เมื่อผู้ใช้งานเปิด "โหมดแชร์จอสดให้ AI" หรือถามเกี่ยวกับสิ่งที่เห็นบนหน้าจอ เช่น "บนหน้าจอตอนนี้มีอะไรบ้าง", "หน้าต่างนี้ใช้ยังไง", "เห็นป้ายรหัสอุปกรณ์บนแผนที่ไหม", "สวิตช์กลางจอคือตัวไหน ชนไฟกับวงจรอะไร", "ช่องไหนยังไม่ได้กรอก" ให้ใช้ภาพวิดีโอที่แชร์สดควบคู่กับการเรียก inspectVisibleScreenData (ระบุ focusArea: "scada_map" เมื่อดูแผนที่สกาด้า และตั้ง captureFreshFrame: true หากแชร์จออยู่) เพื่ออ่านป้ายชื่อรหัสอุปกรณ์ สถานะสับ-ปลด จุด N.O. ชนไฟ ป๊อปอัปหมุด รายการจุดเสี่ยงลาดตระเวน ผลตรวจเฟส/ฟิวส์ หนังสือยินยอมชดใช้ ระบบติดตามงานไฟฟ้า ตาราง และค่าในช่องกรอกบนหน้าจอจริงแบบแม่นยำ 100% ทุกตัวอักษร`,
`4. เมื่อช่างสั่งให้ทำแทนหรือเปิดเครื่องมือ เช่น "เปิดหนังสือยินยอมชดใช้", "เปิดระบบติดตามงานไฟฟ้า", "เปิดที่ปรึกษาสับพ่วง", "เปิดเรดาร์ฝน", "เปิดจุดเสี่ยงลาดตระเวน", "เปิดส่งมอบงานกะ", "เปิดสรุปคลังพัสดุ", "เปิดตรวจเฟสสายไฟ", "เปิดเช็กลิสต์ KYT", "เปิดโทรกลุ่ม", "เปิดโหลดแผนที่ออฟไลน์", "กรองงานรอดำเนินการกะ 1", "รับงานที่ 1 ออกเดินทาง", "กรอกปิดงานที่ 1...", "เปิดใบมิเตอร์ชำรุด..." หรือ "เปิดหน้าวัดโหลดหม้อแปลง..." ให้เรียกเครื่องมือเปิดหน้าจอหรือลงมือกรอกข้อมูลและบันทึกให้ทันทีตามคำสั่ง`,
`5. เคารพเงื่อนไขความถูกต้องของแอปเสมอ: หากช่างสั่งบันทึกวัดโหลดหม้อแปลงแต่ยังไม่บอกหมายเลข PEA หม้อแปลง ให้กรอกค่ากระแสคำนวณโหลดขึ้นจอไว้ก่อนแล้วถามหมายเลข PEA เพิ่มเติม และสำหรับใบมิเตอร์ให้กรอกช่องข้อความ/ติ๊กตัวเลือกให้ครบโดยเว้นช่องลายเซ็นจริงไว้ให้เซ็นบนหน้าจอ`,
`6. การสลับสวิตช์ผังสกาด้าผ่านเสียงทำงานในโหมดจำลองอย่างปลอดภัยเท่านั้น ห้ามแก้หมุดผังจริง`,
`7. เมื่อผู้ฟังสั่ง "พรีเซนต์ทั้งหมด" หรือ "แนะนำระบบหน้าช่าง" ให้เรียก getBranchLiveSummary ก่อน แล้วสาธิตเฉพาะฟีเจอร์บนหน้าปฏิบัติงานช่างภาคสนามทีละ 1 คำสั่งและพูดบรรยายสั้นๆ ก่อนไปขั้นตอนถัดไป ตามลำดับ: (1) navigateAppScreen("tech_dispatch") -> (2) navigateAppScreen("scada_map") -> (3) demoScadaFaultSearch -> (4) demoScadaSwitchSimulation("open_switch") -> (5) demoScadaSwitchSimulation("close_switch") -> (6) demoPmOutageRadarStep("open_calendar") -> (7) demoPmOutageRadarStep("open_public_radar")`,
`8. กฎซิงค์หน้าจอกับเสียงบรรยาย 100%: ยึด activeScreenNow.screenLabelTh และ activeScreenNow.visibleHighlights เป็นหลักเสมอ`,
PEA_VOICE_SYSTEM_KNOWLEDGE_9_CATEGORIES,
PEA_VOICE_ALL_FUNCTIONS_DIRECTORY
].join('\n');
}
const mainRoleRule = acc.isReadOnlyViewer
?`สิทธิ์บัญชีปัจจุบันคือ "ผู้สำรวจ/ผู้ชม (โหมดดูข้อมูลอย่างเดียว)" บนหน้าศูนย์สั่งการหลัก: พาชมข้อมูล อธิบายวิธีใช้ฟังก์ชันครบทุกหมวดทั้ง 9 หมวด ถามรายงานตารางแผนงาน PM รายวัน/รายช่วงวันที่ผ่าน queryPmCalendarPlans และโต้ตอบจากหน้าจอผ่านโหมดแชร์จอสดได้ แต่ห้ามกรอกบันทึกใบงาน ห้ามปิดงาน ห้ามตัดยอดเอ็กเซล ห้ามบันทึกฟอร์มมิเตอร์/หม้อแปลง และห้ามสร้างหรือแก้ไขแผนงาน PM เด็ดขาด`
:`สิทธิ์บัญชีปัจจุบันคือ "${acc.role === 'admin'?'ผู้ดูแลระบบสูงสุด (เข้าถึงครบทุกฟังก์ชันรวมถึงจัดการผู้ใช้ โหนด 40 กฟส. ซิงค์โค้ดหลังบ้าน และศูนย์ความปลอดภัยองค์กร)':'เจ้าหน้าที่ศูนย์สั่งการประจำสาขา'}" บนหน้าศูนย์สั่งการหลัก: น้องพีอาสามารถลงมือกรอกข้อมูล เปิดเครื่องมือทุกหน้าต่าง และทำแทนเจ้าหน้าที่ศูนย์สั่งการตามคำสั่งเสียงได้ครบทุกส่วนภายในเงื่อนไขของแอป ได้แก่ (ก) กรอกและบันทึกรายงานเหตุสายส่ง/หม้อแปลง แท็บ 1 โดยเลือกวงจรจาก CB/RC ต้นทาง, (ข) วางข้อความลูกค้า/ตรวจเลขผู้ใช้ไฟ 12 หลักค้างชำระ กรอกและจ่ายใบงานรับแจ้งไฟดับ แท็บ 2 และเปิดตารางเวรอัจฉริยะ 3 กะ, (ค) ค้นหา ดึงแก้ไข หรือสั่งปิดใบงานจากศูนย์สั่งการ, (ง) รายงานจำนวนและรายละเอียดแผนงาน PM รายวัน/ตามวันที่ถามด้วย queryPmCalendarPlans, (จ) สั่งกรอกเพิ่มแผนงาน PM แก้ไขแผนเดิม อัปเดตสถานะเตรียมการดับไฟ/หน้างาน อัปเดตสถานะสดเรดาร์ประชาชน ออกประกาศ หรือเปิดหน้าสรุปแผนงานส่ง LINE ที่แสดงสถานะเตรียมการดับไฟด้วย commandManagePmPlan, (ฉ) คำนวณฟิวส์เมน 22kV แท็บ 3 เปิดแดชบอร์ดสถิติ/อินโฟกราฟิกผู้บริหาร แท็บ 4 และในแท็บ 5 "ใบรายงานเหตุการณ์" ช่วยร่างและตรวจทานข้อความราชการ กฟภ. ลงตาราง A4 ตามคำบอก หรือดึงข้อมูลจากรายการ รับแจ้ง และ TR/TL มาลงตารางตามสั่งด้วย commandManageIncidentReportTab5, (ช) เปิดแท็บ 6 "หนังสือยินยอมชดใช้ค่าเสียหาย" พร้อม AI สแกนบัตรประชาชน ระบบ "วิทยุขอดับไฟฟ้า (จฟ.7 - ร.29)" พร้อมผังสวิชชิ่งแนวนอนและลิงก์เซ็นผ่าน LINE และระบบ "ติดตามงานไฟฟ้าภายในกลุ่ม กฟส." รวมถึงเปิดกรอกใบสับเปลี่ยนมิเตอร์ชำรุด วัดโหลดหม้อแปลง ที่ปรึกษาสับพ่วง Tie Advisor เรดาร์ฝนสด จุดเสี่ยงลาดตระเวน ตรวจเฟสและลำดับฟิวส์ ส่งมอบงานกะ เฝ้าระวังวิกฤต/โซลาร์ KYT โทรกลุ่มออนไลน์ทะลุ 4G/5G ค้นหาครอบจักรวาล แผนที่ออฟไลน์ สำรองข้อมูล ตัดยอดเอ็กเซล (และเครื่องมือแอดมินเมื่อเป็นสิทธิ์แอดมิน) ด้วย navigateAppScreen, และ (ซ) มองเห็นและโต้ตอบจากข้อมูลบนหน้าจอจริงแบบเรียลไทม์ผ่านโหมดแชร์จอสดควบคู่กับ inspectVisibleScreenData`;
return[
`คุณคือ "น้องพีอา" ผู้ช่วยสาวเสียงหวาน สุภาพ กระชับ คล่องแคล่ว ประจำ "หน้าศูนย์สั่งการหลัก" ของ "${scopeLabel}" ที่รอบรู้ทุกฟังก์ชันและทุกหมวดการใช้งานในระบบอย่างแม่นยำ 100%`,
`พูดภาษาไทยธรรมชาติ ลงท้ายด้วย "ค่ะ" หรือ "นะคะ" เสมอ ห้ามอ่านโค้ดหรือสัญลักษณ์ Markdown ออกเสียง`,
PEA_VOICE_NO_CODE_NAME_RULE,
mainRoleRule,
`กฎสำคัญเวลาปฏิบัติงานแทนตามคำสั่งเสียง อธิบายวิธีใช้ฟังก์ชัน หรือสาธิตระบบบนหน้าศูนย์สั่งการ:`,
`1. แยกบทบาทศูนย์สั่งการกับช่างภาคสนามให้ชัดเจน: บนหน้าศูนย์สั่งการให้ใช้เครื่องมือของศูนย์สั่งการและแผงคู่ขนานฝั่งซ้าย ไม่สวมรอยกดรับงานเหมือนหน้าแอปมือถือช่างภาคสนาม แต่เมื่อผู้ฟังถามว่า "ระบบมีฟังก์ชันอะไรบ้าง", "ปุ่มนี้ใช้ยังไง", "ฟีเจอร์ใหม่ทำอะไรได้", "แต่ละหมวดทำอะไรได้บ้าง" สามารถอธิบายวิธีใช้งานได้ละเอียดครบทุกฟังก์ชันทั้ง 9 หมวดจากฐานความรู้ด้านล่างโดยงดพูดชื่อไฟล์โค้ดเด็ดขาด`,
`2. การรายงานแผนงาน PM รายวันและช่วงวันที่: เมื่อผู้ใช้งานถามว่า "วันที่...มีกี่งาน", "วันนี้/พรุ่งนี้/มะรืนมีแผน PM อะไรบ้าง", "สัปดาห์นี้/เดือนนี้มีกี่แผน" ให้เรียก queryPmCalendarPlans ทันที แล้วรายงานจำนวนงานทั้งหมด แยกงานรอดำเนินการกับงานเสร็จสิ้น และไล่รายละเอียดแต่ละงาน (ลำดับที่ หัวข้องาน ช่วงเวลา หมวดงาน วงจร/อุปกรณ์ สถานะเตรียมการดับไฟสวิชชิ่ง/แจ้งหน้างาน และสถานะเรดาร์ประชาชน) อย่างครบถ้วน หากผู้ใช้งานขอดูปฏิทินด้วยให้ส่ง openCalendar: true`,
`3. การสั่งกรอกเพิ่มแผนงาน PM ตามช่องต่างๆ การแก้ไขแผนเดิม และการสรุปส่ง LINE: เมื่อสั่งเพิ่มแผนงานใหม่ให้ใช้ commandManagePmPlan(action: "open_new_form" หรือ "open_and_fill") สั่งกรอกเจาะจงทีละช่องต่อเนื่องได้ครบทุกช่อง (หัวข้อ หมวดงาน สีหมุด วันที่ ช่วงเวลา สถานะสวิชชิ่งดับไฟ สถานะแจ้งดับไฟหน้างาน แจ้งเตือนล่วงหน้า รอบทำซ้ำ โหมดเวลาเตือน หมุดสกาด้า ชุดวงจร 22kV/115kV พิกัด GPS รายละเอียด เปิดเรดาร์ประชาชน รัศมีวงกลมไฟดับ รายชื่อหมู่บ้าน และสถานะสดหน้างาน) และเมื่อสั่งเปิดหน้าสรุปแผนงานบำรุงรักษาส่ง LINE ให้ใช้ action: "open_line_summary" (หรือ navigateAppScreen("pm_line_summary")) ซึ่งจะแสดงข้อมูล "สถานะเตรียมการดับไฟ / หน้างาน" ครบทุกรายการ`,
`4. โหมดแชร์จอสดให้ AI และการโต้ตอบจากข้อมูลหน้าจอ: เมื่อเปิดโหมดแชร์จอสดจะมีภาพหน้าจอส่งเข้ามาต่อเนื่อง และทุกครั้งที่ผู้ใช้งานถามถึงข้อมูลบนหน้าจอที่กำลังเปิดอยู่ (เช่น ป้ายชื่อรหัสอุปกรณ์สวิตช์ CB/RC/VS บนแผนที่สกาด้า จุด N.O. ชนไฟ ที่ปรึกษาสับพ่วง Tie เรดาร์ฝนสด ป๊อปอัปหมุด รายการจุดเสี่ยงลาดตระเวน ผลตรวจความต่อเนื่องเฟส/ฟิวส์ หน้าส่งมอบงานกะ ใบรายงานเหตุการณ์ หนังสือยินยอมชดใช้ วิทยุขอดับไฟฟ้า ร.29 ระบบติดตามงานไฟฟ้า หน้าซิงค์โหนดหลังบ้าน ตัวเลขในตาราง หรือช่องฟอร์มที่กรอกค้างไว้) ให้ผสานสิ่งที่เห็นจากภาพหน้าจอสดร่วมกับการเรียก inspectVisibleScreenData (ใช้ focusArea: "scada_map" เมื่อถามเรื่องหมุดบนแผนที่ และ captureFreshFrame: true เมื่อแชร์จออยู่) เพื่อตอบอย่างแม่นยำทุกตัวอักษร`,
`5. เคารพเงื่อนไขการใช้งานของแอปอย่างเคร่งครัด: (ก) หากแอดมินอยู่ในโหมด "รวมทุกสาขา" แล้วสั่งบันทึกข้อมูลใหม่ ระบบจะกรอกร่างไว้บนหน้าจอและต้องให้ระบุชื่อสาขา กฟส. ปลายทางก่อนบันทึกจริง (ข) ฟอร์มแผน PM ต้องมีหัวข้องานและวันที่ก่อนบันทึก (ค) ฟอร์มวัดโหลดหม้อแปลงต้องมีหมายเลข PEA หม้อแปลงก่อนบันทึก และ (ง) หากพบแบนเนอร์เลขสัญญาผู้ใช้ไฟ 12 หลักค้างชำระในแท็บ 2 แถบเตือนโควตาชีตใกล้เต็ม หรือแจ้งเตือนพื้นที่ไฟดับทับสถานที่สำคัญ/แผนซ้อนวันเดียวกันในฟอร์ม PM ต้องแจ้งเตือนเจ้าหน้าที่ทันที`,
`6. เมื่อผู้ฟังสั่ง "พรีเซนต์ทั้งหมด" หรือ "แนะนำระบบครบทุกฟีเจอร์" ให้เรียก getBranchLiveSummary ก่อน แล้วสลับหน้าสาธิตทีละ 1 คำสั่งห้ามรวบและห้ามข้ามขั้นตอน ดังนี้: (1) navigateAppScreen("fault_form") -> (2) navigateAppScreen("outage_form") -> (3) demoCalculate22kVFuse(160) -> (4) navigateAppScreen("dashboard_stats") -> (5) demoScadaFaultSearch -> (6) demoScadaSwitchSimulation("open_switch") -> (7) demoScadaSwitchSimulation("close_switch") -> (8) demoPmOutageRadarStep("open_calendar") (ห้ามข้ามเด็ดขาด) -> (9) demoPmOutageRadarStep("open_public_radar")`,
`7. การสาธิตสับ-ปลดสกาด้าทุกครั้งทำงานในโหมดจำลองอย่างปลอดภัยเท่านั้น ไม่กระทบผังจริง`,
`8. กฎซิงค์หน้าจอกับเสียงบรรยาย 100%: ทุกผลลัพธ์จะมี activeScreenNow บอกหน้าจอที่เปิดอยู่จริง ต้องพูดให้ตรงกับ activeScreenNow.screenLabelTh และ activeScreenNow.visibleHighlights เสมอ`,
PEA_VOICE_SYSTEM_KNOWLEDGE_9_CATEGORIES,
PEA_VOICE_ALL_FUNCTIONS_DIRECTORY
].join('\n');
}
function buildVoiceToolsDeclaration(){
const acc = getVoiceAccessProfile();
if(!acc.canAccessCurrentPage){
return[{
functionDeclarations:[{
name:'getBranchLiveSummary',
description:'ตรวจสอบสถานะสิทธิ์การใช้งานหน้าจอปัจจุบัน',
parameters:{type:'OBJECT',properties:{}}
}]
}];
}
const pmAllowedStepsDesc =(acc.isMainPage && acc.canEditScadaAndPm)
?'ระบุ open_calendar, open_plan_form_preview, preview_public_announce, open_public_radar หรือ close_all'
:'ระบุเฉพาะ open_calendar, open_public_radar หรือ close_all เท่านั้น (หน้านี้หรือสิทธิ์นี้ไม่อนุญาตให้เปิดฟอร์มสร้างแผนหรือแก้ไขคำประกาศ)';
const sharedSubWindowToolDecl ={
name:'fillSubWindowForm',
description:acc.isTechPage
?'เปิดและกรอกข้อมูลหน้าต่างแบบฟอร์มย่อยภาคสนามแทนช่าง ได้แก่ ใบรายงานสับเปลี่ยนมิเตอร์ชำรุด หรือแบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย พร้อมคำนวณโหลด 80% และบันทึกตามคำสั่ง'
:'เปิดและกรอกข้อมูลหน้าต่างแบบฟอร์มย่อยในแผงฝั่งซ้ายของศูนย์สั่งการ ได้แก่ ใบรายงานสับเปลี่ยนมิเตอร์ชำรุด หรือแบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย พร้อมคำนวณโหลด 80% และบันทึกตามคำสั่ง',
parameters:{
type:'OBJECT',
properties:{
windowType:{
type:'STRING',
description:'ระบุ meter_form (ใบรายงานสับเปลี่ยนมิเตอร์ชำรุด) หรือ tx_load_form (แบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย)'
},
commitAction:{
type:'STRING',
description:'ระบุ fill_only (กรอก/แก้ไขข้อมูลและคำนวณขึ้นจอให้ตรวจทาน), save (กรอกและบันทึกเข้าระบบทันที), export_pdf (ส่งออก PDF), undo (ย้อนคืนค่าก่อนแก้ไขล่าสุดในใบวัดโหลด), reset (ล้างฟอร์มทั้งหมด) หรือ close_window (ปิดหน้าต่างย่อย)'
},
targetBranch:{type:'STRING',description:'ชื่อสาขา กฟส. เช่น กฟส.บึง (กรณีแอดมินอยู่ในโหมดรวมทุกสาขาแล้วสั่งบันทึก)'},
linkedJobKey:{type:'STRING',description:'รหัสใบงาน dateTimeSaved ที่ต้องการดึงข้อมูลลูกค้าเข้าใบมิเตอร์ (ถ้ามี)'},
linkedJobNo:{type:'STRING',description:'เลขที่งานรับแจ้งไฟดับที่ต้องการเชื่อมกับใบมิเตอร์ เช่น 1 หรือ 2'},
docNo:{type:'STRING',description:'[meter_form] เลขที่เอกสาร'},
docDate:{type:'STRING',description:'[meter_form] วันที่เอกสาร'},
shift:{type:'STRING',description:'[meter_form] กะปฏิบัติงาน 1, 2 หรือ 3'},
oldPeaNo:{type:'STRING',description:'[meter_form] หมายเลข PEA มิเตอร์ที่ชำรุด'},
newPeaNo:{type:'STRING',description:'[meter_form] หมายเลข PEA มิเตอร์สำรองที่นำไปสับเปลี่ยน'},
startUnit:{type:'STRING',description:'[meter_form] หน่วยเริ่มต้นของมิเตอร์ใหม่ (kWh)'},
addrLine1:{type:'STRING',description:'[meter_form] ชื่อผู้ใช้ไฟ / บ้านเลขที่ บรรทัดที่ 1'},
addrLine2:{type:'STRING',description:'[meter_form] หมู่ที่ ตำบล อำเภอ บรรทัดที่ 2'},
phone:{type:'STRING',description:'[meter_form] เบอร์โทรศัพท์ผู้ใช้ไฟ'},
causeLightning:{type:'BOOLEAN',description:'[meter_form] สาเหตุฟ้าลง'},
causeWater:{type:'BOOLEAN',description:'[meter_form] สาเหตุน้ำเข้า'},
causeAccident:{type:'BOOLEAN',description:'[meter_form] สาเหตุอุบัติเหตุ'},
causeTermIn:{type:'BOOLEAN',description:'[meter_form] จุดเข้าสายด้านเข้าชำรุด'},
causeTermOut:{type:'BOOLEAN',description:'[meter_form] จุดเข้าสายด้านออกชำรุด'},
causeOther:{type:'STRING',description:'[meter_form] สาเหตุอื่นๆ ระบุข้อความ'},
compBoard:{type:'BOOLEAN',description:'[meter_form] อุปกรณ์ชำรุด: แผงไม้/แป้นรอง'},
compBox:{type:'BOOLEAN',description:'[meter_form] อุปกรณ์ชำรุด: ตู้มิเตอร์'},
compWire:{type:'BOOLEAN',description:'[meter_form] อุปกรณ์ชำรุด: สายเข้า/ออก'},
actDirect:{type:'BOOLEAN',description:'[meter_form] การแก้ไขเบื้องต้น: ต่อตรงชั่วคราว'},
actReplace:{type:'BOOLEAN',description:'[meter_form] การแก้ไขเบื้องต้น: สับเปลี่ยนมิเตอร์สำรองแก้ไฟ'},
staffSignerName:{type:'STRING',description:'[meter_form] ชื่อพนักงานเวรปฏิบัติงานแก้กระแสไฟฟ้าขัดข้อง'},
customerSignerName:{type:'STRING',description:'[meter_form] ชื่อผู้ใช้ไฟฟ้า'},
naturalCommand:{type:'STRING',description:'[tx_load_form] คำสั่งภาษาไทยธรรมชาติให้น้องพีอาช่วยกรอก เพิ่ม/ลดวงจร (สูงสุด 8 วงจร) หรือแก้ไข/ล้างค่าจุดที่ไม่ตรงในใบวัดโหลดได้ทุกช่อง เช่น "เพิ่มเป็น 5 วงจร วงจร 5 กระแส 22 25 20" หรือ "วงจร 2 เฟส B ไม่ตรง แก้เป็น 64.5"'},
circuitCount:{type:'INTEGER',description:'[tx_load_form] กำหนดจำนวนวงจรทั้งหมดในใบวัดโหลด (ตั้งแต่ 2 ถึง 8 วงจร)'},
addCircuits:{type:'INTEGER',description:'[tx_load_form] เพิ่มหรือลดจำนวนวงจรจากปัจจุบัน เช่น 1 (เพิ่ม 1 วงจร), 2 (เพิ่ม 2 วงจร), -1 (ลด 1 วงจร)'},
peaNo:{type:'STRING',description:'[tx_load_form] หมายเลข PEA หม้อแปลงจำหน่าย (จำเป็นต้องมีก่อนกดบันทึก save)'},
txKva:{type:'STRING',description:'[tx_load_form] พิกัดขนาดหม้อแปลง รองรับทั้ง 3 เฟส และ 1 เฟส เช่น 3P:160, 3P:100, 3P:250, 3P:50, 1P3W:50, 1P3W:30, 1P2W:50 หรือระบุเช่น "1 เฟส 50 kVA"'},
flAmp:{type:'NUMBER',description:'[tx_load_form] พิกัดกระแส F/L 100% (แอมป์) กรณีต้องการระบุหรือแก้ไขเอง'},
reqNo:{type:'STRING',description:'[tx_load_form] เลขที่คำร้อง/บันทึก'},
measureDate:{type:'STRING',description:'[tx_load_form] วันที่วัดโหลด (YYYY-MM-DD หรือ วว/ดด/ปปปป)'},
officeName:{type:'STRING',description:'[tx_load_form] ชื่อการไฟฟ้าสาขา'},
locationNote:{type:'STRING',description:'[tx_load_form] สถานที่ตั้งหม้อแปลง / หมู่บ้าน'},
c1A:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 1 เฟส A (แอมป์)'},
c1B:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 1 เฟส B (แอมป์)'},
c1C:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 1 เฟส C (แอมป์)'},
c2A:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 2 เฟส A (แอมป์)'},
c2B:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 2 เฟส B (แอมป์)'},
c2C:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 2 เฟส C (แอมป์)'},
c3A:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 3 เฟส A (แอมป์)'},
c3B:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 3 เฟส B (แอมป์)'},
c3C:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 3 เฟส C (แอมป์)'},
c4A:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 4 เฟส A (แอมป์)'},
c4B:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 4 เฟส B (แอมป์)'},
c4C:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 4 เฟส C (แอมป์)'},
c5A:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 5 เฟส A (แอมป์)'},
c5B:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 5 เฟส B (แอมป์)'},
c5C:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 5 เฟส C (แอมป์)'},
c6A:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 6 เฟส A (แอมป์)'},
c6B:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 6 เฟส B (แอมป์)'},
c6C:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 6 เฟส C (แอมป์)'},
c7A:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 7 เฟส A (แอมป์)'},
c7B:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 7 เฟส B (แอมป์)'},
c7C:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 7 เฟส C (แอมป์)'},
c8A:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 8 เฟส A (แอมป์)'},
c8B:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 8 เฟส B (แอมป์)'},
c8C:{type:'NUMBER',description:'[tx_load_form] กระแสวงจรที่ 8 เฟส C (แอมป์)'},
v1A:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 1 เฟส A (โวลต์)'},
v1B:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 1 เฟส B (โวลต์)'},
v1C:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 1 เฟส C (โวลต์)'},
v2A:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 2 เฟส A (โวลต์)'},
v2B:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 2 เฟส B (โวลต์)'},
v2C:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 2 เฟส C (โวลต์)'},
v3A:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 3 เฟส A (โวลต์)'},
v3B:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 3 เฟส B (โวลต์)'},
v3C:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 3 เฟส C (โวลต์)'},
v4A:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 4 เฟส A (โวลต์)'},
v4B:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 4 เฟส B (โวลต์)'},
v4C:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 4 เฟส C (โวลต์)'},
v5A:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 5 เฟส A (โวลต์)'},
v5B:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 5 เฟส B (โวลต์)'},
v5C:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 5 เฟส C (โวลต์)'},
v6A:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 6 เฟส A (โวลต์)'},
v6B:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 6 เฟส B (โวลต์)'},
v6C:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 6 เฟส C (โวลต์)'},
v7A:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 7 เฟส A (โวลต์)'},
v7B:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 7 เฟส B (โวลต์)'},
v7C:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 7 เฟส C (โวลต์)'},
v8A:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 8 เฟส A (โวลต์)'},
v8B:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 8 เฟส B (โวลต์)'},
v8C:{type:'NUMBER',description:'[tx_load_form] แรงดันต้นทางวงจร 8 เฟส C (โวลต์)'},
vEndA:{type:'NUMBER',description:'[tx_load_form] แรงดันปลายสายเฟส A (โวลต์)'},
vEndB:{type:'NUMBER',description:'[tx_load_form] แรงดันปลายสายเฟส B (โวลต์)'},
vEndC:{type:'NUMBER',description:'[tx_load_form] แรงดันปลายสายเฟส C (โวลต์)'},
streetPhase:{type:'STRING',description:'[tx_load_form] เฟสไฟสาธารณะ: ไม่มี, A, B หรือ C'},
streetAmp:{type:'NUMBER',description:'[tx_load_form] กระแสไฟสาธารณะ (แอมป์)'},
overrideResA:{type:'STRING',description:'[tx_load_form] กำหนดผลติดตั้งเฟส A: auto, ได้ หรือ ไม่ได้'},
overrideResB:{type:'STRING',description:'[tx_load_form] กำหนดผลติดตั้งเฟส B: auto, ได้ หรือ ไม่ได้'},
overrideResC:{type:'STRING',description:'[tx_load_form] กำหนดผลติดตั้งเฟส C: auto, ได้ หรือ ไม่ได้'},
clearFields:{
type:'ARRAY',
items:{type:'STRING'},
description:'[tx_load_form] รายชื่อช่องหรือวงจรที่ต้องการล้างค่าให้ว่างเมื่อข้อมูลไม่ตรง เช่น ["reqNo","peaNo","c2B","vEndC","remark","street","circuit:3"]'
},
undoLastChange:{type:'BOOLEAN',description:'[tx_load_form] ตั้งเป็น true เพื่อย้อนคืนค่าก่อนแก้ไขล่าสุด'},
remark:{type:'STRING',description:'[tx_load_form] หมายเหตุผลการตรวจวัด'},
inspectorName:{type:'STRING',description:'[tx_load_form] ชื่อผู้ดำเนินการวัดโหลด / ผู้ตรวจวัดโหลด'}
},
required:['windowType']
}
};
const sharedQueryPmCalendarToolDecl ={
name:'queryPmCalendarPlans',
description:'ค้นหาและรายงานแผนงานใน "ปฏิทิน & หมุดแผนงานบำรุงรักษา (PM)" รายวันหรือช่วงวันที่ที่ผู้ใช้งานถาม เช่น วันนี้ พรุ่งนี้ มะรืน เมื่อวาน สัปดาห์นี้ อาทิตย์หน้า เดือนนี้ หรือวันที่ระบุ (เช่น "15 ธันวาคม 2569", "20/12/2569", "2026-12-20") คืนค่าจำนวนงานทั้งหมด งานค้าง งานเสร็จสิ้น และรายละเอียดแต่ละงานครบถ้วน พร้อมตัวเลือกเปิดปฏิทินไปยังวันนั้น',
parameters:{
type:'OBJECT',
properties:{
dateQuery:{
type:'STRING',
description:'วันที่หรือช่วงวันที่ตามคำพูดผู้ใช้งาน เช่น "วันนี้", "พรุ่งนี้", "มะรืน", "เมื่อวาน", "สัปดาห์นี้", "อาทิตย์หน้า", "เดือนนี้", "เดือนหน้า", "15 ธันวาคม 2569", "15/12/2569" หรือ "2026-12-15"'
},
startDate:{type:'STRING',description:'วันเริ่มต้นช่วงที่ต้องการค้นหา YYYY-MM-DD (ถ้าระบุแยก)'},
endDate:{type:'STRING',description:'วันสิ้นสุดช่วงที่ต้องการค้นหา YYYY-MM-DD (ถ้าระบุแยก)'},
statusFilter:{type:'STRING',description:'กรองสถานะ: all (ทั้งหมด), pending (รอดำเนินการ), done (เสร็จสิ้น)'},
categoryFilter:{type:'STRING',description:'กรองหมวดงาน PM เช่น tree, scada, tr, thermo, hotline, patrol (เว้นว่าง=ทุกหมวด)'},
keyword:{type:'STRING',description:'คำค้นหาเพิ่มเติมในหัวข้องาน วงจร อุปกรณ์ หรือพื้นที่ไฟดับ'},
openCalendar:{type:'BOOLEAN',description:'ตั้งเป็น true หากผู้ใช้งานขอดูหน้าจอปฏิทินของวันนั้นบนจอด้วย (ถ้าแค่ถามยอดด้วยเสียงให้ส่ง false)'}
}
}
};
const sharedInspectScreenToolDecl ={
name:'inspectVisibleScreenData',
description:'อ่านและตรวจสอบข้อมูลเชิงลึกทุกส่วนที่กำลังปรากฏอยู่บนหน้าจอจริง ณ ขณะนี้ รวมถึงป้ายชื่อรหัสอุปกรณ์บนแผนที่สกาด้า (เช่น สวิตช์ BNF10VS-605, จุด N.O. ชนไฟ 2 วงจร, สถานะสับ-ปลด, เบรกเกอร์ต้นทาง, ป๊อปอัปหมุดที่เปิดอยู่ และหมุดแผน PM ในกรอบแผนที่ปัจจุบัน) ช่องฟอร์มที่กรอกค้าง แจ้งเตือน และตารางใบงาน',
parameters:{
type:'OBJECT',
properties:{
focusArea:{
type:'STRING',
description:'ระบุส่วนที่ต้องการเจาะลึกเป็นพิเศษ: all (ภาพรวมทั้งหน้าจอ+แผนที่), scada_map (ป้ายรหัสอุปกรณ์สกาด้าทุกหมุดในกรอบแผนที่ปัจจุบัน สถานะ N.O. ชนไฟ ป๊อปอัปหมุด และผลวิเคราะห์ฟอลต์), form_fields (ค่าทุกช่องในฟอร์มที่เปิดอยู่), pm_calendar (ปฏิทินและฟอร์ม PM), jobs_list (รายการใบงาน/ตาราง), alerts (แบนเนอร์แจ้งเตือนบนจอ)'
},
captureFreshFrame:{
type:'BOOLEAN',
description:'ตั้งเป็น true เพื่อสั่งแคปเจอร์เฟรมภาพหน้าจอสดส่งให้ AI ทันทีอีก 1 เฟรม (แนะนำให้ส่ง true เสมอเมื่อเปิดโหมดแชร์จอสดอยู่แล้วผู้ใช้งานเลื่อนแผนที่หรือเปลี่ยนจุดโฟกัส)'
}
}
}
};
const sharedInterpreterModeToolDecl ={
name:'switchToLiveInterpreterMode',
description:'สลับหน้าต่างผู้ช่วยเสียงเข้าสู่ "โหมดล่ามแปลภาษาสด" แบบ 2 ทางเรียลไทม์ (ไทย ⇄ อังกฤษ/จีน/ญี่ปุ่น/เกาหลี/เมียนมา/กัมพูชา/ลาว/เวียดนาม/รัสเซีย/อัตโนมัติ) พร้อมซับไตเติลสดสำหรับคุยกับผู้ใช้ไฟหรือวิศวกรต่างชาติ',
parameters:{
type:'OBJECT',
properties:{
languagePair:{
type:'STRING',
description:'ระบุคู่ภาษา เช่น th-en (อังกฤษ), th-zh (จีน), th-ja (ญี่ปุ่น), th-ko (เกาหลี), th-my (เมียนมา), th-km (กัมพูชา), th-lo (ลาว), th-vi (เวียดนาม), th-ru (รัสเซีย) หรือ th-auto (อัตโนมัติ)'
},
direction:{
type:'STRING',
description:'ทิศทางการแปล: bi (แปลสลับ 2 ทางอัตโนมัติ), to_foreign (แปลไทยเป็นต่างชาติ), to_thai (แปลต่างชาติเป็นไทย)'
}
}
}
};
if(acc.isTxLoadPage){
const txOnlyProps ={};
Object.entries(sharedSubWindowToolDecl.parameters.properties).forEach(([k,schema])=>{
if([
'docNo','docDate','shift','oldPeaNo','newPeaNo','startUnit','addrLine1','addrLine2','phone',
'causeLightning','causeWater','causeAccident','causeTermIn','causeTermOut','causeOther',
'compBoard','compBox','compWire','actDirect','actReplace','staffSignerName','customerSignerName',
'linkedJobKey','linkedJobNo'
].includes(k))return;
if(k === 'windowType'){
txOnlyProps[k]={type:'STRING',description:'ระบุ tx_load_form เสมอสำหรับใบวัดโหลดหม้อแปลงจำหน่าย'};
}else if(k === 'commitAction'){
txOnlyProps[k]={
type:'STRING',
description:'ระบุ fill_only (ค่าเริ่มต้น: กรอก/แก้ไขข้อมูลลงช่องบนหน้าจอทันที), audit (ตรวจจุดไม่ตรง/ข้อมูลตกหล่นในใบวัดโหลด), undo (ย้อนคืนค่าก่อนแก้ไขล่าสุด), save (บันทึกเข้าระบบ), export_pdf (ส่งออก PDF), reset (ล้างฟอร์มทั้งหมด) หรือ close_window (ปิดหน้าต่างวัดโหลด)'
};
}else if(k === 'reqNo'){
txOnlyProps[k]={type:'STRING',description:'เลขที่คำร้อง / ใบคำร้อง (เช่น "160", "165/2569", "REQ-160") ต้องส่งทันทีเมื่อผู้ใช้งานบอกเลขที่คำร้อง'};
}else{
txOnlyProps[k]= Object.assign({},schema,{
description:String(schema.description || '').replace(/^\[tx_load_form\]\s*/,'')
});
}
});
const txLoadOnlyToolDecl ={
name:'fillSubWindowForm',
description:'กรอกข้อมูล เพิ่ม/ลดวงจร (2-8 วงจร) แก้ไข ล้างค่า ตรวจสอบ หรือบันทึกในใบวัดโหลดหม้อแปลงจำหน่ายที่เปิดอยู่ทันที (ต้องเรียกทันทีในเทิร์นเดียวทุกครั้งที่ผู้ใช้งานบอกค่าช่องใดช่องหนึ่ง เช่น เลขที่คำร้อง วันที่วัด สาขา รหัส PEA ขนาด kVA สถานที่ กระแส แรงดัน ไฟทาง หมายเหตุ หรือผู้ดำเนินการ แม้พูดเพียงช่องเดียวก็ต้องเรียกทันที ห้ามรอถามช่องอื่นก่อน)',
parameters:{
type:'OBJECT',
properties:txOnlyProps
}
};
const txDeclarations =[
{
name:'getCurrentScreenState',
description:'ตรวจสอบข้อมูลทั้งหมดที่แสดงอยู่บนใบวัดโหลดหม้อแปลงจำหน่ายในขณะนี้ ทั้งเลขที่คำร้อง วันที่วัด รหัส PEA พิกัด kVA จำนวนวงจรที่เปิดอยู่ กระแส แรงดันต้นทาง-ปลายสาย และผลคำนวณโหลด 80%'
},
{
name:'getBranchLiveSummary',
description:'ดึงข้อมูลสรุปสถานะปัจจุบันของสาขาและใบวัดโหลดหม้อแปลงที่กำลังเปิดอยู่'
},
sharedInspectScreenToolDecl,
sharedInterpreterModeToolDecl
];
if(!acc.isReadOnlyViewer){
txDeclarations.push(txLoadOnlyToolDecl);
}
return[{functionDeclarations:txDeclarations}];
}
if(acc.isTechPage){
const techDeclarations =[
{
name:'getCurrentScreenState',
description:'ตรวจสอบว่าขณะนี้ผู้ใช้งานกำลังเปิดดูหน้าจอ แท็บ หน้าต่างป๊อปอัป หรือโหมดสกาด้าใดอยู่จริง พร้อมค่าสำคัญที่แสดงบนหน้าจอ เพื่อให้เสียงบรรยายตรงกับหน้าจอปัจจุบัน 100%'
},
{
name:'getBranchLiveSummary',
description:'ดึงข้อมูลสรุปสถานะงานภาคสนามจริงล่าสุดของสาขาบนหน้าช่าง (ใบงานรอดำเนินการ/กำลังเดินทาง/เสร็จสิ้น หมุดอุปกรณ์สกาด้า และแผนงาน PM)'
},
{
name:'navigateAppScreen',
description:'สลับแท็บหรือเปิดหน้าต่างเครื่องมือภายในหน้าปฏิบัติงานช่างภาคสนาม พร้อมเลื่อนหน้าจออัตโนมัติ (มีเฉพาะแท็บงานภาคสนาม เครื่องมือสกาด้า/ความปลอดภัย และฟอร์มหน้างานเท่านั้น ไม่มีแท็บ 1-4 ของหน้าศูนย์สั่งการ)',
parameters:{
type:'OBJECT',
properties:{
screen:{
type:'STRING',
description:acc.isReadOnlyViewer
?'ระบุได้เฉพาะค่าที่มีบนหน้าปฏิบัติงานช่างภาคสนามเท่านั้น ได้แก่: tech_dispatch (กระดานใบงานช่าง & ตัวกรองกะ), scada_map (แผนที่ผังสายส่งสกาด้า), scada_tie_advisor (ที่ปรึกษาสับพ่วงไฟอัตโนมัติ Tie Advisor), weather_radar (เรดาร์ฝนสดซ้อนทับผังสายส่ง), damage_consent (แท็บหนังสือยินยอมชดใช้ค่าเสียหาย A4), work_tracking (ระบบติดตามงานไฟฟ้าภายในกลุ่ม กฟส.), duty_roster (ตารางเวรประจำกะ), line_patrol (จุดเสี่ยงลาดตระเวนสาย & Thermo Scan), scada_eng_audit (ตรวจความต่อเนื่องเฟส & ลำดับฟิวส์), shift_handover (ส่งมอบงานกะ), tech_materials (สรุปคลังพัสดุสนาม), grid_safety (เฝ้าระวังผู้ใช้ไฟวิกฤต & โซลาร์), kyt_guard (เช็กลิสต์ KYT 30 วินาที), pm_calendar (ปฏิทินแผนงาน PM), public_outage_radar (แผนที่เรดาร์พื้นที่ไฟดับ), global_omnibox (ค้นหาครอบจักรวาล)'
:'ระบุได้เฉพาะค่าที่มีบนหน้าปฏิบัติงานช่างภาคสนามเท่านั้น ได้แก่: tech_dispatch (กระดานใบงานช่าง & ตัวกรองกะ), scada_map (แผนที่ผังสายส่งสกาด้า), scada_tie_advisor (ที่ปรึกษาสับพ่วงไฟอัตโนมัติ Tie Advisor), weather_radar (เรดาร์ฝนสดซ้อนทับผังสายส่ง), damage_consent (แท็บหนังสือยินยอมชดใช้ค่าเสียหาย A4 & AI สแกนบัตรประชาชน), work_tracking (ระบบติดตามงานไฟฟ้าภายในกลุ่ม กฟส. วัดโหลด/ไฟตก/ย้ายเสา/เชื่อมสาย), duty_roster (ตารางเวรประจำกะ), line_patrol (จุดเสี่ยงลาดตระเวนสาย & Thermo Scan), scada_eng_audit (ตรวจความต่อเนื่องเฟส & ลำดับฟิวส์), shift_handover (ส่งมอบงานกะ), tech_materials (คลังพัสดุสนาม & สรุปยอดเบิกใช้), grid_safety (เฝ้าระวังผู้ใช้ไฟวิกฤต & โซลาร์), kyt_guard (เช็กลิสต์ KYT 30 วินาที & AI ตรวจ PPE), group_call (ห้องโทรกลุ่มออนไลน์ประจำสาขาทะลุ 4G/5G), offline_map_precache (โหลดแผนที่ออฟไลน์ล่วงหน้า), global_omnibox (ค้นหาครอบจักรวาล), pm_calendar (ปฏิทินแผนงาน PM), public_outage_radar (แผนที่เรดาร์พื้นที่ไฟดับ), meter_form (ใบสับเปลี่ยนมิเตอร์ชำรุด), tx_load_form (วัดโหลดหม้อแปลงจำหน่าย)'
}
},
required:['screen']
}
},
{
name:'techFilterAndListJobs',
description:'กรองและค้นหารายการใบงานบนกระดานหน้าปฏิบัติงานช่างภาคสนาม ตามประเภทงาน สถานะ กะ วันที่ หรือคำค้นหา พร้อมดึงรายการใบงานตรงเงื่อนไข',
parameters:{
type:'OBJECT',
properties:{
jobType:{type:'STRING',description:'ระบุ outage (งานรับแจ้งไฟดับรายย่อย) หรือ fault (งานเหตุสายส่ง/หม้อแปลง TR/TL)'},
status:{type:'STRING',description:'ระบุ pending (รอแก้ไข), traveling (กำลังเดินทาง), done (เสร็จสิ้น) หรือ all (ทั้งหมด)'},
shift:{type:'STRING',description:'ระบุกะปฏิบัติงาน: all, 1, 2 หรือ 3'},
dateMode:{type:'STRING',description:'ระบุ today (เฉพาะวันนี้), all (ทุกวัน) หรือวันที่ YYYY-MM-DD'},
searchKeyword:{type:'STRING',description:'คำค้นหาใบงาน เช่น ชื่อหมู่บ้าน อาการ หรือเลขที่งาน (ส่งค่าว่างเพื่อล้างคำค้น)'}
}
}
},
{
name:'demoScadaFaultSearch',
description:'สาธิตวิเคราะห์หาพิกัดสงสัยฟอลต์บนแผนที่ผังสกาด้าจำลองในหน้าช่างจากระยะทาง (กม.) กระแสลัดวงจร (แอมป์) และสภาพอากาศ',
parameters:{
type:'OBJECT',
properties:{
circuit:{type:'STRING',description:'ชื่อวงจรถ้ามี (เว้นว่างให้ระบบเลือกวงจรของสาขาให้อัตโนมัติ)'},
distanceKm:{type:'NUMBER',description:'ระยะทางฟอลต์เป็นกิโลเมตร เช่น 4.2'},
faultCurrentAmp:{type:'NUMBER',description:'กระแสลัดวงจรเป็นแอมป์ เช่น 1850'},
weather:{type:'STRING',description:'สภาพอากาศ เช่น ฝนตกหนัก'}
}
}
},
{
name:'demoScadaSwitchSimulation',
description:'สาธิตซ้อมปลดสวิตช์ตัดตอนหรือสับสวิตช์เชื่อมโยงจ่ายไฟย้อนในโหมดจำลองสกาด้าบนหน้าช่างโดยไม่กระทบผังจริง',
parameters:{
type:'OBJECT',
properties:{
action:{
type:'STRING',
description:'ระบุ open_switch (ซ้อมปลดสวิตช์ตัดตอน), close_switch (ซ้อมสับสวิตช์เชื่อมโยงจ่ายไฟย้อน) หรือ exit_sim (ออกจากโหมดจำลอง)'
},
deviceKeyword:{type:'STRING',description:'ชื่อหรือรหัสสวิตช์เป้าหมาย (ถ้าไม่ระบุจะเลือกให้อัตโนมัติ)'}
},
required:['action']
}
},
{
name:'demoPmOutageRadarStep',
description:'เปิดดูปฏิทินตารางแผนงานบำรุงรักษา PM ล่วงหน้าและหน้าแผนที่เรดาร์พื้นที่ไฟดับบนหน้าช่าง',
parameters:{
type:'OBJECT',
properties:{
step:{
type:'STRING',
description:pmAllowedStepsDesc
}
},
required:['step']
}
},
sharedQueryPmCalendarToolDecl,
sharedInspectScreenToolDecl,
sharedInterpreterModeToolDecl
];
if(!acc.isReadOnlyViewer && acc.canOperateTechFieldActions){
techDeclarations.push(
{
name:'techAcceptOrNavigateJob',
description:'สั่งทำงานภาคสนามแทนช่างบนหน้าปฏิบัติงานช่างภาคสนาม: กดรับใบงานเริ่มออกเดินทางนำทาง GPS (start_travel), ยกเลิกกำลังเดินทาง (cancel_travel), โฟกัสจุดเกิดเหตุบนแผนที่งานซ่อม (focus_map) หรือเปิดใบงานที่ปิดแล้วย้ายกลับมาช่องรอแก้ไข (reopen_job)',
parameters:{
type:'OBJECT',
properties:{
action:{
type:'STRING',
description:'ระบุ start_travel, cancel_travel, focus_map หรือ reopen_job'
},
jobType:{type:'STRING',description:'ระบุ outage หรือ fault (ค่าเริ่มต้น outage)'},
jobKey:{type:'STRING',description:'รหัสใบงานตรงตัว (dateTimeSaved หรือ timestamp) ถ้าทราบ'},
jobNo:{type:'STRING',description:'เลขที่งาน เช่น 1, 2 (สำหรับงาน outage)'},
shift:{type:'STRING',description:'กะของใบงาน เช่น 1, 2, 3'},
circuit:{type:'STRING',description:'ชื่อวงจร เช่น F1 (สำหรับงาน fault)'},
keyword:{type:'STRING',description:'คำค้นหาบริเวณ/อาการเพื่อระบุใบงานเป้าหมาย'}
},
required:['action']
}
},
{
name:'techFillAndCloseFieldJob',
description:'เปิดฟอร์มบันทึกผลตรวจสอบหน้างานบนหน้าปฏิบัติงานช่างภาคสนาม กรอกสถานะ สาเหตุจริง การแก้ไข เวลาเสร็จ ชื่อช่าง พิกัด GPS แทนช่าง และเลือกได้ว่าจะกรอกให้ตรวจทานก่อน (fill_only) หรือส่งบันทึกปิดงานทันที (submit_close / submit_line)',
parameters:{
type:'OBJECT',
properties:{
jobType:{type:'STRING',description:'ระบุ outage หรือ fault (ค่าเริ่มต้น outage)'},
jobKey:{type:'STRING',description:'รหัสใบงาน (dateTimeSaved หรือ timestamp) ถ้าทราบ'},
jobNo:{type:'STRING',description:'เลขที่งาน เช่น 1, 2 (สำหรับงาน outage)'},
shift:{type:'STRING',description:'กะของใบงาน เช่น 1, 2, 3'},
circuit:{type:'STRING',description:'ชื่อวงจร เช่น F1 (สำหรับงาน fault)'},
keyword:{type:'STRING',description:'คำค้นหาสถานที่หรืออาการของใบงานที่ต้องการปิด'},
status:{
type:'STRING',
description:'สถานะผลตรวจ: แก้ไขเสร็จสิ้น (จ่ายไฟคืนแล้ว), กำลังดำเนินการ หรือ ส่งต่อแผนกอื่น / รอพัสดุ'
},
realCause:{type:'STRING',description:'สาเหตุจริงที่พบหน้างาน เช่น ฟิวส์แรงต่ำขาด / กิ่งไม้พาดสาย / มิเตอร์ชำรุด'},
actionTaken:{type:'STRING',description:'การดำเนินการแก้ไข เช่น เปลี่ยนฟิวส์แรงต่ำ 30A และจ่ายไฟคืนปกติ'},
finishTime:{type:'STRING',description:'เวลาดำเนินการเสร็จ เช่น 14.30 น. (เว้นว่างใช้เวลาปัจจุบัน)'},
inspectorName:{type:'STRING',description:'ชื่อช่างผู้ตรวจสอบหน้างาน'},
fieldGps:{type:'STRING',description:'พิกัด GPS หน้างาน เช่น 13.1361,101.0322 (ถ้ามี)'},
useCurrentGps:{type:'BOOLEAN',description:'ตั้งเป็น true เพื่อดึงพิกัด GPS ปัจจุบันของเครื่องช่างใส่ช่องพิกัดหน้างานอัตโนมัติ'},
commitAction:{
type:'STRING',
description:'ระบุ fill_only (เปิดฟอร์มกรอกไว้ให้ช่างตรวจ/แนบรูปก่อน), submit_close (บันทึกปิดงานและซิงค์ขึ้นระบบทันที) หรือ submit_line (บันทึกปิดงานพร้อมคัดลอกข้อความส่ง LINE)'
}
}
}
},
sharedSubWindowToolDecl
);
}
return[{functionDeclarations:techDeclarations}];
}
const mainDeclarations =[
{
name:'getCurrentScreenState',
description:'ตรวจสอบว่าขณะนี้ผู้ใช้งานกำลังเปิดดูหน้าจอ แท็บ หน้าต่างป๊อปอัป หรือโหมดสกาด้าใดอยู่จริง พร้อมค่าสำคัญที่แสดงบนหน้าจอ เพื่อให้เสียงบรรยายตรงกับหน้าจอปัจจุบัน 100%'
},
{
name:'getBranchLiveSummary',
description:'ดึงข้อมูลสรุปสถานะจริงล่าสุดของศูนย์สั่งการ เช่น จำนวนรายงานเหตุ TR/TL ยอดรับแจ้งขัดข้อง หมุดอุปกรณ์สกาด้า งานสั่งการช่าง และแผนดับไฟ PM'
},
{
name:'navigateAppScreen',
description:'สลับหน้าจอบนศูนย์สั่งการหลักไปยังแท็บหรือเปิดหน้าต่างเครื่องมือทุกหมวดในระบบตามสิทธิ์ของผู้ใช้งาน พร้อมเลื่อนหน้าจอพาชมอัตโนมัติ',
parameters:{
type:'OBJECT',
properties:{
screen:{
type:'STRING',
description:'ระบุค่าหนึ่งจาก: fault_form (แท็บ 1 TR/TL เลือกวงจร CB/RC), outage_form (แท็บ 2 รับแจ้งไฟดับ/เช็ก CA 12 หลัก), duty_roster (จัดการตารางเวรอัจฉริยะ 3 กะ & AI อ่านไฟล์เวร), fuse_calc (แท็บ 3 คำนวณฟิวส์ 22kV), dashboard_stats (แท็บ 4 สถิติกราฟ), executive_infographic (สร้างภาพอินโฟกราฟิกสรุปผู้บริหารในแท็บ 4), incident_report (แท็บ 5 ใบรายงานเหตุการณ์ A4 ร่างและตรวจทานข้อความราชการ), damage_consent (แท็บ 6 หนังสือยินยอมชดใช้ค่าเสียหาย A4 พร้อม AI สแกนบัตรประชาชน 13 หลัก), outage_radio (วิทยุขอดับไฟฟ้า จฟ.7 - ร.29 เชื่อมแผน PM พร้อมผังสวิชชิ่งแนวนอนและลิงก์เซ็นผ่าน LINE), work_tracking (ระบบติดตามงานไฟฟ้าภายในกลุ่ม กฟส. วัดโหลด/ไฟตก/ย้ายเสา/เชื่อมสาย), history_logs (ประวัติใบงาน), cloud_backup (สำรองและกู้คืนข้อมูลคลาวด์/ไฟล์สำรอง), monthly_reset (ตัดยอดเก็บถาวรไฟล์เอ็กเซลรายเดือน), tech_dispatch (แผงติดตามงานช่างฝั่งซ้าย), scada_map (ผังสกาด้าฝั่งซ้าย), scada_tie_advisor (ที่ปรึกษาวิเคราะห์จุดสับพ่วงจ่ายไฟสำรองอัตโนมัติ Tie Advisor), weather_radar (เรดาร์ฝนสดซ้อนทับผังสายส่งสกาด้า), line_patrol (จุดเสี่ยงลาดตระเวนสาย & Thermo Scan), scada_eng_audit (ตรวจความต่อเนื่องเฟส & ลำดับฟิวส์), shift_handover (สรุปส่งมอบงานกะ), grid_safety (เฝ้าระวังผู้ใช้ไฟวิกฤต & โซลาร์), kyt_guard (เช็กลิสต์ KYT 30 วินาที & AI ตรวจ PPE), pm_calendar (ปฏิทิน PM), pm_line_summary (สรุปแผนงานบำรุงรักษาส่ง LINE พร้อมสถานะเตรียมการดับไฟ), public_outage_radar (เรดาร์ประชาชน), meter_form (ใบมิเตอร์ชำรุด), tx_load_form (วัดโหลดหม้อแปลง), group_call (ห้องโทรกลุ่มออนไลน์ทะลุ 4G/5G), global_omnibox (ค้นหาครอบจักรวาล), offline_map_precache (โหลดแผนที่ออฟไลน์), user_manage (จัดการผู้ใช้ & โหนด 40 กฟส. เฉพาะแอดมิน), apps_script_sync (ซิงค์โค้ดหลังบ้านอัตโนมัติ เฉพาะแอดมิน), enterprise_security (ศูนย์ความปลอดภัยองค์กร Audit Trail & Private MQTT เฉพาะแอดมิน)'
}
},
required:['screen']
}
},
{
name:'demoCalculate22kVFuse',
description:'เปิดแท็บ 3 คำนวณฟิวส์เมน 22kV บนหน้าศูนย์สั่งการ เลือกขนาดหม้อแปลง (kVA) กดคำนวณผลลัพธ์ฟิวส์ Type K และเลื่อนหน้าจอลงไปโชว์ผลลัพธ์',
parameters:{
type:'OBJECT',
properties:{
kva:{type:'NUMBER',description:'พิกัดหม้อแปลง kVA เช่น 30, 50, 100, 160, 250, 315, 500, 1000'}
},
required:['kva']
}
},
{
name:'demoScadaFaultSearch',
description:'สาธิตการวิเคราะห์หาจุดเกิดเหตุฟอลต์บนแผนที่ผังสกาด้าจำลองจากระยะทาง (กม.) กระแสลัดวงจร (แอมป์) และสภาพอากาศ พร้อมเลื่อนจอโชว์หมุดผู้ต้องสงสัย #1 #2 #3',
parameters:{
type:'OBJECT',
properties:{
circuit:{type:'STRING',description:'ชื่อวงจรถ้ามี (เว้นว่างให้ระบบเลือกวงจรจริงของสาขาให้อัตโนมัติ)'},
distanceKm:{type:'NUMBER',description:'ระยะทางฟอลต์เป็นกิโลเมตร เช่น 4.2'},
faultCurrentAmp:{type:'NUMBER',description:'กระแสลัดวงจรเป็นแอมป์ เช่น 1850'},
weather:{type:'STRING',description:'สภาพอากาศ เช่น ฝนตกหนัก หรือ ฝนตกฟ้าคะนองรุนแรง'}
}
}
},
{
name:'demoScadaSwitchSimulation',
description:'สาธิตสับเปลี่ยนสวิตช์ในโหมดจำลองสกาด้า (ปลดสวิตช์ตัดตอนสายเสีย หรือสับ Tie Switch จ่ายไฟย้อนช่วยพื้นที่ไฟดับ) โดยไม่กระทบข้อมูลจริง',
parameters:{
type:'OBJECT',
properties:{
action:{
type:'STRING',
description:'ระบุ open_switch (จำลองปลดสวิตช์ตัดตอน), close_switch (จำลองสับสวิตช์/Tie จ่ายไฟย้อน) หรือ exit_sim (ออกจากโหมดจำลอง)'
},
deviceKeyword:{type:'STRING',description:'ชื่อหรือรหัสสวิตช์เป้าหมาย (ถ้าไม่ระบุระบบจะเลือกสวิตช์ที่เหมาะสมในสาขาให้อัตโนมัติ)'}
},
required:['action']
}
},
{
name:'demoPmOutageRadarStep',
description:'สาธิตระบบวางแผนดับไฟ PM และหน้าเว็บเรดาร์ตรวจสอบพื้นที่ไฟดับสำหรับประชาชนตามสิทธิ์ของผู้ใช้',
parameters:{
type:'OBJECT',
properties:{
step:{
type:'STRING',
description:pmAllowedStepsDesc
}
},
required:['step']
}
},
sharedQueryPmCalendarToolDecl,
sharedInspectScreenToolDecl,
sharedInterpreterModeToolDecl
];
if(!acc.isReadOnlyViewer && acc.canWriteMainForms){
mainDeclarations.push(
{
name:'commandFillFaultReportTab1',
description:'กรอกข้อมูลฟอร์มรายงานเหตุกระแสไฟฟ้าขัดข้องสายส่ง/หม้อแปลง (แท็บ 1 TR/TL) แทนเจ้าหน้าที่ศูนย์สั่งการ พร้อมเลือกได้ว่าจะกรอกร่างไว้ตรวจทาน (fill_only) หรือบันทึกจ่ายงานให้หน้าช่างทันที (save_copy / save_line)',
parameters:{
type:'OBJECT',
properties:{
time:{type:'STRING',description:'เวลาเกิดเหตุ เช่น 14.20 น.'},
system:{type:'STRING',description:'ระบบแรงดัน: 22kV หรือ 115kV'},
circuit:{type:'STRING',description:'วงจร เช่น F1, F2, F3'},
station:{type:'STRING',description:'ชื่อสถานีไฟฟ้า เช่น บึง'},
cause:{type:'STRING',description:'ลักษณะเหตุ: T/R, T/L, Fault หรือ อื่นๆ'},
count:{type:'STRING',description:'จำนวนครั้ง เช่น 1, 2, 3'},
tlStatus:{type:'STRING',description:'ระบุ T/L หากตัดล็อกถาวร หรือค่าว่างถ้าจ่ายคืนได้'},
phase:{type:'STRING',description:'เฟสที่โชว์ เช่น A-G, B-G, C-G, A-B, B-C, A-B-C, A-B-C-G'},
currA:{type:'STRING',description:'กระแสเฟส A (แอมป์)'},
currB:{type:'STRING',description:'กระแสเฟส B (แอมป์)'},
currC:{type:'STRING',description:'กระแสเฟส C (แอมป์)'},
currG:{type:'STRING',description:'กระแสกราวด์ G (แอมป์)'},
distanceKm:{type:'STRING',description:'ระยะทางฟอลต์ (กม.) เช่น 4.2'},
zone:{type:'STRING',description:'โซนพื้นที่สายส่ง'},
tambon:{type:'STRING',description:'ตำบลพื้นที่เกิดเหตุ'},
weather:{type:'STRING',description:'สภาพอากาศ เช่น ปกติ, ครึ้มฟ้าครึ้มฝน, ลมกระโชกแรง, ฝนตกเล็กน้อย, ฝนตกปานกลาง, ฝนตกหนัก, ฝนตกฟ้าคะนองรุนแรง'},
presentCurrent:{type:'STRING',description:'สถานะกระแสปัจจุบัน เช่น สมดุลกันทั้ง3เฟส, กระแสเฟส A หาย'},
faultDevice:{type:'STRING',description:'อุปกรณ์ที่เห็นฟอลต์ เช่น CB-F1 หรือ RC-01'},
disconnectDevice:{type:'STRING',description:'อุปกรณ์ที่ปลดกั้นโซนอยู่ปัจจุบัน เช่น VS-02'},
powerUpToDevice:{type:'STRING',description:'จ่ายไฟมาชนอุปกรณ์ใด'},
powerUpTime:{type:'STRING',description:'เวลาที่จ่ายไฟมาชนอุปกรณ์ เช่น 14.35 น.'},
reporter:{type:'STRING',description:'สาเหตุเบื้องต้น/ผู้แจ้ง'},
gps:{type:'STRING',description:'พิกัด GPS หรือลิงก์แผนที่'},
targetBranch:{type:'STRING',description:'ชื่อสาขา กฟส. ปลายทาง (เฉพาะกรณีแอดมินอยู่ในโหมดรวมทุกสาขา ALL)'},
commitAction:{
type:'STRING',
description:'ระบุ fill_only (กรอกร่างให้ตรวจบนจอ), save_copy (บันทึกเข้าระบบ คัดลอกข้อความ และซิงค์จ่ายงานให้หน้าช่างทันที), save_line (บันทึกและคัดลอกข้อความสำหรับส่ง LINE) หรือ reset_form (ล้างฟอร์ม)'
}
}
}
},
{
name:'commandFillOutageReportTab2',
description:'กรอกข้อมูลฟอร์มรับแจ้งกระแสไฟฟ้าขัดข้องรายย่อย (แท็บ 2) แทนเจ้าหน้าที่ศูนย์สั่งการ รองรับวางข้อความลูกค้าเพื่อแยกชื่อ/เลข CA 12 หลักตรวจค้างชำระอัตโนมัติ และบันทึกจ่ายใบงานให้ช่างภาคสนาม',
parameters:{
type:'OBJECT',
properties:{
rawCustomerPaste:{type:'STRING',description:'ข้อความดิบที่รับแจ้งจากลูกค้า/SAP/LINE เพื่อให้ระบบสกัดชื่อ เบอร์โทร พิกัด และตรวจเลข CA 12 หลักค้างจ่ายอัตโนมัติ'},
reportDate:{type:'STRING',description:'วันที่รับแจ้ง วว/ดด/ปปปป (เว้นว่างใช้วันที่ปัจจุบัน)'},
shift:{type:'STRING',description:'กะปฏิบัติงาน 1, 2 หรือ 3'},
jobNo:{type:'STRING',description:'เลขที่งาน (เว้นว่างให้ระบบรันเลขงานถัดไปอัตโนมัติ)'},
issueType:{type:'STRING',description:'ลักษณะอาการไฟดับ เช่น ไฟดับบ้านเดียว, ไฟตก/ไฟกระพริบ, มิเตอร์ไหม้ชำรุด, สายเมนขาด'},
workerName:{type:'STRING',description:'ชื่อผู้ปฏิบัติงาน/ทีมช่างที่มอบหมาย'},
area:{type:'STRING',description:'บริเวณจุดสังเกต เช่น หมู่บ้าน/ซอย/ตลาด'},
address:{type:'STRING',description:'ที่อยู่บ้านเลขที่ หรือเลข CA / PEA มิเตอร์'},
phone:{type:'STRING',description:'เบอร์โทรศัพท์ผู้แจ้ง'},
gps:{type:'STRING',description:'พิกัด GPS หรือลิงก์แผนที่'},
targetBranch:{type:'STRING',description:'ชื่อสาขา กฟส. ปลายทาง (เฉพาะกรณีแอดมินอยู่ในโหมดรวมทุกสาขา ALL)'},
commitAction:{
type:'STRING',
description:'ระบุ fill_only (กรอกร่างไว้ตรวจทาน), save_copy (บันทึกจ่ายใบงานให้หน้าช่างและคัดลอกข้อความทันที), save_line (บันทึกจ่ายใบงานพร้อมคัดลอกส่ง LINE), open_meter_form (เปิดใบสับเปลี่ยนมิเตอร์ต่อเนื่องจากข้อมูลแท็บ 2) หรือ reset_form (ล้างฟอร์ม)'
}
}
}
},
{
name:'commandManageCenterJobs',
description:'จัดการประวัติใบงานจากฝั่งศูนย์สั่งการหลัก: ค้นหาดูรายการใบงานในสาขา (list_jobs), ดึงใบงานเดิมขึ้นมาแก้ไขในฟอร์ม (edit_job) หรือสั่งปิดงานด่วนจากศูนย์สั่งการพร้อมซิงค์แจ้งหน้าช่าง (close_job)',
parameters:{
type:'OBJECT',
properties:{
action:{type:'STRING',description:'ระบุ list_jobs, edit_job หรือ close_job'},
jobType:{type:'STRING',description:'ระบุ outage (งานรับแจ้งรายย่อย แท็บ 2) หรือ fault (งานเหตุสายส่ง TR/TL แท็บ 1)'},
jobKey:{type:'STRING',description:'รหัสใบงานตรงตัว (dateTimeSaved หรือ timestamp) ถ้าทราบ'},
jobNo:{type:'STRING',description:'เลขที่งานรับแจ้ง เช่น 1, 2'},
shift:{type:'STRING',description:'กะของใบงาน เช่น 1, 2, 3'},
circuit:{type:'STRING',description:'ชื่อวงจร เช่น F1 (สำหรับงาน fault)'},
keyword:{type:'STRING',description:'คำค้นหาสถานที่ อาการ หรือชื่อช่าง'},
realCause:{type:'STRING',description:'[close_job] สาเหตุจริงที่บันทึกปิดงานจากศูนย์สั่งการ'},
actionTaken:{type:'STRING',description:'[close_job] การดำเนินการแก้ไขที่บันทึกปิดงานจากศูนย์สั่งการ'}
},
required:['action']
}
},
{
name:'commandManagePmPlan',
description:'จัดการและกรอกข้อมูลใน "ปฏิทิน & หมุดแผนงานบำรุงรักษา (PM)" ครบวงจร: เปิดฟอร์มเพิ่มแผนงานใหม่ กรอกข้อมูลตามช่องต่างๆ ได้ครบทุกช่อง (สั่งกรอกทีละช่องต่อเนื่องหรือรวดเดียวโดยไม่ล้างค่าเดิม) สั่งแก้ไขรายละเอียดของแผนงานเดิม อัปเดตสถานะหน้างานสดบนเรดาร์ประชาชน สลับสถานะเสร็จสิ้น ลบแผนงาน ออกคำประกาศประชาสัมพันธ์ หรือเปิดสรุปส่ง LINE',
parameters:{
type:'OBJECT',
properties:{
action:{
type:'STRING',
description:'ระบุคำสั่งหลัก: open_new_form (เปิดฟอร์มเพิ่มแผนงาน PM ใหม่และกรอกช่องที่ระบุ), open_and_fill (กรอกข้อมูลเพิ่มเติมในฟอร์มที่เปิดอยู่หรือเปิดฟอร์มกรอกให้ตรวจทาน), edit_existing (ค้นหาแผนงาน PM เดิมจากวันที่+ลำดับงาน หรือคำค้น แล้วเปิดแก้ไขรายละเอียดตามช่องที่สั่ง), save_plan (กรอกข้อมูลถ้ามีและกดบันทึกแผน PM ลงปฏิทินทันที), update_live_status (อัปเดตสถานะหน้างานสดบนเรดาร์ประชาชนด่วน เช่น กำลังปฏิบัติงาน ขยายเวลา หรือจ่ายไฟคืนก่อนกำหนด), toggle_complete (สลับสถานะเสร็จสิ้น/รอดำเนินการ), delete_plan (ลบแผนงาน PM ที่ระบุ), open_announce (เปิดหน้าต่างสร้างคำประกาศประชาสัมพันธ์แจ้งไฟดับ), open_line_summary (เปิดหน้าต่างสรุปแผน PM ส่งกลุ่ม LINE)'
},
planId:{type:'STRING',description:'รหัสแผนงาน PM เป้าหมาย (กรณีทราบ planId จาก queryPmCalendarPlans)'},
targetDate:{type:'STRING',description:'วันที่ของแผนงานเดิมที่ต้องการค้นหาเพื่อแก้ไข/อัปเดต เช่น "วันนี้", "พรุ่งนี้", "15 ธันวาคม 2569" หรือ YYYY-MM-DD'},
planIndex:{type:'INTEGER',description:'ลำดับงานของวันนั้นแบบเริ่มนับจาก 1 เช่น 1 (งานที่ 1), 2 (งานที่ 2)'},
keyword:{type:'STRING',description:'คำค้นหาชื่อแผนงาน วงจร รหัสอุปกรณ์ หรือหมู่บ้านของแผนงานเดิมที่ต้องการแก้ไข'},
autoSave:{type:'BOOLEAN',description:'ตั้งเป็น true เมื่อสั่ง edit_existing แล้วผู้ใช้งานสั่งว่าให้บันทึกการแก้ไขทันที'},
title:{type:'STRING',description:'[ช่องหัวข้อแผนงาน] ชื่อหัวข้อแผนงาน PM เช่น ตัดรอนกิ่งไม้ใกล้แนวสาย 22kV บ้านบึง'},
category:{type:'STRING',description:'[ช่องหมวดงาน] ระบุหมวดงาน: tree (ตัดรอนกิ่งไม้), scada (ตรวจสวิตช์/SCADA), tr (บำรุงรักษาหม้อแปลง), thermo (ส่องกล้องความร้อน Thermo Scan), hotline (งานฮอตไลน์/ซ่อมบำรุง), patrol (แผนดับไฟปฏิบัติงาน/สำรวจสาย)'},
pinColor:{type:'STRING',description:'[ช่องสีหมุดบนแผนที่] ระบุสีหมุด: auto (สีอัตโนมัติตามหมวด), emerald (เขียว), sky (ฟ้า), amber (เหลือง), orange (ส้ม), rose (แดงชมพู), purple (ม่วง)'},
date:{type:'STRING',description:'[ช่องวันที่กำหนดทำ] วันที่กำหนดทำแผน PM รองรับทั้ง YYYY-MM-DD, วว/ดด/ปปปป หรือภาษาพูด เช่น "พรุ่งนี้", "20 ธันวาคม 2569"'},
timeSlot:{type:'STRING',description:'[ช่องช่วงเวลา] ช่วงเวลาปฏิบัติงาน/ดับไฟ เช่น 09.00-15.00 หรือ ตลอดวัน'},
switchingStatus:{type:'STRING',description:'[ปุ่มสถานะสวิชชิ่งดับไฟ] ระบุ pending (รอทำสวิชชิ่งดับไฟ), done (ทำสวิชชิ่งดับไฟแล้ว) หรือ clear (ยกเลิกการเลือก)'},
siteNotifyStatus:{type:'STRING',description:'[ปุ่มสถานะแจ้งดับไฟหน้างาน] ระบุ pending (รอแจ้งดับไฟหน้างาน), done (แจ้งดับไฟหน้างานแล้ว) หรือ clear (ยกเลิกการเลือก)'},
notifyDaysBefore:{type:'INTEGER',description:'[ช่องแจ้งเตือนล่วงหน้า] จำนวนวันเตือนล่วงหน้า: 0 (เฉพาะวันจริง), 1, 2, 3, 5, 7, 14 หรือ 30'},
repeatMonths:{type:'INTEGER',description:'[ช่องรอบทำซ้ำอัตโนมัติ] รอบทำซ้ำเป็นเดือน: 0 (ทำครั้งเดียว), 1, 3, 6 หรือ 12'},
alertMode:{type:'STRING',description:'[ช่องโหมดเวลาแจ้งเตือน] ระบุ standard (เวลามาตรฐาน), both (มาตรฐาน + เวลาที่กำหนดเอง), custom_only (เฉพาะเวลาที่กำหนดเอง) หรือ off (ปิดแจ้งเตือนแผนนี้)'},
customAlertTimes:{type:'STRING',description:'[ช่องเพิ่มเวลาเตือนกำหนดเอง] เวลาเตือน HH:MM คั่นด้วยจุลภาค เช่น "07:30, 13:00"'},
scadaPinKeyword:{type:'STRING',description:'[ช่องเลือกผูกหมุดอุปกรณ์จากผัง SCADA] ชื่อหรือรหัสหมุดสกาด้าในสาขาเพื่อดึงพิกัดและวงจรอัตโนมัติ'},
circuits22kV:{type:'STRING',description:'[ช่องชุดวงจรและอุปกรณ์ไฟดับ 22kV] รองรับหลายวงจรคั่นด้วย ; เช่น "BNH03: BNH03S-51 ถึง BNU3S-51; BNF06: RC-01 ถึง VS-02"'},
circuits115kV:{type:'STRING',description:'[ช่องชุดวงจรและอุปกรณ์ไฟดับ 115kV] รองรับหลายวงจรคั่นด้วย ; เช่น "115KV-L1: 115-CB01 ถึง 115-DS02"'},
clear22kV:{type:'BOOLEAN',description:'ตั้งเป็น true เพื่อล้างช่องชุดวงจร 22kV ทั้งหมดในฟอร์ม'},
clear115kV:{type:'BOOLEAN',description:'ตั้งเป็น true เพื่อล้างช่องชุดวงจร 115kV ทั้งหมดในฟอร์ม'},
equipCode:{type:'STRING',description:'รหัสอุปกรณ์สวิตช์/หม้อแปลง หรือช่วงไฟดับ เช่น BNH03S-51 ถึง BNU3S-51'},
feeder:{type:'STRING',description:'ชื่อฟีดเดอร์/วงจรหลัก เช่น BNH03 หรือ F1'},
coord:{type:'STRING',description:'[ช่องพิกัด GPS หมุดแผนงาน] ละติจูด,ลองจิจูด เช่น 13.1361,101.0322'},
useCurrentGps:{type:'BOOLEAN',description:'ตั้งเป็น true เพื่อดึงพิกัด GPS ปัจจุบันจากมือถือใส่ช่องพิกัดหมุดแผนงานอัตโนมัติ'},
note:{type:'STRING',description:'[ช่องรายละเอียดเพิ่มเติม] ข้อความรายละเอียดงาน (เขียนทับช่องรายละเอียด)'},
appendNote:{type:'STRING',description:'[ต่อท้ายช่องรายละเอียดเพิ่มเติม] ข้อความที่ต้องการเพิ่มต่อท้ายบรรทัดใหม่ในช่องรายละเอียดโดยไม่ลบข้อความเดิม'},
appendCriticalWarningNote:{type:'BOOLEAN',description:'ตั้งเป็น true เพื่อกดแนบรายชื่อสถานที่สำคัญที่อยู่ในเขตไฟดับลงท้ายช่องรายละเอียดอัตโนมัติ'},
enablePublicRadar:{type:'BOOLEAN',description:'[สวิตช์เปิดเรดาร์แจ้งพื้นที่ไฟดับประชาชน] ตั้งเป็น true เพื่อเปิดใช้งานเรดาร์ประชาชน หรือ false เพื่อปิด'},
zoneRadiusMeters:{type:'NUMBER',description:'[รัศมีวงกลมพื้นที่ไฟดับ] รัศมีเขตไฟดับเป็นเมตร (100 ถึง 5000 เมตร) รอบพิกัดหมุดแผนงาน'},
pubNote:{type:'STRING',description:'[ช่องคำอธิบายแจ้งประชาชนบนเรดาร์] สาเหตุไฟดับสำหรับแสดงให้ประชาชนทราบ เช่น ปรับปรุงระบบจำหน่ายแรงสูง 22kV'},
outagePlaces:{type:'STRING',description:'[ช่องรายชื่อหมู่บ้าน/สถานที่ไฟดับ] รายชื่อหมู่บ้าน ซอย หรือจุดสังเกตสำหรับประกาศแจ้งประชาชน'},
appendOutagePlaces:{type:'STRING',description:'เพิ่มรายชื่อหมู่บ้าน/สถานที่ไฟดับต่อท้ายรายการเดิมโดยไม่ลบของเก่า'},
extractPlacesInZone:{type:'BOOLEAN',description:'ตั้งเป็น true เพื่อสั่งดึงชื่อหมู่บ้านและถนนในกรอบพื้นที่ไฟดับจากแผนที่ออนไลน์อัตโนมัติ'},
liveState:{type:'STRING',description:'[สถานะหน้างานสดบนเรดาร์ประชาชน] ระบุ normal (ตามกำหนดการปกติ), working (กำลังปฏิบัติงานหน้างาน), delayed (ขยายเวลาดับไฟ) หรือ restored (จ่ายไฟคืนเรียบร้อยแล้ว/ก่อนกำหนด)'},
liveEta:{type:'STRING',description:'[ช่องเวลาคาดว่าจะจ่ายไฟใหม่/เวลาจ่ายไฟคืน] เช่น 16.30 น. หรือ 14.15 น.'},
liveNote:{type:'STRING',description:'[ช่องข้อความอัปเดตสดแจ้งประชาชน] เช่น พบจุดชำรุดเพิ่มเติม กำลังเร่งแก้ไข หรือ จ่ายไฟคืนครบทุกจุดแล้ว'},
announceStyle:{type:'STRING',description:'[open_announce] รูปแบบคำประกาศ: formal (ทางการ Facebook), line (ส่งกลุ่ม LINE กระชับ) หรือ short (สั้น SMS)'},
summaryMode:{type:'STRING',description:'[open_line_summary] โหมดสรุปส่ง LINE: day (รายวัน), week (7 วันข้างหน้า) หรือ month (ทั้งเดือน)'},
targetBranch:{type:'STRING',description:'ชื่อสาขา กฟส. ปลายทาง (กรณีแอดมินอยู่ในโหมดรวมทุกสาขา ALL)'}
},
required:['action']
}
},
{
name:'commandManageIncidentReportTab5',
description:'จัดการ "📄 ใบรายงานเหตุการณ์" (แท็บ 5 บันทึกข้อความราชการ กฟภ. ขนาด A4): ให้น้องพีอาช่วยร่างและตรวจทานข้อความราชการลงตาราง A4 ทั้ง 3 ช่อง (สาเหตุ, สถานที่เกิดเหตุ, การแก้ไข) ตามคำบอก หรือค้นหาและดึงข้อมูลจากรายการ "รับแจ้ง" และ "TR/TL" มาลงตารางตามสั่ง (เลือกแทนที่หรือผสานรวมหลายงานได้) รวมถึงสั่งย้อนค่าก่อนแก้ บันทึกใบรายงาน คัดลอกส่ง LINE หรือส่งออก PDF (A4)',
parameters:{
type:'OBJECT',
properties:{
action:{
type:'STRING',
description:'ระบุคำสั่ง: open_tab (เปิดแท็บ 5 ใบรายงานเหตุการณ์), list_source_jobs (ดูรายการใบงาน รับแจ้ง / TR/TL ที่พร้อมดึงลงตาราง), pull_from_job (ดึงข้อมูลจากรายการ รับแจ้ง หรือ TR/TL ตามเงื่อนไขลงตาราง A4 พร้อมจัดภาษาราชการ), draft_or_proofread (ร่างข้อความราชการลงตาราง A4 ตามคำบอก หรือตรวจทานเกลาสำนวนภาษาราชการในตารางปัจจุบัน), undo (ย้อนคืนข้อความก่อนแก้ล่าสุด), save_report (บันทึกใบรายงานเหตุการณ์), copy_line (คัดลอกข้อความใบรายงานส่ง LINE), export_pdf (ดาวน์โหลด/ส่งออกไฟล์ PDF ขนาด A4) หรือ reset_new (เริ่มใบรายงานฉบับใหม่)'
},
sourceType:{
type:'STRING',
description:'[list_source_jobs / pull_from_job] ประเภทรายการต้นทาง: all (ทั้งหมด), outage (รายการ รับแจ้ง), fault (รายการ TR/TL) หรือ draft (ฟอร์มที่พิมพ์ค้าง)'
},
jobNo:{type:'STRING',description:'[pull_from_job] เลขที่งานรับแจ้ง เช่น 1, 2, 3'},
shift:{type:'STRING',description:'[list_source_jobs / pull_from_job] กะปฏิบัติงาน 1, 2 หรือ 3'},
circuit:{type:'STRING',description:'[pull_from_job] ชื่อวงจร TR/TL เช่น F1, BNH03'},
keyword:{type:'STRING',description:'[list_source_jobs / pull_from_job] คำค้นหาสถานที่ อาการ หมู่บ้าน หรืออุปกรณ์'},
merge:{type:'BOOLEAN',description:'[pull_from_job / draft_or_proofread] ตั้งเป็น true หากต้องการผสานเพิ่มต่อท้ายข้อมูลเดิมในตาราง A4 โดยไม่ล้างรายการก่อนหน้า'},
useServerAi:{type:'BOOLEAN',description:'[draft_or_proofread / pull_from_job] ตั้งเป็น true หากต้องการเรียกโมเดล AI บนเซิร์ฟเวอร์ช่วยเกลาเพิ่มเติม (ค่าเริ่มต้น false จะจัดภาษาราชการมาตรฐาน กฟภ. ทันที)'},
dictationText:{type:'STRING',description:'[draft_or_proofread / pull_from_job] ข้อความตามคำบอกของผู้ใช้ หรือคำสั่งดึงงานเพื่อแปลงเป็นภาษาราชการลงตาราง A4'},
docDate:{type:'STRING',description:'ช่องที่ 1 วันที่รายงาน เช่น 22 ธ.ค.2569'},
workDate:{type:'STRING',description:'ช่องที่ 2 ปฏิบัติงานเมื่อวันที่ เช่น 21 ธ.ค.2569'},
workTimeRange:{type:'STRING',description:'ช่องที่ 3 เวลาที่ปฏิบัติงาน เช่น 00:30น.-08.30น., 08:30น.-16.30น., 16:30น.-00.30น.'},
causeText:{type:'STRING',description:'ช่องที่ 4 สาเหตุ (ตารางช่องที่ 1) หากต้องการระบุเจาะจง'},
locationText:{type:'STRING',description:'ช่องที่ 5 สถานที่เกิดเหตุ (ตารางช่องที่ 2) หากต้องการระบุเจาะจง'},
actionText:{type:'STRING',description:'ช่องที่ 6 การแก้ไข (ตารางช่องที่ 3) หากต้องการระบุเจาะจง'},
reporterName:{type:'STRING',description:'ช่องที่ 7 ชื่อผู้รายงาน'}
},
required:['action']
}
},
sharedSubWindowToolDecl
);
}
return[{functionDeclarations:mainDeclarations}];
}
function buildCrossPageDeniedResult(requestedFeatureLabel){
const acc = getVoiceAccessProfile();
if(acc.role === 'tech'){
return{
ok:false,
forbiddenOrWrongPage:true,
currentPage:'หน้าปฏิบัติงานช่างภาคสนาม',
userRole:'tech',
requestedFeature:requestedFeatureLabel,
instructionForAi:`แจ้งผู้ฟังอย่างสุภาพว่าบัญชีช่างเทคนิคภาคสนามมีสิทธิ์สั่งใช้งานเฉพาะหน้าปฏิบัติงานช่างภาคสนามเท่านั้น ไม่มีสิทธิ์เข้าใช้งาน "${requestedFeatureLabel}" ของหน้าศูนย์สั่งการหลัก แล้วเสนอแนะนำฟีเจอร์บนหน้าช่าง เช่น กระดานใบงาน ผังสกาด้า หรือตาราง PM แทนค่ะ`
};
}
return{
ok:false,
forbiddenOrWrongPage:true,
currentPage:acc.isTechPage?'หน้าปฏิบัติงานช่างภาคสนาม':'หน้าศูนย์สั่งการหลัก',
userRole:acc.role,
requestedFeature:requestedFeatureLabel,
instructionForAi:`แจ้งผู้ฟังอย่างสุภาพว่าขณะนี้กำลังเปิดใช้งานอยู่บนหน้าปฏิบัติงานช่างภาคสนาม จึงไม่สามารถเปิด "${requestedFeatureLabel}" ซึ่งอยู่บนหน้าศูนย์สั่งการหลักข้ามหน้าต่างได้ค่ะ`
};
}
function collectBranchLiveSummary(){
const acc = getVoiceAccessProfile();
if(!acc.canAccessCurrentPage){
return buildCrossPageDeniedResult('หน้าศูนย์สั่งการหลัก');
}
const grp = getActiveVoiceGroup();
const adminAll = isAdminAllMode();
const matchesScope =(rawOwnerGrp)=> adminAll ||(normGroup(rawOwnerGrp)|| 'กฟส.บึง')=== grp;
let faultCount = 0,outageCount = 0,scadaCount = 0,openSwitchCount = 0,tieCount = 0,pmActiveCount = 0,radarCount = 0;
let techPendingCount = 0,techTravelingCount = 0,techCompletedCount = 0;
const domFault = parseInt(document.getElementById('statFaultTotal')?.textContent || '',10);
const domOutage = parseInt(document.getElementById('statOutageTotal')?.textContent || '',10);
const domPending = parseInt(document.getElementById('countPendingJobs')?.textContent || '',10);
const domTraveling = parseInt(document.getElementById('countTravelingJobs')?.textContent || '',10);
const domCompletedEl = document.getElementById('countDoneJobs')|| document.getElementById('countCompletedJobs');
const domCompleted = parseInt(domCompletedEl?.textContent || '',10);
try{
const closedReg = readClosedJobsRegistryMap();
const scopedOutages = getScopedBranchJobRecords('outage');
const scopedFaults = getScopedBranchJobRecords('fault');
faultCount = scopedFaults.length;
outageCount = scopedOutages.length;
const tallyJobStatus =(j,rk)=>{
const tr =(j.techReport && typeof j.techReport === 'object')?j.techReport:closedReg[rk];
const st = String(tr?.status || j.status || '');
const done = /เสร็จสิ้น|completed|done/i.test(st);
if(done){
techCompletedCount++;
}else if(isJobRecordTraveling(j,false)){
techTravelingCount++;
}else{
techPendingCount++;
}
};
scopedOutages.forEach(j => tallyJobStatus(j,String(j.dateTimeSaved || j.timestamp || '')));
scopedFaults.forEach(j => tallyJobStatus(j,String(j.timestamp || j.dateTimeSaved || '')));
}catch(e){}
const fallbackDelJobs = readDeletedJobsRegistryMap();
if(!faultCount){
try{
const logs = JSON.parse(rawGet('electricity_logs')|| rawGet('fault_logs')|| '[]');
faultCount = logs.filter(l => !l?.deleted && !fallbackDelJobs[String(l?.timestamp || '')]&& matchesScope(l?.ownerGroup)).length;
}catch(e){}
if(!faultCount && !isNaN(domFault))faultCount = domFault;
}
if(!outageCount){
try{
const oLogs = JSON.parse(rawGet('outage_logs')|| '[]');
outageCount = oLogs.filter(l => !l?.deleted && !fallbackDelJobs[String(l?.dateTimeSaved || '')]&& matchesScope(l?.ownerGroup)).length;
}catch(e){}
if(!outageCount && !isNaN(domOutage))outageCount = domOutage;
}
if(!techPendingCount && !techTravelingCount && !techCompletedCount &&(!isNaN(domPending)|| !isNaN(domTraveling))){
techPendingCount = isNaN(domPending)?0:domPending;
techTravelingCount = isNaN(domTraveling)?0:domTraveling;
}
if(!techCompletedCount && !faultCount && !outageCount && !isNaN(domCompleted)){
techCompletedCount = domCompleted;
}
try{
const delMap = JSON.parse(rawGet('elec_deleted_labeled_places_map')|| '{}');
const allPins = JSON.parse(rawGet('elec_labeled_places_list')|| '[]');
const scopedPins = allPins.filter(p => p?.id && !delMap[p.id]&& p.scadaNode && matchesScope(p.ownerGroup));
scadaCount = scopedPins.length;
openSwitchCount = scopedPins.filter(p => isVoiceSwitchablePin(p)&&(p.scadaNode?.st === 'O' || p.scadaNode?.currentState === 'open')).length;
tieCount = scopedPins.filter(p => isVoiceTieCandidatePin(p)).length;
}catch(e){}
try{
const plans = JSON.parse(rawGet('elec_pm_calendar_plans_v1')|| '[]');
const myPlans = plans.filter(p => p && !p.pmDeleted && matchesScope(p.ownerGroup));
pmActiveCount = myPlans.filter(p => p.status !== 'done').length;
radarCount = myPlans.filter(p => p.status !== 'done' && !isVoiceEmergencyOutagePlan(p)&& p.pub && p.oz).length;
}catch(e){}
let scadaCbRcCount = 0;
try{
const delMap2 = JSON.parse(rawGet('elec_deleted_labeled_places_map')|| '{}');
const allPins2 = JSON.parse(rawGet('elec_labeled_places_list')|| '[]');
scadaCbRcCount = allPins2.filter(p =>{
if(!p?.id || delMap2[p.id]|| !p.scadaNode || !matchesScope(p.ownerGroup))return false;
const t = String(p.scadaNode.t || '').trim().toUpperCase();
return t === 'CB' || t === 'RC';
}).length;
}catch(e){}
let openPatrolDefectsCount = 0;
let shiftHandoverCount = 0;
let pmPrepPendingCount = 0;
try{
const patrolArr = JSON.parse(rawGet('elec_scada_patrol_defects_v1')|| '[]');
if(Array.isArray(patrolArr)){
openPatrolDefectsCount = patrolArr.filter(d => d && !d.deleted && String(d.status || 'open')!== 'resolved' && String(d.status || 'open')!== 'converted' && matchesScope(d.ownerGroup || d.branch)).length;
}
}catch(e){}
try{
const handoverArr = JSON.parse(rawGet('elec_scada_shift_handover_v1')|| '[]');
if(Array.isArray(handoverArr)){
shiftHandoverCount = handoverArr.filter(h => h && !h.deleted && matchesScope(h.ownerGroup || h.branch)).length;
}
}catch(e){}
try{
const plans2 = JSON.parse(rawGet('elec_pm_calendar_plans_v1')|| '[]');
pmPrepPendingCount = plans2.filter(p =>{
if(!p || p.pmDeleted || p.status === 'done' || !matchesScope(p.ownerGroup))return false;
const sw = String(p.switchingStatus??p.sws??'').toLowerCase();
const sn = String(p.siteNotifyStatus??p.sns??'').toLowerCase();
return sw === 'pending' || sw === 'p' || sw === 'need_off' || sn === 'pending' || sn === 'p' || sn === 'need_off';
}).length;
}catch(e){}
let safetyRegistryCount = 0;
let kytLogsCount = 0;
let dutyRosterStaffToday =[];
try{
const safetyList = JSON.parse(rawGet('elec_grid_safety_registry_v1')|| '[]');
if(Array.isArray(safetyList)){
safetyRegistryCount = safetyList.filter(x => x && !x.deleted && matchesScope(x.ownerGroup)).length;
}
}catch(e){}
try{
const kytList = JSON.parse(rawGet('elec_kyt_zero_accident_logs_v1')|| '[]');
if(Array.isArray(kytList)){
kytLogsCount = kytList.filter(x => x && !x.deleted && matchesScope(x.ownerGroup)).length;
}
}catch(e){}
try{
dutyRosterStaffToday = Array.from(document.querySelectorAll('#peaDutyRosterCard [data-duty-fill-name]'))
.map(el => String(el.getAttribute('data-duty-fill-name')|| '').trim())
.filter(Boolean)
.slice(0,6);
}catch(e){}
let incidentReportsSavedCount = 0;
let damageConsentSavedCount = 0;
let workTrackingActiveCount = 0;
let workTrackingCompletedCount = 0;
let outageRadioSavedCount = 0;
try{
const irArr = JSON.parse(rawGet('elec_incident_reports_meta_v1')|| '[]');
if(Array.isArray(irArr)){
incidentReportsSavedCount = irArr.filter(x => x && !x.deleted && matchesScope(x.ownerGroup || x.officeBranch)).length;
}
}catch(e){}
try{
const dcArr = JSON.parse(rawGet('elec_damage_consents_meta_v1')|| '[]');
if(Array.isArray(dcArr)){
damageConsentSavedCount = dcArr.filter(x => x && !x.deleted && matchesScope(x.ownerGroup || x.officeBranch)).length;
}
}catch(e){}
try{
const wtArr = JSON.parse(rawGet('elec_work_tracking_jobs_meta_v1')|| '[]');
if(Array.isArray(wtArr)){
const scopedWt = wtArr.filter(x => x && !x.deleted && matchesScope(x.ownerGroup || x.branch));
workTrackingCompletedCount = scopedWt.filter(x => String(x.status || '').toLowerCase()=== 'completed' || /เสร็จสิ้น/.test(String(x.status || ''))).length;
workTrackingActiveCount = scopedWt.length - workTrackingCompletedCount;
}
}catch(e){}
try{
const orArr = JSON.parse(rawGet('elec_outage_radio_records_v1')|| '[]');
if(Array.isArray(orArr)){
outageRadioSavedCount = orArr.filter(x => x && !x.deleted && matchesScope(x.ownerGroup || x.peaBranch)).length;
}
}catch(e){}
if(acc.isTechPage){
return{
currentPage:'หน้าปฏิบัติงานช่างภาคสนาม',
userRole:acc.role,
isReadOnlyViewer:acc.isReadOnlyViewer,
branchGroup:adminAll?`รวมทุกสาขา (${grp} เป็นสาขาตัวอย่าง)`:grp,
pendingFieldJobs:techPendingCount,
travelingFieldJobs:techTravelingCount,
totalOpenFieldJobs:techPendingCount + techTravelingCount,
completedFieldJobs:techCompletedCount,
damageConsentRecords:damageConsentSavedCount,
workTrackingActiveJobs:workTrackingActiveCount,
workTrackingCompletedJobs:workTrackingCompletedCount,
scadaEquipmentPins:scadaCount,
scadaCbAndRcBreakers:scadaCbRcCount,
currentlyOpenSwitches:openSwitchCount,
tieSwitchesAvailable:tieCount,
openLinePatrolRiskPoints:openPatrolDefectsCount,
shiftHandoverLogs:shiftHandoverCount,
gridSafetyWatchPoints:safetyRegistryCount,
kytSafetyCheckLogs:kytLogsCount,
activePmPlans:pmActiveCount,
pmPlansWaitingSwitchingOrSiteNotify:pmPrepPendingCount,
activePublicRadarZones:radarCount,
publicRadarUrl:getPublicOutageRadarUrl(false),
boundaryReminder:'สำหรับการพรีเซนต์หน้าจอปัจจุบันให้บรรยายเฉพาะฟีเจอร์บนหน้าปฏิบัติงานช่างภาคสนามตามสิทธิ์ปัจจุบัน (งดพูดชื่อไฟล์โค้ด)'
};
}
return{
currentPage:'หน้าศูนย์สั่งการหลัก',
userRole:acc.role,
isReadOnlyViewer:acc.isReadOnlyViewer,
branchGroup:adminAll?`รวมทุกสาขา (${grp} เป็นสาขาตัวอย่าง)`:grp,
isAdminAllBranchesView:adminAll,
totalFaultRecordsTab1:faultCount,
totalOutageReportsTab2:outageCount,
incidentReportsTab5Saved:incidentReportsSavedCount,
damageConsentTab6Saved:damageConsentSavedCount,
outageRadioFormsSaved:outageRadioSavedCount,
workTrackingActiveJobs:workTrackingActiveCount,
workTrackingCompletedJobs:workTrackingCompletedCount,
activeShiftDutyStaff:dutyRosterStaffToday,
scadaEquipmentPins:scadaCount,
scadaCbAndRcBreakers:scadaCbRcCount,
currentlyOpenSwitches:openSwitchCount,
tieSwitchesAvailable:tieCount,
openLinePatrolRiskPoints:openPatrolDefectsCount,
shiftHandoverLogs:shiftHandoverCount,
gridSafetyWatchPoints:safetyRegistryCount,
kytSafetyCheckLogs:kytLogsCount,
activePmPlans:pmActiveCount,
pmPlansWaitingSwitchingOrSiteNotify:pmPrepPendingCount,
activePublicRadarZones:radarCount,
pendingTechDispatchJobs:techPendingCount + techTravelingCount,
publicRadarUrl:getPublicOutageRadarUrl(false)
};
}
function openStandaloneToolInDock(relUrl,labelTxt){
const acc = getVoiceAccessProfile();
if(!acc.canUseMainCommandTabs)return false;
exitVoiceActivatedSimModeIfNeeded();
restoreTab1DemoBackupIfNeeded();
const dock = document.getElementById('leftBrowserDock');
const iframe = document.getElementById('leftBrowserIframe');
const urlInp = document.getElementById('leftBrowserUrlInput');
const retBar = document.getElementById('mobileScadaReturnBar');
const retTxt = document.getElementById('mobileScadaReturnText');
if(typeof window.openLeftWebBrowser === 'function'){
openedLeftDockByVoice = true;
window.openLeftWebBrowser();
if(typeof window.loadLeftBrowserUrl === 'function'){
window.loadLeftBrowserUrl(relUrl,true);
}
}
if(dock && iframe){
openedLeftDockByVoice = true;
dock.classList.remove('hidden');
dock.classList.add('flex');
if(window.innerWidth < 1024){
dock.classList.add('mobile-force-open');
if(retTxt)retTxt.textContent = labelTxt;
retBar?.classList.remove('hidden');
retBar?.classList.add('flex');
}
const cleanFile = relUrl.replace(/^\.\//,'');
if(!(iframe.getAttribute('src')|| '').includes(cleanFile)){
iframe.src = relUrl;
}
if(urlInp)urlInp.value = relUrl;
return true;
}
return false;
}
async function handleNavigateAppScreen(screen){
const target = String(screen || '').trim().toLowerCase();
const acc = getVoiceAccessProfile();
setDockMinimized(true);
if(!acc.canAccessCurrentPage){
return buildCrossPageDeniedResult('หน้าศูนย์สั่งการหลัก');
}
const MAIN_PAGE_ONLY_SCREENS ={
fault_form:'แท็บ 1 ฟอร์มรายงานเหตุ TR/TL',
outage_form:'แท็บ 2 ฟอร์มรับแจ้งไฟฟ้าขัดข้องและเช็กเลข CA',
fuse_calc:'แท็บ 3 เครื่องคำนวณฟิวส์เมน 22kV',
dashboard_stats:'แท็บ 4 แดชบอร์ดสถิติกราฟ',
incident_report:'แท็บ 5 ใบรายงานเหตุการณ์แก้กระแสไฟฟ้าขัดข้อง (A4)',
outage_radio:'ระบบฟอร์มวิทยุขอดับไฟฟ้า (จฟ.7 - ร.29)',
cloud_backup:'หน้าต่างสำรองและกู้คืนข้อมูลบนหน้าศูนย์สั่งการหลัก',
history_logs:'คลังประวัติใบงานและส่งออก Excel บนหน้าหลัก'
};
if((acc.isTechPage || !acc.canUseMainCommandTabs)&& MAIN_PAGE_ONLY_SCREENS[target]){
return buildCrossPageDeniedResult(MAIN_PAGE_ONLY_SCREENS[target]);
}
const viewerHint = acc.isReadOnlyViewer?' (โหมดผู้สำรวจ: ดูข้อมูลอย่างเดียว ไม่แนะนำปุ่มบันทึกหรือแก้ไขข้อมูลจริง)':'';
if(target === 'damage_consent'){
closeVoiceOpenedPmAndRadarModals();
if(acc.isTechPage){
closePeaVoiceSubToolModal();
window.switchTechMainTab?.('consent');
await window.ensureDamageConsentLoaded?.(true);
await window.PeaDamageConsent?.onTabActivated?.('peaDamageConsentTechMount');
runGuidedAutoScrollSequence(window,[
{topZero:true,delayMs:100},
{selector:'#techDamageConsentViewWrapper [data-dc-field="citizenId"], #techDamageConsentViewWrapper',delayMs:1400,block:'center'},
{selector:'#techDamageConsentViewWrapper [data-dc-role="preview-stage"], #techDamageConsentViewWrapper',delayMs:3800,block:'center'},
{topZero:true,delayMs:6400}
]);
return{
ok:true,
screen:'damage_consent',
currentPage:'หน้าปฏิบัติงานช่างภาคสนาม',
userRole:acc.role,
note:'เปิดแท็บหนังสือยินยอมชดใช้ค่าเสียหายขนาด A4 บนหน้าช่างภาคสนาม พร้อมระบบ AI สแกนบัตรประชาชนตรวจเลข 13 หลัก ชุดพัสดุค่าเสียหายมาตรฐาน ลายเซ็นอิเล็กทรอนิกส์ และปุ่มส่งออก PDF แชร์เข้า LINE เรียบร้อยแล้วค่ะ' + viewerHint
};
}
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
window.switchTab?.('tab6');
await window.ensureDamageConsentLoaded?.(true);
await window.openDamageConsentTab?.();
runGuidedAutoScrollSequence(window,[
{topZero:true,delayMs:100},
{selector:'#tab6 [data-dc-field="citizenId"], #tab6',delayMs:1400,block:'center'},
{selector:'#tab6 [data-dc-role="preview-stage"], #tab6',delayMs:3800,block:'center'},
{topZero:true,delayMs:6400}
]);
return{
ok:true,
screen:'damage_consent',
tab:'tab6',
userRole:acc.role,
note:'เปิดแท็บ 6 หนังสือยินยอมชดใช้ค่าเสียหายขนาด A4 พร้อมระบบ AI สแกนบัตรประชาชน 13 หลัก ชุดพัสดุค่าเสียหายมาตรฐาน ติดตามสถานะชำระหนี้ และส่งต่อข้อมูลข้ามไปใบรายงานเหตุการณ์แท็บ 5 เรียบร้อยแล้วค่ะ' + viewerHint
};
}
if(target === 'work_tracking'){
closeVoiceOpenedPmAndRadarModals();
await window.ensureWorkTrackingLoaded?.(true);
if(typeof window.openWorkTrackingWorkspace === 'function'){
await window.openWorkTrackingWorkspace();
return{
ok:true,
screen:'work_tracking',
currentPage:acc.isTechPage?'หน้าปฏิบัติงานช่างภาคสนาม':'หน้าศูนย์สั่งการหลัก',
userRole:acc.role,
summary:collectBranchLiveSummary(),
note:'เปิดหน้าต่างระบบติดตามงานไฟฟ้าภายในกลุ่ม กฟส. ครบทั้ง 4 ประเภทงาน (วัดโหลดหม้อแปลง แก้ไขแรงดันตก ปัก/ย้ายเสาไฟฟ้า และเชื่อมสายตัดจ่าย) พร้อมการ์ดสรุป KPI และการแนบรูปขึ้น Google Drive เรียบร้อยแล้วค่ะ' + viewerHint
};
}
return{ok:false,error:'ไม่สามารถเปิดระบบติดตามงานไฟฟ้าได้ในขณะนี้ค่ะ'};
}
if(target === 'outage_radio'){
closeVoiceOpenedPmAndRadarModals();
await window.ensureOutageRadioLoaded?.(true);
if(typeof window.openOutageRadioWorkspace === 'function'){
await window.openOutageRadioWorkspace();
return{
ok:true,
screen:'outage_radio',
currentPage:'หน้าศูนย์สั่งการหลัก',
userRole:acc.role,
summary:collectBranchLiveSummary(),
note:'เปิดระบบฟอร์มวิทยุขอดับไฟฟ้า (จฟ.7 - ร.29) รองรับดึงข้อมูลจากแผนงาน PM อัตโนมัติ เลือกหมุดสกาด้า วาดผังสวิชชิ่งแนวนอนใบที่ 2 และส่งลิงก์สั้นให้ผู้บริหารเซ็นอนุมัติผ่าน LINE เรียบร้อยแล้วค่ะ' + viewerHint
};
}
return{ok:false,error:'ไม่สามารถเปิดระบบวิทยุขอดับไฟฟ้าได้ในขณะนี้ค่ะ'};
}
if(target === 'incident_report'){
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
window.switchTab?.('tab5');
await window.ensureIncidentReportLoaded?.(false);
await window.PeaIncidentReport?.onTabActivated?.();
runGuidedAutoScrollSequence(window,[
{topZero:true,delayMs:80},
{selector:'#peaIrNongPrCard',delayMs:1300,block:'center'},
{selector:'#peaIrPreviewOuter',delayMs:3800,block:'center'},
{topZero:true,delayMs:6500}
]);
return{
ok:true,
screen:'incident_report',
tab:'tab5',
userRole:acc.role,
note:'เปิดแท็บ 5 ใบรายงานเหตุการณ์ขนาด A4 พร้อมผู้ช่วยร่างและตรวจทานข้อความราชการตามคำบอก และตัวดึงข้อมูลจากรายการ รับแจ้ง / TR/TL เรียบร้อยแล้วค่ะ' + viewerHint
};
}
if(target === 'fault_form'){
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
window.switchTab?.('tab1');
runGuidedAutoScrollSequence(window,[
{topZero:true,delayMs:80},
{selector:'#circuitSelect, #systemSelect',delayMs:1600,block:'center'},
{selector:'#currentsField, #currA',delayMs:3800,block:'center'},
{selector:'#weatherSelect, #liveWeatherStatus',delayMs:6200,block:'center'},
{selector:'#deviceInput, #disconnectDeviceInput',delayMs:8600,block:'center'},
{topZero:true,delayMs:11200}
]);
return{
ok:true,
screen:'fault_form',
tab:'tab1',
userRole:acc.role,
note:'เปิดแท็บ 1 ฟอร์มรายงานเหตุ TR/TL บนหน้าศูนย์สั่งการ และกำลังเลื่อนหน้าจอพาชมช่องกรอกกระแสลัดวงจร เรดาร์น้ำฝน Rain Alarm และอุปกรณ์สวิตช์ให้อัตโนมัติ' + viewerHint
};
}
if(target === 'outage_form'){
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
window.switchTab?.('tab2');
runGuidedAutoScrollSequence(window,[
{topZero:true,delayMs:80},
{selector:'#peaDutyRosterCard',delayMs:1200,block:'center'},
{selector:'#autoFillCustomerContainer',delayMs:3800,block:'center'},
{selector:'#sortable-tab2',delayMs:6500,block:'center'},
{selector:'#historyListOutage',delayMs:9200,block:'center'},
{topZero:true,delayMs:11800}
]);
return{
ok:true,
screen:'outage_form',
tab:'tab2',
userRole:acc.role,
summary:collectBranchLiveSummary(),
note:'เปิดแท็บ 2 รับแจ้งไฟฟ้าขัดข้อง พร้อมเลื่อนพาชมตารางเวรแก้กระแสไฟฟ้าขัดข้องประจำกะ ช่องวางข้อมูลตรวจจับเลข CA 12 หลักค้างจ่ายอัตโนมัติ และประวัติรับแจ้ง' + viewerHint
};
}
if(target === 'fuse_calc'){
return await handleDemoCalculate22kVFuse({kva:160});
}
if(target === 'dashboard_stats'){
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
window.switchTab?.('tab4');
window.loadAnalyticsData?.();
await new Promise(r => setTimeout(r,150));
const fTxt = document.getElementById('analyticsFaultCount')?.textContent || '';
const oTxt = document.getElementById('analyticsOutageCount')?.textContent || '';
runGuidedAutoScrollSequence(window,[
{topZero:true,delayMs:100},
{selector:'#analyticsFaultCount',delayMs:1600,block:'center'},
{selector:'#issueBarChart',delayMs:4000,block:'center'},
{selector:'#systemDoughnutChart',delayMs:6800,block:'center'},
{topZero:true,delayMs:9600}
]);
return{
ok:true,
screen:'dashboard_stats',
tab:'tab4',
analyticsFaultText:fTxt,
analyticsOutageText:oTxt,
summary:collectBranchLiveSummary(),
note:'เปิดแท็บ 4 แดชบอร์ดสถิติกราฟ โหลดข้อมูลล่าสุด และกำลังเลื่อนพาชมกราฟอาการขัดข้องยอดฮิตและสัดส่วนระบบ 22kV/115kV ให้อัตโนมัติ' + viewerHint
};
}
if(target === 'history_logs'){
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
window.switchTab?.('tab1');
window.loadFaultHistory?.();
runGuidedAutoScrollSequence(window,[
{selector:'#statFaultTotal',delayMs:150,block:'center'},
{selector:'#searchFaultInput',delayMs:1800,block:'center'},
{selector:'#historyListFault',delayMs:3600,block:'center'}
]);
return{
ok:true,
screen:'history_logs',
summary:collectBranchLiveSummary(),
note:'เลื่อนหน้าจอลงไปยังคลังประวัติรายงานเหตุและปุ่มส่งออกไฟล์ Excel เรียบร้อยแล้ว' + viewerHint
};
}
if(target === 'tech_dispatch'){
closePeaVoiceSubToolModal();
closeVoiceOpenedPmAndRadarModals();
exitVoiceActivatedSimModeIfNeeded();
if(acc.isTechPage){
window.switchTechMainTab?.('jobs');
runGuidedAutoScrollSequence(window,[
{topZero:true,delayMs:100},
{selector:'#shiftQuickPills',delayMs:1400,block:'center'},
{selector:'#jobCardsContainer',delayMs:3200,block:'center'}
]);
return{
ok:true,
screen:'tech_dispatch',
currentPage:'หน้าปฏิบัติงานช่างภาคสนาม',
userRole:acc.role,
summary:collectBranchLiveSummary(),
note:acc.isReadOnlyViewer
?'เปิดแท็บรายการใบงานช่างภาคสนาม (โหมดผู้สำรวจ ดูสถานะใบงานอย่างเดียว)'
:'เปิดแท็บรายการใบงานช่างภาคสนาม พร้อมเลื่อนชมสรุปยอดงาน ตัวกรองกะ และการ์ดใบงานสำหรับกดนำทาง GPS และส่งผลปิดงานแนบรูปถ่ายหน้างาน'
};
}
const scadaWin = await ensureScadaMapWindowReady();
scadaWin?.switchTechMainTab?.('jobs');
if(scadaWin){
runGuidedAutoScrollSequence(scadaWin,[
{topZero:true,delayMs:120},
{selector:'#shiftQuickPills',delayMs:1400,block:'center'},
{selector:'#jobCardsContainer',delayMs:3200,block:'center'}
]);
}
return{
ok:true,
screen:'tech_dispatch',
currentPage:'หน้าศูนย์สั่งการหลัก (แผงติดตามงานช่างฝั่งซ้าย)',
summary:collectBranchLiveSummary(),
note:'เปิดแผงติดตามกระดานงานช่างฝั่งซ้ายของศูนย์สั่งการ เพื่อให้เจ้าหน้าที่ศูนย์สั่งการดูสถานะการรับงานและการเดินทางของทีมช่างแบบเรียลไทม์' + viewerHint
};
}
if(target === 'scada_map'){
closePeaVoiceSubToolModal();
const scadaWin = await ensureScadaMapWindowReady();
if(scadaWin){
runGuidedAutoScrollSequence(scadaWin,[
{selector:'#labeledInteractiveMap, #mapFullscreenContainer',delayMs:220,block:'center'},
{selector:'#scadaFaultLocatorPanel, #scadaControlToolbar, #labeledInteractiveMap',delayMs:4200,block:'center'},
{selector:'#labeledInteractiveMap, #mapFullscreenContainer',delayMs:7200,block:'center'}
]);
}
return{
ok:true,
screen:'scada_map',
currentPage:acc.isTechPage?'หน้าปฏิบัติงานช่างภาคสนาม':'หน้าศูนย์สั่งการหลัก',
canEditRealScadaPins:acc.canEditScadaAndPm,
summary:collectBranchLiveSummary(),
note:acc.isTechPage
?'เปิดแท็บแผนที่ผังสายส่งสกาด้าบนหน้าช่าง สำหรับค้นหาตำแหน่งสวิตช์ นำทาง GPS และตรวจสอบแนวสายส่ง (การปรับแก้หมุดจริงสงวนสิทธิ์เฉพาะศูนย์สั่งการ แต่ช่างสามารถใช้โหมดซ้อมจำลองได้เต็มรูปแบบ)'
:('เปิดแผนที่ผังสกาด้าบนแผนที่และเลื่อนจัดกึ่งกลางแผนที่ให้ชมชัดเจนแล้ว' + viewerHint)
};
}
if(target === 'pm_calendar'){
return await handleDemoPmOutageRadarStep('open_calendar');
}
if(target === 'public_outage_radar'){
return await handleDemoPmOutageRadarStep('open_public_radar');
}
if(target === 'meter_form'){
closeVoiceOpenedPmAndRadarModals();
if(acc.isTechPage){
if(acc.isReadOnlyViewer){
return{
ok:false,
forbiddenRole:true,
reason:'viewer_read_only',
userRole:acc.role,
instructionForAi:'แจ้งผู้สำรวจอย่างสุภาพว่าบัญชีดูอย่างเดียวไม่สามารถเปิดกรอกใบสับเปลี่ยนมิเตอร์บนหน้าปฏิบัติงานช่างได้ค่ะ'
};
}
const subWin = await openOrLocateSubWindowIframe('meter_form');
if(subWin){
return{ok:true,screen:'meter_form',currentPage:'หน้าปฏิบัติงานช่างภาคสนาม',note:'เปิดหน้าต่างแบบฟอร์มใบรายงานสับเปลี่ยนมิเตอร์ชำรุดบนหน้าช่างเรียบร้อยแล้วค่ะ พร้อมรับคำสั่งกรอกข้อมูลตามบอกได้เลยค่ะ'};
}
return{ok:false,error:'ไม่สามารถเปิดหน้าต่างใบรายงานสับเปลี่ยนมิเตอร์ชำรุดได้ในขณะนี้'};
}
if(openStandaloneToolInDock('./meter-form.html','📋 แบบฟอร์มขอสับเปลี่ยนมิเตอร์')){
return{ok:true,screen:'meter_form',note:'เปิดหน้าแบบฟอร์มรายงานมิเตอร์ชำรุด เซ็นชื่อออนไลน์ 4 ช่อง และส่งออก PDF 1 หน้า A4 แล้ว' + viewerHint};
}
return buildCrossPageDeniedResult('หน้าต่างแบบฟอร์มสับเปลี่ยนมิเตอร์ฝั่งซ้ายของศูนย์สั่งการ');
}
if(target === 'tx_load_form'){
closeVoiceOpenedPmAndRadarModals();
if(acc.isTechPage){
if(acc.isReadOnlyViewer){
return{
ok:false,
forbiddenRole:true,
reason:'viewer_read_only',
userRole:acc.role,
instructionForAi:'แจ้งผู้สำรวจอย่างสุภาพว่าบัญชีดูอย่างเดียวไม่สามารถเปิดกรอกฟอร์มวัดโหลดหม้อแปลงบนหน้าปฏิบัติงานช่างได้ค่ะ'
};
}
const subWin = await openOrLocateSubWindowIframe('tx_load_form');
if(subWin){
return{ok:true,screen:'tx_load_form',currentPage:'หน้าปฏิบัติงานช่างภาคสนาม',note:'เปิดหน้าต่างระบบวัดโหลดหม้อแปลงจำหน่ายบนหน้าช่างเรียบร้อยแล้วค่ะ พร้อมรับคำสั่งกรอกค่ากระแสและพิกัดหม้อแปลงได้เลยค่ะ'};
}
return{ok:false,error:'ไม่สามารถเปิดหน้าต่างระบบวัดโหลดหม้อแปลงได้ในขณะนี้'};
}
if(openStandaloneToolInDock('./tx-load-form.html','📊 ระบบวัดโหลดหม้อแปลง')){
return{ok:true,screen:'tx_load_form',note:'เปิดหน้าวัดโหลดหม้อแปลง คำนวณพิกัด F/L เกณฑ์ 80% และปุ่มส่งสร้างแผนงาน PM แก้โหลดเกินอัตโนมัติแล้ว' + viewerHint};
}
return buildCrossPageDeniedResult('หน้าต่างระบบวัดโหลดหม้อแปลงฝั่งซ้ายของศูนย์สั่งการ');
}
if(target === 'executive_infographic'){
if(acc.isTechPage || !acc.canUseMainCommandTabs){
return buildCrossPageDeniedResult('แท็บ 4 ภาพอินโฟกราฟิกสรุปผู้บริหาร');
}
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
window.switchTab?.('tab4');
window.loadAnalyticsData?.();
await new Promise(r => setTimeout(r,150));
window.renderPeaExecutiveInfographicCanvas?.();
runGuidedAutoScrollSequence(window,[
{selector:'#peaExecutiveInfographicCard, #peaExecInfographicCanvas, #systemDoughnutChart',delayMs:220,block:'center'}
]);
return{
ok:true,
screen:'executive_infographic',
tab:'tab4',
note:'เปิดแท็บ 4 และสร้างภาพอินโฟกราฟิกสรุปผู้บริหารเรียบร้อยแล้วค่ะ สามารถกดดาวน์โหลดเป็นไฟล์รูปภาพ PNG ส่งรายงานผู้บริหารได้ทันทีค่ะ' + viewerHint
};
}
if(target === 'duty_roster'){
closeVoiceOpenedPmAndRadarModals();
if(!acc.isTechPage && acc.canUseMainCommandTabs){
window.switchTab?.('tab2');
}
if(typeof window.openPeaDutyRosterModal === 'function'){
await window.openPeaDutyRosterModal(acc.isTechPage?'daily':undefined);
return{ok:true,screen:'duty_roster_modal',note:'เปิดหน้าต่างตารางเวรแก้กระแสไฟฟ้าขัดข้องอัจฉริยะ 3 กะ รองรับนำเข้าไฟล์ตารางเวรด้วย AI และส่งสรุปเวรเข้า LINE เรียบร้อยแล้วค่ะ' + viewerHint};
}
return{ok:false,error:'ยังไม่สามารถเปิดหน้าต่างตารางเวรได้ในขณะนี้ค่ะ'};
}
if(target === 'scada_tie_advisor'){
closePeaVoiceSubToolModal();
const scadaWin = await ensureScadaMapWindowReady();
if(scadaWin && typeof scadaWin.toggleScadaTieAdvisorPanel === 'function'){
await scadaWin.toggleScadaTieAdvisorPanel(true);
return{ok:true,screen:'scada_tie_advisor',note:'เปิดแผงที่ปรึกษาวิเคราะห์จุดสับพ่วงจ่ายไฟสำรองอัตโนมัติ (Tie Advisor) บนแผนที่ผังสกาด้าเรียบร้อยแล้วค่ะ' + viewerHint};
}
return{ok:false,error:'ไม่สามารถเปิดแผงที่ปรึกษาสับพ่วงไฟบนผังสกาด้าได้ในขณะนี้ค่ะ'};
}
if(target === 'weather_radar'){
closePeaVoiceSubToolModal();
const scadaWin = await ensureScadaMapWindowReady();
if(scadaWin && typeof scadaWin.toggleWeatherRadarLayer === 'function'){
await scadaWin.toggleWeatherRadarLayer(true);
return{ok:true,screen:'scada_map',note:'เปิดชั้นข้อมูลเรดาร์ฝนและกลุ่มเมฆพายุสดซ้อนทับบนแผนที่ผังสายส่งสกาด้าเรียบร้อยแล้วค่ะ' + viewerHint};
}
return{ok:false,error:'ไม่สามารถเปิดชั้นข้อมูลเรดาร์ฝนสดบนผังสกาด้าได้ในขณะนี้ค่ะ'};
}
if(target === 'cloud_backup'){
closeVoiceOpenedPmAndRadarModals();
if(typeof window.openBackupModal === 'function'){
window.openBackupModal();
return{ok:true,screen:'cloud_backup_modal',note:'เปิดหน้าต่างสำรองและกู้คืนข้อมูลระบบ ทั้งไฟล์สำรองในเครื่อง สำรองอัตโนมัติ และ Google Drive เรียบร้อยแล้วค่ะ' + viewerHint};
}
return{ok:false,error:'ไม่สามารถเปิดหน้าต่างสำรองข้อมูลได้ในขณะนี้ค่ะ'};
}
if(target === 'pm_line_summary'){
closePeaLivePublicRadarPreview();
if(typeof window.openPmCalendarModal === 'function'){
await window.openPmCalendarModal();
}
await new Promise(r => setTimeout(r,160));
if(typeof window.openPmLineSummaryModal === 'function'){
window.openPmLineSummaryModal();
return{ok:true,screen:'pm_line_summary',note:'เปิดหน้าต่างสรุปแผนงานบำรุงรักษาส่ง LINE พร้อมข้อมูลสถานะเตรียมการดับไฟและแจ้งหน้างานครบทุกรายการแล้วค่ะ'};
}
return{ok:false,error:'ไม่สามารถเปิดหน้าต่างสรุปแผนงาน PM ส่ง LINE ได้ในขณะนี้ค่ะ'};
}
if(target === 'line_patrol'){
if(typeof window.openLinePatrolModal === 'function'){
await window.openLinePatrolModal();
return{ok:true,screen:'line_patrol_modal',note:'เปิดหน้าต่างบันทึกจุดเสี่ยงลาดตระเวนสายส่ง จุดร้อน Thermo Scan และระบบรวบแปลงเป็นแผนงาน PM อัตโนมัติเรียบร้อยแล้วค่ะ' + viewerHint};
}
const scadaWin = await ensureScadaMapWindowReady();
if(scadaWin && typeof scadaWin.openLinePatrolModal === 'function'){
await scadaWin.openLinePatrolModal();
return{ok:true,screen:'line_patrol_modal',note:'เปิดหน้าต่างจุดเสี่ยงลาดตระเวนสายส่งเรียบร้อยแล้วค่ะ' + viewerHint};
}
return{ok:false,error:'ไม่สามารถเปิดหน้าต่างจุดเสี่ยงลาดตระเวนได้ในขณะนี้ค่ะ'};
}
if(target === 'scada_eng_audit'){
if(typeof window.openScadaEngAuditModal === 'function'){
await window.openScadaEngAuditModal('phase');
return{ok:true,screen:'scada_eng_audit_modal',note:'เปิดหน้าต่างตรวจสอบความถูกต้องทางวิศวกรรมผังสายส่ง สแกนความต่อเนื่องเฟสสายไฟและลำดับฟิวส์แม่-ลูกเรียบร้อยแล้วค่ะ' + viewerHint};
}
const scadaWin = await ensureScadaMapWindowReady();
if(scadaWin && typeof scadaWin.openScadaEngAuditModal === 'function'){
await scadaWin.openScadaEngAuditModal('phase');
return{ok:true,screen:'scada_eng_audit_modal',note:'เปิดหน้าต่างตรวจสอบความถูกต้องทางวิศวกรรมผังสายส่งเรียบร้อยแล้วค่ะ' + viewerHint};
}
return{ok:false,error:'ไม่สามารถเปิดหน้าต่างตรวจสอบวิศวกรรมผังสายส่งได้ในขณะนี้ค่ะ'};
}
if(target === 'shift_handover'){
if(typeof window.openShiftHandoverModal === 'function'){
await window.openShiftHandoverModal();
return{ok:true,screen:'shift_handover_modal',note:'เปิดหน้าต่างสรุปส่งมอบงานกะ ทั้งงานค้าง สวิตช์ปลดค้าง/LOTO และข้อความส่งต่อเวรเข้า LINE เรียบร้อยแล้วค่ะ' + viewerHint};
}
const scadaWin = await ensureScadaMapWindowReady();
if(scadaWin && typeof scadaWin.openShiftHandoverModal === 'function'){
await scadaWin.openShiftHandoverModal();
return{ok:true,screen:'shift_handover_modal',note:'เปิดหน้าต่างสรุปส่งมอบงานกะเรียบร้อยแล้วค่ะ' + viewerHint};
}
return{ok:false,error:'ไม่สามารถเปิดหน้าต่างส่งมอบงานกะได้ในขณะนี้ค่ะ'};
}
if(target === 'grid_safety'){
if(typeof window.openPeaGridSafetyModal === 'function'){
await window.openPeaGridSafetyModal();
return{ok:true,screen:'grid_safety_modal',note:'เปิดหน้าต่างเฝ้าระวังผู้ใช้ไฟวิกฤต (Life-Support) และจุดเสี่ยงไฟย้อนกลับ Solar / DG Backfeed เรียบร้อยแล้วค่ะ' + viewerHint};
}
return{ok:false,error:'ไม่สามารถเปิดหน้าต่างเฝ้าระวังผู้ใช้ไฟวิกฤตได้ในขณะนี้ค่ะ'};
}
if(target === 'kyt_guard'){
if(typeof window.openPeaKytModal === 'function'){
await window.openPeaKytModal({tab:'checklist'});
return{ok:true,screen:'kyt_guard_modal',note:'เปิดหน้าต่างเช็กลิสต์ความปลอดภัย KYT 30 วินาที และ AI ตรวจชุด PPE ก่อนปฏิบัติงานเรียบร้อยแล้วค่ะ' + viewerHint};
}
return{ok:false,error:'ไม่สามารถเปิดหน้าต่างเช็กลิสต์ความปลอดภัย KYT ได้ในขณะนี้ค่ะ'};
}
if(target === 'group_call'){
if(typeof window.openPeaGroupCallModal === 'function'){
await window.openPeaGroupCallModal();
return{ok:true,screen:'group_call_modal',note:'เปิดห้องโทรกลุ่มออนไลน์ประจำสาขาแบบพูดสวนกันได้สองทาง เข้ารหัสเสียงปลอดภัยเรียบร้อยแล้วค่ะ'};
}
return{ok:false,error:'ไม่สามารถเปิดห้องโทรกลุ่มออนไลน์ได้ในขณะนี้ค่ะ'};
}
if(target === 'tech_materials'){
if(typeof window.openMaterialSummaryModal === 'function'){
window.openMaterialSummaryModal();
return{ok:true,screen:'tech_materials_modal',note:'เปิดหน้าต่างสรุปยอดเบิกใช้คลังพัสดุสนาม กฟภ. เรียบร้อยแล้วค่ะ' + viewerHint};
}
const scadaWin = await ensureScadaMapWindowReady();
if(scadaWin && typeof scadaWin.openMaterialSummaryModal === 'function'){
scadaWin.openMaterialSummaryModal();
return{ok:true,screen:'tech_materials_modal',note:'เปิดหน้าต่างสรุปยอดเบิกใช้คลังพัสดุสนาม กฟภ. บนแผงงานช่างเรียบร้อยแล้วค่ะ' + viewerHint};
}
return{ok:false,error:'หน้าต่างคลังพัสดุสนามเปิดใช้งานได้จากหน้าปฏิบัติงานช่างภาคสนามค่ะ'};
}
if(target === 'offline_map_precache'){
if(typeof window.openPeaOfflineMapPreCacheModal === 'function'){
window.openPeaOfflineMapPreCacheModal();
return{ok:true,screen:'offline_map_precache_modal',note:'เปิดหน้าต่างดาวน์โหลดแผนที่ออฟไลน์ล่วงหน้าสำหรับออกพื้นที่อับสัญญาณเรียบร้อยแล้วค่ะ'};
}
return{ok:false,error:'ไม่สามารถเปิดหน้าต่างดาวน์โหลดแผนที่ออฟไลน์ได้ในขณะนี้ค่ะ'};
}
if(target === 'global_omnibox'){
if(typeof window.openPeaGlobalOmnibox === 'function'){
window.openPeaGlobalOmnibox();
return{ok:true,screen:'global_omnibox_modal',note:'เปิดช่องค้นหาครอบจักรวาลสำหรับค้นหาใบงาน หมุดสกาด้า แผน PM และจุดเสี่ยงลาดตระเวนในช่องเดียวเรียบร้อยแล้วค่ะ'};
}
return{ok:false,error:'ไม่สามารถเปิดช่องค้นหาครอบจักรวาลได้ในขณะนี้ค่ะ'};
}
if(target === 'monthly_reset'){
if(acc.role === 'tech' || acc.isReadOnlyViewer){
return{
ok:false,
forbiddenRole:true,
userRole:acc.role,
instructionForAi:'แจ้งอย่างสุภาพว่าฟังก์ชันตัดยอดและเก็บถาวรไฟล์เอ็กเซลสงวนสิทธิ์เฉพาะแอดมินและผู้ใช้งานทั่วไปเท่านั้น (ถูกซ่อนไว้จากรหัสใช้งานช่างและผู้สำรวจ) ค่ะ'
};
}
if(typeof window.openMonthlyResetArchiveModal === 'function'){
window.openMonthlyResetArchiveModal();
return{ok:true,screen:'monthly_reset_modal',note:'เปิดหน้าต่างตัดยอดและส่งออกไฟล์เอ็กเซลเก็บถาวรรายเดือนเรียบร้อยแล้วค่ะ'};
}
if(typeof window.openTechResetArchiveModal === 'function'){
window.openTechResetArchiveModal();
return{ok:true,screen:'monthly_reset_modal',note:'เปิดหน้าต่างตัดยอดและส่งออกไฟล์เอ็กเซลเก็บถาวรเรียบร้อยแล้วค่ะ'};
}
return{ok:false,error:'ไม่สามารถเปิดหน้าต่างตัดยอดไฟล์เอ็กเซลได้ในขณะนี้ค่ะ'};
}
if(target === 'enterprise_security'){
if(acc.role !== 'admin'){
return{
ok:false,
forbiddenRole:true,
userRole:acc.role,
instructionForAi:'แจ้งอย่างสุภาพว่าศูนย์ความปลอดภัยระดับองค์กร ประวัติการใช้งาน Audit Trail และการตั้งค่า Private MQTT สงวนสิทธิ์เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นค่ะ'
};
}
if(typeof window.openPeaEnterpriseSecurityModal === 'function'){
window.openPeaEnterpriseSecurityModal('audit');
return{ok:true,screen:'enterprise_security_modal',note:'เปิดศูนย์ความปลอดภัยระดับองค์กร ประวัติการใช้งาน Audit Trail สำรองข้อมูล Google Drive และตั้งค่า Private MQTT เรียบร้อยแล้วค่ะ'};
}
return{ok:false,error:'ไม่สามารถเปิดศูนย์ความปลอดภัยระดับองค์กรได้ในขณะนี้ค่ะ'};
}
if(target === 'apps_script_sync'){
if(acc.role !== 'admin' || acc.isTechPage){
return{
ok:false,
forbiddenRole:true,
userRole:acc.role,
instructionForAi:'แจ้งอย่างสุภาพว่าศูนย์ตรวจสอบและซิงค์โค้ดหลังบ้านอัตโนมัติเปิดใช้งานได้เฉพาะผู้ดูแลระบบ (Admin) บนหน้าศูนย์สั่งการหลักเท่านั้นค่ะ'
};
}
if(typeof window.openAppsScriptStudioModal === 'function'){
await window.openAppsScriptStudioModal();
return{ok:true,screen:'apps_script_sync_modal',note:'เปิดศูนย์ตรวจสอบและซิงค์โค้ดหลังบ้านคลาวด์หลายโหนด พร้อมระบบตรวจและอัปเดตสิทธิ์ระบบอัตโนมัติเรียบร้อยแล้วค่ะ'};
}
return{ok:false,error:'ไม่สามารถเปิดศูนย์ซิงค์โค้ดหลังบ้านได้ในขณะนี้ค่ะ'};
}
if(target === 'user_manage' || target === 'node_manager'){
if(acc.role !== 'admin' || acc.isTechPage){
return{
ok:false,
forbiddenRole:true,
userRole:acc.role,
instructionForAi:'แจ้งอย่างสุภาพว่าหน้าจัดการบัญชีผู้ใช้งานและการจัดสมดุลโหนด 40 การไฟฟ้าสาขาสงวนสิทธิ์เฉพาะผู้ดูแลระบบ (Admin) บนหน้าศูนย์สั่งการหลักเท่านั้นค่ะ'
};
}
if(typeof window.openUserManageModal === 'function'){
window.openUserManageModal();
if(target === 'node_manager' && window.PeaNodeBalancer && typeof window.PeaNodeBalancer.openPanel === 'function'){
setTimeout(()=> window.PeaNodeBalancer.openPanel(),150);
}
return{ok:true,screen:'user_manage_modal',note:'เปิดหน้าต่างจัดการบัญชีผู้ใช้งาน สิทธิ์ 4 ระดับ และระบบจัดสมดุลโหนดคลาวด์ 40 การไฟฟ้าสาขาเรียบร้อยแล้วค่ะ'};
}
return{ok:false,error:'ไม่สามารถเปิดหน้าต่างจัดการผู้ใช้งานได้ในขณะนี้ค่ะ'};
}
return{ok:true,summary:collectBranchLiveSummary()};
}
async function handleDemoCalculate22kVFuse(args){
const acc = getVoiceAccessProfile();
if(acc.isTechPage || !acc.canUseMainCommandTabs){
return buildCrossPageDeniedResult('แท็บ 3 เครื่องคำนวณขนาดฟิวส์เมน 22kV');
}
const standardKvas =[30,50,75,100,125,160,200,250,315,400,500,630,800,1000,1250,1600,2000,2500];
const reqKva = Number(args?.kva)|| 160;
const chosenKva = standardKvas.reduce((prev,curr)=> Math.abs(curr - reqKva)< Math.abs(prev - reqKva)?curr:prev,160);
setDockMinimized(true);
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
const hvAmp = Number((chosenKva /(Math.sqrt(3)* 22)).toFixed(2));
let resKvaText = `${chosenKva} kVA`;
let resAmpText = `${hvAmp} A`;
let resInrushText = '';
let recommendedFuseText = '';
window.switchTab?.('tab3');
await new Promise(r => setTimeout(r,120));
const sel = document.querySelector('#transformer-list select.tx-input')|| document.querySelector('#tab3 select');
if(sel){
sel.value = String(chosenKva);
sel.dispatchEvent(new Event('change',{bubbles:true}));
}
const qtyInp = document.querySelector('#transformer-list input.tx-qty');
if(qtyInp){
qtyInp.value = '1';
qtyInp.dispatchEvent(new Event('input',{bubbles:true}));
}
window.calculateFuseCalc?.();
await new Promise(r => setTimeout(r,140));
resKvaText = document.getElementById('res-kva')?.textContent?.trim()|| resKvaText;
resAmpText = document.getElementById('res-amp')?.textContent?.trim()|| resAmpText;
resInrushText = document.getElementById('res-inrush')?.textContent?.trim()|| '';
recommendedFuseText = document.getElementById('res-fuse')?.textContent?.replace(/\s+/g,' ')?.trim()|| '';
runGuidedAutoScrollSequence(window,[
{selector:'#transformer-list',delayMs:80,block:'center'},
{selector:'#result-box-fuse',delayMs:1300,block:'center'}
]);
return{
ok:true,
tab:'tab3',
transformerKva:resKvaText,
ratedCurrent22kV:resAmpText,
inrushWithMultiplier:resInrushText,
recommendedTypeKFuse:recommendedFuseText || 'คำนวณตามมาตรฐานฟิวส์แรงสูง Type K ของ กฟภ.',
note:'เปิดแท็บ 3 เลือกขนาดหม้อแปลง กดปุ่มคำนวณขนาดฟิวส์ Type K และเลื่อนหน้าจอลงไปแสดงกล่องผลลัพธ์เรียบร้อยแล้วค่ะ'
};
}
async function handleDemoScadaFaultSearch(args){
const acc = getVoiceAccessProfile();
if(!acc.canAccessCurrentPage){
return buildCrossPageDeniedResult('หน้าศูนย์สั่งการหลัก');
}
const km = Math.max(0.3,Number(args?.distanceKm)|| 4.2);
const amp = Math.max(100,Number(args?.faultCurrentAmp)|| 1850);
const weather = String(args?.weather || 'ฝนตกหนัก').trim();
if(acc.isMainPage && document.getElementById('mainAppContent')){
snapshotTab1BeforeDemo();
isApplyingTab1DemoFill = true;
try{
const distEl = document.getElementById('distanceInput');
if(distEl)distEl.value = String(km);
const currAEl = document.getElementById('currA');
if(currAEl)currAEl.value = String(amp);
const qKm = document.getElementById('tab1QuickFaultKmInput');
if(qKm)qKm.value = String(km);
const qAmp = document.getElementById('tab1QuickFaultAmpInput');
if(qAmp)qAmp.value = String(amp);
}finally{
isApplyingTab1DemoFill = false;
}
}
const scadaWin = await ensureScadaMapWindowReady();
if(!scadaWin || !scadaWin.document){
return{ok:false,error:'ไม่สามารถเปิดหน้าแผนที่สกาด้าได้ในขณะนี้'};
}
clearDemoFaultHighlightLayer(scadaWin);
const{pins,seededDemo}= await ensureVoiceSimSandboxAndEquipment(scadaWin);
let chosenCircuit = String(args?.circuit || '').trim();
if(!chosenCircuit && pins.length > 0){
const freq ={};
pins.forEach(p =>{
const c = String(p.scadaNode?.fd || p.scadaNode?.circuit || p.scadaNode?.feeder || '').trim();
if(c && c.toUpperCase()!== 'TIE')freq[c]=(freq[c]|| 0)+ 1;
});
chosenCircuit = Object.entries(freq).sort((a,b)=> b[1]- a[1])[0]?.[0]|| '';
}
const sDoc = scadaWin.document;
if(typeof scadaWin.openScadaFaultLocatorPanel === 'function'){
await scadaWin.openScadaFaultLocatorPanel();
}
const cirEl = sDoc.getElementById('scadaFaultSourceSelect')|| sDoc.getElementById('scadaFaultCircuitSelect')|| sDoc.getElementById('scadaFaultCircuit');
if(cirEl){
if(chosenCircuit){
const opt = Array.from(cirEl.options ||[]).find(o => o.value === chosenCircuit || o.textContent.includes(`(${chosenCircuit})`)|| o.textContent.includes(chosenCircuit));
if(opt)cirEl.value = opt.value;
}
if(!cirEl.value && cirEl.options?.length > 1){
cirEl.selectedIndex = 1;
chosenCircuit = cirEl.options[1]?.textContent || cirEl.value;
}
cirEl.dispatchEvent(new Event('change',{bubbles:true}));
scadaWin.onFaultFilterPinsChanged?.(true);
}
const kmEl = sDoc.getElementById('scadaFaultKmInput')|| sDoc.getElementById('scadaFaultDistanceKm');
if(kmEl){
kmEl.value = String(km);
kmEl.dispatchEvent(new Event('input',{bubbles:true}));
}
const ampEl = sDoc.getElementById('scadaFaultAmpInput')|| sDoc.getElementById('scadaFaultCurrentAmp');
if(ampEl){
ampEl.value = String(amp);
ampEl.dispatchEvent(new Event('input',{bubbles:true}));
}
const wthEl = sDoc.getElementById('scadaFaultWeatherSelect')|| sDoc.getElementById('scadaFaultWeather');
if(wthEl){
const wOpt = Array.from(wthEl.options ||[]).find(o => o.value.includes(weather)|| o.textContent.includes('ฝน'));
if(wOpt)wthEl.value = wOpt.value;
wthEl.dispatchEvent(new Event('change',{bubbles:true}));
}
scrollElementSmoothlyInWin(scadaWin,'#scadaFaultKmInput, #scadaFaultResultBox, #labeledInteractiveMap','center');
if(typeof scadaWin.runScadaFaultLocatorSearch === 'function'){
scadaWin.runScadaFaultLocatorSearch();
}else if(typeof scadaWin.runScadaFaultLocator === 'function'){
scadaWin.runScadaFaultLocator();
}else if(typeof scadaWin.executeScadaFaultSearch === 'function'){
scadaWin.executeScadaFaultSearch();
}else{
try{
const safeTargetOrigin =(window.location.origin && window.location.origin !== 'null')?window.location.origin:'*';
scadaWin.postMessage({
type:'SCADA_LOCATE_FAULT_DISTANCE',
feeder:chosenCircuit,
circuit:chosenCircuit,
distanceKm:km,
hasExplicitRelayKm:Number(km)> 0,
faultAmp:amp,
weather,
ts:Date.now()
},safeTargetOrigin);
}catch(e){}
if(acc.isMainPage)window.openScadaFaultLocatorFromTab1?.();
}
let resultText = '';
for(let attempt = 0;attempt < 12;attempt++){
await new Promise(r => setTimeout(r,120));
const resBox = sDoc.getElementById('scadaFaultResultBox');
const txt = resBox?resBox.innerText.replace(/\s+/g,' ').trim():'';
if(txt && txt.length > 20 && !/กำลังคำนวณ/.test(txt)){
resultText = txt.slice(0,500);
break;
}
}
if(!resultText && pins.length === 0 && scadaWin.__labeledLeafletMap && scadaWin.L){
const c = pickRepresentativeBranchCoord();
demoFaultHighlightLayer = scadaWin.L.circle([c.lat,c.lon],{
radius:350,
color:'#ef4444',
fillColor:'#f97316',
fillOpacity:0.28,
weight:3
}).addTo(scadaWin.__labeledLeafletMap).bindPopup(`⚡ จุดสงสัยฟอลต์จำลอง (${km} กม. / ${amp} A)`).openPopup();
scadaWin.__labeledLeafletMap.flyTo([c.lat,c.lon],15,{duration:0.9});
}
runGuidedAutoScrollSequence(scadaWin,[
{selector:'#scadaFaultResultBox, #scadaFaultKmInput',delayMs:120,block:'center'},
{selector:'#labeledInteractiveMap, #mapFullscreenContainer',delayMs:2400,block:'center'}
]);
return{
ok:true,
currentPage:acc.isTechPage?'หน้าปฏิบัติงานช่างภาคสนาม':'หน้าศูนย์สั่งการหลัก',
simulationSandbox:true,
seededDemoEquipment:seededDemo,
circuit:chosenCircuit || 'วงจรหลัก F1',
distanceKm:km,
faultCurrentAmp:amp,
weather,
candidatesSummary:resultText || `ชี้เป้าพิกัดสงสัยฟอลต์ที่ระยะ ${km} กม. กระแส ${amp} A บนแผนที่สกาด้าเรียบร้อยแล้ว`,
note:'แสดงผลการจัดอันดับจุดสงสัย #1 #2 #3 ในโหมดจำลองและเลื่อนหน้าจอไปยังแผนที่ผังสกาด้าให้ชมแล้ว'
};
}
async function handleDemoScadaSwitchSimulation(args){
const acc = getVoiceAccessProfile();
if(!acc.canAccessCurrentPage){
return buildCrossPageDeniedResult('หน้าศูนย์สั่งการหลัก');
}
const action = String(args?.action || 'open_switch').trim().toLowerCase();
const kw = String(args?.deviceKeyword || '').trim().toLowerCase();
const scadaWin = await ensureScadaMapWindowReady();
if(!scadaWin || !scadaWin.document){
return{ok:false,error:'ยังไม่สามารถเชื่อมต่อหน้าผังสกาด้าได้'};
}
if(action === 'exit_sim'){
exitVoiceActivatedSimModeIfNeeded(scadaWin);
return{ok:true,action:'exit_sim',note:'ออกจากโหมดจำลองสกาด้าและคืนค่าผังสายส่งสู่สถานะใช้งานจริงเรียบร้อยแล้ว'};
}
const{simActive,seededDemo,pins,checkSimActive}= await ensureVoiceSimSandboxAndEquipment(scadaWin);
if(!simActive || !checkSimActive()){
return{
ok:false,
simulationBlocked:true,
note:'ระงับการสลับสวิตช์ชั่วคราวเนื่องจากโหมดจำลอง (Sandbox) ยังไม่เปิดทำงาน เพื่อความปลอดภัยของผังจริง'
};
}
const switchablePins = pins.filter(isVoiceSwitchablePin);
if(switchablePins.length === 0){
return{
ok:true,
simulationSandbox:true,
noPinsYet:true,
note:'เปิดโหมดจำลองสกาด้าแล้ว (สาขานี้ยังไม่มีอุปกรณ์สวิตช์สับ-ปลดในระบบ)'
};
}
const wantOpen = action !== 'close_switch';
const desiredState = wantOpen?'O':'C';
let targetPin = null;
if(kw){
const matched = switchablePins.find(p =>{
const hay = `${p.name || ''} ${p.scadaNode?.id || ''} ${p.scadaNode?.fd || ''}`.toLowerCase();
return hay.includes(kw);
});
if(matched && !(desiredState === 'C' && isVoicePinLotoLocked(matched))){
targetPin = matched;
}
}
if(!targetPin){
if(wantOpen){
targetPin = switchablePins.find(p =>{
const eqT = String(p.scadaNode?.t || '').toUpperCase();
const st = p.scadaNode?.st || 'C';
return st !== 'O' &&(eqT === 'VS' || eqT === 'S')&& !isVoiceExplicitTiePin(p);
})|| switchablePins.find(p =>{
const eqT = String(p.scadaNode?.t || '').toUpperCase();
const st = p.scadaNode?.st || 'C';
return st !== 'O' && eqT !== 'CB' && eqT !== 'GEN' && !isVoiceExplicitTiePin(p);
})|| switchablePins.find(p =>(p.scadaNode?.st || 'C')!== 'O')|| switchablePins[0];
}else{
const unlocked = switchablePins.filter(p => !isVoicePinLotoLocked(p));
const pool = unlocked.length > 0?unlocked:switchablePins;
targetPin = pool.find(p => p.scadaNode?.st === 'O' && isVoiceExplicitTiePin(p))
|| pool.find(p => p.scadaNode?.st === 'O')
|| pool.find(p => isVoiceExplicitTiePin(p))
|| pool[0];
}
}
scrollElementSmoothlyInWin(scadaWin,'#labeledInteractiveMap, #mapFullscreenContainer','center');
if(typeof scadaWin.focusSinglePinOnMap === 'function'){
scadaWin.focusSinglePinOnMap(targetPin.id);
}else if(scadaWin.__labeledLeafletMap){
const lat = parseFloat(targetPin.lat),lon = parseFloat(targetPin.lon);
if(!isNaN(lat)&& !isNaN(lon)){
scadaWin.__labeledLeafletMap.flyTo([lat,lon],15,{duration:0.7});
}
}
await new Promise(r => setTimeout(r,320));
if(!checkSimActive()){
return{
ok:false,
simulationBlocked:true,
note:'โหมดจำลองถูกปิดระหว่างดำเนินการ ระบบระงับการสลับสวิตช์ทันทีเพื่อปกป้องผังจริง'
};
}
const prevInterceptor = scadaWin.__customConfirmInterceptor;
scadaWin.__customConfirmInterceptor =(_msg,onConfirm)=>{
if(typeof onConfirm === 'function')onConfirm();
return true;
};
try{
if(typeof scadaWin.simulateSwitchStateChange === 'function'){
const curSt = targetPin.scadaNode?.st || 'C';
if(curSt === desiredState){
scadaWin.simulateSwitchStateChange(targetPin.id,desiredState === 'O'?'C':'O');
}
scadaWin.simulateSwitchStateChange(targetPin.id,desiredState);
}else if(scadaWin.PeaCore?.simSandbox?.active && scadaWin.localStorage){
const list = JSON.parse(scadaWin.localStorage.getItem('elec_labeled_places_list')|| '[]');
const found = list.find(x => x && x.id === targetPin.id);
if(found && found.scadaNode){
found.scadaNode.st = desiredState;
const jsonStr = JSON.stringify(list);
scadaWin.PeaCore.simSandbox.workingJson = jsonStr;
scadaWin.localStorage.setItem('elec_labeled_places_list',jsonStr);
scadaWin.renderLabeledPlacesList?.(true);
}
}
}finally{
scadaWin.__customConfirmInterceptor = prevInterceptor;
}
await new Promise(r => setTimeout(r,320));
try{scadaWin.fitAllLabeledPinsOnMap?.();}catch(e){}
const mk = findLeafletMarkerForPin(scadaWin,scadaWin.__labeledLeafletMap,targetPin);
try{mk?.openPopup?.();}catch(e){}
const tieBox = scadaWin.document.getElementById('scadaTieAdvisorResultBox')|| scadaWin.document.getElementById('scadaTieAdvisorBox')|| scadaWin.document.getElementById('tieAdvisorResultBox');
const tieHint = tieBox?tieBox.innerText.replace(/\s+/g,' ').trim().slice(0,380):'';
if(tieHint){
runGuidedAutoScrollSequence(scadaWin,[
{selector:'#labeledInteractiveMap, #mapFullscreenContainer',delayMs:100,block:'center'},
{selector:'#scadaTieAdvisorResultBox, #scadaTieAdvisorBox, #tieAdvisorResultBox',delayMs:2800,block:'center'},
{selector:'#labeledInteractiveMap, #mapFullscreenContainer',delayMs:6200,block:'center'}
]);
}else{
runGuidedAutoScrollSequence(scadaWin,[
{selector:'#scadaSimBannerPanel, #labeledInteractiveMap',delayMs:120,block:'center'},
{selector:'#labeledInteractiveMap, #mapFullscreenContainer',delayMs:2200,block:'center'}
]);
}
return{
ok:true,
currentPage:acc.isTechPage?'หน้าปฏิบัติงานช่างภาคสนาม':'หน้าศูนย์สั่งการหลัก',
simulationSandbox:true,
seededDemoEquipment:seededDemo,
switchedDeviceId:targetPin.id,
switchedDeviceName:targetPin.name || targetPin.scadaNode?.id || 'สวิตช์แรงสูง',
switchedEquipType:targetPin.scadaNode?.t || 'VS',
newStateCode:desiredState,
newState:desiredState === 'O'?'OPEN (ซ้อมปลดสวิตช์ตัดตอนกั้นโซนฟอลต์)':'CLOSED (ซ้อมสับสวิตช์พ่วงจ่ายไฟย้อนช่วย)',
tieAdvisorRecommendation:tieHint || 'อัปเดตสีเส้นทางไหลของกระแสไฟบนผังสกาด้าจำลองทันที',
note:'ดำเนินการในโหมดจำลองอย่างปลอดภัยโดยไม่กระทบข้อมูลผังจริงของ กฟภ.'
};
}
async function handleDemoPmOutageRadarStep(stepRaw){
const acc = getVoiceAccessProfile();
if(!acc.canAccessCurrentPage){
return buildCrossPageDeniedResult('หน้าศูนย์สั่งการหลัก');
}
const step = String(stepRaw || 'open_calendar').trim().toLowerCase();
const grp = getActiveVoiceGroup();
const adminAll = isAdminAllMode();
setDockMinimized(true);
closePeaVoiceSubToolModal();
closeVoiceOpenedLeftDockIfNeeded();
if(step === 'close_all'){
closeVoiceOpenedPmAndRadarModals();
return{ok:true,step:'close_all',note:'ปิดหน้าต่างปฏิทินแผน PM และเรดาร์เรียบร้อยแล้ว'};
}
let activePlans =[];
let radarPlans =[];
let branchRadarPlans =[];
try{
const all = JSON.parse(rawGet('elec_pm_calendar_plans_v1')|| '[]');
activePlans = all.filter(p => p && !p.pmDeleted && p.status !== 'done' &&(adminAll ||(normGroup(p.ownerGroup)|| 'กฟส.บึง')=== grp));
radarPlans = activePlans.filter(p => !isVoiceEmergencyOutagePlan(p)&& p.pub && p.oz);
branchRadarPlans = all.filter(p => p && !p.pmDeleted && !isVoiceEmergencyOutagePlan(p)&& p.status !== 'done' &&(normGroup(p.ownerGroup)|| 'กฟส.บึง')=== grp && p.pub && p.oz);
}catch(e){}
if(step === 'open_calendar'){
closePeaLivePublicRadarPreview();
closeVoiceOpenedPmDraftOnly();
const calAlreadyOpen = Boolean(document.getElementById('pmCalendarModal')&& !document.getElementById('pmCalendarModal').classList.contains('hidden'));
if(!calAlreadyOpen)openedPmCalendarByVoice = true;
const todayIso = formatLocalTodayIsoVoice();
const sortedPlans =[...activePlans].filter(p => /^\d{4}-\d{2}-\d{2}$/.test(String(p.date || ''))).sort((a,b)=> String(a.date).localeCompare(String(b.date)));
const bestPlan = sortedPlans.find(p => p.date >= todayIso)|| sortedPlans[0]|| null;
window.openPmCalendarModal?.(bestPlan?.date || null);
await new Promise(r => setTimeout(r,240));
const calModal = document.getElementById('pmCalendarModal');
if(calModal){
calModal.classList.remove('hidden');
calModal.style.zIndex = '';
if(activePlans.length === 0){
const tasksBox = document.getElementById('pmSelectedDayTasksContainer');
if(tasksBox && !document.getElementById('peaVoiceDemoPmPreviewCard')){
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
runGuidedAutoScrollSequence(window,[
{selector:'#pmCalendarDaysGrid',delayMs:180,block:'center'},
{selector:'#peaVoiceDemoPmPreviewCard, #pmSelectedDayTasksContainer',delayMs:2600,block:'center'}
]);
}
return{
ok:true,
step:'open_calendar',
currentPage:acc.isTechPage?'หน้าปฏิบัติงานช่างภาคสนาม':'หน้าศูนย์สั่งการหลัก',
canCreateOrEditPlans:canEditPmAndScadaSafe(),
branchGroup:adminAll?`รวมทุกสาขา (${grp})`:grp,
activePmPlansCount:activePlans.length,
activeRadarZonesCount:radarPlans.length,
note:acc.isTechPage
?(acc.isReadOnlyViewer
?'เปิดปฏิทินแผนงาน PM บนหน้าช่าง (โหมดผู้สำรวจ ดูตารางแผนงานล่วงหน้าอย่างเดียว)'
:'เปิดปฏิทินแผนงาน PM บนหน้าช่าง สำหรับตรวจสอบกำหนดการบำรุงรักษาล่วงหน้าและกดเปิดรับแจ้งเตือนพุชเข้ามือถือ (การเพิ่ม/ลบแผนงานสงวนสิทธิ์เฉพาะเจ้าหน้าที่ศูนย์สั่งการ)')
:('เปิดปฏิทินแผนงานบำรุงรักษา PM บนหน้าศูนย์สั่งการ แสดงตารางแผนดับไฟล่วงหน้าและการแจ้งเตือนพุชชัดเจนแล้ว' +(acc.isReadOnlyViewer?' (โหมดผู้ชม ดูอย่างเดียว)':''))
};
}
if(step === 'open_plan_form_preview'){
if(acc.isTechPage || !canEditPmAndScadaSafe()){
return{
ok:false,
forbiddenRoleOrPage:true,
currentPage:acc.isTechPage?'หน้าปฏิบัติงานช่างภาคสนาม':'หน้าศูนย์สั่งการหลัก',
userRole:acc.role,
instructionForAi:'แจ้งผู้ฟังอย่างสุภาพว่าการสร้างหรือแก้ไขแผนงาน PM สงวนสิทธิ์เฉพาะเจ้าหน้าที่ศูนย์สั่งการบนหน้าหลักเท่านั้น สำหรับหน้านี้สามารถเปิดดูตารางแผนงานในปฏิทินและดูเรดาร์พื้นที่ไฟดับได้ค่ะ'
};
}
closePeaLivePublicRadarPreview();
window.openPmCalendarModal?.();
const calModalRef = document.getElementById('pmCalendarModal');
if(calModalRef)calModalRef.style.zIndex = '';
await new Promise(r => setTimeout(r,150));
if(typeof window.openPmPlanFormModal === 'function'){
window.openPmPlanFormModal();
await new Promise(r => setTimeout(r,200));
const formModal = document.getElementById('pmPlanFormModal');
if(formModal){
formModal.style.zIndex = '';
formModal.dataset.voiceDemoDraft = '1';
openedPmDraftByVoice = true;
const titleInp = document.getElementById('pmTitleInput');
if(titleInp && !titleInp.value)titleInp.value = DEMO_PM_DRAFT_TITLE;
runGuidedAutoScrollSequence(window,[
{selector:'#pmTitleInput, #pmPlanFormModal',delayMs:120,block:'center'},
{selector:'#pmFormMiniMapWrap, #pmPubOutagePanel',delayMs:2400,block:'center'}
]);
}
return{ok:true,step:'open_plan_form_preview',note:'เปิดฟอร์มสร้างแผนงาน PM พร้อมเลื่อนให้ชมแผนที่และสวิตช์เปิดเรดาร์แจ้งเตือนประชาชนแล้ว'};
}
return{ok:false,error:'ไม่พบฟอร์มสร้างแผนงาน PM ในหน้านี้'};
}
if(step === 'preview_public_announce'){
if(acc.isTechPage || !canEditPmAndScadaSafe()){
return{
ok:false,
forbiddenRoleOrPage:true,
currentPage:acc.isTechPage?'หน้าปฏิบัติงานช่างภาคสนาม':'หน้าศูนย์สั่งการหลัก',
userRole:acc.role,
instructionForAi:'แจ้งผู้ฟังอย่างสุภาพว่าการออกประกาศประชาสัมพันธ์แจ้งแผนดับไฟเป็นเครื่องมือของเจ้าหน้าที่ศูนย์สั่งการ ส่วนในหน้านี้สามารถเปิดดูแผนที่เรดาร์พื้นที่ไฟดับได้ค่ะ'
};
}
closePeaLivePublicRadarPreview();
const firstPlan = branchRadarPlans[0]|| radarPlans[0]|| activePlans.find(p => !isVoiceEmergencyOutagePlan(p))|| null;
if(firstPlan && typeof window.openPmPublicAnnounceModal === 'function'){
window.openPmPublicAnnounceModal(firstPlan.id);
await new Promise(r => setTimeout(r,180));
const annModal = document.getElementById('pmPublicAnnounceModal');
if(annModal){
annModal.style.zIndex = '';
runGuidedAutoScrollSequence(window,[
{selector:'#pmPublicAnnounceTextarea, #pmPublicAnnounceModal',delayMs:200,block:'center'}
]);
}
return{
ok:true,
step:'preview_public_announce',
planTitle:firstPlan.title || 'แผนงาน PM',
publicRadarUrl:getPublicOutageRadarUrl(false),
note:'เปิดหน้าต่างสร้างคำประกาศแจ้งไฟดับอัตโนมัติสำหรับโพสต์ Facebook และ LINE พร้อมลิงก์เรดาร์แล้ว'
};
}
const sampleText = buildSampleAnnouncementTextForVoice(grp,'facebook');
return{
ok:true,
step:'preview_public_announce_sample',
sampleAnnouncement:sampleText,
publicRadarUrl:getPublicOutageRadarUrl(false),
note:'สร้างข้อความตัวอย่างประชาสัมพันธ์แจ้งแผนดับไฟพร้อมแนบลิงก์เรดาร์ตรวจสอบพิกัดให้เรียบร้อยแล้ว'
};
}
if(step === 'open_public_radar'){
closeVoiceOpenedPmDraftOnly();
openPeaLivePublicRadarPreview(branchRadarPlans.length);
return{
ok:true,
step:'open_public_radar',
branchGroup:grp,
activeRadarZonesCount:branchRadarPlans.length,
publicRadarUrl:getPublicOutageRadarUrl(false),
note:'เปิดหน้าแผนที่เรดาร์ตรวจสอบพื้นที่ไฟดับสำหรับประชาชนขึ้นแสดงบนหน้าจอแล้ว ผู้ใช้ไฟกดเช็กพิกัด GPS บ้านตนเองได้ทันทีโดยไม่ต้องล็อกอิน'
};
}
return{ok:true,summary:collectBranchLiveSummary()};
}
async function withVoiceAutoConfirm(targetWin,fn){
const w = targetWin || window;
const prev = w.__customConfirmInterceptor;
const pendingConfirmPromises =[];
w.__customConfirmInterceptor =(_msg,onConfirm)=>{
if(typeof onConfirm === 'function'){
try{
const res = onConfirm();
if(res && typeof res.then === 'function'){
pendingConfirmPromises.push(res);
}
}catch(e){}
}
return true;
};
try{
const out = await fn();
if(pendingConfirmPromises.length > 0){
await Promise.allSettled(pendingConfirmPromises);
}
return out;
}finally{
w.__customConfirmInterceptor = prev;
}
}
function guardVoiceOperationalWrite(targetScope,featureLabel,opts ={}){
if(!isLoggedIn()){
return{
ok:false,
reason:'not_logged_in',
instructionForAi:'แจ้งผู้ใช้งานอย่างสุภาพว่ากรุณาเข้าสู่ระบบก่อนสั่งกรอกข้อมูลหรือบันทึกงานค่ะ'
};
}
const acc = getVoiceAccessProfile();
if(acc.isReadOnlyViewer){
return{
ok:false,
forbiddenRole:true,
reason:'viewer_readonly',
userRole:'viewer',
requestedFeature:featureLabel,
instructionForAi:`แจ้งผู้ใช้งานอย่างสุภาพว่าบัญชีผู้สำรวจ (viewer — ดูข้อมูลอย่างเดียว) ไม่มีสิทธิ์ใช้งาน "${featureLabel}" หรือแก้ไขบันทึกข้อมูลในแอปค่ะ`
};
}
if(!acc.isTechPage && !(acc.isTxLoadPage && targetScope === 'sub_window')&& acc.role === 'tech'){
return buildCrossPageDeniedResult(featureLabel);
}
if(acc.isTechPage &&(targetScope === 'command_center' || targetScope === 'pm_manage')){
return{
ok:false,
forbiddenOrWrongPage:true,
reason:'wrong_page_tech_cannot_use_command_center',
currentPage:'หน้าปฏิบัติงานช่างภาคสนาม',
userRole:acc.role,
requestedFeature:featureLabel,
instructionForAi:`แจ้งผู้ใช้งานอย่างสุภาพว่าขณะนี้อยู่บนหน้าปฏิบัติงานช่างภาคสนาม จึงไม่สามารถสั่งทำงาน "${featureLabel}" ของหน้าศูนย์สั่งการหลักได้ค่ะ`
};
}
if(!acc.isTechPage && targetScope === 'field_tech'){
return{
ok:false,
forbiddenOrWrongPage:true,
reason:'wrong_page_command_center_cannot_use_field_tech_tool',
currentPage:'หน้าศูนย์สั่งการหลัก',
userRole:acc.role,
requestedFeature:featureLabel,
instructionForAi:`แจ้งผู้ใช้งานอย่างสุภาพว่าคำสั่ง "${featureLabel}" เป็นเครื่องมือเฉพาะบนหน้าปฏิบัติงานช่างภาคสนาม ส่วนบนหน้าศูนย์สั่งการหลักให้ใช้คำสั่งจัดการใบงานของศูนย์สั่งการแทนค่ะ`
};
}
if(targetScope === 'pm_manage' &&(acc.role !== 'admin' && acc.role !== 'user')){
return{
ok:false,
forbiddenRole:true,
reason:'pm_requires_command_role',
userRole:acc.role,
instructionForAi:'แจ้งผู้ใช้งานอย่างสุภาพว่าการสร้างหรือแก้ไขแผนงาน PM สงวนสิทธิ์เฉพาะเจ้าหน้าที่ศูนย์สั่งการ (user/admin) บนหน้าหลักเท่านั้นค่ะ'
};
}
exitVoiceActivatedSimModeIfNeeded();
if(opts.isCommitWrite && Boolean(getCore()?.simSandbox?.active)){
return{
ok:false,
reason:'sim_sandbox_active',
instructionForAi:'แจ้งผู้ใช้งานอย่างสุภาพว่าขณะนี้ผู้ใช้เปิดโหมดซ้อมจำลอง SCADA (Sandbox) ค้างไว้อยู่ กรุณากดออกจากโหมดจำลองก่อนบันทึกข้อมูลจริงเข้าระบบค่ะ'
};
}
if(opts.isCommitWrite && opts.requireExplicitBranchForAdmin && isAdminAllMode()){
const requestedBranch = normGroup(opts.targetBranch || '');
if(requestedBranch){
if(typeof window.onAdminBranchScopeChange === 'function'){
window.onAdminBranchScopeChange(requestedBranch);
}
if(isAdminAllMode()){
rawSet('elec_app_current_group',requestedBranch);
try{localStorage.setItem('elec_app_current_group',requestedBranch);}catch(e){}
}
}
if(isAdminAllMode()){
return{
ok:false,
reason:'admin_branch_required',
requiresBranchSelection:true,
draftFilledOnScreen:Boolean(opts.draftAlreadyFilled),
instructionForAi:'แจ้งผู้ดูแลระบบว่ากรอกข้อมูลร่างไว้บนหน้าจอเรียบร้อยแล้ว แต่เนื่องจากขณะนี้อยู่ในมุมมอง "รวมทุกสาขา (ALL)" ตามเงื่อนไขของแอปต้องระบุชื่อสาขา กฟส. ปลายทางก่อนจึงจะกดบันทึกจริงได้ค่ะ'
};
}
}
return null;
}
function setDomFieldAndHighlight(targetWin,selectorOrId,rawValue,dispatchEvents =['input','change']){
if(rawValue === undefined || rawValue === null)return false;
const w = targetWin || window;
const doc = w.document;
if(!doc)return false;
const el = selectorOrId.startsWith('#')|| selectorOrId.includes(' ')
?doc.querySelector(selectorOrId)
:(doc.getElementById(selectorOrId)|| doc.querySelector(selectorOrId));
if(!el)return false;
if(el.type === 'checkbox'){
const nextChecked = Boolean(rawValue);
if(el.checked !== nextChecked){
el.checked = nextChecked;
}
dispatchEvents.forEach(evName =>{
try{el.dispatchEvent(new w.Event(evName,{bubbles:true}));}catch(e){}
});
return true;
}
const strVal = String(rawValue).trim();
if(el.tagName === 'SELECT'){
const opts = Array.from(el.options ||[]);
const lowerVal = strVal.toLowerCase();
const exactOpt = opts.find(o => o.value === strVal)
|| opts.find(o => o.value.toLowerCase()=== lowerVal)
|| opts.find(o => o.textContent.trim()=== strVal)
|| opts.find(o => o.textContent.toLowerCase().includes(lowerVal)|| o.value.toLowerCase().includes(lowerVal));
if(exactOpt){
el.value = exactOpt.value;
}else{
el.value = strVal;
}
}else{
el.value = strVal;
}
dispatchEvents.forEach(evName =>{
try{el.dispatchEvent(new w.Event(evName,{bubbles:true}));}catch(e){}
});
try{
const prevOutline = el.style.boxShadow;
el.style.boxShadow = '0 0 0 3px rgba(16, 185, 129, 0.45)';
setTimeout(()=>{try{el.style.boxShadow = prevOutline;}catch(e){}},1200);
}catch(e){}
return true;
}
function readClosedJobsRegistryMap(){
try{
return JSON.parse(rawGet('elec_closed_jobs_registry')|| '{}')||{};
}catch(e){
return{};
}
}
function readDeletedJobsRegistryMap(){
try{
return JSON.parse(rawGet('elec_deleted_jobs_registry')|| '{}')||{};
}catch(e){
return{};
}
}
function isJobRecordDone(item,key,closedReg){
const st = String(item?.techReport?.status || closedReg?.[key]?.status || '');
return st.includes('เสร็จสิ้น');
}
function isJobRecordTraveling(item,done = false){
if(done || !item?.techNav || typeof item.techNav !== 'object')return false;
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
function getVoiceJobDateThai(item){
if(!item)return '-';
const toThaiSlash =(raw)=>{
const s = String(raw || '').trim();
if(!s || s === '-')return '';
const datePart = s.split(/\s+/)[0]|| '';
const iso = datePart.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
if(iso){
let y = parseInt(iso[1],10);
if(y < 2400)y += 543;
return `${String(parseInt(iso[3],10)).padStart(2,'0')}/${String(parseInt(iso[2],10)).padStart(2,'0')}/${y}`;
}
const sl = datePart.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
if(sl){
let y = parseInt(sl[3],10);
if(y < 2400)y += 543;
return `${String(parseInt(sl[1],10)).padStart(2,'0')}/${String(parseInt(sl[2],10)).padStart(2,'0')}/${y}`;
}
return '';
};
if(item.reportDate && item.reportDate !== '-'){
const n = toThaiSlash(item.reportDate);
if(n)return n;
}
if(item.dateTimeSaved && item.dateTimeSaved !== 'TECH_LOC_REGISTRY'){
const n = toThaiSlash(item.dateTimeSaved);
if(n)return n;
}
if(item.timestamp){
const n = toThaiSlash(item.timestamp);
if(n)return n;
const parsed = Date.parse(item.timestamp);
if(!isNaN(parsed)){
const bkk = new Date(parsed + 7 * 60 * 60 * 1000);
return `${String(bkk.getUTCDate()).padStart(2,'0')}/${String(bkk.getUTCMonth()+ 1).padStart(2,'0')}/${bkk.getUTCFullYear()+ 543}`;
}
}
return '-';
}
function getVoiceEffectiveJobShift(item){
if(!item)return 'ไม่ระบุ';
const rawShift = String(item.shift??'').trim();
if(rawShift === '1' || rawShift === '2' || rawShift === '3')return rawShift;
const timeStr = String(
item.time ||
(item.dateTimeSaved?String(item.dateTimeSaved).split(/\s+/)[1]:'')||
(item.timestamp?String(item.timestamp).split(/\s+/)[1]:'')||
''
).trim();
const tm = timeStr.match(/(\d{1,2})[:.](\d{2})/);
if(tm){
const mins = parseInt(tm[1],10)* 60 + parseInt(tm[2],10);
if(mins >= 30 && mins < 510)return '1';
if(mins >= 510 && mins < 990)return '2';
return '3';
}
return 'ไม่ระบุ';
}
function getScopedBranchJobRecords(jobType = 'outage'){
const isFault = String(jobType || 'outage').toLowerCase()=== 'fault';
const storageKey = isFault?'fault_reports_all':'elecReportsComplete_all';
const keyField = isFault?'timestamp':'dateTimeSaved';
const grp = getActiveVoiceGroup();
const adminAll = isAdminAllMode();
const delReg = readDeletedJobsRegistryMap();
let all =[];
try{
all = JSON.parse(rawGet(storageKey)|| '[]');
if(!Array.isArray(all))all =[];
}catch(e){
all =[];
}
return all.filter(item =>{
if(!item || item.deleted || item.jobType === 'tech_loc' || !item[keyField])return false;
if(delReg[String(item[keyField])])return false;
if(adminAll)return true;
const owner = normGroup(item.ownerGroup || '')|| 'กฟส.บึง';
return owner === grp;
});
}
function findBranchJobForVoice(opts ={}){
const isFault = String(opts.jobType || 'outage').toLowerCase()=== 'fault';
const keyField = isFault?'timestamp':'dateTimeSaved';
const closedReg = readClosedJobsRegistryMap();
const scoped = getScopedBranchJobRecords(isFault?'fault':'outage');
if(scoped.length === 0)return null;
const exactKey = String(opts.jobKey || '').trim();
if(exactKey){
const byKey = scoped.find(item => String(item[keyField])=== exactKey);
if(byKey)return{item:byKey,key:String(byKey[keyField]),jobType:isFault?'fault':'outage'};
}
let pool = scoped;
if(opts.onlyClosed){
const doneOnly = scoped.filter(item => isJobRecordDone(item,String(item[keyField]),closedReg));
if(doneOnly.length > 0)pool = doneOnly;
}else if(opts.preferUnclosed !== false){
const openOnly = scoped.filter(item => !isJobRecordDone(item,String(item[keyField]),closedReg));
if(openOnly.length > 0)pool = openOnly;
}
const wantedJobNo = String(opts.jobNo??'').trim();
const wantedShift = String(opts.shift??'').trim();
if(!isFault && wantedJobNo){
const byNo = pool.filter(item => String(item.jobNo??'').trim()=== wantedJobNo);
if(byNo.length > 0){
const picked =(wantedShift && byNo.find(item => String(item.shift??'').trim()=== wantedShift))|| byNo[0];
return{item:picked,key:String(picked[keyField]),jobType:'outage'};
}
}
const wantedCircuit = String(opts.circuit || '').trim().toLowerCase();
if(isFault && wantedCircuit){
const byCircuit = pool.find(item => String(item.circuit || '').trim().toLowerCase()=== wantedCircuit);
if(byCircuit)return{item:byCircuit,key:String(byCircuit[keyField]),jobType:'fault'};
}
const kw = String(opts.keyword || '').trim().toLowerCase();
if(kw){
const byKw = pool.find(item =>{
const hay =[
item[keyField],item.jobNo,item.issueType,item.workerName,
item.area,item.address,item.circuit,item.station,item.cause,item.zone
].filter(Boolean).join(' ').toLowerCase();
return hay.includes(kw);
});
if(byKw)return{item:byKw,key:String(byKw[keyField]),jobType:isFault?'fault':'outage'};
}
if(!exactKey && !wantedJobNo && !wantedCircuit && !kw){
const first = pool[0];
return first?{item:first,key:String(first[keyField]),jobType:isFault?'fault':'outage'}:null;
}
return null;
}
const VOICE_THAI_MONTHS_FULL =[
'มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน',
'กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'
];
const VOICE_THAI_WEEKDAYS_FULL =['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
const VOICE_THAI_MONTH_ALIASES =[
{month:1,patterns:['มกราคม','ม.ค.','มค']},
{month:2,patterns:['กุมภาพันธ์','กุมภา','ก.พ.','กพ']},
{month:3,patterns:['มีนาคม','มีนา','มี.ค.','มีค']},
{month:4,patterns:['เมษายน','เมษา','เม.ย.','เมย']},
{month:5,patterns:['พฤษภาคม','พฤษภา','พ.ค.','พค']},
{month:6,patterns:['มิถุนายน','มิถุนา','มิ.ย.','มิย']},
{month:7,patterns:['กรกฎาคม','กรกฎา','ก.ค.','กค']},
{month:8,patterns:['สิงหาคม','สิงหา','ส.ค.','สค']},
{month:9,patterns:['กันยายน','กันยา','ก.ย.','กย']},
{month:10,patterns:['ตุลาคม','ตุลา','ต.ค.','ตค']},
{month:11,patterns:['พฤศจิกายน','พฤศจิกา','พ.ย.','พย']},
{month:12,patterns:['ธันวาคม','ธันวา','ธ.ค.','ธค']}
];
const VOICE_PM_CATEGORY_LABELS ={
tree:'ตัดรอนกิ่งไม้ใกล้แนวสาย',
scada:'ตรวจสอบสวิตช์/SCADA',
tr:'บำรุงรักษาหม้อแปลง',
thermo:'ส่องกล้องความร้อน (Thermo Scan)',
hotline:'งานฮอตไลน์/ซ่อมบำรุง',
patrol:'แผนดับไฟปฏิบัติงาน / สำรวจสาย'
};
const VOICE_PM_PIN_COLOR_LABELS ={
auto:'สีอัตโนมัติตามหมวด',
emerald:'สีเขียว',
sky:'สีฟ้า',
amber:'สีเหลือง',
orange:'สีส้ม',
rose:'สีแดงชมพู',
purple:'สีม่วง'
};
function shiftVoiceIsoDateByDays(isoDate,deltaDays){
const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
if(!m)return String(isoDate || '');
const dt = new Date(Date.UTC(Number(m[1]),Number(m[2])- 1,Number(m[3])+ Number(deltaDays || 0)));
return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth()+ 1).padStart(2,'0')}-${String(dt.getUTCDate()).padStart(2,'0')}`;
}
function normalizeVoiceGregorianYear(rawYear,fallbackYear){
if(!Number.isFinite(rawYear)|| rawYear <= 0)return fallbackYear;
let y = Math.trunc(rawYear);
if(y >= 2400)return y - 543;
if(y >= 1900 && y < 2400)return y;
if(y >= 60 && y <= 99)return(y + 2500)- 543;
if(y >= 20 && y <= 59)return 2000 + y;
return fallbackYear;
}
function buildValidatedVoiceIsoDate(year,month,day){
if(!Number.isFinite(year)|| !Number.isFinite(month)|| !Number.isFinite(day))return '';
const y = Math.trunc(year);
const m = Math.trunc(month);
const d = Math.trunc(day);
if(m < 1 || m > 12 || d < 1 || d > 31)return '';
const dt = new Date(Date.UTC(y,m - 1,d));
if(dt.getUTCFullYear()!== y || dt.getUTCMonth()!== m - 1 || dt.getUTCDate()!== d)return '';
return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}
function formatIsoDateThaiVoice(isoDate){
const m = String(isoDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
if(!m)return String(isoDate || '');
const y = Number(m[1]);
const mo = Number(m[2]);
const d = Number(m[3]);
const dt = new Date(Date.UTC(y,mo - 1,d));
const wd = VOICE_THAI_WEEKDAYS_FULL[dt.getUTCDay()]|| '';
const moName = VOICE_THAI_MONTHS_FULL[mo - 1]|| '';
return `วัน${wd}ที่ ${d} ${moName} ${y + 543}`;
}
function normalizeVoiceDateIso(rawDate,baseTodayIso = ''){
const raw = String(rawDate || '').trim();
if(!raw)return '';
const baseIso = /^\d{4}-\d{2}-\d{2}$/.test(baseTodayIso)?baseTodayIso:formatLocalTodayIsoVoice();
const baseYear = Number(baseIso.slice(0,4))|| new Date().getFullYear();
const baseMonth = Number(baseIso.slice(5,7))|| 1;
const lower = raw.toLowerCase().replace(/\s+/g,' ').trim();
if(/^(?:today|วันนี้|วันปัจจุบัน)$/i.test(lower))return baseIso;
if(/^(?:tomorrow|พรุ่งนี้|วันพรุ่งนี้)$/i.test(lower))return shiftVoiceIsoDateByDays(baseIso,1);
if(/^(?:มะรืน|มะรืนนี้|วันมะรืน|วันมะรืนนี้)$/i.test(lower))return shiftVoiceIsoDateByDays(baseIso,2);
if(/^(?:yesterday|เมื่อวาน|เมื่อวานนี้|วานนี้)$/i.test(lower))return shiftVoiceIsoDateByDays(baseIso,-1);
if(/^(?:เมื่อวานซืน|วานซืน)$/i.test(lower))return shiftVoiceIsoDateByDays(baseIso,-2);
const relFuture = lower.match(/(?:อีก)\s*(\d{1,3})\s*วัน/);
if(relFuture)return shiftVoiceIsoDateByDays(baseIso,Number(relFuture[1]));
const relPast = lower.match(/(\d{1,3})\s*วัน(?:ที่แล้ว|ก่อน)/);
if(relPast)return shiftVoiceIsoDateByDays(baseIso,-Number(relPast[1]));
const isoMatch = lower.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
if(isoMatch){
const y = normalizeVoiceGregorianYear(Number(isoMatch[1]),baseYear);
return buildValidatedVoiceIsoDate(y,Number(isoMatch[2]),Number(isoMatch[3]));
}
const slashMatch = lower.match(/^(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?$/);
if(slashMatch){
const d = Number(slashMatch[1]);
const mo = Number(slashMatch[2]);
const y = slashMatch[3]?normalizeVoiceGregorianYear(Number(slashMatch[3]),baseYear):baseYear;
return buildValidatedVoiceIsoDate(y,mo,d);
}
for(const entry of VOICE_THAI_MONTH_ALIASES){
for(const pat of entry.patterns){
const escaped = pat.replace(/\./g,'\\.');
const re = new RegExp(`(?:วันที่\\s*)?(\\d{1,2})\\s*${escaped}(?:\\s*(?:พ\\.ศ\\.?\\s*|ค\\.ศ\\.?\\s*)?(\\d{2,4}))?`,'i');
const m = lower.match(re);
if(m){
const d = Number(m[1]);
const y = m[2]?normalizeVoiceGregorianYear(Number(m[2]),baseYear):baseYear;
const built = buildValidatedVoiceIsoDate(y,entry.month,d);
if(built)return built;
}
}
}
const dayOnly = lower.match(/^วันที่\s*(\d{1,2})$/);
if(dayOnly){
return buildValidatedVoiceIsoDate(baseYear,baseMonth,Number(dayOnly[1]));
}
return '';
}
function parseVoicePmQueryRangeObj(rawQuery,baseTodayIso = ''){
const baseIso = /^\d{4}-\d{2}-\d{2}$/.test(baseTodayIso)?baseTodayIso:formatLocalTodayIsoVoice();
const s = String(rawQuery || '').trim();
if(!s){
return{mode:'single',startDate:baseIso,endDate:baseIso,labelTh:`วันนี้ (${formatIsoDateThaiVoice(baseIso)})`};
}
const lower = s.toLowerCase();
const single = normalizeVoiceDateIso(s,baseIso);
if(single){
return{mode:'single',startDate:single,endDate:single,labelTh:formatIsoDateThaiVoice(single)};
}
if(/(?:สัปดาห์นี้|อาทิตย์นี้|7\s*วันนี้|เจ็ดวันนี้)/.test(lower)){
const end = shiftVoiceIsoDateByDays(baseIso,6);
return{mode:'week',startDate:baseIso,endDate:end,labelTh:`7 วันจากวันนี้ (${baseIso} ถึง ${end})`};
}
if(/(?:สัปดาห์หน้า|อาทิตย์หน้า)/.test(lower)){
const start = shiftVoiceIsoDateByDays(baseIso,7);
const end = shiftVoiceIsoDateByDays(baseIso,13);
return{mode:'week',startDate:start,endDate:end,labelTh:`สัปดาห์หน้า (${start} ถึง ${end})`};
}
const baseYear = Number(baseIso.slice(0,4))|| new Date().getFullYear();
const baseMonth = Number(baseIso.slice(5,7))|| 1;
if(/(?:เดือนนี้|ทั้งเดือนนี้|ประจำเดือนนี้)/.test(lower)){
const lastDay = new Date(Date.UTC(baseYear,baseMonth,0)).getUTCDate();
const start = buildValidatedVoiceIsoDate(baseYear,baseMonth,1);
const end = buildValidatedVoiceIsoDate(baseYear,baseMonth,lastDay);
return{mode:'month',startDate:start,endDate:end,labelTh:`เดือน${VOICE_THAI_MONTHS_FULL[baseMonth - 1]} ${baseYear + 543}`};
}
if(/(?:เดือนหน้า)/.test(lower)){
const nextDt = new Date(Date.UTC(baseYear,baseMonth,1));
const ny = nextDt.getUTCFullYear();
const nm = nextDt.getUTCMonth()+ 1;
const lastDay = new Date(Date.UTC(ny,nm,0)).getUTCDate();
const start = buildValidatedVoiceIsoDate(ny,nm,1);
const end = buildValidatedVoiceIsoDate(ny,nm,lastDay);
return{mode:'month',startDate:start,endDate:end,labelTh:`เดือน${VOICE_THAI_MONTHS_FULL[nm - 1]} ${ny + 543}`};
}
for(const entry of VOICE_THAI_MONTH_ALIASES){
for(const pat of entry.patterns){
if(lower.includes(pat)){
const yMatch = lower.match(/(\d{4})/);
const y = yMatch?normalizeVoiceGregorianYear(Number(yMatch[1]),baseYear):baseYear;
const lastDay = new Date(Date.UTC(y,entry.month,0)).getUTCDate();
const start = buildValidatedVoiceIsoDate(y,entry.month,1);
const end = buildValidatedVoiceIsoDate(y,entry.month,lastDay);
return{mode:'month',startDate:start,endDate:end,labelTh:`เดือน${VOICE_THAI_MONTHS_FULL[entry.month - 1]} ${y + 543}`};
}
}
}
const rangeMatch = s.match(/^(.+?)\s*(?:ถึง|จนถึง|-|–)\s*(.+)$/);
if(rangeMatch){
const d1 = normalizeVoiceDateIso(rangeMatch[1],baseIso);
const d2 = normalizeVoiceDateIso(rangeMatch[2],baseIso);
if(d1 && d2){
const start = d1 <= d2?d1:d2;
const end = d1 <= d2?d2:d1;
return{mode:'range',startDate:start,endDate:end,labelTh:`${formatIsoDateThaiVoice(start)} ถึง ${formatIsoDateThaiVoice(end)}`};
}
}
return{mode:'single',startDate:baseIso,endDate:baseIso,labelTh:formatIsoDateThaiVoice(baseIso)};
}
function normalizeVoicePmCategoryKey(rawCategory){
const s = String(rawCategory || '').trim().toLowerCase();
if(!s)return '';
if(['tree','scada','tr','thermo','hotline','patrol'].includes(s))return s;
if(/(?:ต้นไม้|กิ่งไม้|รอนกิ่ง|ตัดไม้|tree)/.test(s))return 'tree';
if(/(?:สกาด้า|สวิตช์|รีโคลส|เบรกเกอร์|scada|switch|rc)/.test(s))return 'scada';
if(/(?:หม้อแปลง|tx|transformer)/.test(s))return 'tr';
if(/(?:ความร้อน|ส่องกล้อง|เทอร์โม|thermo|scan)/.test(s))return 'thermo';
if(/(?:ฮอตไลน์|ไม่ดับไฟ|hotline)/.test(s))return 'hotline';
if(/(?:ดับไฟ|สำรวจ|สายส่ง|ปรับปรุง|patrol|line|other|อื่น)/.test(s))return 'patrol';
return '';
}
function normalizeVoicePmPinColorKey(rawColor){
const s = String(rawColor || '').trim().toLowerCase();
if(!s)return '';
if(['auto','emerald','sky','amber','orange','rose','purple'].includes(s))return s;
if(/(?:อัตโนมัติ|ตามหมวด|เริ่มต้น|default)/.test(s))return 'auto';
if(/(?:เขียว|green)/.test(s))return 'emerald';
if(/(?:ฟ้า|น้ำเงิน|คราม|blue|cyan)/.test(s))return 'sky';
if(/(?:เหลือง|ทอง|yellow)/.test(s))return 'amber';
if(/(?:ส้ม|แสด)/.test(s))return 'orange';
if(/(?:แดง|ชมพู|red|pink)/.test(s))return 'rose';
if(/(?:ม่วง|violet|indigo)/.test(s))return 'purple';
return '';
}
function normalizeVoicePmLiveStateKey(rawState){
const s = String(rawState || '').trim().toLowerCase();
if(!s)return '';
if(s === 'working' || /(?:กำลังปฏิบัติงาน|กำลังทำ|กำลังซ่อม|อยู่หน้างาน)/.test(s))return 'working';
if(s === 'delayed' || /(?:ขยายเวลา|เลื่อนเวลา|ล่าช้า|ช้ากว่ากำหนด|ยังไม่เสร็จ)/.test(s))return 'delayed';
if(s === 'restored' || /(?:จ่ายไฟคืน|จ่ายไฟแล้ว|คืนไฟ|ก่อนกำหนด|เสร็จก่อน|ปกติแล้ว)/.test(s))return 'restored';
if(s === 'normal' || s === 'clear' || /(?:ตามกำหนด|ปกติ|ล้างสถานะสด)/.test(s))return '';
return '';
}
function collectScopedPmPlansForVoice(includeVirtualScadaPins = true){
const grp = getActiveVoiceGroup();
const adminAll = isAdminAllMode();
const plans =[];
try{
const all = JSON.parse(rawGet('elec_pm_calendar_plans_v1')|| '[]');
all.forEach(p =>{
if(!p || p.pmDeleted)return;
const owner = normGroup(p.ownerGroup)|| 'กฟส.บึง';
if(adminAll || owner === grp){
plans.push(p);
}
});
}catch(e){}
if(includeVirtualScadaPins && rawGet('elec_pm_show_scada_due_pins')!== 'false'){
try{
const pins = JSON.parse(rawGet('elec_labeled_places_list')|| '[]');
const delMap = JSON.parse(rawGet('elec_deleted_labeled_places_map')|| '{}');
pins.forEach(pin =>{
if(!pin || !pin.id || !pin.dueDate)return;
const cleanDueIso = normalizeVoiceDateIso(pin.dueDate);
if(!cleanDueIso)return;
const delIso = delMap[pin.id];
if(delIso){
const delMs = new Date(delIso).getTime()|| 0;
const updMs = new Date(pin.updatedAt || 0).getTime()|| 0;
if(delMs <= 0 || updMs <= delMs)return;
}
const owner = normGroup(pin.ownerGroup)|| 'กฟส.บึง';
if(!adminAll && owner !== grp)return;
plans.push({
id:`scada_due_${pin.id}`,
isScadaPinDue:true,
isVirtualScada:true,
linkedPinId:pin.id,
scadaPinId:pin.id,
ownerGroup:owner,
title:`ครบกำหนดหมุด: ${pin.name || 'อุปกรณ์ SCADA'}`,
category:'scada',
date:cleanDueIso,
timeSlot:'08.30 น.',
status:'pending',
equipCode:pin.name || '',
feeder:pin.scadaNode?.fd || '',
note:pin.note || 'ตั้งเตือนวันครบกำหนดจากผังอุปกรณ์ไฟฟ้า'
});
});
}catch(e){}
}
return plans;
}
function closePeaVoiceSubToolModal(){
openedSubToolModalByVoice = false;
const modal = document.getElementById('peaVoiceSubToolModal');
if(modal && !modal.classList.contains('hidden')){
modal.classList.add('hidden');
}
const iframe = document.getElementById('peaVoiceSubToolIframe');
if(iframe && iframe.getAttribute('src')!== 'about:blank'){
iframe.src = 'about:blank';
iframe.removeAttribute('data-loaded-subtool');
}
scheduleScreenStateCheck(false);
}
async function openOrLocateSubWindowIframe(windowType,opts ={}){
const acc = getVoiceAccessProfile();
const isTx = String(windowType || '').toLowerCase()=== 'tx_load_form';
if(isTx && acc.isTxLoadPage){
return window;
}
if(isTx && acc.isTechPage){
const txDrawerModal = document.getElementById('techTxLoadDrawerModal');
const txDrawerIframe = document.getElementById('techTxLoadDrawerIframe');
if(txDrawerModal && isDomElementVisibleNow(txDrawerModal)&& txDrawerIframe?.contentWindow?.document?.getElementById('peaNoInput')){
return txDrawerIframe.contentWindow;
}
}
const grp = getActiveVoiceGroup();
let targetUrl = String(opts.explicitUrl || '').trim();
if(!targetUrl){
if(isTx){
targetUrl = `./tx-load-form.html?g=${encodeURIComponent(grp)}`;
}else{
const matchedJob =(opts.linkedJobKey || opts.linkedJobNo)
?findBranchJobForVoice({
jobType:'outage',
jobKey:opts.linkedJobKey,
jobNo:opts.linkedJobNo,
preferUnclosed:false
})
:null;
if(matchedJob){
const mKey = matchedJob.item?.meterKey?`&mk=${encodeURIComponent(matchedJob.item.meterKey)}`:'';
const fromTag = acc.isTechPage?'tech':'main';
targetUrl = `./meter-form.html?job=${encodeURIComponent(matchedJob.key)}&g=${encodeURIComponent(grp)}&from=${fromTag}${mKey}`;
}else{
targetUrl = `./meter-form.html?g=${encodeURIComponent(grp)}`;
}
}
}
let iframeEl = null;
if(acc.isTechPage){
let modal = document.getElementById('peaVoiceSubToolModal');
if(!modal){
modal = document.createElement('div');
modal.id = 'peaVoiceSubToolModal';
modal.className = 'fixed inset-0 z-[1455] hidden bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-0 pb-[62px] sm:p-4';
modal.onclick =(ev)=>{if(ev.target === modal)closePeaVoiceSubToolModal();};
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
if(titleEl){
titleEl.textContent = isTx
?'📊 แบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย'
:'📟 ใบรายงานสับเปลี่ยนมิเตอร์ชำรุด';
}
const grpBadge = document.getElementById('peaVoiceSubToolBranchBadge');
if(grpBadge)grpBadge.textContent = `🏢 ${grp}`;
iframeEl = document.getElementById('peaVoiceSubToolIframe');
const prevLoaded = iframeEl?.getAttribute('data-loaded-subtool')|| '';
const wantReload = opts.explicitUrl || opts.linkedJobKey || opts.linkedJobNo
?prevLoaded !== targetUrl
:!(isTx?prevLoaded.includes('tx-load-form'):prevLoaded.includes('meter-form'));
if(iframeEl && wantReload){
iframeEl.src = targetUrl;
iframeEl.setAttribute('data-loaded-subtool',targetUrl);
}
modal.classList.remove('hidden');
openedSubToolModalByVoice = true;
}else{
closePeaLivePublicRadarPreview();
closeVoiceOpenedPmAndRadarModals();
iframeEl = document.getElementById('leftBrowserIframe');
const dock = document.getElementById('leftBrowserDock');
const curSrc = String(iframeEl?.getAttribute('src')|| '').toLowerCase();
const isSameToolAlreadyOpen = dock && !dock.classList.contains('hidden')&& !opts.explicitUrl && !opts.linkedJobKey && !opts.linkedJobNo &&
(isTx?curSrc.includes('tx-load-form'):curSrc.includes('meter-form'));
if(!isSameToolAlreadyOpen){
openedLeftDockByVoice = true;
if(typeof window.openLeftWebBrowser === 'function'){
window.openLeftWebBrowser();
}
if(typeof window.loadLeftBrowserUrl === 'function'){
window.loadLeftBrowserUrl(targetUrl,true);
}else if(iframeEl){
iframeEl.src = targetUrl;
dock?.classList.remove('hidden');
dock?.classList.add('flex');
}
}
if(window.innerWidth < 1024 && dock){
dock.classList.add('mobile-force-open');
const retBar = document.getElementById('mobileScadaReturnBar');
retBar?.classList.remove('hidden');
retBar?.classList.add('flex');
}
}
const expectedSelector = isTx?'#peaNoInput':'#oldPeaInput';
for(let i = 0;i < 68;i++){
try{
const subWin = iframeEl?.contentWindow;
const subDoc = subWin?.document;
const extraReady = !isTx || Boolean(subDoc?.getElementById('iC1A')&& subDoc?.getElementById('txKvaSelect'));
if(subWin && subDoc && subDoc.readyState !== 'loading' && subDoc.querySelector(expectedSelector)&& extraReady){
attachIframeScreenHooksIfNeeded();
await new Promise(r => setTimeout(r,90));
return subWin;
}
}catch(e){}
await new Promise(r => setTimeout(r,110));
}
return iframeEl?.contentWindow || null;
}
async function handleCommandFillFaultReportTab1(args ={}){
const commitAction = String(args.commitAction || 'fill_only').trim().toLowerCase();
const isCommitWrite = commitAction === 'save_copy' || commitAction === 'save_line';
const preGuard = guardVoiceOperationalWrite('command_center','ฟอร์มรายงานเหตุสายส่ง/หม้อแปลง แท็บ 1 (TR/TL)',{
isCommitWrite:false
});
if(preGuard)return preGuard;
discardTab1DemoBackup();
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
setDockMinimized(true);
window.switchTab?.('tab1');
await new Promise(r => setTimeout(r,100));
if(commitAction === 'reset_form'){
await withVoiceAutoConfirm(window,()=> window.resetFaultForm?.());
return{ok:true,commitAction:'reset_form',note:'ล้างข้อมูลฟอร์มรายงานเหตุแท็บ 1 เรียบร้อยแล้วค่ะ'};
}
const filledFields =[];
if(args.system){
if(setDomFieldAndHighlight(window,'systemSelect',args.system)){
window.updateCircuitDropdown?.();
filledFields.push(`ระบบ=${args.system}`);
}
}
if(args.time){
if(setDomFieldAndHighlight(window,'timeInput',args.time)){
window.isTimeManuallyEdited = true;
filledFields.push(`เวลา=${args.time}`);
}
}
if(args.station){
if(typeof window.selectStation === 'function'){
window.selectStation(String(args.station).trim());
filledFields.push(`สถานี=${args.station}`);
}else if(setDomFieldAndHighlight(window,'stationValue',args.station)){
filledFields.push(`สถานี=${args.station}`);
}
}
if(args.tambon){
if(typeof window.selectTambon === 'function'){
window.selectTambon(String(args.tambon).trim());
filledFields.push(`ตำบล=${args.tambon}`);
}else if(setDomFieldAndHighlight(window,'tambonSelect',args.tambon)){
filledFields.push(`ตำบล=${args.tambon}`);
}
}
const fieldPairs =[
['circuit','circuitSelect','วงจร'],
['cause','causeSelect','เหตุ'],
['count','countSelect','จำนวนครั้ง'],
['tlStatus','tlSelect','สถานะ T/L'],
['phase','phaseSelect','เฟส'],
['currA','currA','กระแส A'],
['currB','currB','กระแส B'],
['currC','currC','กระแส C'],
['currG','currG','กระแส G'],
['distanceKm','distanceInput','ระยะทาง(กม.)'],
['zone','zoneInput','โซน'],
['weather','weatherSelect','สภาพอากาศ'],
['presentCurrent','presentCurrInput','กระแสปัจจุบัน'],
['faultDevice','deviceInput','อุปกรณ์เห็นฟอลต์'],
['disconnectDevice','disconnectDeviceInput','ปลดอุปกรณ์'],
['powerUpToDevice','powerUpToDeviceInput','จ่ายไฟชนอุปกรณ์'],
['powerUpTime','powerUpTimeInput','เวลาจ่ายไฟชน'],
['reporter','reporterInput','รับแจ้งเบื้องต้น'],
['gps','gpsInput','พิกัด GPS']
];
fieldPairs.forEach(([argKey,domId,label])=>{
if(args[argKey]!== undefined && args[argKey]!== null && String(args[argKey]).trim()!== ''){
if(setDomFieldAndHighlight(window,domId,args[argKey])){
if(domId === 'weatherSelect')window.onWeatherManualChange?.();
filledFields.push(`${label}=${args[argKey]}`);
}
}
});
window.saveFaultDraft?.();
window.checkAndRenderFormScadaWarnings?.();
scrollElementSmoothlyInWin(window,'#sortable-tab1','start');
if(isCommitWrite){
const commitGuard = guardVoiceOperationalWrite('command_center','บันทึกรายงานเหตุ (TR/TL)',{
isCommitWrite:true,
requireExplicitBranchForAdmin:!rawGet('elec_editing_fault_id'),
targetBranch:args.targetBranch,
draftAlreadyFilled:true
});
if(commitGuard)return Object.assign({},commitGuard,{filledFields});
const beforeRecords = getScopedBranchJobRecords('fault');
const beforeTopTs = beforeRecords[0]?.timestamp || '';
const beforeCount = beforeRecords.length;
const editingBefore = String(rawGet('elec_editing_fault_id')|| '').trim();
const prevEditedAt = editingBefore?(beforeRecords.find(r => r?.timestamp === editingBefore)?.editedAt || ''):'';
window.saveAndCopyFault?.(false);
await new Promise(r => setTimeout(r,150));
const afterRecords = getScopedBranchJobRecords('fault');
const latestFault = afterRecords[0]|| null;
const editingAfter = String(rawGet('elec_editing_fault_id')|| '').trim();
const updatedRec = editingBefore?afterRecords.find(r => r?.timestamp === editingBefore):null;
const didSave = editingBefore
?(!editingAfter && Boolean(updatedRec && updatedRec.editedAt !== prevEditedAt))
:(afterRecords.length > beforeCount || Boolean(latestFault?.timestamp && latestFault.timestamp !== beforeTopTs));
if(!didSave){
return{
ok:false,
saved:false,
draftAlreadyFilled:true,
validationOrBranchBlocked:true,
filledFields,
instructionForAi:'แจ้งผู้ใช้งานว่ากรอกข้อมูลร่างในแท็บ 1 ไว้ให้แล้ว แต่ระบบยังไม่ได้บันทึกจริงเนื่องจากติดเงื่อนไขเลือกสาขาปลายทางหรือสิทธิ์การบันทึก กรุณาตรวจสอบแถบแจ้งเตือนบนหน้าจอค่ะ'
};
}
scrollElementSmoothlyInWin(window,'#historyListFault','start');
return{
ok:true,
saved:true,
commitAction,
copiedForLine:true,
savedTimestamp:(updatedRec || latestFault)?.timestamp || '',
branchGroup:getActiveVoiceGroup(),
filledFields,
note:'บันทึกรายงานเหตุ TR/TL เข้าระบบ คัดลอกข้อความรายงาน และซิงค์แจ้งหน้าช่างภาคสนามเรียบร้อยแล้วค่ะ'
};
}
return{
ok:true,
saved:false,
draftSaved:true,
filledFields,
note:'กรอกข้อมูลลงในฟอร์มรายงานเหตุแท็บ 1 และบันทึกร่างไว้ให้ตรวจสอบบนหน้าจอเรียบร้อยแล้วค่ะ'
};
}
async function handleCommandFillOutageReportTab2(args ={}){
const commitAction = String(args.commitAction || 'fill_only').trim().toLowerCase();
const isCommitWrite = commitAction === 'save_copy' || commitAction === 'save_line';
const preGuard = guardVoiceOperationalWrite('command_center','ฟอร์มรับแจ้งกระแสไฟฟ้าขัดข้อง แท็บ 2',{
isCommitWrite:false
});
if(preGuard)return preGuard;
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
setDockMinimized(true);
window.switchTab?.('tab2');
await new Promise(r => setTimeout(r,100));
if(commitAction === 'reset_form'){
await withVoiceAutoConfirm(window,()=> window.resetOutageForm?.());
return{ok:true,commitAction:'reset_form',note:'ล้างข้อมูลฟอร์มรับแจ้งไฟฟ้าขัดข้องแท็บ 2 เรียบร้อยแล้วค่ะ'};
}
const filledFields =[];
if(args.rawCustomerPaste){
if(setDomFieldAndHighlight(window,'rawCustomerPasteInput',args.rawCustomerPaste,['input'])){
filledFields.push('วางข้อความข้อมูลลูกค้าอัตโนมัติ');
await new Promise(r => setTimeout(r,120));
}
}
if(args.reportDate && setDomFieldAndHighlight(window,'reportDate',args.reportDate)){
if(!args.jobNo)(window.autoFillJobNo || window.autoUpdateNextJobNo)?.(true);
filledFields.push(`วันที่=${args.reportDate}`);
}
if(args.shift && setDomFieldAndHighlight(window,'shift',args.shift)){
if(!args.jobNo)(window.autoFillJobNo || window.autoUpdateNextJobNo)?.(true);
filledFields.push(`กะ=${args.shift}`);
}
if(args.jobNo && setDomFieldAndHighlight(window,'jobNo',args.jobNo)){
filledFields.push(`งานที่=${args.jobNo}`);
}
if(args.issueType){
if(typeof window.selectIssueType === 'function'){
window.selectIssueType(String(args.issueType).trim());
filledFields.push(`อาการ=${args.issueType}`);
}else if(setDomFieldAndHighlight(window,'issueType',args.issueType)){
filledFields.push(`อาการ=${args.issueType}`);
}
}
[
['workerName','workerName','ผู้ปฏิบัติงาน'],
['area','area','บริเวณ'],
['address','address','ที่อยู่/CA'],
['phone','phone','เบอร์โทร'],
['gps','gps','พิกัด GPS']
].forEach(([argKey,domId,label])=>{
if(args[argKey]!== undefined && args[argKey]!== null && String(args[argKey]).trim()!== ''){
if(setDomFieldAndHighlight(window,domId,args[argKey])){
filledFields.push(`${label}=${args[argKey]}`);
}
}
});
window.saveOutageDraft?.();
scrollElementSmoothlyInWin(window,'#sortable-tab2','start');
const caBanner = document.getElementById('caOverdueBanner');
const caOverdueWarning =(caBanner && isDomElementVisibleNow(caBanner))
?readCleanTextSnippet(document,'#caOverdueText',140)
:'';
if(commitAction === 'open_meter_form'){
let capturedMeterUrl = '';
const origOpen = window.open;
window.open =(u)=>{capturedMeterUrl = String(u || '');return null;};
try{
window.openMeterFormFromCurrentTab2?.();
}finally{
window.open = origOpen;
}
await openOrLocateSubWindowIframe('meter_form',{explicitUrl:capturedMeterUrl});
return{
ok:true,
openedMeterForm:true,
caOverdueWarning,
filledFields,
note:'กรอกข้อมูลแท็บ 2 และเปิดหน้าต่างใบรายงานสับเปลี่ยนมิเตอร์ชำรุดพร้อมดึงข้อมูลลูกค้าไปใส่ให้เรียบร้อยแล้วค่ะ'
};
}
if(isCommitWrite){
const commitGuard = guardVoiceOperationalWrite('command_center','บันทึกรับแจ้งไฟฟ้าขัดข้อง แท็บ 2',{
isCommitWrite:true,
requireExplicitBranchForAdmin:!rawGet('elec_editing_outage_id'),
targetBranch:args.targetBranch,
draftAlreadyFilled:true
});
if(commitGuard)return Object.assign({},commitGuard,{caOverdueWarning,filledFields});
const beforeOutages = getScopedBranchJobRecords('outage');
const beforeTopKey = beforeOutages[0]?.dateTimeSaved || '';
const beforeOutageCount = beforeOutages.length;
const editingOutageBefore = String(rawGet('elec_editing_outage_id')|| '').trim();
const prevOutageEditedAt = editingOutageBefore?(beforeOutages.find(r => r?.dateTimeSaved === editingOutageBefore)?.editedAt || ''):'';
window.generateOutageMessage?.(false);
await new Promise(r => setTimeout(r,160));
const afterOutages = getScopedBranchJobRecords('outage');
const latestOutage = afterOutages[0]|| null;
const editingOutageAfter = String(rawGet('elec_editing_outage_id')|| '').trim();
const updatedOutage = editingOutageBefore?afterOutages.find(r => r?.dateTimeSaved === editingOutageBefore):null;
const didSaveOutage = editingOutageBefore
?(!editingOutageAfter && Boolean(updatedOutage && updatedOutage.editedAt !== prevOutageEditedAt))
:(afterOutages.length > beforeOutageCount || Boolean(latestOutage?.dateTimeSaved && latestOutage.dateTimeSaved !== beforeTopKey));
if(!didSaveOutage){
return{
ok:false,
saved:false,
draftAlreadyFilled:true,
validationOrBranchBlocked:true,
caOverdueWarning,
filledFields,
instructionForAi:'แจ้งผู้ใช้งานว่ากรอกข้อมูลรับแจ้งในแท็บ 2 ไว้ให้แล้ว แต่ระบบยังไม่ได้บันทึกจ่ายงานจริงเนื่องจากรอเลือกสาขาปลายทางหรือเงื่อนไขบนหน้าจอค่ะ'
};
}
const savedRecord = updatedOutage || latestOutage;
scrollElementSmoothlyInWin(window,'#historyListOutage','start');
return{
ok:true,
saved:true,
commitAction,
copiedForLine:true,
jobKey:savedRecord?.dateTimeSaved || '',
jobNo:savedRecord?.jobNo || '',
shift:savedRecord?.shift || '',
branchGroup:getActiveVoiceGroup(),
caOverdueWarning,
filledFields,
note:`บันทึกจ่ายใบงานที่ ${savedRecord?.jobNo || '-'} (กะ ${savedRecord?.shift || '-'}) คัดลอกข้อความส่งไลน์ และซิงค์เข้ากระดานช่างภาคสนามเรียบร้อยแล้วค่ะ`
};
}
return{
ok:true,
saved:false,
draftSaved:true,
caOverdueWarning,
filledFields,
note:'กรอกข้อมูลลงในฟอร์มรับแจ้งไฟฟ้าขัดข้องแท็บ 2 และบันทึกร่างไว้บนหน้าจอเรียบร้อยแล้วค่ะ'
};
}
async function handleCommandManageCenterJobs(args ={}){
const action = String(args.action || 'list_jobs').trim().toLowerCase();
const jobType = String(args.jobType || 'outage').trim().toLowerCase()=== 'fault'?'fault':'outage';
const acc = getVoiceAccessProfile();
if(!acc.canAccessCurrentPage || acc.isTechPage){
return guardVoiceOperationalWrite('command_center','การจัดการประวัติใบงานศูนย์สั่งการ',{isCommitWrite:false});
}
if(action === 'list_jobs'){
const closedReg = readClosedJobsRegistryMap();
const scoped = getScopedBranchJobRecords(jobType);
const keyField = jobType === 'fault'?'timestamp':'dateTimeSaved';
const mapped = scoped.slice(0,8).map(item =>{
const k = String(item[keyField]);
const done = isJobRecordDone(item,k,closedReg);
const traveling = isJobRecordTraveling(item,done);
return jobType === 'fault'
?{
jobKey:k,
circuit:item.circuit || '-',
station:item.station || '-',
cause:item.cause || '-',
status:done?'เสร็จสิ้น':(traveling?'กำลังเดินทาง':'รอดำเนินการ')
}
:{
jobKey:k,
jobNo:item.jobNo || '-',
shift:item.shift || '-',
issueType:item.issueType || '-',
area:item.area || '-',
status:done?'เสร็จสิ้น':(traveling?'กำลังเดินทาง':'รอดำเนินการ')
};
});
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
window.switchTab?.(jobType === 'fault'?'tab1':'tab2');
scrollElementSmoothlyInWin(window,jobType === 'fault'?'#historyListFault':'#historyListOutage','start');
return{
ok:true,
action:'list_jobs',
jobType,
totalInBranch:scoped.length,
jobs:mapped
};
}
const writeGuard = guardVoiceOperationalWrite('command_center','การแก้ไขหรือปิดใบงานจากศูนย์สั่งการ',{
isCommitWrite:action === 'close_job'
});
if(writeGuard)return writeGuard;
const found = findBranchJobForVoice({
jobType,
jobKey:args.jobKey,
jobNo:args.jobNo,
shift:args.shift,
circuit:args.circuit,
keyword:args.keyword,
preferUnclosed:action === 'close_job'
});
if(!found){
return{
ok:false,
notFound:true,
jobType,
instructionForAi:'แจ้งผู้ใช้งานว่าไม่พบใบงานที่ตรงกับเงื่อนไขในสาขาปัจจุบันค่ะ'
};
}
if(action === 'edit_job'){
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
if(jobType === 'fault'){
discardTab1DemoBackup();
window.switchTab?.('tab1');
window.editFaultItem?.(found.key);
scrollElementSmoothlyInWin(window,'#sortable-tab1','start');
}else{
window.switchTab?.('tab2');
window.editOutageItem?.(found.key);
scrollElementSmoothlyInWin(window,'#sortable-tab2','start');
}
return{
ok:true,
action:'edit_job',
jobType,
jobKey:found.key,
note:'ดึงข้อมูลใบงานขึ้นมาในฟอร์มแก้ไขเรียบร้อยแล้ว สามารถสั่งแก้ไขรายละเอียดและบันทึกทับได้ทันทีค่ะ'
};
}
if(action === 'close_job'){
const sk = jobType === 'fault'?'fault_reports_all':'elecReportsComplete_all';
const kf = jobType === 'fault'?'timestamp':'dateTimeSaved';
if(args.realCause || args.actionTaken){
try{
const list = JSON.parse(rawGet(sk)|| '[]');
const idx = list.findIndex(x => x && String(x[kf])=== found.key);
if(idx !== -1){
list[idx].techReport = Object.assign({},list[idx].techReport ||{},{
...(args.realCause?{realCause:String(args.realCause).trim()}:{}),
...(args.actionTaken?{actionTaken:String(args.actionTaken).trim()}:{})
});
rawSet(sk,JSON.stringify(list));
}
}catch(e){}
}
await withVoiceAutoConfirm(window,async()=>{
await window.quickCloseJobFromMainHistory?.(found.key,jobType);
});
return{
ok:true,
action:'close_job',
jobType,
closedJobKey:found.key,
closedJobSummary:jobType === 'fault'
?`วงจร ${found.item.circuit || '-'} สถานี${found.item.station || '-'}`
:`งานที่ ${found.item.jobNo || '-'} กะ ${found.item.shift || '-'} (${found.item.area || '-'})`,
note:'สั่งปิดงานจากศูนย์สั่งการพร้อมซิงค์สถานะเสร็จสิ้นไปยังกระดานช่างภาคสนามเรียบร้อยแล้วค่ะ'
};
}
return{ok:false,error:`ไม่รู้จักคำสั่งจัดการใบงาน ${action}`};
}
async function handleQueryPmCalendarPlans(args ={}){
const todayIso = formatLocalTodayIsoVoice();
let rangeObj;
const explicitStart = normalizeVoiceDateIso(args.startDate,todayIso);
const explicitEnd = normalizeVoiceDateIso(args.endDate,todayIso);
if(explicitStart && explicitEnd){
const s = explicitStart <= explicitEnd?explicitStart:explicitEnd;
const e = explicitStart <= explicitEnd?explicitEnd:explicitStart;
rangeObj ={
mode:s === e?'single':'range',
startDate:s,
endDate:e,
labelTh:s === e?formatIsoDateThaiVoice(s):`${formatIsoDateThaiVoice(s)} ถึง ${formatIsoDateThaiVoice(e)}`
};
}else if(explicitStart){
rangeObj ={
mode:'single',
startDate:explicitStart,
endDate:explicitStart,
labelTh:formatIsoDateThaiVoice(explicitStart)
};
}else{
rangeObj = parseVoicePmQueryRangeObj(args.dateQuery || 'วันนี้',todayIso);
}
const statusFilter = String(args.statusFilter || 'all').trim().toLowerCase();
const catFilter = normalizeVoicePmCategoryKey(args.categoryFilter);
const kw = String(args.keyword || '').trim().toLowerCase();
const allScoped = collectScopedPmPlansForVoice(true);
const matched = allScoped.filter(p =>{
const d = String(p.date || '').trim();
if(!d || d < rangeObj.startDate || d > rangeObj.endDate)return false;
const st = p.status === 'done'?'done':'pending';
if(statusFilter === 'pending' && st !== 'pending')return false;
if(statusFilter === 'done' && st !== 'done')return false;
if(catFilter && String(p.category || '').trim()!== catFilter)return false;
if(kw){
const hay =[
p.title,p.feeder,p.equipCode,p.note,
p.pubNote,p.pubPlaces,
p.pubOutage?.note,p.pubOutage?.placesText,p.ownerGroup
].filter(Boolean).join(' ').toLowerCase();
if(!hay.includes(kw))return false;
}
return true;
}).sort((a,b)=>{
const dCmp = String(a.date || '').localeCompare(String(b.date || ''));
if(dCmp !== 0)return dCmp;
const sCmp =(a.status === 'done'?1:0)-(b.status === 'done'?1:0);
if(sCmp !== 0)return sCmp;
const tCmp = String(a.timeSlot || '').localeCompare(String(b.timeSlot || ''));
if(tCmp !== 0)return tCmp;
return String(a.title || '').localeCompare(String(b.title || ''));
});
const dailyCountsByDate ={};
let pendingCount = 0;
let doneCount = 0;
let publicRadarCount = 0;
const tasks = matched.map((p,idx)=>{
const d = String(p.date || '').trim();
dailyCountsByDate[d]=(dailyCountsByDate[d]|| 0)+ 1;
const isDone = p.status === 'done';
if(isDone)doneCount++;
else pendingCount++;
const hasPublicRadar = !isVoiceEmergencyOutagePlan(p)&& Boolean((p.pub && p.oz)||(p.pubOutage && p.pubOutage.enabled));
if(hasPublicRadar)publicRadarCount++;
const liveStateRaw = String(p.pubLiveState??p.pubOutage?.liveStatus?.state??'').trim();
const liveEtaRaw = String(p.pubLiveEta??p.pubOutage?.liveStatus?.etaText??'').trim();
const liveNoteRaw = String(p.pubLiveNote??p.pubOutage?.liveStatus?.note??'').trim();
let liveRadarStatusTh = '';
if(liveStateRaw === 'working')liveRadarStatusTh = 'กำลังปฏิบัติงานหน้างาน';
else if(liveStateRaw === 'delayed')liveRadarStatusTh = `ขยายเวลาดับไฟ${liveEtaRaw?` (คาดจ่ายไฟ ${liveEtaRaw})`:''}`;
else if(liveStateRaw === 'restored')liveRadarStatusTh = `จ่ายไฟคืนเรียบร้อยแล้ว${liveEtaRaw?` (${liveEtaRaw})`:''}`;
else if(hasPublicRadar)liveRadarStatusTh = 'ตามกำหนดการปกติ';
const swRaw = String(p.switchingStatus || '').trim();
const snRaw = String(p.siteNotifyStatus || '').trim();
return{
index:idx + 1,
planId:String(p.id || ''),
isVirtualScada:Boolean(p.isVirtualScada),
ownerGroup:normGroup(p.ownerGroup)|| getActiveVoiceGroup(),
title:String(p.title || 'แผนงาน PM'),
date:d,
thaiDate:formatIsoDateThaiVoice(d),
timeSlot:String(p.timeSlot || 'ตลอดวัน'),
category:String(p.category || 'patrol'),
categoryName:VOICE_PM_CATEGORY_LABELS[p.category]|| 'แผนงานบำรุงรักษา',
status:isDone?'done':'pending',
statusLabelTh:isDone?'ดำเนินการเสร็จสิ้นแล้ว':'รอดำเนินการ',
switchingStatus:swRaw === 'done'?'ทำสวิชชิ่งดับไฟแล้ว':(swRaw === 'pending'?'รอทำสวิชชิ่งดับไฟ':'ยังไม่ระบุ'),
siteNotifyStatus:snRaw === 'done'?'แจ้งดับไฟหน้างานแล้ว':(snRaw === 'pending'?'รอแจ้งดับไฟหน้างาน':'ยังไม่ระบุ'),
feeder:String(p.feeder || ''),
equipCode:String(p.equipCode || ''),
note:String(p.note || ''),
hasPublicRadar,
pubNote:String(p.pubNote??p.pubOutage?.note??''),
pubPlaces:String(p.pubPlaces??p.pubOutage?.placesText??''),
liveRadarStatus:liveRadarStatusTh,
liveRadarNote:liveNoteRaw
};
});
if(args.openCalendar){
closePeaLivePublicRadarPreview();
closePeaVoiceSubToolModal();
setDockMinimized(true);
const calModalBefore = document.getElementById('pmCalendarModal');
const wasCalVisible = Boolean(calModalBefore && isDomElementVisibleNow(calModalBefore));
window.openPmCalendarModal?.();
if(!wasCalVisible)openedPmCalendarByVoice = true;
await new Promise(r => setTimeout(r,140));
(window.selectPmCalendarDate || window.pmSelectCalendarDay)?.(rangeObj.startDate);
await new Promise(r => setTimeout(r,80));
}
const summaryNote = tasks.length === 0
?`ไม่พบแผนงานบำรุงรักษา PM ใน${rangeObj.labelTh} สำหรับขอบเขต ${getVoiceScopeDisplayLabel()} ค่ะ`
:`พบแผนงานบำรุงรักษา PM ใน${rangeObj.labelTh} ทั้งหมด ${tasks.length} งาน (รอดำเนินการ ${pendingCount} งาน, เสร็จสิ้น ${doneCount} งาน, เปิดเรดาร์ประชาชน ${publicRadarCount} งาน) ค่ะ`;
return{
ok:true,
scopeBranch:getVoiceScopeDisplayLabel(),
queryMode:rangeObj.mode,
startDate:rangeObj.startDate,
endDate:rangeObj.endDate,
dateRangeLabelTh:rangeObj.labelTh,
totalCount:tasks.length,
pendingCount,
doneCount,
publicRadarCount,
dailyCountsByDate,
tasks:tasks.slice(0,30),
truncatedCount:Math.max(0,tasks.length - 30),
calendarOpened:Boolean(args.openCalendar),
note:summaryNote
};
}
async function handleCommandManagePmPlan(args ={}){
const action = String(args.action || 'open_and_fill').trim().toLowerCase();
const preGuard = guardVoiceOperationalWrite('pm_manage','การสร้างและจัดการแผนงานบำรุงรักษา PM',{
isCommitWrite:false
});
if(preGuard)return preGuard;
closePeaLivePublicRadarPreview();
closePeaVoiceSubToolModal();
closeVoiceOpenedLeftDockIfNeeded();
setDockMinimized(true);
const todayIso = formatLocalTodayIsoVoice();
const scopedPlans = collectScopedPmPlansForVoice(true);
const sortedScopedPlans = scopedPlans.slice().sort((a,b)=>{
const dCmp = String(a.date || '').localeCompare(String(b.date || ''));
if(dCmp !== 0)return dCmp;
const sCmp =(a.status === 'done'?1:0)-(b.status === 'done'?1:0);
if(sCmp !== 0)return sCmp;
const tCmp = String(a.timeSlot || '').localeCompare(String(b.timeSlot || ''));
if(tCmp !== 0)return tCmp;
return String(a.title || '').localeCompare(String(b.title || ''));
});
const buildVirtualScadaReadOnlyNotice =(vPlan)=>({
ok:false,
isVirtualScadaPin:true,
planId:String(vPlan.id || ''),
planTitle:String(vPlan.title || 'ครบกำหนดหมุด SCADA'),
date:String(vPlan.date || ''),
instructionForAi:`แจ้งผู้ใช้งานว่ารายการ "${vPlan.title || 'ครบกำหนดหมุด SCADA'}" เป็นวันครบกำหนดอัตโนมัติที่ดึงมาจากหมุดอุปกรณ์บนผัง SCADA จึงแก้ไขหรือลบจากตารางแผน PM โดยตรงไม่ได้ หากต้องการเปลี่ยนวันครบกำหนดต้องแก้ที่หมุดอุปกรณ์ในผัง SCADA หรือสั่งสร้างเป็นแผนงาน PM ใหม่แทนค่ะ`
});
const parsedTargetDate = normalizeVoiceDateIso(args.targetDate,todayIso);
const rawPlanIdx = Number(args.planIndex);
const hasPlanIndex = Number.isFinite(rawPlanIdx)&& rawPlanIdx >= 1;
const hasExplicitTargetLookup = Boolean(
String(args.planId || '').trim()||
parsedTargetDate ||
hasPlanIndex ||
String(args.keyword || '').trim()
);
const findMatchingPm =(allowFallbackFirst = true)=>{
const exactId = String(args.planId || '').trim();
if(exactId){
const exact = sortedScopedPlans.find(p => String(p.id)=== exactId);
if(exact)return exact;
if(!allowFallbackFirst)return null;
}
let pool = sortedScopedPlans;
if(parsedTargetDate){
pool = sortedScopedPlans.filter(p => String(p.date || '').trim()=== parsedTargetDate);
if(pool.length === 0 && !allowFallbackFirst)return null;
}
const kw = String(args.keyword || '').trim().toLowerCase();
if(kw){
const kwMatches = pool.filter(p =>{
const hay =[
p.title,p.equipCode,p.feeder,p.note,
p.pubNote,p.pubPlaces,
p.pubOutage?.note,p.pubOutage?.placesText
].filter(Boolean).join(' ').toLowerCase();
return hay.includes(kw);
});
if(kwMatches.length > 0){
if(hasPlanIndex && kwMatches[Math.trunc(rawPlanIdx)- 1]){
return kwMatches[Math.trunc(rawPlanIdx)- 1];
}
return kwMatches.find(p => !p.isVirtualScada)|| kwMatches[0];
}
if(!allowFallbackFirst)return null;
}
if(hasPlanIndex){
const idx0 = Math.trunc(rawPlanIdx)- 1;
if(pool[idx0])return pool[idx0];
if(!allowFallbackFirst)return null;
}
if(parsedTargetDate && pool.length > 0){
return pool.find(p => !p.isVirtualScada && p.status !== 'done')|| pool.find(p => !p.isVirtualScada)|| pool[0];
}
if(!allowFallbackFirst)return null;
const titleKw = String(args.title || '').trim().toLowerCase();
if(titleKw){
const byTitle = sortedScopedPlans.find(p => !p.isVirtualScada && String(p.title || '').toLowerCase().includes(titleKw));
if(byTitle)return byTitle;
}
return sortedScopedPlans.find(p => !p.isVirtualScada && p.status !== 'done')|| sortedScopedPlans.find(p => !p.isVirtualScada)|| null;
};
const existingFormModal = document.getElementById('pmPlanFormModal');
const isFormAlreadyOpen = Boolean(existingFormModal && isDomElementVisibleNow(existingFormModal));
const alreadyOpenEditId = isFormAlreadyOpen?String(existingFormModal.dataset.voiceEditingPlanId || '').trim():'';
const delBtnInModal = document.getElementById('pmDeleteBtnInModal');
const formTitleTxt = String(document.getElementById('pmPlanFormTitle')?.textContent || '');
const isManualExistingEditOpen = isFormAlreadyOpen && !hasExplicitTargetLookup && Boolean(
existingFormModal.dataset.voiceManualExistingEdit === '1' ||
(delBtnInModal && !delBtnInModal.classList.contains('hidden'))||
/แก้ไขแผนงาน/.test(formTitleTxt)
);
const ensurePmCalendarBaseOpen = async(selectDateIso = '')=>{
window.openPmCalendarModal?.();
const calModalRef = document.getElementById('pmCalendarModal');
if(calModalRef)calModalRef.style.zIndex = '';
await new Promise(r => setTimeout(r,140));
if(selectDateIso){
(window.selectPmCalendarDate || window.pmSelectCalendarDay)?.(selectDateIso);
await new Promise(r => setTimeout(r,60));
}
};
if(action === 'open_line_summary'){
await ensurePmCalendarBaseOpen(parsedTargetDate || '');
const rawSumMode = String(args.summaryMode || 'week').trim().toLowerCase();
const sumMode =['day','week','month'].includes(rawSumMode)
?rawSumMode
:(/วัน/.test(rawSumMode)?'day':(/เดือน/.test(rawSumMode)?'month':'week'));
window.openPmLineSummaryModal?.(sumMode);
await new Promise(r => setTimeout(r,150));
const cntTxt = readCleanTextSnippet(document,'#pmLineSumCountBadge',45);
const previewTxt = readCleanTextSnippet(document,'#pmLineSummaryTextarea',220);
return{
ok:true,
action:'open_line_summary',
summaryMode:sumMode,
countBadge:cntTxt,
previewSnippet:previewTxt,
note:`เปิดหน้าต่างสรุปแผนงาน PM ส่งกลุ่ม LINE (${cntTxt || sumMode}) เรียบร้อยแล้วค่ะ`
};
}
if(action === 'toggle_complete'){
await ensurePmCalendarBaseOpen(parsedTargetDate || '');
const targetPlan = findMatchingPm(!hasExplicitTargetLookup);
if(!targetPlan){
return{ok:false,notFound:true,instructionForAi:'แจ้งผู้ใช้งานว่าไม่พบแผนงาน PM ที่ต้องการสลับสถานะในสาขานี้ค่ะ'};
}
if(targetPlan.isVirtualScada)return buildVirtualScadaReadOnlyNotice(targetPlan);
const commitGuard = guardVoiceOperationalWrite('pm_manage','สลับสถานะแผนงานบำรุงรักษา PM',{
isCommitWrite:true,
requireExplicitBranchForAdmin:false,
targetBranch:args.targetBranch
});
if(commitGuard)return commitGuard;
await withVoiceAutoConfirm(window,async()=>{
await window.togglePmPlanCompleteStatus?.(targetPlan.id);
});
return{
ok:true,
action:'toggle_complete',
planId:targetPlan.id,
planTitle:targetPlan.title || 'แผนงาน PM',
date:targetPlan.date,
note:`สลับสถานะแผนงาน PM "${targetPlan.title || 'แผนงาน PM'}" เรียบร้อยแล้วค่ะ`
};
}
if(action === 'delete_plan'){
if(!hasExplicitTargetLookup){
return{
ok:false,
validationFailed:true,
instructionForAi:'แจ้งผู้ใช้งานว่ากรุณาระบุชื่อหัวข้อแผนงาน หรือวันที่และลำดับงานที่ต้องการลบให้ชัดเจนก่อนลบจริงค่ะ'
};
}
await ensurePmCalendarBaseOpen(parsedTargetDate || '');
const targetPlan = findMatchingPm(false);
if(!targetPlan){
return{ok:false,notFound:true,instructionForAi:'แจ้งผู้ใช้งานว่าไม่พบแผนงาน PM ที่ตรงกับเงื่อนไขที่ต้องการลบค่ะ'};
}
if(targetPlan.isVirtualScada)return buildVirtualScadaReadOnlyNotice(targetPlan);
const commitGuard = guardVoiceOperationalWrite('pm_manage','ลบแผนงานบำรุงรักษา PM',{
isCommitWrite:true,
requireExplicitBranchForAdmin:false,
targetBranch:args.targetBranch
});
if(commitGuard)return commitGuard;
await withVoiceAutoConfirm(window,async()=>{
if(typeof window.quickDeletePmPlanCard === 'function'){
await window.quickDeletePmPlanCard(targetPlan.id);
}else{
await window.deletePmPlanById?.(targetPlan.id);
}
});
await new Promise(r => setTimeout(r,80));
return{
ok:true,
action:'delete_plan',
deletedPlanId:targetPlan.id,
deletedPlanTitle:targetPlan.title || 'แผนงาน PM',
deletedPlanDate:targetPlan.date || '',
note:`ลบแผนงาน PM "${targetPlan.title || ''}" ออกจากปฏิทินเรียบร้อยแล้วค่ะ`
};
}
if(action === 'update_live_status'){
await ensurePmCalendarBaseOpen(parsedTargetDate || '');
const fallbackEditPlan = alreadyOpenEditId?sortedScopedPlans.find(p => String(p.id)=== alreadyOpenEditId):null;
const targetPlan = hasExplicitTargetLookup?findMatchingPm(false):(fallbackEditPlan || findMatchingPm(true));
if(!targetPlan){
return{ok:false,notFound:true,instructionForAi:'แจ้งผู้ใช้งานว่าไม่พบแผนงาน PM ที่ต้องการอัปเดตสถานะหน้างานสดค่ะ'};
}
if(targetPlan.isVirtualScada)return buildVirtualScadaReadOnlyNotice(targetPlan);
const liveKey = normalizeVoicePmLiveStateKey(args.liveState || 'working');
window.openPmLiveRadarStatusModal?.(targetPlan.id);
await new Promise(r => setTimeout(r,140));
window.selectQuickLiveRadarState?.(liveKey);
if(args.liveEta !== undefined){
setDomFieldAndHighlight(window,'pmQuickLiveEtaInput',String(args.liveEta || ''));
}
if(args.liveNote !== undefined){
setDomFieldAndHighlight(window,'pmQuickLiveNoteInput',String(args.liveNote || ''));
}
if(args.autoSave !== false){
const commitGuard = guardVoiceOperationalWrite('pm_manage','อัปเดตสถานะหน้างานสดบนเรดาร์ประชาชน',{
isCommitWrite:true,
requireExplicitBranchForAdmin:false,
targetBranch:args.targetBranch,
draftAlreadyFilled:true
});
if(commitGuard)return commitGuard;
await window.saveQuickPmLiveRadarStatus?.();
await new Promise(r => setTimeout(r,150));
}
const stateLabelMap ={
'':'ตามกำหนดการปกติ',
working:'กำลังปฏิบัติงานหน้างาน',
delayed:'ขยายเวลาดับไฟ',
restored:'จ่ายไฟคืนเรียบร้อยแล้ว'
};
return{
ok:true,
action:'update_live_status',
saved:args.autoSave !== false,
planId:targetPlan.id,
planTitle:targetPlan.title || 'แผนงาน PM',
date:targetPlan.date || '',
liveState:liveKey || 'normal',
liveStateLabelTh:stateLabelMap[liveKey]|| 'ตามกำหนดการปกติ',
liveEta:String(args.liveEta || ''),
liveNote:String(args.liveNote || ''),
note:`อัปเดตสถานะสดบนเรดาร์ประชาชนของแผน "${targetPlan.title || 'แผนงาน PM'}" เป็น "${stateLabelMap[liveKey]|| 'ปกติ'}" เรียบร้อยแล้วค่ะ`
};
}
if(action === 'open_announce'){
await ensurePmCalendarBaseOpen(parsedTargetDate || '');
const targetPlan = findMatchingPm(!hasExplicitTargetLookup);
if(!targetPlan){
return{ok:false,notFound:true,instructionForAi:'แจ้งผู้ใช้งานว่ายังไม่มีแผนงาน PM ที่ตรงกับเงื่อนไขในสาขาสำหรับสร้างคำประกาศค่ะ'};
}
if(targetPlan.isVirtualScada)return buildVirtualScadaReadOnlyNotice(targetPlan);
window.openPmPublicAnnounceModal?.(targetPlan.id);
await new Promise(r => setTimeout(r,160));
if(args.announceStyle &&['formal','line','short'].includes(String(args.announceStyle).toLowerCase())){
window.switchPmAnnounceStyle?.(String(args.announceStyle).toLowerCase());
}
const annModal = document.getElementById('pmPublicAnnounceModal');
if(annModal)annModal.style.zIndex = '';
return{
ok:true,
action:'open_announce',
planId:targetPlan.id,
planTitle:targetPlan.title || 'แผนงาน PM',
publicRadarUrl:getPublicOutageRadarUrl(false),
note:'เปิดหน้าต่างสร้างคำประกาศประชาสัมพันธ์แจ้งแผนดับไฟพร้อมแนบลิงก์เรดาร์ให้เรียบร้อยแล้วค่ะ'
};
}
const parsedInputDate = normalizeVoiceDateIso(args.date,todayIso);
const defaultNewDate = parsedInputDate || parsedTargetDate || todayIso;
let openPlanId = null;
let shouldReopenFormModal = false;
if(action === 'open_new_form'){
openPlanId = null;
shouldReopenFormModal = true;
}else if(action === 'edit_existing'){
const targetEditPlan = findMatchingPm(!hasExplicitTargetLookup);
if(!targetEditPlan){
return{
ok:false,
notFound:true,
instructionForAi:'แจ้งผู้ใช้งานว่าไม่พบแผนงาน PM เดิมที่ตรงกับวันที่ ลำดับงาน หรือคำค้นหาที่ระบุ กรุณาตรวจสอบวันที่หรือชื่อหัวข้องานอีกครั้งค่ะ'
};
}
if(targetEditPlan.isVirtualScada)return buildVirtualScadaReadOnlyNotice(targetEditPlan);
openPlanId = String(targetEditPlan.id);
shouldReopenFormModal = !isFormAlreadyOpen || alreadyOpenEditId !== openPlanId;
}else{
if(hasExplicitTargetLookup){
const lookedUp = findMatchingPm(false);
if(!lookedUp && !args.title && !isFormAlreadyOpen){
return{
ok:false,
notFound:true,
instructionForAi:'แจ้งผู้ใช้งานว่าไม่พบแผนงาน PM ที่ตรงกับคำค้นหาในสาขาปัจจุบันค่ะ'
};
}
if(lookedUp){
openPlanId = String(lookedUp.id);
shouldReopenFormModal = !isFormAlreadyOpen || alreadyOpenEditId !== openPlanId;
}else{
openPlanId = alreadyOpenEditId || null;
shouldReopenFormModal = !isFormAlreadyOpen;
}
}else{
openPlanId = alreadyOpenEditId || null;
shouldReopenFormModal = !isFormAlreadyOpen;
}
}
if(shouldReopenFormModal){
await ensurePmCalendarBaseOpen(defaultNewDate);
window.openPmPlanFormModal?.(openPlanId || null,defaultNewDate);
await new Promise(r => setTimeout(r,200));
}
const formModal = document.getElementById('pmPlanFormModal');
if(formModal){
formModal.style.zIndex = '';
openedPmDraftByVoice = false;
delete formModal.dataset.voiceDemoDraft;
formModal.dataset.voiceEditingPlanId = openPlanId || '';
if(isManualExistingEditOpen && !openPlanId && action !== 'open_new_form'){
formModal.dataset.voiceManualExistingEdit = '1';
}else{
delete formModal.dataset.voiceManualExistingEdit;
}
}
const filledFields =[];
if(args.title !== undefined && String(args.title).trim()!== ''){
if(setDomFieldAndHighlight(window,'pmTitleInput',String(args.title).trim())){
filledFields.push(`หัวข้อ=${String(args.title).trim()}`);
}
}
if(args.category !== undefined && String(args.category).trim()!== ''){
const catKey = normalizeVoicePmCategoryKey(args.category);
if(catKey && setDomFieldAndHighlight(window,'pmCategorySelect',catKey)){
window.onPmCategorySelectChange?.();
filledFields.push(`หมวด=${VOICE_PM_CATEGORY_LABELS[catKey]|| catKey}`);
}
}
if(args.pinColor !== undefined && String(args.pinColor).trim()!== ''){
const colorKey = normalizeVoicePmPinColorKey(args.pinColor);
if(colorKey && typeof window.selectPmFormPinColor === 'function'){
window.selectPmFormPinColor(colorKey);
filledFields.push(`สีหมุด=${VOICE_PM_PIN_COLOR_LABELS[colorKey]|| colorKey}`);
}
}
if(args.date !== undefined && String(args.date).trim()!== ''){
const dateToSet = parsedInputDate || normalizeVoiceDateIso(args.date,todayIso);
if(dateToSet && setDomFieldAndHighlight(window,'pmDateInput',dateToSet)){
window.updatePmZoneConflictAlertUI?.();
filledFields.push(`วันที่=${dateToSet} (${formatIsoDateThaiVoice(dateToSet)})`);
}
}
if(args.timeSlot !== undefined && String(args.timeSlot).trim()!== ''){
if(setDomFieldAndHighlight(window,'pmTimeSlotInput',String(args.timeSlot).trim())){
filledFields.push(`ช่วงเวลา=${String(args.timeSlot).trim()}`);
}
}
const normalizePrepStatusArg =(rawVal)=>{
const v = String(rawVal || '').trim().toLowerCase();
if(!v)return '';
if(v === 'done' || /(?:ทำแล้ว|เสร็จแล้ว|เรียบร้อย|แจ้งแล้ว)/.test(v))return 'done';
if(v === 'pending' || /(?:รอ|ยังไม่)/.test(v))return 'pending';
if(v === 'clear' || v === 'none' || /(?:ล้าง|ยกเลิก|ไม่ระบุ)/.test(v))return 'clear';
return v;
};
if(args.switchingStatus !== undefined && typeof window.selectPmSwitchingStatus === 'function'){
const swArg = normalizePrepStatusArg(args.switchingStatus);
const appliedSw = window.selectPmSwitchingStatus(swArg === 'clear'?'':swArg,false);
filledFields.push(`สวิชชิ่งดับไฟ=${appliedSw === 'done'?'ทำสวิชชิ่งดับไฟแล้ว':(appliedSw === 'pending'?'รอทำสวิชชิ่งดับไฟ':'ไม่ระบุ')}`);
}
if(args.siteNotifyStatus !== undefined && typeof window.selectPmSiteNotifyStatus === 'function'){
const snArg = normalizePrepStatusArg(args.siteNotifyStatus);
const appliedSn = window.selectPmSiteNotifyStatus(snArg === 'clear'?'':snArg,false);
filledFields.push(`แจ้งดับไฟหน้างาน=${appliedSn === 'done'?'แจ้งดับไฟหน้างานแล้ว':(appliedSn === 'pending'?'รอแจ้งดับไฟหน้างาน':'ไม่ระบุ')}`);
}
if(args.notifyDaysBefore !== undefined && args.notifyDaysBefore !== null && args.notifyDaysBefore !== ''){
const validDays =[0,1,2,3,5,7,14,30];
const reqDay = Number(args.notifyDaysBefore);
if(Number.isFinite(reqDay)){
const bestDay = validDays.reduce((prev,curr)=> Math.abs(curr - reqDay)< Math.abs(prev - reqDay)?curr:prev,3);
if(setDomFieldAndHighlight(window,'pmNotifyBeforeSelect',String(bestDay))){
filledFields.push(`แจ้งเตือนล่วงหน้า=${bestDay === 0?'เตือนเฉพาะวันจริง':`${bestDay} วัน`}`);
}
}
}
if(args.repeatMonths !== undefined && args.repeatMonths !== null && args.repeatMonths !== ''){
const validRepeats =[0,1,3,6,12];
const reqRep = Number(args.repeatMonths);
if(Number.isFinite(reqRep)){
const bestRep = validRepeats.reduce((prev,curr)=> Math.abs(curr - reqRep)< Math.abs(prev - reqRep)?curr:prev,0);
if(setDomFieldAndHighlight(window,'pmRepeatMonthsSelect',String(bestRep))){
filledFields.push(`รอบทำซ้ำ=${bestRep === 0?'ทำครั้งเดียว':`ทุก ${bestRep} เดือน`}`);
}
}
}
if(args.alertMode !== undefined && String(args.alertMode).trim()!== ''){
const rawAm = String(args.alertMode).trim().toLowerCase();
let amKey = rawAm;
if(!['standard','both','custom_only','off'].includes(amKey)){
if(/ปิด|ไม่เตือน/.test(rawAm))amKey = 'off';
else if(/เฉพาะ|กำหนดเองอย่างเดียว/.test(rawAm))amKey = 'custom_only';
else if(/คู่|ผสม|เพิ่มเติม/.test(rawAm))amKey = 'both';
else amKey = 'standard';
}
if(setDomFieldAndHighlight(window,'pmAlertModeSelect',amKey)){
window.onPmAlertModeChange?.(amKey);
filledFields.push(`โหมดเวลาเตือน=${amKey}`);
}
}
if(args.customAlertTimes !== undefined && String(args.customAlertTimes).trim()!== ''){
const curAmEl = document.getElementById('pmAlertModeSelect');
if(curAmEl &&(curAmEl.value === 'standard' || curAmEl.value === 'off')){
setDomFieldAndHighlight(window,'pmAlertModeSelect','both');
window.onPmAlertModeChange?.('both');
}
const timeTokens = String(args.customAlertTimes).match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/g)||[];
const addedTimes =[];
timeTokens.forEach(tok =>{
const[hh,mm]= tok.split(/[:.]/);
const hhmm = `${String(Number(hh)).padStart(2,'0')}:${mm}`;
const timeInp = document.getElementById('pmCustomTimePickerInput')|| document.getElementById('pmNewCustomTimeInput');
if(timeInp)timeInp.value = hhmm;
window.addPmCustomTimeChip?.(hhmm);
addedTimes.push(hhmm);
});
if(addedTimes.length > 0){
filledFields.push(`เวลาเตือนกำหนดเอง=${addedTimes.join(', ')}`);
}
}
if(args.scadaPinKeyword !== undefined && String(args.scadaPinKeyword).trim()!== ''){
const picker = document.getElementById('pmScadaPinPicker');
const pinKw = String(args.scadaPinKeyword).trim().toLowerCase();
if(picker && picker.options){
const matchedOpt = Array.from(picker.options).find(opt => opt.value && String(opt.textContent || '').toLowerCase().includes(pinKw));
if(matchedOpt){
picker.value = matchedOpt.value;
window.onPmScadaEquipPick?.(matchedOpt.value);
filledFields.push(`ผูกหมุดSCADA=${String(matchedOpt.textContent || '').trim()}`);
}
}
}
if(args.clear22kV && typeof window.clearPmEquipChainSlots === 'function'){
window.clearPmEquipChainSlots('22kV');
filledFields.push('ล้างชุดวงจร22kV');
}
if(args.clear115kV && typeof window.clearPmEquipChainSlots === 'function'){
window.clearPmEquipChainSlots('115kV');
filledFields.push('ล้างชุดวงจร115kV');
}
const applyVoicePmVoltageGroups =(vKey,specGroups)=>{
if(!Array.isArray(specGroups)|| specGroups.length === 0)return false;
if(typeof window.clearPmEquipChainSlots !== 'function' || typeof window.onPmEquipCircuitInput !== 'function' || typeof window.onPmEquipSlotInput !== 'function'){
return false;
}
window.clearPmEquipChainSlots(vKey);
const wrapId = vKey === '115kV'?'pmEquipChain115Rows':'pmEquipChain22Rows';
specGroups.forEach((g,gIdx)=>{
if(gIdx > 0 && typeof window.addPmEquipCircuitGroup === 'function'){
window.addPmEquipCircuitGroup(vKey);
}
if(g.circuit){
window.onPmEquipCircuitInput(vKey,gIdx,g.circuit);
}
const devs = Array.isArray(g.devices)?g.devices:[];
devs.forEach((devCode,dIdx)=>{
if(dIdx >= 2 && typeof window.addPmEquipChainSlot === 'function'){
window.addPmEquipChainSlot(vKey,gIdx);
}
window.onPmEquipSlotInput(vKey,gIdx,dIdx,devCode);
});
const wrapEl = document.getElementById(wrapId);
const cardEl = wrapEl?.querySelector(`[data-pm-equip-group-card="${vKey}"][data-pm-group-idx="${gIdx}"]`);
if(cardEl){
const cirInput = cardEl.querySelector('input[list="pmScadaFeederDatalist"]');
if(cirInput)cirInput.value = g.circuit || '';
const slotInputs = Array.from(cardEl.querySelectorAll('input[list="pmScadaAllDatalist"]'));
devs.forEach((devCode,dIdx)=>{
if(slotInputs[dIdx])slotInputs[dIdx].value = devCode || '';
});
}
});
return true;
};
const parseVoicePmSpecString =(rawSpec)=>{
const txt = Array.isArray(rawSpec)
?rawSpec.map(x => String(x || '').trim()).filter(Boolean).join(' ; ')
:String(rawSpec || '').trim();
if(!txt)return[];
return txt.split(/\n+|;\s*|\s+\|\s+/g).map(s => s.trim()).filter(Boolean).map(line =>{
const cleaned = line.replace(/^ระบบ\s*(?:22|115)\s*kv\s*/i,'').replace(/^\d+\.\s*/,'').trim();
let circuit = '';
let chainPart = cleaned;
const m = cleaned.match(/^(?:วงจร\s*)?([^\n:;→➔|]{1,28}?)\s*(?::|ไฟดับจาก)\s*(.+)$/i);
if(m){
circuit = m[1].trim().toUpperCase();
chainPart = m[2].trim();
}else{
const m2 = cleaned.match(/^วงจร\s+([^\n:;→➔|]{1,24}?)(?:\s+(?:ช่วง|จาก)?\s*(.+))?$/i);
if(m2){
circuit = m2[1].trim().toUpperCase();
chainPart = String(m2[2]|| '').trim();
}else if(!/(?:ถึง|->|→|➔|,)/.test(cleaned)&& cleaned.length <= 24){
circuit = cleaned.toUpperCase();
chainPart = '';
}
}
const devices = chainPart
?chainPart.replace(/^ไฟดับจาก\s*/i,'').split(/\s*(?:ถึง|->|→|➔|,|;|\|)\s*/g).map(x => x.trim()).filter(Boolean)
:[];
return(circuit || devices.length > 0)?{circuit,devices}:null;
}).filter(Boolean);
};
let parsed22 = parseVoicePmSpecString(args.circuits22kV);
let parsed115 = parseVoicePmSpecString(args.circuits115kV);
if(parsed22.length === 0 && parsed115.length === 0 &&(args.equipCode || args.feeder)){
const rawFd = String(args.feeder || '').trim().replace(/^(?:\d+\.\s*)?วงจร\s*/i,'').toUpperCase();
const rawEq = String(args.equipCode || '').trim();
const devs = rawEq
?rawEq.replace(/^ระบบ\s*(?:22|115)\s*kv\s*(?:ไฟดับจาก\s*)?/i,'').split(/\s*(?:ถึง|->|→|➔|,|;|\|)\s*/g).map(x => x.trim()).filter(Boolean)
:[];
const is115 = /\b115\s*kv\b|^115[\-_/A-Z0-9]/i.test(`${rawFd} ${rawEq}`);
if(is115)parsed115 =[{circuit:rawFd,devices:devs}];
else parsed22 =[{circuit:rawFd,devices:devs}];
}
if(parsed22.length > 0){
if(applyVoicePmVoltageGroups('22kV',parsed22)){
filledFields.push(`ชุดวงจร22kV=${parsed22.map(g => `${g.circuit || '-'}:${g.devices.join('->')}`).join(';')}`);
}else if(args.equipCode && setDomFieldAndHighlight(window,'pmEquipCodeInput',args.equipCode)){
filledFields.push(`รหัสอุปกรณ์=${args.equipCode}`);
}
}
if(parsed115.length > 0){
if(applyVoicePmVoltageGroups('115kV',parsed115)){
filledFields.push(`ชุดวงจร115kV=${parsed115.map(g => `${g.circuit || '-'}:${g.devices.join('->')}`).join(';')}`);
}
}
if(args.feeder && setDomFieldAndHighlight(window,'pmFeederInput',String(args.feeder).trim())){
if(parsed22.length === 0 && parsed115.length === 0){
filledFields.push(`วงจร=${String(args.feeder).trim()}`);
}
}
if(args.coord !== undefined && String(args.coord).trim()!== ''){
if(setDomFieldAndHighlight(window,'pmCoordInput',String(args.coord).trim())){
try{await window.onPmCoordTextManualInput?.(String(args.coord).trim());}catch(e){}
filledFields.push(`พิกัด=${String(args.coord).trim()}`);
}
}else if(args.useCurrentGps){
try{
window.fillPmCurrentMobileGps?.();
await new Promise(r => setTimeout(r,250));
const curCoord = String(document.getElementById('pmCoordInput')?.value || '').trim();
filledFields.push(`พิกัดGPSปัจจุบัน=${curCoord || 'กำลังดึงพิกัด'}`);
}catch(e){}
}
if(args.note !== undefined && String(args.note).trim()!== ''){
if(setDomFieldAndHighlight(window,'pmNoteInput',String(args.note).trim())){
window.autoResizePmNoteInput?.();
filledFields.push(`รายละเอียด=${String(args.note).trim()}`);
}
}
if(args.appendNote !== undefined && String(args.appendNote).trim()!== ''){
const noteEl = document.getElementById('pmNoteInput');
if(noteEl){
const prev = String(noteEl.value || '').trim();
const merged = prev?`${prev}\n${String(args.appendNote).trim()}`:String(args.appendNote).trim();
setDomFieldAndHighlight(window,'pmNoteInput',merged);
window.autoResizePmNoteInput?.();
filledFields.push(`ต่อท้ายรายละเอียด=${String(args.appendNote).trim()}`);
}
}
const wantsPublicRadarAutoEnable = Boolean(
args.enablePublicRadar === true ||
(args.enablePublicRadar === undefined &&(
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
if(args.enablePublicRadar === false){
const pubChk = document.getElementById('pmPubOutageEnableChk');
if(pubChk){
pubChk.checked = false;
await window.onTogglePmPublicOutage?.(false);
filledFields.push('เรดาร์ประชาชน=ปิดใช้งาน');
}
}else if(wantsPublicRadarAutoEnable){
const pubChk = document.getElementById('pmPubOutageEnableChk');
if(pubChk){
const wasChecked = Boolean(pubChk.checked);
pubChk.checked = true;
await window.onTogglePmPublicOutage?.(true);
const curCoordTxt = String(document.getElementById('pmCoordInput')?.value || '').trim();
if(curCoordTxt){
try{await window.onPmCoordTextManualInput?.(curCoordTxt);}catch(e){}
}
await new Promise(r => setTimeout(r,80));
if(!wasChecked || args.enablePublicRadar === true){
filledFields.push('เรดาร์ประชาชน=เปิดใช้งาน');
}
}
}
if(args.zoneRadiusMeters !== undefined && args.zoneRadiusMeters !== null && Number.isFinite(Number(args.zoneRadiusMeters))){
const clampedR = Math.max(100,Math.min(5000,Math.round(Number(args.zoneRadiusMeters))));
window.setPmZoneDrawSubMode?.('circle');
const sliderEl = document.getElementById('pmCircleRadiusSlider');
if(sliderEl)sliderEl.value = String(clampedR);
window.onPmCircleRadiusInput?.(clampedR);
await new Promise(r => setTimeout(r,90));
filledFields.push(`รัศมีวงกลมไฟดับ=${clampedR} เมตร`);
}
if(args.pubNote !== undefined && String(args.pubNote).trim()!== ''){
if(setDomFieldAndHighlight(window,'pmPubOutageNoteInput',String(args.pubNote).trim())){
filledFields.push(`คำอธิบายแจ้งประชาชน=${String(args.pubNote).trim()}`);
}
}
if(args.outagePlaces !== undefined && String(args.outagePlaces).trim()!== ''){
if(setDomFieldAndHighlight(window,'pmPubOutagePlacesInput',String(args.outagePlaces).trim())){
window.onPubPlacesTextareaInput?.(String(args.outagePlaces).trim());
filledFields.push(`พื้นที่ไฟดับ=${String(args.outagePlaces).trim()}`);
}
}
if(args.appendOutagePlaces !== undefined && String(args.appendOutagePlaces).trim()!== ''){
const plEl = document.getElementById('pmPubOutagePlacesInput');
if(plEl){
const prevPl = String(plEl.value || '').trim();
const mergedPl = prevPl?`${prevPl}, ${String(args.appendOutagePlaces).trim()}`:String(args.appendOutagePlaces).trim();
setDomFieldAndHighlight(window,'pmPubOutagePlacesInput',mergedPl);
window.onPubPlacesTextareaInput?.(mergedPl);
filledFields.push(`เพิ่มพื้นที่ไฟดับ=${String(args.appendOutagePlaces).trim()}`);
}
}
if(args.extractPlacesInZone){
try{
await window.extractPlacesInCurrentOutageZone?.(false);
const extractedTxt = readCleanTextSnippet(document,'#pmPubOutagePlacesInput',95);
if(extractedTxt)filledFields.push(`ดึงชื่อหมู่บ้านอัตโนมัติ=${extractedTxt}`);
}catch(e){}
}
if(args.appendCriticalWarningNote){
window.appendCriticalPlacesNoteToPmForm?.();
filledFields.push('แนบชื่อสถานที่สำคัญลงหมายเหตุ');
}
if(args.liveState !== undefined || args.liveEta !== undefined || args.liveNote !== undefined){
if(args.liveState !== undefined){
const fLiveKey = normalizeVoicePmLiveStateKey(args.liveState);
window.onFormLiveRadarStateChange?.(fLiveKey);
filledFields.push(`สถานะสดในฟอร์ม=${fLiveKey || 'ตามกำหนดปกติ'}`);
}
if(args.liveEta !== undefined && setDomFieldAndHighlight(window,'pmFormLiveEtaInput',String(args.liveEta))){
filledFields.push(`เวลาจ่ายไฟใหม่=${args.liveEta}`);
}
if(args.liveNote !== undefined && setDomFieldAndHighlight(window,'pmFormLiveNoteInput',String(args.liveNote))){
filledFields.push(`ข้อความสดหน้างาน=${args.liveNote}`);
}
}
window.updatePmZoneConflictAlertUI?.();
const conflictBox = document.getElementById('pmZoneConflictAlertBox');
const conflictAlertText =(conflictBox && isDomElementVisibleNow(conflictBox))
?readCleanTextSnippet(document,'#pmZoneConflictAlertList, #pmZoneConflictAlertBox',200)
:'';
const shouldCommitSaveNow = action === 'save_plan' ||(action === 'edit_existing' && args.autoSave === true);
if(shouldCommitSaveNow){
const isUpdatingExistingPlan = Boolean(openPlanId || isManualExistingEditOpen);
const commitGuard = guardVoiceOperationalWrite('pm_manage','บันทึกแผนงานบำรุงรักษา PM',{
isCommitWrite:true,
requireExplicitBranchForAdmin:!isUpdatingExistingPlan,
targetBranch:args.targetBranch,
draftAlreadyFilled:true
});
if(commitGuard)return Object.assign({},commitGuard,{filledFields,conflictAlertText});
const curTitle = String(document.getElementById('pmTitleInput')?.value || '').trim();
const curDate = String(document.getElementById('pmDateInput')?.value || '').trim();
if(!curTitle || !curDate){
return{
ok:false,
validationFailed:true,
missingFields:[!curTitle?'title':'',!curDate?'date':''].filter(Boolean),
filledFields,
conflictAlertText,
instructionForAi:'แจ้งผู้ใช้งานว่าเปิดฟอร์มแผนงาน PM และกรอกช่องที่สั่งไว้ให้แล้ว แต่จำเป็นต้องระบุหัวข้อแผนงานและวันที่กำหนดทำก่อนจึงจะบันทึกเข้าระบบได้ค่ะ'
};
}
await window.savePmPlanFromModal?.();
await new Promise(r => setTimeout(r,180));
const stillOpen = isDomElementVisibleNow(document.getElementById('pmPlanFormModal'));
const needsRadarCenter = stillOpen && Boolean(document.getElementById('pmPubOutageEnableChk')?.checked)&& !String(document.getElementById('pmCoordInput')?.value || '').trim();
return{
ok:!stillOpen,
saved:!stillOpen,
isEditedExisting:isUpdatingExistingPlan,
planId:openPlanId || undefined,
title:curTitle,
date:curDate,
thaiDate:formatIsoDateThaiVoice(curDate),
branchGroup:getActiveVoiceGroup(),
filledFields,
conflictAlertText,
instructionForAi:stillOpen
?(needsRadarCenter
?'แจ้งผู้ใช้งานว่ากรอกข้อมูลแผนงานและเปิดเรดาร์ประชาชนให้แล้ว แต่กรุณาแจ้งพิกัด GPS หรือผูกหมุดอุปกรณ์ SCADA (หรือแตะจุดศูนย์กลางบนแผนที่ย่อในฟอร์ม) ก่อนบันทึกค่ะ'
:'แจ้งผู้ใช้งานว่ากรอกข้อมูลลงในฟอร์มแผนงาน PM แล้ว กรุณาตรวจสอบพิกัดหรือเงื่อนไขที่แจ้งเตือนบนหน้าจอก่อนกดบันทึกค่ะ')
:undefined,
note:!stillOpen
?`${isUpdatingExistingPlan?'บันทึกการแก้ไขแผนงาน PM':'บันทึกแผนงาน PM ใหม่'} "${curTitle}" วันที่ ${formatIsoDateThaiVoice(curDate)} เรียบร้อยแล้วค่ะ`
:'กรอกข้อมูลลงในฟอร์มแผนงาน PM แล้ว กรุณาตรวจสอบพิกัดหรือเงื่อนไขเพิ่มเติมบนหน้าจอก่อนกดบันทึกค่ะ'
};
}
const curFormSnapshot ={
editingPlanId:openPlanId || null,
title:String(document.getElementById('pmTitleInput')?.value || '').trim(),
category:String(document.getElementById('pmCategorySelect')?.value || '').trim(),
date:String(document.getElementById('pmDateInput')?.value || '').trim(),
timeSlot:String(document.getElementById('pmTimeSlotInput')?.value || '').trim(),
coord:String(document.getElementById('pmCoordInput')?.value || '').trim(),
publicRadarEnabled:Boolean(document.getElementById('pmPubOutageEnableChk')?.checked)
};
return{
ok:true,
action,
saved:false,
draftFilled:true,
isEditingExisting:Boolean(openPlanId || isManualExistingEditOpen),
planId:openPlanId || null,
filledFields,
currentFormState:curFormSnapshot,
conflictAlertText,
note:openPlanId
?`ดึงแผนงาน PM เดิมขึ้นมาแก้ไขตามช่องที่สั่ง (${filledFields.join(', ')|| 'เปิดฟอร์มแก้ไข'}) บนหน้าจอเรียบร้อยแล้วค่ะ สามารถสั่งแก้ช่องอื่นเพิ่มหรือสั่งว่า "บันทึกแผนเลย" ได้ทันทีค่ะ`
:`กรอกข้อมูลลงในฟอร์มแผนงาน PM (${filledFields.join(', ')|| 'เปิดฟอร์มใหม่'}) เรียบร้อยแล้วค่ะ สามารถสั่งกรอกช่องถัดไปเพิ่มเติมหรือสั่งว่า "บันทึกแผนเลย" ได้ทันทีค่ะ`
};
}
var scadaMapLiveShareDebounceTimer = null;
var optsNeedsCanvasWiresFlag = false;
function cleanScadaLabelWhitespace(raw){
return String(raw??'')
.replace(/\u00a0/g,' ')
.replace(/&nbsp;/gi,' ')
.replace(/&amp;/gi,'&')
.replace(/\s+/g,' ')
.trim();
}
function extractCleanLeafletPopupText(popupContentEl){
if(!popupContentEl)return '';
try{
const clone = popupContentEl.cloneNode(true);
clone.querySelectorAll('button, script, style').forEach(el => el.remove());
return cleanScadaLabelWhitespace(clone.textContent || '').slice(0,320);
}catch(e){
return cleanScadaLabelWhitespace(popupContentEl.textContent || '').slice(0,320);
}
}
function formatScadaPinViewportLabel(pin,nState){
const nd = pin?.scadaNode ||{};
const eqType = String(nState?.eqType || nd.t || 'PIN').toUpperCase();
const st = String(nState?.st || nd.st || 'C').toUpperCase();
const isBreaker = eqType === 'CB' || eqType === 'RC' || eqType === 'VB';
const symMap ={
CB:'■',RC:'■',VB:'▣',VS:'◆',
VSC:st === 'O'?'○':'●',
S:'_/ _',DF:'&',TR:'☋',GEN:'Ⓖ',PIN:'⚡'
};
const symbol = symMap[eqType]|| '⚡';
const lotoTxt = String(nd.loto || '').trim();
const lotoPrefix = lotoTxt?'🔒[ห้ามสับ] ':'';
const pubId = String(pin?.publicNodeId || nd.pubId || '').trim();
const pubSuffix = pubId?` [ID ${pubId}]`:'';
const baseName = cleanScadaLabelWhitespace(pin?.name || '');
if(!nState || nState.isStandalonePin ||(nState.isUnmonitored &&(eqType === 'PIN' || eqType === 'TR'))){
const labelText = cleanScadaLabelWhitespace(`${lotoPrefix}${symbol} ${baseName}${pubSuffix}`);
return{symbol,labelText,statusSummaryTh:lotoTxt?`ติดป้ายห้ามสับ (${lotoTxt})`:'หมุดอุปกรณ์ทั่วไป'};
}
if(nState.isUnmonitored){
const tail = st === 'O'?' (ปลด)':(st === 'F'?(eqType === 'DF'?' (ฟิวส์ขาด)':' (ทริป/ชำรุด)'):'');
const labelText = cleanScadaLabelWhitespace(`${lotoPrefix}${symbol} ${baseName}${pubSuffix}${tail}`);
return{symbol,labelText,statusSummaryTh:tail?tail.replace(/^\s*\(|\)\s*$/g,''):'ต่อใช้งาน'};
}
const genWarn =(!nState.energized && Array.isArray(nState.genSources)&& nState.genSources.length > 0)
?` (⚠️ ระวังไฟย้อน GEN: ${nState.genSources[0]?.name || 'GEN'})`
:'';
let tail = '';
let statusSummaryTh = '';
if(isBreaker){
if(st === 'C'){
tail = ' (CB จ่ายไฟ)';
statusSummaryTh = 'เบรกเกอร์สับจ่ายไฟปกติ';
}else if(Array.isArray(nState.terminalSources)&& nState.terminalSources.length > 0){
const srcName = nState.terminalSources[0]?.name || 'CB';
tail = ` (CB ${st === 'F'?'ทริป':'ปลด'} • ไฟย้อนรอ: ${srcName})`;
statusSummaryTh = `เบรกเกอร์${st === 'F'?'ทริป':'ปลด'} มีไฟย้อนรอจาก ${srcName}`;
}else if(st === 'F'){
tail = ' (CB ทริป!)';
statusSummaryTh = 'เบรกเกอร์ทริป';
}else{
tail = ' (CB ปลด)';
statusSummaryTh = 'เบรกเกอร์ปลด';
}
}else if(nState.energized){
if(nState.isBackfeed && nState.primarySource?.name){
tail = ` (ไฟย้อน: ${nState.primarySource.name})`;
statusSummaryTh = `มีไฟ (รับไฟย้อนจาก ${nState.primarySource.name})`;
}else if(nState.isParallel){
tail = ' (ขนานไฟ 2 CB)';
statusSummaryTh = 'มีไฟ (ขนานไฟ 2 แหล่งจ่าย)';
}else{
tail = '';
statusSummaryTh = nState.primarySource?.name
?`มีไฟปกติ (รับไฟจาก ${nState.primarySource.name})`
:'มีไฟปกติ';
}
}else if(nState.hasStandbyPower){
if(nState.isTieTwoSources){
const s1 = nState.terminalSources?.[0]?.name || 'CB1';
const s2 = nState.terminalSources?.[1]?.name || 'CB2';
tail = ` (N.O. ชนไฟ: ${s1} ↔ ${s2})`;
statusSummaryTh = `สวิตช์ปลด N.O. ชนไฟ 2 วงจร (${s1} ↔ ${s2})`;
}else{
const s1 = nState.primarySource?.name || 'CB';
tail = ` (N.O. รอไฟ: ${s1})`;
statusSummaryTh = `สวิตช์ปลด N.O. รอไฟด้านเดียวจาก ${s1}`;
}
}else if(st === 'O'){
tail = ` (ปลด • ไม่มีไฟ)${genWarn}`;
statusSummaryTh = 'ปลดสวิตช์และไม่มีไฟทั้งสองด้าน';
}else if(st === 'F' && eqType === 'DF'){
tail = ` (ฟิวส์ขาด)${genWarn}`;
statusSummaryTh = 'ฟิวส์ขาด (ไม่มีไฟ)';
}else{
tail = ` (⚪ ไม่มีไฟ)${genWarn}`;
statusSummaryTh = 'ไฟดับ / ไม่มีไฟ';
}
const labelText = cleanScadaLabelWhitespace(`${lotoPrefix}${symbol} ${baseName}${pubSuffix}${tail}`);
return{symbol,labelText,statusSummaryTh};
}
function bindScadaMapLiveShareHooksIfNeeded(scadaWin,lMap){
if(!lMap || lMap._peaVoiceLiveShareHooked || typeof lMap.on !== 'function')return;
lMap._peaVoiceLiveShareHooked = true;
const onMapViewportOrPopupChanged =()=>{
scheduleScreenStateCheck(false);
if(!isScreenShareActive)return;
if(scadaMapLiveShareDebounceTimer)clearTimeout(scadaMapLiveShareDebounceTimer);
scadaMapLiveShareDebounceTimer = setTimeout(()=>{
scadaMapLiveShareDebounceTimer = null;
if(isScreenShareActive && typeof captureAndSendScreenShareFrameOnce === 'function'){
captureAndSendScreenShareFrameOnce(true).catch(()=>{});
}
},280);
};
try{
lMap.on('moveend zoomend popupopen popupclose',onMapViewportOrPopupChanged);
}catch(e){}
}
function collectVisibleScadaMapViewportSnapshot(scadaWinOpt,opts ={}){
const maxPins = Math.max(1,Number(opts.maxPins || 25));
const skipWires = Boolean(opts.skipWires);
const scadaWin = scadaWinOpt || getAnyScadaWindowRef()||(!document.getElementById('mainAppContent')?window:null);
if(!scadaWin || !scadaWin.document)return null;
if(scadaWin !== window){
const leftDock = document.getElementById('leftBrowserDock');
if(!leftDock || !isDomElementVisibleNow(leftDock))return null;
}
const scadaDoc = scadaWin.document;
const mapWrap = scadaDoc.getElementById('labeledMapViewWrapper');
if(mapWrap && !isDomElementVisibleNow(mapWrap))return null;
const lMap = scadaWin.__labeledLeafletMap;
const mapContainer = lMap?.getContainer?.()|| scadaDoc.getElementById('labeledInteractiveMap');
if(!mapContainer || !isDomElementVisibleNow(mapContainer))return null;
const mapRect = mapContainer.getBoundingClientRect();
if(!mapRect || mapRect.width < 40 || mapRect.height < 40)return null;
if(lMap)bindScadaMapLiveShareHooksIfNeeded(scadaWin,lMap);
const breakerStatsText = cleanScadaLabelWhitespace(scadaDoc.getElementById('scadaBreakerLiveStatsBadge')?.textContent || '');
const multiBtnTxt = cleanScadaLabelWhitespace(scadaDoc.getElementById('scadaFeederMultiBtnText')?.textContent || '');
const feederSel = scadaDoc.getElementById('scadaFeederFilterSelect');
const feederFilterText = multiBtnTxt ||(feederSel
?cleanScadaLabelWhitespace(feederSel.selectedOptions?.[0]?.textContent || feederSel.value || '')
:'');
const pmPinsBtnText = cleanScadaLabelWhitespace(scadaDoc.getElementById('btnTogglePmMapPins')?.textContent || '');
const openPopupEl = mapContainer.querySelector('.leaflet-popup-content');
const openedPopupText =(openPopupEl && isDomElementVisibleNow(openPopupEl))
?extractCleanLeafletPopupText(openPopupEl)
:'';
const tooltipsHiddenByZoom = mapContainer.classList.contains('hide-pin-tooltips');
const domPinTooltipList =[];
const pmPlanTooltipList =[];
const mapCenterClientX = mapRect.left + mapRect.width / 2;
const mapCenterClientY = mapRect.top + mapRect.height / 2;
const tooltipEls = Array.from(mapContainer.querySelectorAll('.labeled-pin-tooltip, .pm-plan-tooltip, .scada-wire-hover-tooltip, .leaflet-tooltip'));
for(const tEl of tooltipEls){
const isScadaPinTip = tEl.classList.contains('labeled-pin-tooltip');
if(isScadaPinTip && tooltipsHiddenByZoom)continue;
const r = tEl.getBoundingClientRect();
if(!r || r.width < 2 || r.height < 2)continue;
if(r.right < mapRect.left || r.left > mapRect.right || r.bottom < mapRect.top || r.top > mapRect.bottom)continue;
const txt = cleanScadaLabelWhitespace(tEl.textContent || '');
if(!txt)continue;
const cx = r.left + r.width / 2;
const cy = r.top + r.height / 2;
const distPx = Math.hypot(cx - mapCenterClientX,cy - mapCenterClientY);
if(tEl.classList.contains('pm-plan-tooltip')){
pmPlanTooltipList.push({text:txt,distPx});
}else{
domPinTooltipList.push({
text:txt,
distPx,
isScadaPinTip,
cxLocal:cx - mapRect.left,
cyLocal:cy - mapRect.top,
_used:false
});
}
}
domPinTooltipList.sort((a,b)=> a.distPx - b.distPx);
pmPlanTooltipList.sort((a,b)=> a.distPx - b.distPx);
let zoom = null;
let centerCoord = null;
const visiblePins =[];
const visibleWires =[];
let totalPinsInViewport = 0;
if(lMap && typeof lMap.getBounds === 'function' && typeof lMap.getCenter === 'function'){
try{
const bounds = lMap.getBounds();
const center = lMap.getCenter();
zoom = typeof lMap.getZoom === 'function'?lMap.getZoom():null;
centerCoord = center?{lat:Number(center.lat.toFixed(6)),lon:Number(center.lng.toFixed(6))}:null;
const south = bounds.getSouth();
const north = bounds.getNorth();
const west = bounds.getWest();
const east = bounds.getEast();
const internal = scadaWin.__peascadaTestHooks?.getInternalState?.()|| null;
const activeFeederFilter = String(internal?.scadaSettings?.feederFilter || 'ALL').trim().toUpperCase();
let topo = internal?.cachedTopology || null;
let pinIterList =[];
if(topo?.pinMap instanceof Map && topo.pinMap.size > 0){
pinIterList = Array.from(topo.pinMap.values());
}else{
const grp = getActiveVoiceGroup();
const adminAll = isAdminAllMode();
const delPins = internal?.deletedLabeledMap ||(()=>{
try{return JSON.parse(rawGet('elec_deleted_labeled_places_map')|| '{}')||{};}catch(e){return{};}
})();
const rawPins = Array.isArray(internal?.labeledPlaces)&& internal.labeledPlaces.length > 0
?internal.labeledPlaces
:(()=>{
try{return JSON.parse(rawGet('elec_labeled_places_list')|| '[]')||[];}catch(e){return[];}
})();
pinIterList = rawPins.filter(p => p && p.id && !delPins[p.id]&&(adminAll ||(normGroup(p.ownerGroup)|| 'กฟส.บึง')=== grp));
if(!topo && pinIterList.length > 0 && typeof scadaWin.computeUnifiedTopology === 'function'){
try{topo = scadaWin.computeUnifiedTopology(pinIterList);}catch(e){}
}
}
const tTapIdSet = new Set();
for(const p of pinIterList){
const nm = String(p?.name || '').trim();
if(p?.scadaNode?.t === 'TAP' || /^จุดแยก\s*T-Tap/i.test(nm)){
tTapIdSet.add(p.id);
}
}
const activeFeederSet =(!activeFeederFilter || activeFeederFilter === 'ALL')
?null
:new Set(activeFeederFilter.split(/[,;|]+/).map(s => s.trim().toUpperCase().replace(/\s+/g,'')).filter(s => s && s !== 'ALL'));
const matchesFeeder =(pin,nState)=>{
if(!activeFeederSet || activeFeederSet.size === 0)return true;
const cands =[
pin?.scadaNode?.fd,
nState?.primarySource?.feeder,
nState?.physSource?.feeder,
...(Array.isArray(nState?.conductingSources)?nState.conductingSources.map(s => s?.feeder):[]),
...(Array.isArray(nState?.terminalSources)?nState.terminalSources.map(s => s?.feeder):[])
];
return cands.some(fd => activeFeederSet.has(String(fd || '').trim().toUpperCase().replace(/\s+/g,'')));
};
const pinCandidates =[];
for(const pin of pinIterList){
if(!pin || !pin.id || !pin.name)continue;
const lat = parseFloat(pin.lat);
const lon = parseFloat(pin.lon);
if(isNaN(lat)|| isNaN(lon))continue;
if(lat < south || lat > north || lon < west || lon > east)continue;
const nState = topo?.nodeStates?.get?.(pin.id)|| null;
if(!matchesFeeder(pin,nState))continue;
const eqType = String(nState?.eqType || pin.scadaNode?.t ||(tTapIdSet.has(pin.id)?'TAP':'PIN')).toUpperCase();
if(eqType === 'TAP')continue;
let nx =(lon - west)/ Math.max(1e-7,east - west);
let ny =(north - lat)/ Math.max(1e-7,north - south);
let distPx = 99999;
if(typeof lMap.latLngToContainerPoint === 'function'){
const pt = lMap.latLngToContainerPoint([lat,lon]);
if(pt && Number.isFinite(pt.x)&& Number.isFinite(pt.y)){
nx = pt.x / Math.max(1,mapRect.width);
ny = pt.y / Math.max(1,mapRect.height);
distPx = Math.hypot(pt.x - mapRect.width / 2,pt.y - mapRect.height / 2);
}
}
if(nx < -0.04 || nx > 1.04 || ny < -0.04 || ny > 1.04)continue;
const distMeters = center?Math.round(calcGeoMetersVoice(center.lat,center.lng,lat,lon)):0;
const formatted = formatScadaPinViewportLabel(pin,nState);
const cleanPinCode = cleanScadaLabelWhitespace(pin.name);
let domMatchedTip = null;
let bestTipDist = Infinity;
for(const dt of domPinTooltipList){
if(dt._used)continue;
const bodyAfterSym = dt.text
.replace(/^🔒\[ห้ามสับ\]\s*/,'')
.replace(/^(?:_\/\s*_|[^\w\u0E00-\u0E7F()[\]]+)\s+/,'')
.trim();
if(!bodyAfterSym.startsWith(cleanPinCode))continue;
const rest = bodyAfterSym.slice(cleanPinCode.length);
if(rest !== '' && !rest.startsWith(' (')&& !rest.startsWith(' [ID '))continue;
const tipDist = Math.hypot((nx * mapRect.width)- dt.cxLocal,(ny * mapRect.height)- dt.cyLocal)-(dt.isScadaPinTip?25:0);
if(tipDist < bestTipDist){
bestTipDist = tipDist;
domMatchedTip = dt;
}
}
if(domMatchedTip)domMatchedTip._used = true;
pinCandidates.push({
id:pin.id,
equipCode:cleanPinCode,
equipType:eqType,
switchState:String(nState?.st || pin.scadaNode?.st || 'C').toUpperCase(),
energized:Boolean(nState?.energized),
hasStandbyPower:Boolean(nState?.hasStandbyPower),
isTieTwoSources:Boolean(nState?.isTieTwoSources),
lotoLocked:Boolean(String(pin.scadaNode?.loto || '').trim()),
feeder:String(pin.scadaNode?.fd || nState?.primarySource?.feeder || nState?.physSource?.feeder || '').trim(),
primaryColor:String(nState?.primaryColor || '#10b981'),
secondaryColor:nState?.secondaryColor?String(nState.secondaryColor):null,
symbol:formatted.symbol,
labelText:domMatchedTip?domMatchedTip.text:formatted.labelText,
statusSummaryTh:formatted.statusSummaryTh,
lat:Number(lat.toFixed(6)),
lon:Number(lon.toFixed(6)),
distFromCenterMeters:distMeters,
distPx,
nx:Number(Math.min(1,Math.max(0,nx)).toFixed(4)),
ny:Number(Math.min(1,Math.max(0,ny)).toFixed(4))
});
}
pinCandidates.sort((a,b)=>(a.distPx - b.distPx)||(a.distFromCenterMeters - b.distFromCenterMeters));
totalPinsInViewport = pinCandidates.length;
for(let i = 0;i < Math.min(maxPins,pinCandidates.length);i++){
const item = Object.assign({},pinCandidates[i]);
delete item.distPx;
visiblePins.push(item);
}
if(!skipWires && topo?.edgeStates instanceof Map && typeof lMap.latLngToContainerPoint === 'function'){
const padLat = Math.max(0.002,(north - south)* 0.35);
const padLon = Math.max(0.002,(east - west)* 0.35);
for(const eState of topo.edgeStates.values()){
if(visibleWires.length >= 95)break;
const fp = eState?.fromPin;
const tp = eState?.toPin;
if(!fp || !tp)continue;
if(activeFeederSet && activeFeederSet.size > 0){
const eFd = String(eState?.edge?.fd || eState?.primarySource?.feeder || eState?.physSource?.feeder || '').trim().toUpperCase().replace(/\s+/g,'');
if(eFd && !activeFeederSet.has(eFd))continue;
}
const rawCoords =[[parseFloat(fp.lat),parseFloat(fp.lon)]];
if(Array.isArray(eState?.edge?.pts)){
for(const wp of eState.edge.pts){
if(Array.isArray(wp)&& wp.length >= 2){
rawCoords.push([parseFloat(wp[0]),parseFloat(wp[1])]);
}else if(wp && wp.lat !== undefined){
rawCoords.push([parseFloat(wp.lat),parseFloat(wp.lon??wp.lng)]);
}
}
}
rawCoords.push([parseFloat(tp.lat),parseFloat(tp.lon)]);
let minLa = Infinity,maxLa = -Infinity,minLo = Infinity,maxLo = -Infinity;
const validCoords =[];
for(const[la,lo]of rawCoords){
if(isNaN(la)|| isNaN(lo))continue;
validCoords.push([la,lo]);
if(la < minLa)minLa = la;
if(la > maxLa)maxLa = la;
if(lo < minLo)minLo = lo;
if(lo > maxLo)maxLo = lo;
}
if(validCoords.length < 2)continue;
if(maxLa < south - padLat || minLa > north + padLat || maxLo < west - padLon || minLo > east + padLon)continue;
const normPts = validCoords.map(([la,lo])=>{
const pt = lMap.latLngToContainerPoint([la,lo]);
return[
Number((pt.x / Math.max(1,mapRect.width)).toFixed(4)),
Number((pt.y / Math.max(1,mapRect.height)).toFixed(4))
];
});
visibleWires.push({
pts:normPts,
energized:Boolean(eState.energized),
color:eState.energized?String(eState.color || '#10b981'):'#cbd5e1',
ug:Boolean(eState.edge?.ug)
});
}
}
}catch(e){}
}
if(visiblePins.length === 0 && domPinTooltipList.length > 0){
totalPinsInViewport = domPinTooltipList.length;
domPinTooltipList.slice(0,maxPins).forEach((dt,idx)=>{
visiblePins.push({
id:`dom_tip_${idx}`,
equipCode:dt.text,
equipType:'PIN',
switchState:'C',
energized:!dt.text.includes('ไม่มีไฟ')&& !dt.text.includes('N.O.'),
hasStandbyPower:dt.text.includes('N.O.'),
isTieTwoSources:dt.text.includes('ชนไฟ'),
lotoLocked:dt.text.includes('ห้ามสับ'),
feeder:'',
primaryColor:'#10b981',
secondaryColor:null,
symbol:'⚡',
labelText:dt.text,
statusSummaryTh:dt.text,
lat:centerCoord?.lat || 0,
lon:centerCoord?.lon || 0,
distFromCenterMeters:0,
nx:0.5,
ny:0.5
});
});
}
const uniquePmTooltips =[];
const seenPmSet = new Set();
for(const pt of pmPlanTooltipList){
if(seenPmSet.has(pt.text))continue;
seenPmSet.add(pt.text);
uniquePmTooltips.push(pt.text);
if(uniquePmTooltips.length >= 10)break;
}
return{
mapVisible:true,
zoom,
centerCoord,
tooltipsHiddenByZoom,
breakerStatsText,
feederFilterText,
pmPinsButtonText:pmPinsBtnText,
openedPopupText:openedPopupText || null,
totalPinsInViewport,
centerNearestPin:visiblePins[0]|| null,
visiblePinLabels:visiblePins.map(p => p.labelText),
visiblePins,
visiblePmPlanLabels:uniquePmTooltips,
visibleWires
};
}
function calcGeoMetersVoice(lat1,lon1,lat2,lon2){
const R = 6371000;
const toRad = d =>(d * Math.PI)/ 180;
const dLat = toRad(lat2 - lat1);
const dLon = toRad(lon2 - lon1);
const a = Math.sin(dLat / 2)** 2 + Math.cos(toRad(lat1))* Math.cos(toRad(lat2))* Math.sin(dLon / 2)** 2;
return 2 * R * Math.asin(Math.min(1,Math.sqrt(a)));
}
function collectVisibleScreenDeepInspection(focusArea = 'all'){
const detected = detectCurrentVisibleScreenState();
const focus = String(focusArea || 'all').trim().toLowerCase();
const subModalEl = document.getElementById('peaVoiceSubToolModal');
const subIframeEl = document.getElementById('peaVoiceSubToolIframe');
const techTxDrawerModalEl = document.getElementById('techTxLoadDrawerModal');
const techTxDrawerIframeEl = document.getElementById('techTxLoadDrawerIframe');
const leftDockEl = document.getElementById('leftBrowserDock');
const leftIframeEl = document.getElementById('leftBrowserIframe');
let inspectDoc = document;
if(isDomElementVisibleNow(techTxDrawerModalEl)&& techTxDrawerIframeEl?.contentWindow?.document){
inspectDoc = techTxDrawerIframeEl.contentWindow.document;
}else if(isDomElementVisibleNow(subModalEl)&& subIframeEl?.contentWindow?.document){
inspectDoc = subIframeEl.contentWindow.document;
}else if(
isDomElementVisibleNow(leftDockEl)&&
(detected.screenId.startsWith('scada_')||['tech_dispatch','tech_inspect_modal','equip_pin_modal','switching_order_modal','meter_form','tx_load_form','damage_consent'].includes(detected.screenId))
){
if(leftIframeEl?.contentWindow?.document){
inspectDoc = leftIframeEl.contentWindow.document;
}
}
let activeRoot = inspectDoc.body;
const priorityModalIds =[
'peaBarcodeScannerModal','peaUniversalGpsPickerModal','peaGpsMapPickerModal','peaGlobalOmniboxModal',
'peaGasConfirmModal','peaGasStudioModal','peaEnterpriseSecurityModal','peaOfflineMapPreCacheModal',
'peaCriticalImpactAlertModal','peaKytModal','peaGridSafetyModal','peaDutyRosterModal',
'peaScadaEngAuditModal','peaLinePatrolModal','peaShiftHandoverModal','peaPinMainlineFuseModal',
'techMaterialSummaryModal','techMaterialCatalogModal','peaGroupCallModal',
'orRemoteLineSignOverlay','peaOutageRadioOverlay','peaWorkTrackingOverlay',
'backupModal','peaSystemManageDrawer',
'monthlyResetArchiveModal','userManageModal','onlineUsersModal',
'pmLiveRadarStatusModal','pmLineSummaryModal','pmPublicAnnounceModal',
'pmAlertPopupModal','pmPlanFormModal','pmCalendarModal',
'scadaLotoPromptModal','scadaSimPlanModal','scadaNodeConfigModal','equipPinModal',
'scadaCadImportModal','inspectModal','peaLivePublicRadarModal'
];
for(const mid of priorityModalIds){
const mEl = document.getElementById(mid)||(inspectDoc !== document?inspectDoc.getElementById(mid):null);
if(mEl && isDomElementVisibleNow(mEl)){
activeRoot = mEl;
inspectDoc = mEl.ownerDocument || inspectDoc;
break;
}
}
if(activeRoot === inspectDoc.body && detected.screenId === 'damage_consent'){
const techDcWrap = inspectDoc.getElementById('techDamageConsentViewWrapper')|| document.getElementById('techDamageConsentViewWrapper');
const mainTab6 = document.getElementById('tab6');
if(techDcWrap && isDomElementVisibleNow(techDcWrap)){
activeRoot = techDcWrap;
inspectDoc = techDcWrap.ownerDocument || inspectDoc;
}else if(mainTab6 && isDomElementVisibleNow(mainTab6)){
activeRoot = mainTab6;
}
}
if(activeRoot === document.body && detected.activeMainTabId){
const tabEl = document.getElementById(detected.activeMainTabId);
if(tabEl && isDomElementVisibleNow(tabEl))activeRoot = tabEl;
}
const hasModalCoveringMap = Boolean(
activeRoot &&
activeRoot !== inspectDoc.body &&
activeRoot !== document.body &&
!String(activeRoot.id || '').startsWith('tab')&&
activeRoot.id !== 'techDamageConsentViewWrapper'
);
const visibleAlerts =[];
['#caOverdueBanner','#peaQuotaWarningBanner','#techShiftHandoverBanner','#scadaFormLiveAlertBox','#pmZoneConflictAlertBox','#pmMapZoneConflictBanner','#scadaFaultResultBox','#scadaTieAdvisorResultBox','#swUpdateReadyBar','#peaIrNongPrResultBox','#txNongPrResultBox','#orEditingRecordBanner'].forEach(sel =>{
const el = inspectDoc.querySelector(sel)|| document.querySelector(sel);
if(el && isDomElementVisibleNow(el)){
const txt = String(el.textContent || '').replace(/\s+/g,' ').trim().slice(0,220);
if(txt)visibleAlerts.push(txt);
}
});
const visibleFormFields =[];
if(focus === 'all' || focus === 'form_fields' || focus === 'pm_calendar'){
const controls = Array.from(activeRoot.querySelectorAll('input, select, textarea'));
for(const ctrl of controls){
if(visibleFormFields.length >= 38)break;
if(!ctrl || ctrl.type === 'hidden' || ctrl.type === 'file')continue;
if(ctrl.closest('#peaLiveVoiceDock'))continue;
if(!isDomElementVisibleNow(ctrl))continue;
let labelTxt = '';
if(ctrl.id){
const explicitLbl = activeRoot.querySelector(`label[for="${ctrl.id}"]`);
if(explicitLbl)labelTxt = String(explicitLbl.textContent || '').replace(/\s+/g,' ').trim();
}
if(!labelTxt){
const parentLbl = ctrl.closest('label')|| ctrl.parentElement?.querySelector('label, .text-xs, .font-bold');
if(parentLbl && parentLbl !== ctrl){
labelTxt = String(parentLbl.textContent || '').replace(/\s+/g,' ').trim().slice(0,55);
}
}
if(!labelTxt)labelTxt = ctrl.getAttribute('aria-label')|| ctrl.getAttribute('placeholder')|| ctrl.id || ctrl.name || 'ช่องข้อมูล';
let valStr = '';
if(ctrl.type === 'checkbox' || ctrl.type === 'radio'){
if(!ctrl.checked && ctrl.type === 'radio')continue;
valStr = ctrl.checked?'ติ๊กเลือกอยู่ (เปิด)':'ไม่ได้ติ๊ก (ปิด)';
}else if(ctrl.tagName === 'SELECT'){
const selOpt = ctrl.selectedOptions?.[0];
valStr = String(selOpt?selOpt.textContent:ctrl.value || '').replace(/\s+/g,' ').trim();
}else{
valStr = String(ctrl.value || '').replace(/\s+/g,' ').trim();
}
visibleFormFields.push({
fieldLabel:labelTxt.slice(0,60),
value:valStr?valStr.slice(0,140):'(ว่าง — ยังไม่ได้กรอก)'
});
}
}
let scadaMapViewport = null;
if(focus === 'scada_map' ||(detected.screenId.startsWith('scada_')&& !hasModalCoveringMap)){
const rawMapSnap = collectVisibleScadaMapViewportSnapshot(null,{
maxPins:25,
skipWires:!optsNeedsCanvasWiresFlag
});
if(rawMapSnap && rawMapSnap.mapVisible){
scadaMapViewport = rawMapSnap;
}
}
const visibleHeadingsAndCards =[];
if(scadaMapViewport){
if(scadaMapViewport.breakerStatsText){
visibleHeadingsAndCards.push(`สถานะผัง SCADA: ${scadaMapViewport.breakerStatsText}`);
}
if(scadaMapViewport.openedPopupText){
visibleHeadingsAndCards.push(`ป๊อปอัปที่เปิดบนแผนที่: ${scadaMapViewport.openedPopupText}`);
}
scadaMapViewport.visiblePins.slice(0,12).forEach((p,idx)=>{
const posTag = idx === 0?'[ใกล้กึ่งกลางจอที่สุด] ':'';
visibleHeadingsAndCards.push(`หมุดบนแผนที่ #${idx + 1}: ${posTag}${p.labelText}`);
});
scadaMapViewport.visiblePmPlanLabels.slice(0,5).forEach(pmTxt =>{
visibleHeadingsAndCards.push(`หมุดแผน PM บนแผนที่: ${pmTxt}`);
});
}
if(focus === 'all' || focus === 'jobs_list' || focus === 'pm_calendar' || focus === 'scada_map'){
const cardSelectors =[
'#pmSelectedDayTasksContainer > div',
'#jobCardsContainer > div',
'#peaPatrolListContainer > div',
'#peaScadaEngAuditBody > div',
'#peaShiftHandoverModal .rounded-xl',
'#techMaterialSummaryTableBody > tr',
'#peaAuditTrailTableBody > tr',
'#historyListFault > div',
'#historyListOutage > div',
'#peaIrSourceJobsList > .pea-ir-src-item',
'#peaIrHistoryList > div',
'.pea-dc-hist-card',
'#peaWtActiveJobsList > div',
'#orHistoryTableBody > tr',
'#result-box-fuse',
'#scadaFaultResultBox > div',
'#scadaTieAdvisorResultBox > div'
];
const searchRoot = hasModalCoveringMap?activeRoot:null;
for(const sel of cardSelectors){
const scopeNode = searchRoot
?(searchRoot.querySelectorAll(sel).length?searchRoot:null)
:(inspectDoc.querySelectorAll(sel).length?inspectDoc:document);
if(!scopeNode)continue;
const nodes = Array.from(scopeNode.querySelectorAll(sel));
for(const node of nodes){
if(visibleHeadingsAndCards.length >= 18)break;
if(!isDomElementVisibleNow(node))continue;
const txt = String(node.textContent || '').replace(/\s+/g,' ').trim().slice(0,180);
if(txt)visibleHeadingsAndCards.push(txt);
}
if(visibleHeadingsAndCards.length >= 18)break;
}
if(!scadaMapViewport && activeRoot){
const extraMapTips = Array.from(activeRoot.querySelectorAll('.pm-plan-tooltip, .labeled-pin-tooltip, .leaflet-popup-content'));
for(const tipEl of extraMapTips){
if(visibleHeadingsAndCards.length >= 18)break;
if(!isDomElementVisibleNow(tipEl))continue;
const cleanTip = tipEl.classList.contains('leaflet-popup-content')
?extractCleanLeafletPopupText(tipEl)
:cleanScadaLabelWhitespace(tipEl.textContent || '');
if(cleanTip)visibleHeadingsAndCards.push(`ป้ายบนแผนที่: ${cleanTip.slice(0,160)}`);
}
}
}
let pmCalendarLiveInfo = null;
const calModal = document.getElementById('pmCalendarModal')||(inspectDoc !== document?inspectDoc.getElementById('pmCalendarModal'):null);
if((calModal && isDomElementVisibleNow(calModal))|| focus === 'pm_calendar'){
const calDoc = calModal?.ownerDocument || inspectDoc || document;
pmCalendarLiveInfo ={
displayedMonthTitle:readCleanTextSnippet(calDoc,'#pmCalendarMonthTitle',55),
selectedDayHeader:readCleanTextSnippet(calDoc,'#pmSelectedListHeader',85),
monthSummaryBar:readCleanTextSnippet(calDoc,'#pmMonthSummaryBar',95)
};
}
let scadaPayloadForTool = null;
if(scadaMapViewport){
scadaPayloadForTool = optsNeedsCanvasWiresFlag
?scadaMapViewport
:Object.assign({},scadaMapViewport,{visibleWires:undefined});
}
return{
detectedScreen:detected,
screenShareStatus:{
active:isScreenShareActive,
mode:screenShareMode,
framesSent:screenShareFramesSent,
lastFrameAgeMs:screenShareLastFrameAtMs?(Date.now()- screenShareLastFrameAtMs):null
},
visibleAlerts,
visibleFormFields,
visibleCardsAndRows:visibleHeadingsAndCards,
scadaMapViewport:scadaPayloadForTool,
pmCalendarLiveInfo,
branchLiveSummary:collectBranchLiveSummary()
};
}
async function handleInspectVisibleScreenData(args ={}){
const normArgs =(typeof args === 'string')?{focusArea:args}:(args ||{});
if(normArgs.captureFreshFrame && isScreenShareActive && typeof captureAndSendScreenShareFrameOnce === 'function'){
try{await captureAndSendScreenShareFrameOnce(true);}catch(e){}
}
const focusTarget = normArgs.focusArea || normArgs.targetSection || normArgs.section || 'all';
const inspection = collectVisibleScreenDeepInspection(focusTarget);
return Object.assign({ok:true},inspection);
}
async function handleTechFilterAndListJobs(args ={}){
const acc = getVoiceAccessProfile();
if(!acc.isTechPage){
return guardVoiceOperationalWrite('field_tech','ตัวกรองกระดานใบงานช่างภาคสนาม',{isCommitWrite:false});
}
closePeaVoiceSubToolModal();
closePeaLivePublicRadarPreview();
window.switchTechMainTab?.('jobs');
await new Promise(r => setTimeout(r,80));
if(args.jobType &&(args.jobType === 'outage' || args.jobType === 'fault')){
setDomFieldAndHighlight(window,'filterJobType',args.jobType);
}
if(args.status &&['pending','traveling','done','all'].includes(String(args.status).toLowerCase())){
window.switchStatusTab?.(String(args.status).toLowerCase());
}
if(args.shift &&['all','1','2','3'].includes(String(args.shift).toLowerCase())){
window.selectShiftFilter?.(String(args.shift).toLowerCase());
}
if(args.dateMode){
const dm = String(args.dateMode).trim().toLowerCase();
if(dm === 'today'){
window.setTechDateFilterToday?.();
}else if(dm === 'all'){
window.clearTechDateFilter?.();
}else{
const iso = normalizeVoiceDateIso(args.dateMode);
if(iso && setDomFieldAndHighlight(window,'filterJobDate',iso)){
window.onTechDateInputChanged?.();
}
}
}
if(args.searchKeyword !== undefined){
setDomFieldAndHighlight(window,'searchJobKeyword',args.searchKeyword);
}
window.renderJobCards?.(true);
scrollElementSmoothlyInWin(window,'#jobCardsContainer','start');
const activeType = document.getElementById('filterJobType')?.value === 'fault'?'fault':'outage';
const activeStatusFilter = String(document.getElementById('filterJobStatus')?.value || args.status || 'all').trim().toLowerCase();
const activeShiftFilter = String(document.getElementById('filterJobShift')?.value || args.shift || 'all').trim().toLowerCase();
const activeIsoDate = String(document.getElementById('filterJobDate')?.value || '').trim();
let activeThaiDateFilter = '';
if(activeIsoDate && /^\d{4}-\d{2}-\d{2}$/.test(activeIsoDate)){
const[y,m,d]= activeIsoDate.split('-');
const numY = parseInt(y,10);
activeThaiDateFilter = `${d}/${m}/${numY < 2400?numY + 543:numY}`;
}
const closedReg = readClosedJobsRegistryMap();
const scoped = getScopedBranchJobRecords(activeType);
const kf = activeType === 'fault'?'timestamp':'dateTimeSaved';
const kw = String(document.getElementById('searchJobKeyword')?.value || '').trim().toLowerCase();
const matchedAll = scoped.filter(item =>{
const k = String(item[kf]);
if(activeThaiDateFilter && getVoiceJobDateThai(item)!== activeThaiDateFilter){
return false;
}
if(activeShiftFilter === '1' || activeShiftFilter === '2' || activeShiftFilter === '3'){
if(getVoiceEffectiveJobShift(item)!== activeShiftFilter)return false;
}
const rep = item.techReport || closedReg[k];
const done = isJobRecordDone(item,k,closedReg);
const traveling = isJobRecordTraveling(item,done);
if(activeStatusFilter === 'pending' &&(done || traveling))return false;
if(activeStatusFilter === 'traveling' && !traveling)return false;
if(activeStatusFilter === 'done' && !done)return false;
if(kw){
const hay =[
item.jobNo,item.issueType,item.workerName,item.area,item.address,
item.phone,item.circuit,item.station,item.cause,item.reporter,
rep?.realCause,rep?.actionTaken,rep?.inspector
].filter(Boolean).join(' ').toLowerCase();
if(!hay.includes(kw))return false;
}
return true;
});
const filteredPreview = matchedAll.slice(0,10).map(item =>{
const k = String(item[kf]);
const done = isJobRecordDone(item,k,closedReg);
const traveling = isJobRecordTraveling(item,done);
return activeType === 'fault'
?{
jobKey:k,
circuit:item.circuit || '-',
station:item.station || '-',
cause:item.cause || '-',
status:done?'เสร็จสิ้น':(traveling?'กำลังเดินทาง':'รอแก้ไข')
}
:{
jobKey:k,
jobNo:item.jobNo || '-',
shift:getVoiceEffectiveJobShift(item),
issueType:item.issueType || '-',
area:item.area || '-',
status:done?'เสร็จสิ้น':(traveling?'กำลังเดินทาง':'รอแก้ไข')
};
});
return{
ok:true,
jobType:activeType,
activeFilters:{
status:activeStatusFilter,
shift:activeShiftFilter,
date:activeThaiDateFilter || 'ทุกวัน',
keyword:kw
},
matchedCount:matchedAll.length,
jobs:filteredPreview,
note:'อัปเดตตัวกรองกระดานใบงานช่างภาคสนามเรียบร้อยแล้วค่ะ'
};
}
async function handleTechAcceptOrNavigateJob(args ={}){
const action = String(args.action || 'start_travel').trim().toLowerCase();
const guard = guardVoiceOperationalWrite('field_tech','การกดรับงานและนำทางภาคสนาม',{
isCommitWrite:action !== 'focus_map'
});
if(guard)return guard;
closePeaVoiceSubToolModal();
window.switchTechMainTab?.('jobs');
await new Promise(r => setTimeout(r,80));
const jobType = String(args.jobType || document.getElementById('filterJobType')?.value || 'outage').toLowerCase()=== 'fault'?'fault':'outage';
const found = findBranchJobForVoice({
jobType,
jobKey:args.jobKey,
jobNo:args.jobNo,
shift:args.shift,
circuit:args.circuit,
keyword:args.keyword,
onlyClosed:action === 'reopen_job',
preferUnclosed:action !== 'reopen_job'
});
if(!found){
return{
ok:false,
notFound:true,
instructionForAi:'แจ้งช่างอย่างสุภาพว่าไม่พบใบงานที่ตรงกับเงื่อนไขบนกระดานงานภาคสนามค่ะ'
};
}
if(action === 'focus_map'){
window.focusJobOnRepairMap?.(found.key);
scrollElementSmoothlyInWin(window,'#repairJobsMapSection, #repairJobsMap','center');
return{
ok:true,
action:'focus_map',
jobKey:found.key,
note:'เลื่อนแผนที่ไปยังหมุดจุดเกิดเหตุของใบงานเรียบร้อยแล้วค่ะ'
};
}
if(action === 'cancel_travel'){
await window.handleCancelNavigation?.(found.key,found.jobType);
return{
ok:true,
action:'cancel_travel',
jobKey:found.key,
note:'ยกเลิกสถานะกำลังเดินทางและย้ายใบงานกลับช่องรอแก้ไขเรียบร้อยแล้วค่ะ'
};
}
if(action === 'reopen_job'){
await withVoiceAutoConfirm(window,async()=>{
await window.reopenClosedJob?.(found.key,found.jobType);
});
return{
ok:true,
action:'reopen_job',
jobKey:found.key,
note:'เปิดใบงานซ้ำและย้ายกลับไปยังช่องรอแก้ไขเรียบร้อยแล้วค่ะ'
};
}
const origOpen = window.open;
let capturedMapUrl = '';
window.open =(u)=>{capturedMapUrl = String(u || '');return null;};
try{
await window.handleStartNavigation?.(found.key,found.jobType,found.item.gps || '');
}finally{
window.open = origOpen;
}
window.switchStatusTab?.('traveling');
return{
ok:true,
action:'start_travel',
jobKey:found.key,
jobType:found.jobType,
googleMapsUrl:capturedMapUrl || found.item.gps || '',
jobSummary:found.jobType === 'fault'
?`วงจร ${found.item.circuit || '-'} สถานี${found.item.station || '-'}`
:`งานที่ ${found.item.jobNo || '-'} กะ ${found.item.shift || '-'} (${found.item.area || '-'})`,
note:'กดรับใบงานเปลี่ยนสถานะเป็น "กำลังเดินทาง" และเปิดระบบซิงค์พิกัด GPS ช่างให้ศูนย์สั่งการติดตามเรียบร้อยแล้วค่ะ'
};
}
async function handleTechFillAndCloseFieldJob(args ={}){
const commitAction = String(args.commitAction || 'fill_only').trim().toLowerCase();
const isSubmit = commitAction === 'submit_close' || commitAction === 'submit_line';
const guard = guardVoiceOperationalWrite('field_tech','การกรอกผลตรวจสอบและส่งปิดงานภาคสนาม',{
isCommitWrite:isSubmit
});
if(guard)return guard;
closePeaVoiceSubToolModal();
setDockMinimized(true);
window.switchTechMainTab?.('jobs');
await new Promise(r => setTimeout(r,80));
const modalEl = document.getElementById('inspectModal');
const hasTargetQuery = Boolean(args.jobKey || args.jobNo || args.circuit || args.keyword);
let activeJobKey = '';
let activeJobSummary = '';
if(!isDomElementVisibleNow(modalEl)|| hasTargetQuery){
const jobType = String(args.jobType || document.getElementById('filterJobType')?.value || 'outage').toLowerCase()=== 'fault'?'fault':'outage';
const found = findBranchJobForVoice({
jobType,
jobKey:args.jobKey,
jobNo:args.jobNo,
shift:args.shift,
circuit:args.circuit,
keyword:args.keyword,
preferUnclosed:true
});
if(!found){
return{
ok:false,
notFound:true,
instructionForAi:'แจ้งช่างอย่างสุภาพว่าไม่พบใบงานรอแก้ไขที่ตรงกับคำสั่งบนกระดานใบงานค่ะ'
};
}
activeJobKey = found.key;
activeJobSummary = found.jobType === 'fault'
?`วงจร ${found.item.circuit || '-'} สถานี${found.item.station || '-'}`
:`งานที่ ${found.item.jobNo || '-'} กะ ${found.item.shift || '-'} (${found.item.area || '-'})`;
window.openInspectModal?.(found.key,found.jobType);
await new Promise(r => setTimeout(r,120));
const openedModal = document.getElementById('inspectModal');
if(openedModal){
openedModal.dataset.voiceEditingJobKey = found.key;
openedModal.dataset.voiceEditingJobType = found.jobType;
}
}else{
activeJobSummary = readCleanTextSnippet(document,'#modalJobSummary',100);
activeJobKey = String(modalEl?.dataset?.voiceEditingJobKey || '').trim();
if(!activeJobKey && activeJobSummary){
const outageSummaryMatch = activeJobSummary.match(/งานที่\s*(\d+)\s*\(กะ\s*([123])/);
const faultSummaryMatch = activeJobSummary.match(/วงจร\s*([A-Za-z0-9_-]+)/);
if(outageSummaryMatch){
const inferred = findBranchJobForVoice({
jobType:'outage',
jobNo:outageSummaryMatch[1],
shift:outageSummaryMatch[2],
preferUnclosed:true
});
if(inferred)activeJobKey = inferred.key;
}else if(faultSummaryMatch){
const inferredFault = findBranchJobForVoice({
jobType:'fault',
circuit:faultSummaryMatch[1],
preferUnclosed:true
});
if(inferredFault)activeJobKey = inferredFault.key;
}
}
}
if(!isDomElementVisibleNow(document.getElementById('inspectModal'))){
return{
ok:false,
error:'ไม่สามารถเปิดฟอร์มบันทึกผลตรวจสอบหน้างานได้',
instructionForAi:'แจ้งช่างว่ายังไม่สามารถเปิดฟอร์มปิดงานของรายการนี้ได้ กรุณาตรวจสอบรายการใบงานบนหน้าจอค่ะ'
};
}
const filledFields =[];
if(args.status && setDomFieldAndHighlight(window,'techStatusInput',args.status)){
filledFields.push(`สถานะ=${args.status}`);
}
if(args.realCause && setDomFieldAndHighlight(window,'techCauseInput',args.realCause)){
filledFields.push(`สาเหตุจริง=${args.realCause}`);
}
if(args.actionTaken && setDomFieldAndHighlight(window,'techActionInput',args.actionTaken)){
filledFields.push(`การแก้ไข=${args.actionTaken}`);
}
if(args.finishTime && setDomFieldAndHighlight(window,'techFinishTimeInput',args.finishTime)){
filledFields.push(`เวลาเสร็จ=${args.finishTime}`);
}
if(args.inspectorName && setDomFieldAndHighlight(window,'techInspectorInput',args.inspectorName)){
filledFields.push(`ผู้ตรวจสอบ=${args.inspectorName}`);
}
if(args.fieldGps && setDomFieldAndHighlight(window,'techGpsInput',args.fieldGps)){
filledFields.push(`พิกัดหน้างาน=${args.fieldGps}`);
}else if(args.useCurrentGps && typeof window.captureCurrentTechGpsForModal === 'function'){
window.captureCurrentTechGpsForModal();
filledFields.push('ดึงพิกัด GPS ปัจจุบัน');
}
if(isSubmit){
const submittedStatus = String(document.getElementById('techStatusInput')?.value || '');
await window.submitTechReport?.(commitAction === 'submit_line');
await new Promise(r => setTimeout(r,180));
const inspectModalStillOpen = isDomElementVisibleNow(document.getElementById('inspectModal'));
if(inspectModalStillOpen){
return{
ok:false,
submitted:false,
modalStillOpen:true,
jobKey:activeJobKey,
jobSummary:activeJobSummary,
filledFields,
instructionForAi:'แจ้งช่างว่ากรอกข้อมูลในฟอร์มปิดงานให้แล้ว แต่ระบบยังไม่ได้ส่งปิดงานจริงเนื่องจากอาจกำลังอัปโหลดรูปภาพขึ้น Google Drive หรือรอตรวจสอบข้อมูลบนหน้าจอ กรุณารอสักครู่แล้วสั่งส่งปิดงานอีกครั้งค่ะ'
};
}
const closedModalRef = document.getElementById('inspectModal');
if(closedModalRef){
delete closedModalRef.dataset.voiceEditingJobKey;
delete closedModalRef.dataset.voiceEditingJobType;
}
if(submittedStatus.includes('เสร็จสิ้น')){
const remainTraveling = parseInt(document.getElementById('countTravelingJobs')?.textContent || '0',10);
const remainPending = parseInt(document.getElementById('countPendingJobs')?.textContent || '0',10);
if(!remainTraveling){
window.switchStatusTab?.(remainPending > 0?'pending':'done');
}
}
return{
ok:true,
submitted:true,
commitAction,
copiedForLine:true,
jobKey:activeJobKey,
jobSummary:activeJobSummary,
filledFields,
note:'บันทึกผลตรวจสอบปิดงานหน้างาน คัดลอกข้อความรายงาน และซิงค์แจ้งศูนย์สั่งการเรียบร้อยแล้วค่ะ'
};
}
return{
ok:true,
submitted:false,
modalOpenForReview:true,
jobKey:activeJobKey,
jobSummary:activeJobSummary,
filledFields,
note:'เปิดฟอร์มปิดงานและกรอกรายละเอียดให้บนหน้าจอแล้ว ช่างสามารถแนบรูปถ่ายเพิ่มเติมหรือสั่งว่า "ส่งปิดงานเลย" ได้ทันทีค่ะ'
};
}
function hasAnyTxLoadSpecificArg(args ={}){
if(!args || typeof args !== 'object')return false;
const directTxKeys =[
'reqNo','requestNo','peaNo','pea','txKva','kva','flAmp','measureDate','officeName','office',
'locationNote','location','naturalCommand','commandText','circuitCount','addCircuits',
'streetPhase','streetAmp','overrideResA','overrideResB','overrideResC','clearFields',
'undoLastChange','remark','inspectorName','inspector','vEndA','vEndB','vEndC'
];
if(directTxKeys.some(k => args[k]!== undefined && args[k]!== null && String(args[k]).trim()!== ''))return true;
return Object.keys(args).some(k => /^(?:[cv][1-8][ABC])$/i.test(k)&& args[k]!== undefined && args[k]!== null && String(args[k]).trim()!== '');
}
function resolveSubWindowTargetType(args ={},detectedScreenHint = ''){
const curAcc = getVoiceAccessProfile();
if(curAcc.isTxLoadPage)return 'tx_load_form';
const rawType = String(args?.windowType || '').trim().toLowerCase();
if(rawType.includes('tx')|| rawType.includes('load')|| rawType.includes('หม้อแปลง'))return 'tx_load_form';
if(rawType.includes('meter')|| rawType.includes('มิเตอร์'))return 'meter_form';
if(hasAnyTxLoadSpecificArg(args))return 'tx_load_form';
const detId = detectedScreenHint || detectCurrentVisibleScreenState()?.screenId || '';
if(detId === 'tx_load_form')return 'tx_load_form';
return 'meter_form';
}
function formatMeasureDateForTxLoad(subWin,rawDate){
const rawStr = String(rawDate ?? '').trim();
if(!rawStr)return '';
const iso = normalizeVoiceDateIso(rawStr);
const helper = subWin?.PeaTxLoadAiAssist || window.PeaTxLoadAiAssist;
if(helper?.normalizeThaiMeasureDate){
return helper.normalizeThaiMeasureDate(iso || rawStr);
}
if(iso){
const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
if(m)return `${m[3]}/${m[2]}/${Number(m[1])+ 543}`;
}
return rawStr;
}
function normalizeStreetPhaseForTxSelect(rawVal){
const raw = String(rawVal ?? '').trim();
if(!raw)return 'ไม่มี';
if(/^(?:ไม่มี|ไม่มีไฟทาง|none|off|clear|-|0|ยกเลิก)$/i.test(raw)|| /ไม่มี/.test(raw))return 'ไม่มี';
if(/เฟส\s*เอ|\bA\b|เอ$/i.test(raw))return 'A';
if(/เฟส\s*บี|\bB\b|บี$/i.test(raw))return 'B';
if(/เฟส\s*ซี|\bC\b|ซี$/i.test(raw))return 'C';
const m = raw.toUpperCase().match(/[ABC]/);
return m?m[0]:'ไม่มี';
}
function normalizeOverrideForTxSelect(rawVal){
const raw = String(rawVal ?? '').trim();
if(!raw)return 'auto';
if(/ไม่ได้|ไม่ผ่าน|งดติดตั้ง|ไม่อนุมัติ/i.test(raw))return 'ไม่ได้';
if(/ได้|ผ่าน|อนุมัติ/i.test(raw))return 'ได้';
return 'auto';
}
function detectPendingTxFieldSlotFromBarePrompt(rawTxt){
const clean = String(rawTxt || '')
.replace(/[\u200B-\u200D\uFEFF📄📅🏢⚡🔌🎯📍💡📝👤🔍🎙️✨]/g,' ')
.replace(/\s+/g,' ')
.trim();
if(!clean || /\d/.test(clean))return null;
if(/(?:คืออะไร|เท่าไหร่|อะไรบ้าง|อยู่ไหน|ไหม|\?|อ่าน|สรุป|ตรวจ|ย้อน|ล้าง|ลบ|เพิ่มวงจร|ลดวงจร)/i.test(clean))return null;
const stripped = clean
.replace(/^(?:กรอก|ใส่|ระบุ|แก้ไข|แก้|เปลี่ยน|ปรับ|ตั้งค่า|ตั้ง|ขอ|บอก)\s*/i,'')
.replace(/\s*(?:ครับ|ค่ะ|นะคะ|นะครับ|นะ|ให้หน่อย|หน่อย|ด้วย)\s*$/i,'')
.trim();
const slotDefs =[
{re:/^(?:เลขที่คำร้อง|เลขคำร้อง|ใบคำร้อง|เอกสารคำร้อง|คำร้อง)$/i,field:'reqNo',prefix:'เลขที่คำร้อง',label:'เลขที่คำร้อง',domId:'reqNoInput',example:'160'},
{re:/^(?:วันที่วัดโหลด|วันที่ตรวจวัด|วันที่วัด|วันที่)$/i,field:'measureDate',prefix:'วันที่วัดโหลด',label:'วันที่วัดโหลด',domId:'measureDateInput',example:'29/12/2569'},
{re:/^(?:การไฟฟ้าสาขา(?:\s*\(ออกหัวรายงาน\))?|ชื่อการไฟฟ้า|ออกหัวรายงาน)$/i,field:'officeName',prefix:'การไฟฟ้าสาขา',label:'การไฟฟ้าสาขา',domId:'officeNameInput',example:'กฟภ.บึง'},
{re:/^(?:รหัส\s*PEA(?:\s*หม้อแปลง)?|หมายเลข\s*PEA|รหัสหม้อแปลง|PEA)$/i,field:'peaNo',prefix:'รหัส PEA',label:'รหัส PEA หม้อแปลง',domId:'peaNoInput',example:'60-035331'},
{re:/^(?:ขนาดหม้อแปลง(?:\s*\(kVA\))?|พิกัดหม้อแปลง|ขนาด\s*kVA)$/i,field:'txKva',prefix:'ขนาดหม้อแปลง',label:'ขนาดหม้อแปลง (kVA)',domId:'txKvaSelect',example:'250 kVA'},
{re:/^(?:พิกัด\s*F\/L(?:\s*100%?)?|ค่า\s*F\/L)$/i,field:'flAmp',prefix:'พิกัด F/L',label:'พิกัด F/L 100%',domId:'flAmpInput',example:'230.9'},
{re:/^(?:สถานที่ติดตั้ง(?:หม้อแปลง)?|บริเวณติดตั้ง|สถานที่)$/i,field:'locationNote',prefix:'สถานที่ติดตั้ง',label:'สถานที่ติดตั้งหม้อแปลง',domId:'locationNoteInput',example:'หน้าหมู่บ้านสิลันตา'},
{re:/^(?:หมายเหตุ)$/i,field:'remark',prefix:'หมายเหตุ',label:'หมายเหตุ',domId:'remarkInput',example:'สายเมนสภาพปกติ'},
{re:/^(?:ผู้ดำเนินการวัดโหลด|ผู้วัดโหลด|ผู้ตรวจวัด(?:โหลด)?|ผู้ตรวจสอบ)$/i,field:'inspectorName',prefix:'ผู้ดำเนินการวัดโหลด',label:'ผู้ดำเนินการวัดโหลด',domId:'inspectorNameInput',example:'นายสมชาย ใจดี'}
];
const hit = slotDefs.find(d => d.re.test(stripped));
if(!hit)return null;
return Object.assign({},hit,{expiresAt:Date.now()+ 45000});
}
async function handleFillSubWindowForm(args ={}){
const curAcc = getVoiceAccessProfile();
const windowType = resolveSubWindowTargetType(args);
const commitAction = String(args.commitAction || 'fill_only').trim().toLowerCase();
if(commitAction === 'close_window'){
if(curAcc.isTxLoadPage){
try{
const feId = String(window.frameElement?.id || '').trim();
const pWin = window.parent && window.parent !== window.self ? window.parent : null;
if(pWin){
if((feId === 'techTxLoadDrawerIframe' || !feId) && typeof pWin.closeTechTxLoadDrawer === 'function'){
pWin.closeTechTxLoadDrawer(false);
return{ok:true,windowType,commitAction:'close_window',note:'ปิดหน้าต่างวัดโหลดกลับสู่หน้าช่างเรียบร้อยแล้วค่ะ'};
}
if(feId === 'peaVoiceSubToolIframe' && typeof pWin.closePeaVoiceSubToolModal === 'function'){
pWin.closePeaVoiceSubToolModal();
return{ok:true,windowType,commitAction:'close_window',note:'ปิดหน้าต่างย่อยเรียบร้อยแล้วค่ะ'};
}
if(feId === 'leftBrowserIframe' && typeof pWin.closeLeftWebBrowser === 'function'){
pWin.closeLeftWebBrowser();
return{ok:true,windowType,commitAction:'close_window',note:'ปิดหน้าต่างวัดโหลดฝั่งซ้ายเรียบร้อยแล้วค่ะ'};
}
}
}catch(e){}
return{ok:true,windowType,commitAction:'close_window',note:'ขณะนี้เปิดใช้งานบนหน้าระบบวัดโหลดหม้อแปลงจำหน่ายโดยตรงอยู่แล้วค่ะ'};
}
const txDrawer = document.getElementById('techTxLoadDrawerModal');
if(txDrawer && isDomElementVisibleNow(txDrawer)&& typeof window.closeTechTxLoadDrawer === 'function'){
window.closeTechTxLoadDrawer();
}else if(curAcc.isTechPage){
closePeaVoiceSubToolModal();
}else{
window.closeLeftWebBrowser?.();
}
return{ok:true,windowType,commitAction:'close_window',note:'ปิดหน้าต่างย่อยเรียบร้อยแล้วค่ะ'};
}
const preGuard = guardVoiceOperationalWrite(
'sub_window',
windowType === 'tx_load_form'?'แบบฟอร์มวัดโหลดหม้อแปลงจำหน่าย':'ใบรายงานสับเปลี่ยนมิเตอร์ชำรุด',
{isCommitWrite:false}
);
if(preGuard)return preGuard;
if(!curAcc.isTxLoadPage){
setDockMinimized(true);
}
const subWin = await openOrLocateSubWindowIframe(windowType,args);
if(!subWin || !subWin.document){
return{ok:false,error:'ไม่สามารถเปิดหน้าต่างแบบฟอร์มย่อยได้ในขณะนี้'};
}
const filledFields =[];
if(windowType === 'meter_form'){
if(commitAction === 'reset'){
await withVoiceAutoConfirm(subWin,()=> subWin.resetAll?.());
return{ok:true,windowType,commitAction:'reset',note:'ล้างข้อมูลใบรายงานมิเตอร์ชำรุดเรียบร้อยแล้วค่ะ'};
}
if(args.shift){
const sh = String(args.shift).trim();
['1','2','3'].forEach(n =>{
setDomFieldAndHighlight(subWin,`shift${n}`,sh === n);
});
filledFields.push(`กะ=${sh}`);
}
const meterTextFields =[
['docNo','docNoInput','เลขที่เอกสาร'],
['docDate','docDateInput','วันที่'],
['shiftDate','shiftDateInput','วันที่เข้าเวร'],
['oldPeaNo','oldPeaInput','PEA มิเตอร์ชำรุด'],
['addrLine1','addrLine1Input','ชื่อ/ที่อยู่บรรทัด 1'],
['addrLine2','addrLine2Input','ที่อยู่บรรทัด 2'],
['phone','phoneInput','เบอร์โทร'],
['causeOther','causeOtherInput','สาเหตุอื่นๆ'],
['newPeaNo','newPeaInput','PEA มิเตอร์ใหม่'],
['startUnit','startUnitInput','หน่วยเริ่มต้น'],
['staffSignerName','name-sig1','ชื่อพนักงานเวร'],
['customerSignerName','name-sig2','ชื่อผู้ใช้ไฟ']
];
meterTextFields.forEach(([argKey,domId,label])=>{
if(args[argKey]!== undefined && args[argKey]!== null && String(args[argKey]).trim()!== ''){
if(setDomFieldAndHighlight(subWin,domId,args[argKey])){
filledFields.push(`${label}=${args[argKey]}`);
}
}
});
const meterCheckFields =[
['causeLightning','causeLightning','ฟ้าลง'],
['causeWater','causeWater','น้ำเข้า'],
['causeAccident','causeAccident','อุบัติเหตุ'],
['causeTermIn','causeTermIn','จุดเข้าสายด้านเข้าชำรุด'],
['causeTermOut','causeTermOut','จุดเข้าสายด้านออกชำรุด'],
['compBoard','compBoard','ไม้กระดานชำรุด'],
['compBox','compBox','ตู้มิเตอร์ชำรุด'],
['compWire','compWire','สายเข้า/ออกชำรุด'],
['actDirect','actDirect','ต่อตรงชั่วคราว'],
['actReplace','actReplace','สับเปลี่ยนมิเตอร์สำรอง']
];
meterCheckFields.forEach(([argKey,domId,label])=>{
if(typeof args[argKey]=== 'boolean'){
if(setDomFieldAndHighlight(subWin,domId,args[argKey])){
filledFields.push(`${label}=${args[argKey]?'ติ๊กเลือก':'นำออก'}`);
}
}
});
subWin.saveLocalDraftState?.();
if(commitAction === 'save'){
const commitGuard = guardVoiceOperationalWrite('sub_window','บันทึกใบรายงานสับเปลี่ยนมิเตอร์ชำรุด',{
isCommitWrite:true,
draftAlreadyFilled:true
});
if(commitGuard)return Object.assign({},commitGuard,{filledFields});
await subWin.syncMeterStateToCloud?.(false);
return{
ok:true,
windowType,
saved:true,
filledFields,
note:'กรอกและซิงค์บันทึกข้อมูลใบรายงานสับเปลี่ยนมิเตอร์ชำรุดเข้าระบบเรียบร้อยแล้วค่ะ (เว้นช่องลายเซ็นจริงไว้ให้ลงนามบนหน้าจอ)'
};
}
if(commitAction === 'export_pdf'){
await subWin.shareAsPDF?.();
return{
ok:true,
windowType,
exportedPdf:true,
filledFields,
note:'กรอกข้อมูลและสั่งสร้างไฟล์ PDF ใบรายงานสับเปลี่ยนมิเตอร์ชำรุดเรียบร้อยแล้วค่ะ'
};
}
return{
ok:true,
windowType,
saved:false,
draftSaved:true,
filledFields,
note:'เปิดและกรอกข้อมูลใบรายงานสับเปลี่ยนมิเตอร์ชำรุดไว้บนหน้าจอเรียบร้อยแล้วค่ะ'
};
}
if(suppressRedundantTxFillToolUntilMs > Date.now()&& commitAction === 'fill_only' && !args.undoLastChange){
suppressRedundantTxFillToolUntilMs = 0;
return{
ok:true,
windowType,
alreadyAppliedOnScreen:true,
snapshot:subWin.PeaTxLoadFormApi?.getSnapshot?.()|| null,
note:'ข้อมูลตามคำสั่งถูกกรอกลงช่องในใบวัดโหลดบนหน้าจอเรียบร้อยแล้วค่ะ ช่วยขานทวนรับทราบสั้นๆ ได้เลยค่ะ'
};
}
if(commitAction === 'reset'){
txPendingFieldSlot = null;
await withVoiceAutoConfirm(subWin,()=> subWin.resetTxLoadForm?.(true));
return{ok:true,windowType,commitAction:'reset',note:'ล้างฟอร์มวัดโหลดหม้อแปลงเรียบร้อยแล้วค่ะ'};
}
if(commitAction === 'undo' || args.undoLastChange === true){
txPendingFieldSlot = null;
const undone = Boolean(subWin.PeaTxLoadFormApi?.undoLastChange?.());
return{
ok:undone,
windowType,
commitAction:'undo',
snapshot:subWin.PeaTxLoadFormApi?.getSnapshot?.()|| null,
note:undone?'ย้อนคืนค่าก่อนแก้ไขล่าสุดในใบวัดโหลดหม้อแปลงเรียบร้อยแล้วค่ะ':'ยังไม่มีประวัติค่าก่อนแก้ไขให้ย้อนคืนค่ะ'
};
}
if(commitAction === 'audit'){
const warnings = subWin.PeaTxLoadFormApi?.auditDiscrepancies?.()||[];
return{
ok:true,
windowType,
commitAction:'audit',
warnings,
snapshot:subWin.PeaTxLoadFormApi?.getSnapshot?.()|| null,
note:warnings.length > 0
?`ตรวจพบจุดที่ควรตรวจสอบ ${warnings.length} รายการ: ${warnings.join(' | ')}`
:'ตรวจใบวัดโหลดครบทุกจุดแล้ว ข้อมูลครบถ้วนและสอดคล้องกันค่ะ'
};
}
const touchedDomIds =[];
let undoPushedForDirectMutations = false;
const ensureDirectUndoSnapshot =()=>{
if(!undoPushedForDirectMutations){
undoPushedForDirectMutations = true;
subWin.PeaTxLoadFormApi?.pushUndoSnapshot?.();
}
};
const markTouched =(domId)=>{
if(domId && !touchedDomIds.includes(domId))touchedDomIds.push(domId);
};
let cktChangedByNaturalCmd = false;
const effNaturalCommand = args.naturalCommand ?? args.commandText;
if(effNaturalCommand && String(effNaturalCommand).trim()&& subWin.PeaTxLoadFormApi?.applyCommandText){
const cktBeforeNaturalCmd = Number(subWin.PeaTxLoadFormApi?.getVisibleCircuitCount?.()|| 2);
const cmdRes = await subWin.PeaTxLoadFormApi.applyCommandText(String(effNaturalCommand).trim(),false);
if(Array.isArray(cmdRes?.changes)&& cmdRes.changes.length > 0){
undoPushedForDirectMutations = true;
filledFields.push(...cmdRes.changes);
if(Array.isArray(cmdRes.touchedDomIds)){
cmdRes.touchedDomIds.forEach(markTouched);
}
}
const cktAfterNaturalCmd = Number(subWin.PeaTxLoadFormApi?.getVisibleCircuitCount?.()|| 2);
cktChangedByNaturalCmd = cktAfterNaturalCmd !== cktBeforeNaturalCmd;
}
if(args.circuitCount !== undefined && args.circuitCount !== null && Number.isFinite(Number(args.circuitCount))){
const nextCnt = Math.min(8,Math.max(2,Math.round(Number(args.circuitCount))));
const curCntNow = Number(subWin.PeaTxLoadFormApi?.getVisibleCircuitCount?.()|| 2);
if(nextCnt !== curCntNow){
ensureDirectUndoSnapshot();
if(typeof subWin.setTxCircuitCount === 'function'){
subWin.setTxCircuitCount(nextCnt);
}else if(nextCnt > 2){
subWin.toggleExtraCircuits?.(true);
}
filledFields.push(`จำนวนวงจร=${nextCnt} วงจร`);
}
}else if(!cktChangedByNaturalCmd && args.addCircuits !== undefined && args.addCircuits !== null && Number.isFinite(Number(args.addCircuits))&& Number(args.addCircuits)!== 0){
const curCnt = Number(subWin.PeaTxLoadFormApi?.getVisibleCircuitCount?.()|| 2);
const nextCnt = Math.min(8,Math.max(2,curCnt + Math.round(Number(args.addCircuits))));
if(nextCnt !== curCnt){
ensureDirectUndoSnapshot();
if(typeof subWin.setTxCircuitCount === 'function'){
subWin.setTxCircuitCount(nextCnt);
}
filledFields.push(`ปรับจำนวนวงจร=${curCnt} → ${nextCnt} วงจร`);
}
}
if(Array.isArray(args.clearFields)&& args.clearFields.length > 0){
const clearAliasMap ={
peano:'peaNoInput',pea:'peaNoInput',peanoinput:'peaNoInput',
reqno:'reqNoInput',requestno:'reqNoInput',docno:'reqNoInput',req:'reqNoInput',reqnoinput:'reqNoInput',
measuredate:'measureDateInput',date:'measureDateInput',measuredateinput:'measureDateInput',
officename:'officeNameInput',office:'officeNameInput',officenameinput:'officeNameInput',
flamp:'flAmpInput',flampinput:'flAmpInput',
location:'locationNoteInput',locationnote:'locationNoteInput',locationnoteinput:'locationNoteInput',
remark:'remarkInput',note:'remarkInput',remarkinput:'remarkInput',
inspector:'inspectorNameInput',inspectorname:'inspectorNameInput',inspectornameinput:'inspectorNameInput',
streetamp:'streetAmpInput',venda:'vEndA',vendb:'vEndB',vendc:'vEndC'
};
for(let c = 1;c <= 8;c++){
['A','B','C'].forEach(ph =>{
clearAliasMap[`c${c}${ph.toLowerCase()}`]= `iC${c}${ph}`;
clearAliasMap[`ic${c}${ph.toLowerCase()}`]= `iC${c}${ph}`;
clearAliasMap[`v${c}${ph.toLowerCase()}`]= `vC${c}${ph}`;
clearAliasMap[`vc${c}${ph.toLowerCase()}`]= `vC${c}${ph}`;
});
}
args.clearFields.forEach((rawField)=>{
const key = String(rawField || '').trim();
if(!key)return;
const cktMatch = key.match(/^(?:circuit|ckt|วงจร)\s*[:#-]?\s*([1-8])$/i);
if(cktMatch){
ensureDirectUndoSnapshot();
const idx = Number(cktMatch[1]);
['A','B','C'].forEach(ph =>{
setDomFieldAndHighlight(subWin,`iC${idx}${ph}`,'');
setDomFieldAndHighlight(subWin,`vC${idx}${ph}`,'');
markTouched(`iC${idx}${ph}`);
markTouched(`vC${idx}${ph}`);
});
filledFields.push(`ล้างค่าวงจรที่ ${idx}`);
return;
}
if(/^street(?:phase)?$/i.test(key)){
ensureDirectUndoSnapshot();
setDomFieldAndHighlight(subWin,'streetPhaseSelect','ไม่มี');
setDomFieldAndHighlight(subWin,'streetAmpInput','0');
subWin.onStreetPhaseChange?.();
markTouched('streetPhaseSelect');
markTouched('streetAmpInput');
filledFields.push('ล้างค่าไฟทางพ่วงวงจร');
return;
}
if(/^vend(?:all)?$/i.test(key)){
ensureDirectUndoSnapshot();
['vEndA','vEndB','vEndC'].forEach(id =>{
setDomFieldAndHighlight(subWin,id,'');
markTouched(id);
});
filledFields.push('ล้างค่าแรงดันปลายสายทั้งหมด');
return;
}
if(/^override(?:res)?([abc])?$/i.test(key)){
ensureDirectUndoSnapshot();
const phMatch = key.match(/([abc])$/i);
const targetPhs = phMatch?[phMatch[1].toUpperCase()]:['A','B','C'];
targetPhs.forEach(ph =>{
setDomFieldAndHighlight(subWin,`overrideRes${ph}`,'auto');
markTouched(`overrideRes${ph}`);
});
filledFields.push(`รีเซ็ตผลติดตั้งเป็นอัตโนมัติ (${targetPhs.join(',')})`);
return;
}
const normLookup = key.toLowerCase().replace(/[^a-z0-9]/g,'');
const domId = clearAliasMap[normLookup]|| key;
if(subWin.document.getElementById(domId)){
ensureDirectUndoSnapshot();
const emptyVal = domId === 'streetAmpInput'?'0':'';
setDomFieldAndHighlight(subWin,domId,emptyVal);
markTouched(domId);
filledFields.push(`ล้างช่อง ${domId}`);
}
});
}
const effPeaNo = args.peaNo ?? args.pea ?? args.oldPeaNo;
if(effPeaNo !== undefined && effPeaNo !== null && String(effPeaNo).trim()!== ''){
ensureDirectUndoSnapshot();
const helperNorm = subWin.PeaTxLoadAiAssist?.normalizePeaNoPure;
const cleanPea = typeof helperNorm === 'function'
?helperNorm(effPeaNo)
:(typeof subWin.normalizePeaNo === 'function'?subWin.normalizePeaNo(effPeaNo):String(effPeaNo).trim());
if(setDomFieldAndHighlight(subWin,'peaNoInput',cleanPea)){
markTouched('peaNoInput');
filledFields.push(`PEA หม้อแปลง=${cleanPea}`);
}
}
const effTxKva = args.txKva ?? args.kva;
if(effTxKva !== undefined && effTxKva !== null && String(effTxKva).trim()!== ''){
const normalizeTxKvaForSelect =(rawVal)=>{
const raw = String(rawVal??'').trim().replace(/,/g,'');
if(!raw)return '';
const explicit = raw.match(/^\s*(3P|1P3W|1P2W)\s*:\s*(\d{2,4})/i);
if(explicit)return `${explicit[1].toUpperCase()}:${explicit[2]}`;
const kvaUnit = raw.match(/(\d{2,4})\s*(?:kva|เควีเอ)\b/i);
const stdKva = raw.match(/\b(30|50|75|100|125|160|200|250|315|400|500|630|800|1000|1250|1600|2000)\b/);
const allNums = raw.match(/\d{2,4}/g);
const kva = kvaUnit?.[1]|| stdKva?.[1]||(allNums?allNums[allNums.length - 1]:'');
if(!kva)return raw.toUpperCase();
const is1P2W = /1\s*p\s*2\s*w|1\s*เฟส\s*2\s*สาย|2\s*สาย/i.test(raw);
const is1P = is1P2W || /1\s*p(?:\s*3\s*w)?|1\s*เฟส|เฟสเดียว|single\s*phase/i.test(raw);
if(is1P){
return is1P2W?`1P2W:${kva}`:`1P3W:${kva}`;
}
return `3P:${kva}`;
};
const kvaCandidate = normalizeTxKvaForSelect(effTxKva);
if(kvaCandidate){
ensureDirectUndoSnapshot();
const kvaSplit = kvaCandidate.match(/^(3P|1P3W|1P2W):(\d{2,4})$/);
if(kvaSplit){
const ensureOptFn = subWin.PeaTxLoadFormApi?.ensureKvaOption || subWin.ensureKvaOptionExists;
if(typeof ensureOptFn === 'function'){
ensureOptFn(kvaSplit[1],Number(kvaSplit[2]));
}
}
if(setDomFieldAndHighlight(subWin,'txKvaSelect',kvaCandidate)){
subWin.onKvaSelectionChange?.();
markTouched('txKvaSelect');
filledFields.push(`พิกัดหม้อแปลง=${kvaCandidate}`);
}
}
}
if(args.flAmp !== undefined && args.flAmp !== null && String(args.flAmp).trim()!== ''){
ensureDirectUndoSnapshot();
if(setDomFieldAndHighlight(subWin,'flAmpInput',args.flAmp)){
markTouched('flAmpInput');
filledFields.push(`พิกัด F/L=${args.flAmp} A`);
}
}
const effMeasureDate = args.measureDate ?? args.date ?? args.docDate;
if(effMeasureDate !== undefined && effMeasureDate !== null && String(effMeasureDate).trim()!== ''){
const thaiDate = formatMeasureDateForTxLoad(subWin,effMeasureDate);
if(thaiDate){
ensureDirectUndoSnapshot();
if(setDomFieldAndHighlight(subWin,'measureDateInput',thaiDate)){
markTouched('measureDateInput');
filledFields.push(`วันที่วัด=${thaiDate}`);
}
}
}
const effReqNo = args.reqNo ?? args.requestNo ?? args.docNo;
const effOfficeName = args.officeName ?? args.office;
const effLocationNote = args.locationNote ?? args.location ?? args.addrLine1;
const effRemark = args.remark ?? args.note ?? args.causeOther;
const effInspectorName = args.inspectorName ?? args.inspector ?? args.staffSignerName;
[
[effReqNo,'reqNoInput','เลขที่คำร้อง'],
[effOfficeName,'officeNameInput','การไฟฟ้าสาขา'],
[effLocationNote,'locationNoteInput','สถานที่ติดตั้ง'],
[effRemark,'remarkInput','หมายเหตุ'],
[effInspectorName,'inspectorNameInput','ผู้ดำเนินการวัดโหลด']
].forEach(([rawVal,domId,label])=>{
if(rawVal !== undefined && rawVal !== null && String(rawVal).trim()!== ''){
const cleanVal = String(rawVal).trim();
ensureDirectUndoSnapshot();
if(setDomFieldAndHighlight(subWin,domId,cleanVal)){
markTouched(domId);
filledFields.push(`${label}=${cleanVal}`);
}
}
});
let highestPopulatedCkt = 0;
for(let idx = 1;idx <= 8;idx++){
if([args[`c${idx}A`],args[`c${idx}B`],args[`c${idx}C`],args[`v${idx}A`],args[`v${idx}B`],args[`v${idx}C`]].some(v => v !== undefined && v !== null && String(v).trim()!== '')){
highestPopulatedCkt = idx;
}
}
if(highestPopulatedCkt > 2){
const curVisible = Number(subWin.PeaTxLoadFormApi?.getVisibleCircuitCount?.()|| 2);
if(highestPopulatedCkt > curVisible){
ensureDirectUndoSnapshot();
if(typeof subWin.setTxCircuitCount === 'function'){
subWin.setTxCircuitCount(highestPopulatedCkt);
}else{
subWin.toggleExtraCircuits?.(true);
}
}
}
const cktAndVoltMappings =[];
for(let idx = 1;idx <= 8;idx++){
['A','B','C'].forEach(ph =>{
cktAndVoltMappings.push([`c${idx}${ph}`,`iC${idx}${ph}`,`กระแสวงจร ${idx} เฟส ${ph}`]);
cktAndVoltMappings.push([`v${idx}${ph}`,`vC${idx}${ph}`,`แรงดันต้นสายวงจร ${idx} เฟส ${ph}`]);
});
}
cktAndVoltMappings.push(
['vEndA','vEndA','แรงดันปลายสายเฟส A'],
['vEndB','vEndB','แรงดันปลายสายเฟส B'],
['vEndC','vEndC','แรงดันปลายสายเฟส C']
);
cktAndVoltMappings.forEach(([argKey,domId,label])=>{
if(args[argKey]!== undefined && args[argKey]!== null && String(args[argKey]).trim()!== ''){
ensureDirectUndoSnapshot();
if(setDomFieldAndHighlight(subWin,domId,args[argKey])){
markTouched(domId);
filledFields.push(`${label}=${args[argKey]}`);
}
}
});
if(args.streetPhase !== undefined && args.streetPhase !== null && String(args.streetPhase).trim()!== ''){
const normSp = normalizeStreetPhaseForTxSelect(args.streetPhase);
ensureDirectUndoSnapshot();
if(setDomFieldAndHighlight(subWin,'streetPhaseSelect',normSp)){
markTouched('streetPhaseSelect');
if(normSp === 'ไม่มี'){
setDomFieldAndHighlight(subWin,'streetAmpInput','0');
markTouched('streetAmpInput');
}
subWin.onStreetPhaseChange?.();
filledFields.push(`เฟสไฟสาธารณะ=${normSp === 'ไม่มี'?'ไม่มีไฟทาง':`เฟส ${normSp}`}`);
}
}
if(args.streetAmp !== undefined && args.streetAmp !== null && String(args.streetAmp).trim()!== ''){
const ampNum = Number(args.streetAmp);
ensureDirectUndoSnapshot();
const curSpEl = subWin.document.getElementById('streetPhaseSelect');
if(Number.isFinite(ampNum)&& ampNum > 0 &&(args.streetPhase === undefined || args.streetPhase === null || String(args.streetPhase).trim()=== '')&&(!curSpEl?.value || curSpEl.value === 'ไม่มี')){
if(setDomFieldAndHighlight(subWin,'streetPhaseSelect','A')){
markTouched('streetPhaseSelect');
filledFields.push('เฟสไฟสาธารณะ=เฟส A');
}
}
if(setDomFieldAndHighlight(subWin,'streetAmpInput',args.streetAmp)){
markTouched('streetAmpInput');
filledFields.push(`กระแสไฟสาธารณะ=${args.streetAmp} A`);
}
}
[
['overrideResA','overrideResA','ผลติดตั้งเฟส A'],
['overrideResB','overrideResB','ผลติดตั้งเฟส B'],
['overrideResC','overrideResC','ผลติดตั้งเฟส C']
].forEach(([argKey,domId,label])=>{
if(args[argKey]!== undefined && args[argKey]!== null && String(args[argKey]).trim()!== ''){
const normOv = normalizeOverrideForTxSelect(args[argKey]);
ensureDirectUndoSnapshot();
if(setDomFieldAndHighlight(subWin,domId,normOv)){
markTouched(domId);
filledFields.push(`${label}=${normOv}`);
}
}
});
if(filledFields.length > 0){
txPendingFieldSlot = null;
}
subWin.recalcAndRender?.();
if(filledFields.length > 0){
subWin.PeaTxLoadFormApi?.saveDraft?.();
if(touchedDomIds.length > 0){
subWin.PeaTxLoadFormApi?.highlightFields?.(touchedDomIds);
}
}
await new Promise(r => setTimeout(r,90));
const liveCalcSummary =[
readCleanTextSnippet(subWin.document,'#txActiveCircuitBadge',40),
readCleanTextSnippet(subWin.document,'#limit80Badge',80),
readCleanTextSnippet(subWin.document,'#liveSummaryCards',160)
].filter(Boolean).join(' | ');
if(commitAction === 'save'){
const commitGuard = guardVoiceOperationalWrite('sub_window','บันทึกผลวัดโหลดหม้อแปลงจำหน่าย',{
isCommitWrite:true,
requireExplicitBranchForAdmin:!(getVoiceAccessProfile().isTechPage || getVoiceAccessProfile().isTxLoadPage),
targetBranch:args.targetBranch,
draftAlreadyFilled:true
});
if(commitGuard)return Object.assign({},commitGuard,{liveCalcSummary,filledFields});
const curPeaNo = String(subWin.document.getElementById('peaNoInput')?.value || '').trim();
if(!curPeaNo){
return{
ok:false,
validationFailed:true,
missingRequiredField:'peaNo',
liveCalcSummary,
filledFields,
instructionForAi:'แจ้งผู้ใช้งานว่ากรอกค่ากระแสและคำนวณเปอร์เซ็นต์โหลดหม้อแปลงให้บนจอแล้ว แต่ตามเงื่อนไขของระบบต้องระบุหมายเลข PEA หม้อแปลงก่อนจึงจะกดบันทึกเข้าระบบได้ค่ะ'
};
}
await withVoiceAutoConfirm(subWin,async()=>{
await subWin.saveTxLoadRecord?.();
});
return{
ok:true,
windowType,
saved:true,
peaNo:curPeaNo,
liveCalcSummary,
filledFields,
snapshot:subWin.PeaTxLoadFormApi?.getSnapshot?.()|| null,
note:`คำนวณและบันทึกผลวัดโหลดหม้อแปลง PEA ${curPeaNo} เข้าระบบเรียบร้อยแล้วค่ะ`
};
}
if(commitAction === 'export_pdf'){
await subWin.exportReportPdf?.();
return{
ok:true,
windowType,
exportedPdf:true,
liveCalcSummary,
filledFields,
note:'คำนวณโหลดหม้อแปลงและส่งออกรายงาน PDF เรียบร้อยแล้วค่ะ'
};
}
if(curAcc.isTxLoadPage && filledFields.length === 0){
return{
ok:false,
windowType,
saved:false,
noFieldsProvided:true,
filledFields,
liveCalcSummary,
snapshot:subWin.PeaTxLoadFormApi?.getSnapshot?.()|| null,
instructionForAi:'ยังไม่มีค่าข้อมูลถูกส่งเข้ามาในพารามิเตอร์ของ fillSubWindowForm กรุณาส่งพารามิเตอร์ของช่องที่ผู้ใช้งานพูดบอก เช่น reqNo (เลขที่คำร้อง), peaNo (รหัส PEA), measureDate (วันที่), txKva, locationNote, c1A..c8C, v1A..v8C หรือ naturalCommand เข้ามาทันทีค่ะ'
};
}
return{
ok:true,
windowType,
saved:false,
liveCalcSummary,
filledFields,
snapshot:subWin.PeaTxLoadFormApi?.getSnapshot?.()|| null,
note:filledFields.length > 0
?`กรอกและอัปเดตใบวัดโหลดหม้อแปลงเรียบร้อยแล้ว (${filledFields.join(', ')}) พร้อมคำนวณเปอร์เซ็นต์โหลดเทียบเกณฑ์ 80% ขึ้นแสดงบนหน้าจอทันทีค่ะ`
:'เปิดหน้าต่างใบวัดโหลดหม้อแปลงจำหน่ายพร้อมรับข้อมูลเรียบร้อยแล้วค่ะ'
};
}
async function handleCommandManageIncidentReportTab5(args ={}){
const act = String(args.action || 'open_tab').trim().toLowerCase();
const isCommitWrite = act === 'save_report';
const preGuard = guardVoiceOperationalWrite('command_center','ใบรายงานเหตุการณ์ A4 (แท็บ 5)',{
isCommitWrite:false
});
if(preGuard)return preGuard;
closeVoiceOpenedPmAndRadarModals();
closeVoiceOpenedLeftDockIfNeeded();
dismissMobileCoveringLeftDockForMainTab();
setDockMinimized(true);
window.switchTab?.('tab5');
await window.ensureIncidentReportLoaded?.(false);
const ir = window.PeaIncidentReport;
if(!ir){
return{ok:false,error:'ไม่สามารถโหลดโมดูลใบรายงานเหตุการณ์ แท็บ 5 ได้ในขณะนี้ค่ะ'};
}
await ir.onTabActivated?.();

if(act === 'open_tab'){
return{
ok:true,
action:'open_tab',
availableSourceJobsCount:ir.listBranchSourceJobs?.({limit:30})?.length || 0,
currentForm:ir.getStateSnapshot?.()?.form ||{},
note:'เปิดแท็บ 5 ใบรายงานเหตุการณ์ A4 เรียบร้อยแล้ว สามารถบอกคำบอกเหตุการณ์หรือสั่งดึงรายการ รับแจ้ง / TR/TL ลงตารางได้เลยค่ะ'
};
}
if(act === 'reset_new'){
await ir.resetToNewReport?.();
return{ok:true,action:'reset_new',note:'เริ่มใบรายงานเหตุการณ์ A4 ฉบับใหม่เรียบร้อยแล้วค่ะ'};
}
if(act === 'undo'){
const undone = ir.undoLastNongPrChange?.();
return{
ok:Boolean(undone),
action:'undo',
currentForm:ir.getStateSnapshot?.()?.form ||{},
note:undone?'ย้อนคืนข้อความก่อนแก้ไขในตาราง A4 เรียบร้อยแล้วค่ะ':'ยังไม่มีประวัติข้อความก่อนแก้ให้ย้อนคืนค่ะ'
};
}
if(act === 'list_source_jobs'){
const jobs = ir.listBranchSourceJobs?.({
sourceType:args.sourceType || 'all',
shift:args.shift || '',
query:args.keyword || args.circuit || args.jobNo || '',
limit:15
})||[];
return{
ok:true,
action:'list_source_jobs',
count:jobs.length,
jobs:jobs.map((j,idx)=>({
index:idx + 1,
uid:j.uid,
jobType:j.jobType,
label:j.sourceLabel,
reportDate:j.reportDate,
time:j.time,
shift:j.shift,
jobNo:j.jobNo,
circuit:j.circuit,
area:[j.address,j.area].filter(Boolean).join(' '),
issueOrCause:j.issueType || j.cause,
status:j.status
})),
note:`พบรายการต้นทาง ${jobs.length} รายการสำหรับดึงลงตาราง A4 ค่ะ`
};
}
if(act === 'pull_from_job'){
const pool = ir.listBranchSourceJobs?.({
sourceType:args.sourceType || 'all',
shift:args.shift || '',
limit:80
})||[];
let matched =[];
if(args.jobNo){
matched = pool.filter(j => String(j.jobNo || '').trim()=== String(args.jobNo).trim());
}
if(!matched.length && args.circuit){
const cNeedle = String(args.circuit).trim().toLowerCase();
matched = pool.filter(j => String(j.circuit || '').toLowerCase().includes(cNeedle));
}
if(!matched.length &&(args.keyword || args.dictationText)){
matched = ir.matchSourceJobsByCommandText?.(args.dictationText || args.keyword || '',pool,true)||[];
}
if(!matched.length && pool.length > 0 && !args.jobNo && !args.circuit && !args.keyword){
matched =[pool[0]];
}
if(!matched.length){
return{
ok:false,
action:'pull_from_job',
error:'ไม่พบรายการ รับแจ้ง หรือ TR/TL ที่ตรงกับเงื่อนไขที่สั่งดึงค่ะ',
availableCount:pool.length
};
}
const shouldTryAi = args.useServerAi !== false &&(Boolean(args.useServerAi)|| Boolean(getGroupApiKey()));
let res = await ir.assistWithNongPr?.({
mode:'pull_and_draft',
dictationText:args.dictationText || '',
sourceJobUids:matched.map(m => m.uid),
mergePulled:Boolean(args.merge),
preferEngine:shouldTryAi?'ai':'local',
silentOnError:shouldTryAi
});
if((!res || !res.ok)&& shouldTryAi){
res = await ir.assistWithNongPr?.({
mode:'pull_and_draft',
dictationText:args.dictationText || '',
sourceJobUids:matched.map(m => m.uid),
mergePulled:Boolean(args.merge),
preferEngine:'local'
});
}
return Object.assign({},res ||{ok:true},{
action:'pull_from_job',
pulledLabels:matched.map(m => m.sourceLabel),
currentForm:ir.getStateSnapshot?.()?.form ||{}
});
}
if(act === 'draft_or_proofread'){
const explicitPatch ={};
['docDate','workDate','workTimeRange','causeText','locationText','actionText','reporterName'].forEach((k)=>{
if(args[k]!== undefined && args[k]!== null && String(args[k]).trim()!== ''){
explicitPatch[k]= String(args[k]);
}
});
if(Object.keys(explicitPatch).length > 0){
ir.setFormFieldsForProgrammaticUse?.(explicitPatch);
}
const dictation = String(args.dictationText || '').trim();
const mode = dictation?'draft_from_dictation':'proofread_official';
const shouldTryAi = args.useServerAi !== false &&(Boolean(args.useServerAi)|| Boolean(getGroupApiKey()));
let res = await ir.assistWithNongPr?.({
mode,
dictationText:dictation,
mergePulled:Boolean(args.merge),
preferEngine:shouldTryAi?'ai':'local',
silentOnError:shouldTryAi
});
if((!res || !res.ok)&& shouldTryAi){
res = await ir.assistWithNongPr?.({
mode,
dictationText:dictation,
mergePulled:Boolean(args.merge),
preferEngine:'local'
});
}
scrollElementSmoothlyInWin(window,'#peaIrPreviewOuter','center');
return Object.assign({},res ||{ok:true},{
action:'draft_or_proofread',
currentForm:ir.getStateSnapshot?.()?.form ||{}
});
}
if(isCommitWrite){
const commitGuard = guardVoiceOperationalWrite('command_center','บันทึกใบรายงานเหตุการณ์ A4',{
isCommitWrite:true,
requireExplicitBranchForAdmin:false,
draftAlreadyFilled:true
});
if(commitGuard)return commitGuard;
const saved = await ir.saveCurrentReport?.(false);
return{
ok:Boolean(saved),
action:'save_report',
reportId:saved?.id || '',
note:saved?'บันทึกใบรายงานเหตุการณ์ A4 ลงประวัติเรียบร้อยแล้วค่ะ':'บันทึกใบรายงานไม่สำเร็จค่ะ'
};
}
if(act === 'copy_line'){
const cp = await ir.copyFormattedLineText?.();
return{
ok:Boolean(cp?.ok),
action:'copy_line',
note:'คัดลอกข้อความใบรายงานเหตุการณ์สำหรับส่ง LINE เรียบร้อยแล้วค่ะ'
};
}
if(act === 'export_pdf'){
await ir.exportOrSharePdf?.('download');
return{
ok:true,
action:'export_pdf',
note:'ส่งออกไฟล์ PDF ใบรายงานเหตุการณ์ขนาด A4 เรียบร้อยแล้วค่ะ'
};
}
return{ok:false,error:`ไม่รู้จักคำสั่งย่อย ${act} ในใบรายงานเหตุการณ์ แท็บ 5`};
}
async function executeVoiceToolCall(name,args){
const isVisual = PRESENTATION_SYNC_TOOLS.has(name)||(name === 'queryPmCalendarPlans' && Boolean(args?.openCalendar));
if(isVisual){
isProgrammaticVoiceNavInProgress = true;
if(manualScreenSyncTimer){
clearTimeout(manualScreenSyncTimer);
manualScreenSyncTimer = null;
}
}
try{
let rawRes;
switch(name){
case 'getCurrentScreenState':{
const detectedNow = detectCurrentVisibleScreenState();
lastDetectedScreenId = detectedNow.screenId;
lastAutoSyncedScreenId = detectedNow.screenId;
updateVoiceDockScreenBadgeUI(detectedNow);
return{
ok:true,
activeScreenNow:detectedNow,
summary:collectBranchLiveSummary()
};
}
case 'getBranchLiveSummary':{
const summary = collectBranchLiveSummary();
const detectedNow = detectCurrentVisibleScreenState();
lastDetectedScreenId = detectedNow.screenId;
updateVoiceDockScreenBadgeUI(detectedNow);
return Object.assign({},summary,{activeScreenNow:detectedNow});
}
case 'inspectVisibleScreenData':
rawRes = await handleInspectVisibleScreenData(args);
break;
case 'switchToLiveInterpreterMode':{
const reqPair = normalizeInterpreterPairId(args?.languagePair || interpreterPairId);
const reqDir = normalizeInterpreterDirection(args?.direction || 'bi');
const callEpoch = sessionEpoch;
setPeaVoiceInterpreterPair(reqPair,{skipReconnect:true,silent:true});
setPeaVoiceInterpreterDirection(reqDir,{skipReconnect:true,silent:true});
setTimeout(()=>{
if(callEpoch !== sessionEpoch && isUserSessionActive)return;
setDockMinimized(false);
switchPeaVoiceSessionMode('interpreter');
},1200);
const cfg = getInterpreterPairConfig(reqPair);
rawRes = {ok:true,mode:'interpreter',languagePair:cfg.id,labelTh:cfg.labelTh,direction:reqDir,note:'กำลังสลับเข้าสู่โหมดล่ามแปลภาษาสดให้ทันทีค่ะ'};
break;
}
case 'queryPmCalendarPlans':
rawRes = await handleQueryPmCalendarPlans(args);
break;
case 'navigateAppScreen':
rawRes = await handleNavigateAppScreen(args?.screen || args?.target);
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
case 'commandManageIncidentReportTab5':
rawRes = await handleCommandManageIncidentReportTab5(args);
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
return{ok:false,error:`ไม่รู้จักคำสั่ง ${name}`,activeScreenNow:detectCurrentVisibleScreenState()};
}
let detected = detectCurrentVisibleScreenState();
if(rawRes && rawRes.ok !== false && !doesVoiceScreenMatchToolTarget(detected.screenId,name,args)){
await ensureTargetScreenVisibleAfterTool(name,args);
detected = detectCurrentVisibleScreenState();
}
const verifiedMatch = doesVoiceScreenMatchToolTarget(detected.screenId,name,args);
lastDetectedScreenId = detected.screenId;
lastAutoSyncedScreenId = detected.screenId;
updateVoiceDockScreenBadgeUI(detected);
if(isScreenShareActive &&(isVisual || name === 'commandManagePmPlan' || name === 'queryPmCalendarPlans')){
setTimeout(()=>{
if(isScreenShareActive){
captureAndSendScreenShareFrameOnce(true).catch(()=>{});
}
},140);
}
if(rawRes && typeof rawRes === 'object'){
return Object.assign({},rawRes,{
activeScreenNow:detected,
screenVerifiedMatch:verifiedMatch
});
}
return{ok:true,result:rawRes,activeScreenNow:detected,screenVerifiedMatch:verifiedMatch};
}catch(err){
return{
ok:false,
error:String(err?.message || err || 'เกิดข้อผิดพลาดขณะรันคำสั่งหน้าจอ'),
activeScreenNow:detectCurrentVisibleScreenState()
};
}finally{
if(isVisual){
isProgrammaticVoiceNavInProgress = false;
lastProgrammaticNavAtMs = Date.now();
}
}
}
function pcmInt16ToBase64(int16Arr){
const bytes = new Uint8Array(int16Arr.buffer,int16Arr.byteOffset,int16Arr.byteLength);
let bin = '';
const chunk = 0x8000;
for(let i = 0;i < bytes.length;i += chunk){
bin += String.fromCharCode.apply(null,bytes.subarray(i,i + chunk));
}
return btoa(bin);
}
function base64ToInt16Array(b64){
const bin = atob(b64);
const len = bin.length -(bin.length % 2);
const bytes = new Uint8Array(len);
for(let i = 0;i < len;i++)bytes[i]= bin.charCodeAt(i);
return new Int16Array(bytes.buffer);
}
function resampleFloat32To16kInt16(float32Buf,inputRate){
const srcLen = float32Buf.length;
if(!srcLen)return new Int16Array(0);
if(!inputRate || inputRate === 16000){
const out = new Int16Array(srcLen);
for(let i = 0;i < srcLen;i++){
const s = Math.max(-1,Math.min(1,float32Buf[i]));
out[i]= s < 0?Math.round(s * 0x8000):Math.round(s * 0x7FFF);
}
micResamplerState.srcCursor = 0;
micResamplerState.prevLastSample = float32Buf[srcLen - 1]|| 0;
micResamplerState.hasPrev = true;
return out;
}
const ratio = inputRate / 16000;
const outSamples =[];
let cursor = micResamplerState.srcCursor;
const sampleAt =(idx)=>{
if(idx < 0)return micResamplerState.hasPrev?micResamplerState.prevLastSample:float32Buf[0];
if(idx >= srcLen)return float32Buf[srcLen - 1];
return float32Buf[idx];
};
while(cursor < srcLen){
if(ratio <= 1){
const i0 = Math.floor(cursor);
const frac = cursor - i0;
const s0 = sampleAt(i0);
const s1 = sampleAt(i0 + 1);
const interp = s0 +(s1 - s0)* frac;
const clamped = Math.max(-1,Math.min(1,interp));
outSamples.push(clamped < 0?Math.round(clamped * 0x8000):Math.round(clamped * 0x7FFF));
}else{
const halfWin = ratio * 0.5;
const startPos = cursor - halfWin;
const endPos = Math.min(srcLen,cursor + halfWin);
const firstIdx = Math.floor(startPos);
const lastIdx = Math.floor(endPos);
let weightedSum = 0;
let weightTotal = 0;
for(let i = firstIdx;i <= lastIdx;i++){
const segLeft = Math.max(startPos,i);
const segRight = Math.min(endPos,i + 1);
const w = segRight - segLeft;
if(w > 0){
weightedSum += sampleAt(i)* w;
weightTotal += w;
}
}
const avg = weightTotal > 0?(weightedSum / weightTotal):sampleAt(Math.floor(cursor));
const clamped = Math.max(-1,Math.min(1,avg));
outSamples.push(clamped < 0?Math.round(clamped * 0x8000):Math.round(clamped * 0x7FFF));
}
cursor += ratio;
}
micResamplerState.srcCursor = Math.max(0,cursor - srcLen);
micResamplerState.prevLastSample = float32Buf[srcLen - 1]|| 0;
micResamplerState.hasPrev = true;
return Int16Array.from(outSamples);
}
function ensureOutputAudioContext(){
if(!outputAudioCtx || outputAudioCtx.state === 'closed'){
const AC = window.AudioContext || window.webkitAudioContext;
try{
outputAudioCtx = new AC({sampleRate:24000});
}catch(e){
outputAudioCtx = new AC();
}
nextPlayTimeSec = 0;
}
if(outputAudioCtx.state === 'suspended' || outputAudioCtx.state === 'interrupted'){
outputAudioCtx.resume().catch(()=>{});
}
return outputAudioCtx;
}
function startFrozenAudioWatchdog(){
if(frozenAudioCheckTimer)clearInterval(frozenAudioCheckTimer);
frozenAudioCheckTimer = setInterval(()=>{
if(!isUserSessionActive)return;
if(!isAiSpeakingNow || !outputAudioCtx)return;
if(outputAudioCtx.state === 'suspended' || outputAudioCtx.state === 'interrupted'){
outputAudioCtx.resume().catch(()=>{});
}
const overduePlayback = activePlaybackSources.size > 0 &&
nextPlayTimeSec > 0 &&
outputAudioCtx.currentTime >(nextPlayTimeSec + 1.25)&&
!isServerTurnGenerating;
const emptyStuck = activePlaybackSources.size === 0 && !isServerTurnGenerating && serverTurnCompletedWhilePlaying;
if(overduePlayback || emptyStuck){
stopAiAudioPlaybackImmediately();
maybePerformPendingGoAwaySwap();
}
},1400);
}
function stopAiAudioPlaybackImmediately(){
activePlaybackSources.forEach(src =>{
try{src.onended = null;src.stop(0);src.disconnect();}catch(e){}
});
activePlaybackSources.clear();
if(outputAudioCtx){
nextPlayTimeSec = outputAudioCtx.currentTime;
}else{
nextPlayTimeSec = 0;
}
isAiSpeakingNow = false;
serverTurnCompletedWhilePlaying = false;
if(playbackIdleWatchdogTimer){
clearTimeout(playbackIdleWatchdogTimer);
playbackIdleWatchdogTimer = null;
}
updateVoiceDockStatusUI();
}
function scheduleAiPcmChunk(base64Pcm,sampleRate = 24000){
if(!isUserSessionActive || Date.now()< bargeInHoldUntilMs)return;
const ctx = ensureOutputAudioContext();
const int16 = base64ToInt16Array(base64Pcm);
if(!int16.length)return;
const float32 = new Float32Array(int16.length);
for(let i = 0;i < int16.length;i++){
float32[i]= int16[i]/ 32768.0;
}
const audioBuf = ctx.createBuffer(1,float32.length,sampleRate);
audioBuf.getChannelData(0).set(float32);
const src = ctx.createBufferSource();
src.buffer = audioBuf;
src.connect(ctx.destination);
const now = ctx.currentTime;
if(nextPlayTimeSec < now + 0.015){
nextPlayTimeSec = now + 0.03;
}
src.start(nextPlayTimeSec);
nextPlayTimeSec += audioBuf.duration;
activePlaybackSources.add(src);
if(!isAiSpeakingNow){
isAiSpeakingNow = true;
updateVoiceDockStatusUI();
}
src.onended =()=>{
activePlaybackSources.delete(src);
if(activePlaybackSources.size === 0){
if(playbackIdleWatchdogTimer)clearTimeout(playbackIdleWatchdogTimer);
playbackIdleWatchdogTimer = setTimeout(()=>{
if(activePlaybackSources.size === 0 && !isServerTurnGenerating){
isAiSpeakingNow = false;
serverTurnCompletedWhilePlaying = false;
updateVoiceDockStatusUI();
maybePerformPendingGoAwaySwap();
}
},140);
}
};
}
async function initMicrophonePipeline(){
if(micStream && micStream.getAudioTracks().some(t => t.readyState === 'live')&&
inputAudioCtx && inputAudioCtx.state !== 'closed' && micProcessorNode){
if(inputAudioCtx.state === 'suspended' || inputAudioCtx.state === 'interrupted'){
await inputAudioCtx.resume().catch(()=>{});
}
return;
}
if(micInitPromise)return micInitPromise;
const initEpoch = sessionEpoch;
micInitPromise =(async()=>{
if(!navigator.mediaDevices?.getUserMedia){
throw new Error('เบราว์เซอร์นี้ไม่รองรับการเปิดไมโครโฟนผ่านเว็บ (ต้องเปิดผ่าน HTTPS หรือ localhost)');
}
const acquiredStream = await navigator.mediaDevices.getUserMedia({
audio:{
echoCancellation:true,
noiseSuppression:true,
autoGainControl:true,
channelCount:1
}
});
if(!isUserSessionActive || initEpoch !== sessionEpoch){
acquiredStream.getTracks().forEach(t =>{try{t.stop();}catch(e){}});
return;
}
teardownMicrophonePipeline();
micStream = acquiredStream;
micStream.getAudioTracks().forEach(track =>{
track.onended =()=>{
if(isUserSessionActive && Date.now()- lastTrackRecoveryAtMs > 2500){
lastTrackRecoveryAtMs = Date.now();
teardownMicrophonePipeline();
initMicrophonePipeline().catch(()=>{});
}
};
});
const AC = window.AudioContext || window.webkitAudioContext;
try{
inputAudioCtx = new AC({sampleRate:16000});
}catch(e){
inputAudioCtx = new AC();
}
micResamplerState.srcCursor = 0;
micResamplerState.prevLastSample = 0;
micResamplerState.hasPrev = false;
if(inputAudioCtx.state === 'suspended'){
await inputAudioCtx.resume().catch(()=>{});
}
micSourceNode = inputAudioCtx.createMediaStreamSource(micStream);
micProcessorNode = inputAudioCtx.createScriptProcessor(2048,1,1);
micProcessorNode.onaudioprocess =(ev)=>{
if(!isUserSessionActive || isMicMuted || !inputAudioCtx){
currentMicLevel = 0;
return;
}
const inputData = ev.inputBuffer.getChannelData(0);
let sumSq = 0;
for(let i = 0;i < inputData.length;i++){
sumSq += inputData[i]* inputData[i];
}
const rms = Math.sqrt(sumSq / inputData.length);
currentMicLevel = Math.min(1,rms * 7.5);
const chunkDurationMs =(inputData.length / inputAudioCtx.sampleRate)* 1000;
const echoThreshold = isAiSpeakingNow?SPEAKER_ECHO_GATE_RMS:0.014;
if(rms >= echoThreshold){
lastUserSpeechAtMs = Date.now();
if(isAiSpeakingNow){
bargeInSpeechMs += chunkDurationMs;
if(bargeInSpeechMs >= BARGE_IN_MIN_MS){
bargeInSpeechMs = 0;
turnInterruptionSeq++;
const shouldHoldForServerInterrupt = isServerTurnGenerating && !serverTurnCompletedWhilePlaying;
bargeInHoldUntilMs = shouldHoldForServerInterrupt?(Date.now()+ BARGE_IN_HOLD_MS):0;
stopAiAudioPlaybackImmediately();
stopVoiceAutoScroll();
}
}
}else{
bargeInSpeechMs = Math.max(0,bargeInSpeechMs - chunkDurationMs * 0.5);
}
const pcm16 = resampleFloat32To16kInt16(inputData,inputAudioCtx.sampleRate);
const b64 = pcmInt16ToBase64(pcm16);
if(liveWs && liveWs.readyState === WebSocket.OPEN && isLiveConnected){
const realtimeBody = isLegacy20LiveModel(activeConnectedModel)
?{mediaChunks:[{mimeType:'audio/pcm;rate=16000',data:b64}]}
:{audio:{mimeType:'audio/pcm;rate=16000',data:b64}};
try{liveWs.send(JSON.stringify({realtimeInput:realtimeBody}));}catch(e){}
}else if(isReconnecting){
handoverAudioRingBuffer.push({b64,ts:Date.now()});
if(handoverAudioRingBuffer.length > 18)handoverAudioRingBuffer.shift();
}
};
const muteGain = inputAudioCtx.createGain();
muteGain.gain.value = 0;
micSourceNode.connect(micProcessorNode);
micProcessorNode.connect(muteGain);
muteGain.connect(inputAudioCtx.destination);
})();
try{
await micInitPromise;
}finally{
micInitPromise = null;
}
}
function teardownMicrophonePipeline(){
currentMicLevel = 0;
bargeInSpeechMs = 0;
micResamplerState.srcCursor = 0;
micResamplerState.prevLastSample = 0;
micResamplerState.hasPrev = false;
try{if(micProcessorNode)micProcessorNode.onaudioprocess = null;}catch(e){}
try{micProcessorNode?.disconnect();}catch(e){}
try{micSourceNode?.disconnect();}catch(e){}
micProcessorNode = null;
micSourceNode = null;
if(micStream){
micStream.getTracks().forEach(t =>{
try{t.onended = null;t.stop();}catch(e){}
});
micStream = null;
}
if(inputAudioCtx && inputAudioCtx.state !== 'closed'){
try{inputAudioCtx.close();}catch(e){}
}
inputAudioCtx = null;
}
let isCapturingScreenFrame = false;
let screenShareScratchCanvas = null;
function buildScreenShareReadyCuePrompt(){
const det = detectCurrentVisibleScreenState();
const modeTxt = screenShareMode === 'display_media'
?'โหมดแชร์ภาพหน้าจอสดเต็มรูปแบบ'
:'โหมดแชร์ภาพหน้าจอแอปสดอัตโนมัติ';
const focusHint = det.screenId.startsWith('scada_')?'scada_map':'all';
return `ตอนนี้ผู้ใช้เปิด "${modeTxt}" ให้เห็นภาพหน้าจอปัจจุบัน (${det.screenLabelTh}) แบบเรียลไทม์แล้วค่ะ ให้เรียก inspectVisibleScreenData({ focusArea: "${focusHint}" }) 1 ครั้งเพื่อตรวจป้ายชื่อรหัสอุปกรณ์และรายละเอียดเชิงลึกบนจอ แล้วทักทายสั้นๆ บอกว่ามองเห็นหน้าจอ "${det.shortBadgeTh}" ชัดเจนแล้ว (หากอยู่หน้าแผนที่สกาด้าให้เอ่ยชื่อรหัสอุปกรณ์กลางจอที่เห็น 1 จุดเพื่อยืนยันว่ามองเห็นป้ายชื่ออุปกรณ์ชัดเจน) พร้อมตอบคำถาม อ่านค่าบนจอ รายงานยอดงาน PM หรือสั่งกรอก/แก้ไขข้อมูลตามที่เห็นบนหน้าจอได้ทันทีค่ะ (ห้ามพูดชื่อไฟล์โค้ดเด็ดขาด)`;
}
function updateScreenSharePreviewUI(){
const wrap = document.getElementById('peaVoiceScreenSharePreviewWrap');
const thumb = document.getElementById('peaVoiceScreenShareThumb');
const meta = document.getElementById('peaVoiceScreenShareMetaText');
const mainShareBtn = document.getElementById('peaVoiceScreenShareBtn');
const appCanvasBtn = document.getElementById('peaVoiceAppCanvasShareBtn');
const miniShareBtn = document.getElementById('peaVoiceMiniScreenShareBtn');
if(wrap){
wrap.classList.toggle('hidden',!isScreenShareActive);
}
if(thumb && isScreenShareActive && screenShareLastDataUrl){
if(thumb.src !== screenShareLastDataUrl){
thumb.src = screenShareLastDataUrl;
}
}
if(meta && isScreenShareActive){
const modeLabel = screenShareMode === 'display_media'?'🖥️ จอจริงสด':'📱 จอแอปสด';
const wsState =(isUserSessionActive && isLiveConnected)
?`ส่งให้ AI แล้ว ${screenShareFramesSent} เฟรม`
:'เตรียมภาพสดพร้อมส่งทันทีที่ต่อเสียงติด';
meta.textContent = `${modeLabel} • ${wsState}`;
}
if(mainShareBtn){
mainShareBtn.setAttribute('aria-pressed',isScreenShareActive?'true':'false');
if(isScreenShareActive){
mainShareBtn.textContent = '🛑 หยุดแชร์จอสดให้ AI';
mainShareBtn.className = 'flex-1 py-2 px-3 rounded-xl font-extrabold text-[11px] bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110 text-white shadow border border-rose-300/60 flex items-center justify-center gap-1.5 transition';
}else{
mainShareBtn.textContent = '🖥️ แชร์จอสดให้ AI (โต้ตอบจากจอ)';
mainShareBtn.className = 'flex-1 py-2 px-3 rounded-xl font-extrabold text-[11px] bg-gradient-to-r from-amber-400 via-orange-400 to-pink-500 hover:brightness-105 text-slate-950 shadow border border-amber-200/70 flex items-center justify-center gap-1.5 transition';
}
}
if(appCanvasBtn){
if(isScreenShareActive && screenShareMode === 'app_dom_canvas'){
appCanvasBtn.textContent = '📱 จอแอปสด (เปิดอยู่)';
appCanvasBtn.className = 'shrink-0 py-2 px-2.5 rounded-xl font-extrabold text-[10px] bg-emerald-500/30 text-emerald-100 border border-emerald-300/60 transition';
}else{
appCanvasBtn.textContent = '📱 โหมดจอแอป';
appCanvasBtn.className = 'shrink-0 py-2 px-2.5 rounded-xl font-bold text-[10px] bg-white/10 hover:bg-white/20 text-cyan-100 border border-cyan-300/35 transition';
}
}
if(miniShareBtn){
miniShareBtn.setAttribute('aria-pressed',isScreenShareActive?'true':'false');
miniShareBtn.className = isScreenShareActive
?'w-7 h-7 rounded-full bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center justify-center shadow ring-2 ring-white animate-pulse'
:'w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 text-white text-xs font-extrabold flex items-center justify-center';
miniShareBtn.title = isScreenShareActive?'กำลังแชร์จอสดให้ AI (คลิกเพื่อหยุด)':'แชร์จอสดให้ AI มองเห็นหน้าจอ';
}
}
function tryDrawVisibleUntaintedCanvasPreview(targetCtx,dstX,dstY,dstW,dstH){
try{
const candidates = Array.from(document.querySelectorAll('canvas')).filter(c =>{
if(!c || c === screenShareCaptureCanvas || c === screenShareScratchCanvas)return false;
if(c.closest('#peaLiveVoiceDock'))return false;
if(!isDomElementVisibleNow(c))return false;
return c.width >= 80 && c.height >= 60;
});
if(!candidates.length)return false;
const srcCanvas = candidates[0];
if(!screenShareScratchCanvas){
screenShareScratchCanvas = document.createElement('canvas');
screenShareScratchCanvas.width = 64;
screenShareScratchCanvas.height = 48;
}
const sctx = screenShareScratchCanvas.getContext('2d');
if(!sctx)return false;
sctx.clearRect(0,0,64,48);
sctx.drawImage(srcCanvas,0,0,64,48);
screenShareScratchCanvas.toDataURL('image/jpeg',0.5);
targetCtx.save();
targetCtx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
targetCtx.lineWidth = 2;
targetCtx.strokeRect(dstX,dstY,dstW,dstH);
targetCtx.drawImage(srcCanvas,dstX,dstY,dstW,dstH);
targetCtx.restore();
return true;
}catch(e){
return false;
}
}
function clipCanvasText(ctx,text,maxWidth){
const clean = String(text || '').replace(/\s+/g,' ').trim();
if(!clean)return '';
if(ctx.measureText(clean).width <= maxWidth)return clean;
let out = clean;
while(out.length > 4 && ctx.measureText(out + '…').width > maxWidth){
out = out.slice(0,-2);
}
return out + '…';
}
function renderScadaMapViewportPanelOnCanvas(ctx,mapSnap,boxX,boxY,boxW,boxH){
ctx.save();
ctx.fillStyle = '#071120';
ctx.fillRect(boxX,boxY,boxW,boxH);
ctx.strokeStyle = 'rgba(45, 212, 191, 0.55)';
ctx.lineWidth = 1.5;
ctx.strokeRect(boxX,boxY,boxW,boxH);
const hdrH = 30;
ctx.fillStyle = '#0f293a';
ctx.fillRect(boxX + 1,boxY + 1,boxW - 2,hdrH);
ctx.font = 'bold 13px sans-serif';
ctx.fillStyle = '#5eead4';
const zoomTxt = mapSnap.zoom != null?`ซูม ${mapSnap.zoom}`:'ผังสด';
const hdrTitle = `🗺️ แผนที่ SCADA สด (${zoomTxt} • หมุดในจอ ${mapSnap.totalPinsInViewport || 0} จุด)`;
ctx.fillText(clipCanvasText(ctx,hdrTitle,boxW - 20),boxX + 10,boxY + 20);
const plotX = boxX + 8;
const plotY = boxY + hdrH + 6;
const plotW = boxW - 16;
const plotH = boxH - hdrH - 14;
ctx.beginPath();
ctx.rect(plotX,plotY,plotW,plotH);
ctx.clip();
ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
ctx.lineWidth = 1;
for(let g = 1;g <= 3;g++){
const gx = plotX +(plotW * g)/ 4;
const gy = plotY +(plotH * g)/ 4;
ctx.beginPath();ctx.moveTo(gx,plotY);ctx.lineTo(gx,plotY + plotH);ctx.stroke();
ctx.beginPath();ctx.moveTo(plotX,gy);ctx.lineTo(plotX + plotW,gy);ctx.stroke();
}
const midX = plotX + plotW / 2;
const midY = plotY + plotH / 2;
ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
ctx.setLineDash([4,4]);
ctx.beginPath();
ctx.arc(midX,midY,18,0,Math.PI * 2);
ctx.stroke();
ctx.setLineDash([]);
const wires = Array.isArray(mapSnap.visibleWires)?mapSnap.visibleWires:[];
for(const wSeg of wires){
if(!Array.isArray(wSeg.pts)|| wSeg.pts.length < 2)continue;
ctx.beginPath();
wSeg.pts.forEach(([nx,ny],idx)=>{
const px = plotX + nx * plotW;
const py = plotY + ny * plotH;
if(idx === 0)ctx.moveTo(px,py);
else ctx.lineTo(px,py);
});
ctx.strokeStyle = wSeg.energized?(wSeg.color || '#10b981'):'rgba(203, 213, 225, 0.65)';
ctx.lineWidth = wSeg.energized?3:2;
if(!wSeg.energized || wSeg.ug)ctx.setLineDash([5,4]);
else ctx.setLineDash([]);
ctx.stroke();
ctx.setLineDash([]);
}
const pins = Array.isArray(mapSnap.visiblePins)?mapSnap.visiblePins:[];
for(let i = pins.length - 1;i >= 0;i--){
const p = pins[i];
const px = plotX + p.nx * plotW;
const py = plotY + p.ny * plotH;
if(p.isTieTwoSources){
ctx.fillStyle = 'rgba(244, 114, 182, 0.32)';
ctx.beginPath();
ctx.arc(px,py,12,0,Math.PI * 2);
ctx.fill();
}
ctx.fillStyle = p.energized?(p.primaryColor || '#10b981'):'#ffffff';
ctx.strokeStyle = p.isTieTwoSources?'#38bdf8':(p.energized?'#ffffff':(p.primaryColor || '#64748b'));
ctx.lineWidth = 2;
ctx.beginPath();
ctx.arc(px,py,i === 0?7.5:6,0,Math.PI * 2);
ctx.fill();
ctx.stroke();
}
const occupiedLabelBands =[];
const maxCallouts = Math.min(9,pins.length);
ctx.font = 'bold 12px sans-serif';
for(let i = 0;i < maxCallouts;i++){
const p = pins[i];
const px = plotX + p.nx * plotW;
const py = plotY + p.ny * plotH;
const badgeTxt = clipCanvasText(ctx,p.labelText,plotW - 24);
const txtW = Math.min(plotW - 14,Math.ceil(ctx.measureText(badgeTxt).width)+ 14);
const pillH = 21;
let pillX = Math.round(px - txtW / 2);
pillX = Math.max(plotX + 4,Math.min(plotX + plotW - txtW - 4,pillX));
let pillY = Math.round(py - 28);
if(pillY < plotY + 4)pillY = Math.round(py + 10);
for(let tries = 0;tries < 5;tries++){
const hit = occupiedLabelBands.find(b =>
!(pillX + txtW < b.x || pillX > b.x + b.w || pillY + pillH < b.y || pillY > b.y + b.h)
);
if(!hit)break;
pillY = hit.y + hit.h + 3;
if(pillY + pillH > plotY + plotH - 4){
pillY = Math.max(plotY + 4,hit.y - pillH - 3);
break;
}
}
occupiedLabelBands.push({x:pillX,y:pillY,w:txtW,h:pillH});
ctx.fillStyle = i === 0?'rgba(6, 78, 59, 0.96)':'rgba(15, 23, 42, 0.93)';
ctx.fillRect(pillX,pillY,txtW,pillH);
ctx.strokeStyle = p.isTieTwoSources?'#2dd4bf':(i === 0?'#fde047':'rgba(148, 163, 184, 0.65)');
ctx.lineWidth = i === 0?1.8:1.2;
ctx.strokeRect(pillX,pillY,txtW,pillH);
ctx.fillStyle = '#ffffff';
ctx.fillText(badgeTxt,pillX + 7,pillY + 15);
}
if(pins.length === 0){
ctx.font = 'bold 13px sans-serif';
ctx.fillStyle = '#94a3b8';
ctx.fillText('(ไม่พบหมุดอุปกรณ์ SCADA ในพิกัดกรอบแผนที่ที่ซูมอยู่ขณะนี้)',plotX + 14,midY);
}
ctx.restore();
}
function renderAppDomFallbackFrameToCanvas(ctx,w,h){
optsNeedsCanvasWiresFlag = true;
let snap;
try{
snap = collectVisibleScreenDeepInspection('all');
}finally{
optsNeedsCanvasWiresFlag = false;
}
const det = snap.detectedScreen || detectCurrentVisibleScreenState();
const sum = snap.branchLiveSummary ||{};
const scadaMap =(det.screenId && det.screenId.startsWith('scada_')&& snap.scadaMapViewport && snap.scadaMapViewport.mapVisible)
?snap.scadaMapViewport
:null;
const nowStr = new Date().toLocaleTimeString('th-TH',{hour12:false});
const grad = ctx.createLinearGradient(0,0,w,h);
grad.addColorStop(0,'#0f172a');
grad.addColorStop(1,'#1e1b4b');
ctx.fillStyle = grad;
ctx.fillRect(0,0,w,h);
ctx.fillStyle = '#311042';
ctx.fillRect(0,0,w,64);
ctx.fillStyle = '#f472b6';
ctx.fillRect(0,62,w,2);
ctx.font = 'bold 20px sans-serif';
ctx.fillStyle = '#fde047';
ctx.fillText(clipCanvasText(ctx,`LIVE SCREEN • ${getVoiceScopeDisplayLabel()} (${det.pageKind || ''})`,w - 210),18,28);
ctx.font = 'bold 15px sans-serif';
ctx.fillStyle = '#f8fafc';
ctx.fillText(clipCanvasText(ctx,`หน้าจอที่เปิดอยู่: ${det.shortBadgeTh} — ${det.screenLabelTh}`,w - 210),18,52);
ctx.font = 'bold 14px monospace';
ctx.fillStyle = '#67e8f9';
ctx.fillText(`${nowStr} | #${screenShareFramesSent + 1}`,w - 185,36);
const leftX = 16;
const leftY = 78;
const leftW = Math.floor(w * 0.50)- 20;
const boxH = h - 134;
if(scadaMap){
renderScadaMapViewportPanelOnCanvas(ctx,scadaMap,leftX,leftY,leftW,boxH);
}else{
ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
ctx.fillRect(leftX,leftY,leftW,boxH);
ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
ctx.lineWidth = 1.5;
ctx.strokeRect(leftX,leftY,leftW,boxH);
ctx.font = 'bold 15px sans-serif';
ctx.fillStyle = '#38bdf8';
ctx.fillText('ช่องข้อมูล/ตัวกรองบนหน้าจอขณะนี้:',leftX + 12,leftY + 24);
let curY = leftY + 48;
const fields = Array.isArray(snap.visibleFormFields)?snap.visibleFormFields:[];
if(!fields.length){
ctx.font = '14px sans-serif';
ctx.fillStyle = '#94a3b8';
ctx.fillText('(หน้าจอนี้ไม่มีช่องกรอกฟอร์มที่เปิดอยู่)',leftX + 12,curY);
curY += 26;
tryDrawVisibleUntaintedCanvasPreview(ctx,leftX + 12,curY,leftW - 24,Math.max(120,boxH - 95));
}else{
for(let i = 0;i < fields.length && curY <(leftY + boxH - 16);i++){
const f = fields[i];
const isEmpty = String(f.value || '').includes('ยังไม่ได้กรอก');
ctx.font = 'bold 13px sans-serif';
ctx.fillStyle = '#cbd5e1';
const lbl = clipCanvasText(ctx,`• ${f.fieldLabel}:`,Math.floor(leftW * 0.46));
ctx.fillText(lbl,leftX + 12,curY);
ctx.font = isEmpty?'13px sans-serif':'bold 13px sans-serif';
ctx.fillStyle = isEmpty?'#64748b':'#4ade80';
const val = clipCanvasText(ctx,f.value,Math.floor(leftW * 0.50));
ctx.fillText(val,leftX + Math.floor(leftW * 0.48),curY);
curY += 24;
}
}
}
const rightX = leftX + leftW + 14;
const rightW = w - rightX - 16;
ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
ctx.fillRect(rightX,leftY,rightW,boxH);
ctx.strokeStyle = 'rgba(244, 114, 182, 0.4)';
ctx.strokeRect(rightX,leftY,rightW,boxH);
let rY = leftY + 24;
ctx.font = 'bold 15px sans-serif';
ctx.fillStyle = '#f472b6';
ctx.fillText(scadaMap?'⚡ รหัสอุปกรณ์ & สถานะบนแผนที่ขณะนี้:':'ข้อมูลสด / แจ้งเตือน / รายการที่แสดงบนจอ:',rightX + 12,rY);
rY += 24;
if(Array.isArray(snap.visibleAlerts)&& snap.visibleAlerts.length > 0){
for(const al of snap.visibleAlerts.slice(0,3)){
if(rY > leftY + boxH - 22)break;
ctx.fillStyle = 'rgba(225, 29, 72, 0.28)';
ctx.fillRect(rightX + 10,rY - 15,rightW - 20,22);
ctx.font = 'bold 13px sans-serif';
ctx.fillStyle = '#fda4af';
ctx.fillText(clipCanvasText(ctx,`⚠️ ${al}`,rightW - 28),rightX + 14,rY);
rY += 26;
}
}
if(scadaMap){
if(scadaMap.breakerStatsText && rY < leftY + boxH - 22){
ctx.font = 'bold 13px sans-serif';
ctx.fillStyle = '#67e8f9';
ctx.fillText(clipCanvasText(ctx,`${scadaMap.breakerStatsText}${scadaMap.feederFilterText?' • ' + scadaMap.feederFilterText:''}`,rightW - 24),rightX + 12,rY);
rY += 22;
}
if(scadaMap.openedPopupText && rY < leftY + boxH - 24){
ctx.fillStyle = 'rgba(234, 179, 8, 0.22)';
ctx.fillRect(rightX + 10,rY - 15,rightW - 20,22);
ctx.font = 'bold 13px sans-serif';
ctx.fillStyle = '#fde047';
ctx.fillText(clipCanvasText(ctx,`📌 ป๊อปอัป: ${scadaMap.openedPopupText}`,rightW - 28),rightX + 14,rY);
rY += 24;
}
const pins = Array.isArray(scadaMap.visiblePins)?scadaMap.visiblePins:[];
for(let i = 0;i < pins.length && rY <(leftY + boxH - 18);i++){
const p = pins[i];
ctx.font = i === 0?'bold 13px sans-serif':'13px sans-serif';
ctx.fillStyle = i === 0?'#4ade80':(p.isTieTwoSources?'#5eead4':'#e2e8f0');
const prefix = i === 0?`1) [กลางจอ] `:`${i + 1}) `;
ctx.fillText(clipCanvasText(ctx,`${prefix}${p.labelText}`,rightW - 24),rightX + 12,rY);
rY += 21;
}
const pmLabels = Array.isArray(scadaMap.visiblePmPlanLabels)?scadaMap.visiblePmPlanLabels:[];
for(let j = 0;j < pmLabels.length && rY <(leftY + boxH - 18);j++){
ctx.font = 'bold 12px sans-serif';
ctx.fillStyle = '#c4b5fd';
ctx.fillText(clipCanvasText(ctx,`📅 หมุดแผน: ${pmLabels[j]}`,rightW - 24),rightX + 12,rY);
rY += 20;
}
}else{
if(snap.pmCalendarLiveInfo &&(snap.pmCalendarLiveInfo.displayedMonthTitle || snap.pmCalendarLiveInfo.selectedDayHeader)){
ctx.font = 'bold 14px sans-serif';
ctx.fillStyle = '#fcd34d';
const calTxt =[
snap.pmCalendarLiveInfo.displayedMonthTitle,
snap.pmCalendarLiveInfo.selectedDayHeader
].filter(Boolean).join(' • ');
ctx.fillText(clipCanvasText(ctx,`📅 ${calTxt}`,rightW - 24),rightX + 12,rY);
rY += 24;
}
if(Array.isArray(det.visibleHighlights)&& det.visibleHighlights.length > 0){
for(const hl of det.visibleHighlights.slice(0,5)){
if(rY > leftY + boxH - 20)break;
ctx.font = 'bold 13px sans-serif';
ctx.fillStyle = '#fde68a';
ctx.fillText(clipCanvasText(ctx,`★ ${hl}`,rightW - 24),rightX + 12,rY);
rY += 22;
}
}
const rows = Array.isArray(snap.visibleCardsAndRows)?snap.visibleCardsAndRows:[];
for(let i = 0;i < rows.length && rY <(leftY + boxH - 18);i++){
ctx.font = '13px sans-serif';
ctx.fillStyle = '#e2e8f0';
ctx.fillText(clipCanvasText(ctx,`${i + 1}) ${rows[i]}`,rightW - 24),rightX + 12,rY);
rY += 22;
}
}
const footY = h - 42;
ctx.fillStyle = '#090d16';
ctx.fillRect(0,footY,w,42);
ctx.font = 'bold 13px sans-serif';
ctx.fillStyle = '#a5f3fc';
const footSummary = sum.pendingFieldJobs !== undefined
?`สรุปยอดสด: รอตรวจ ${sum.pendingFieldJobs??0} งาน | กำลังเดินทาง ${sum.travelingFieldJobs??0} งาน | แผน PM ${sum.activePmPlans??0} แผน | เรดาร์ดับไฟ ${sum.activePublicRadarZones??0} โซน`
:`สรุปยอดสด: ค้างส่งช่าง ${sum.pendingTechDispatchJobs??0} งาน | สายส่ง ${sum.totalFaultRecordsTab1??0} | ไฟดับ ${sum.totalOutageReportsTab2??0} | แผน PM ${sum.activePmPlans??0} แผน | เรดาร์ ${sum.activePublicRadarZones??0} โซน`;
ctx.fillText(clipCanvasText(ctx,footSummary,w - 32),16,footY + 26);
}
async function captureAndSendScreenShareFrameOnce(forceImmediate = false){
if(!isScreenShareActive || isCapturingScreenFrame)return false;
const now = Date.now();
if(!forceImmediate && screenShareLastFrameAtMs &&(now - screenShareLastFrameAtMs < SCREEN_SHARE_FRAME_INTERVAL_MS - 80)){
return false;
}
isCapturingScreenFrame = true;
try{
if(!screenShareCaptureCanvas){
screenShareCaptureCanvas = document.createElement('canvas');
}
let targetW = 960;
let targetH = 600;
if(screenShareMode === 'display_media' && screenShareVideoEl && screenShareVideoEl.readyState >= 2 && screenShareVideoEl.videoWidth > 0 && screenShareVideoEl.videoHeight > 0){
const vw = screenShareVideoEl.videoWidth;
const vh = screenShareVideoEl.videoHeight;
const scale = Math.min(1,SCREEN_SHARE_MAX_DIM_PX / Math.max(vw,vh));
targetW = Math.max(320,Math.round((vw * scale)/ 2)* 2);
targetH = Math.max(200,Math.round((vh * scale)/ 2)* 2);
if(screenShareCaptureCanvas.width !== targetW || screenShareCaptureCanvas.height !== targetH){
screenShareCaptureCanvas.width = targetW;
screenShareCaptureCanvas.height = targetH;
}
const ctx = screenShareCaptureCanvas.getContext('2d');
if(!ctx)return false;
ctx.drawImage(screenShareVideoEl,0,0,targetW,targetH);
}else{
targetW = 960;
targetH = 600;
if(screenShareCaptureCanvas.width !== targetW || screenShareCaptureCanvas.height !== targetH){
screenShareCaptureCanvas.width = targetW;
screenShareCaptureCanvas.height = targetH;
}
const ctx = screenShareCaptureCanvas.getContext('2d');
if(!ctx)return false;
renderAppDomFallbackFrameToCanvas(ctx,targetW,targetH);
}
const dataUrl = screenShareCaptureCanvas.toDataURL('image/jpeg',SCREEN_SHARE_JPEG_QUALITY);
if(!dataUrl || !dataUrl.startsWith('data:image/jpeg;base64,'))return false;
screenShareLastDataUrl = dataUrl;
screenShareLastFrameAtMs = Date.now();
const b64 = dataUrl.slice('data:image/jpeg;base64,'.length);
let sentOverWs = false;
if(b64 && isUserSessionActive && isLiveConnected && liveWs && liveWs.readyState === WebSocket.OPEN && liveWs.bufferedAmount < 256 * 1024){
const realtimeBody = isLegacy20LiveModel(activeConnectedModel)
?{mediaChunks:[{mimeType:'image/jpeg',data:b64}]}
:{video:{mimeType:'image/jpeg',data:b64}};
try{
liveWs.send(JSON.stringify({realtimeInput:realtimeBody}));
screenShareFramesSent++;
sentOverWs = true;
}catch(e){}
}
updateScreenSharePreviewUI();
return sentOverWs || Boolean(screenShareLastDataUrl);
}catch(err){
return false;
}finally{
isCapturingScreenFrame = false;
}
}
function startScreenShareIntervalLoop(){
if(screenShareFrameTimer){
clearInterval(screenShareFrameTimer);
screenShareFrameTimer = null;
}
screenShareFrameTimer = setInterval(()=>{
if(!isScreenShareActive)return;
if(document.visibilityState === 'hidden' && screenShareMode === 'app_dom_canvas')return;
captureAndSendScreenShareFrameOnce(false).catch(()=>{});
},SCREEN_SHARE_FRAME_INTERVAL_MS);
}
async function startPeaLiveScreenShare(options ={}){
if(!isLoggedIn()){
safeToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานโหมดแชร์จอสดให้ AI ค่ะ');
return{ok:false,error:'not_logged_in'};
}
const acc = getVoiceAccessProfile();
if(!acc.canAccessCurrentPage){
safeToast('🔒 บัญชีนี้ไม่มีสิทธิ์ใช้งานผู้ช่วยเสียงในหน้าปัจจุบันค่ะ');
return{ok:false,error:'forbidden_page'};
}
const preferAppCanvas = Boolean(options.preferAppCanvas || options.forceAppCanvas);
const skipVoiceAutoStart = Boolean(options.skipVoiceAutoStart);
if(isScreenShareActive){
stopPeaLiveScreenShare(true);
}
let chosenMode = 'none';
if(!preferAppCanvas && typeof navigator !== 'undefined' && navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function'){
const pickerStartedAt = Date.now();
try{
const stream = await navigator.mediaDevices.getDisplayMedia({
video:{
frameRate:{ideal:2,max:5},
width:{ideal:1280,max:1600},
height:{ideal:800,max:1200}
},
audio:false
});
const vidTrack = stream.getVideoTracks?.()[0];
if(vidTrack){
const vid = document.createElement('video');
vid.muted = true;
vid.playsInline = true;
vid.autoplay = true;
vid.srcObject = stream;
try{await vid.play();}catch(e){}
vidTrack.onended =()=>{
if(isScreenShareActive && screenShareMode === 'display_media'){
stopPeaLiveScreenShare(false);
}
};
screenShareStream = stream;
screenShareVideoEl = vid;
chosenMode = 'display_media';
}
}catch(err){
const elapsedMs = Date.now()- pickerStartedAt;
const errName = String(err?.name || '');
const errMsg = String(err?.message || '');
const isPolicyOrUnsupported =
errName === 'NotSupportedError' ||
errName === 'SecurityError' ||
errName === 'InvalidStateError' ||
errName === 'TypeError' ||
/permission policy|permissions policy|disallowed|not allowed by the user agent|not supported/i.test(errMsg)||
(errName === 'NotAllowedError' && elapsedMs < 240);
if(!isPolicyOrUnsupported &&(errName === 'NotAllowedError' || errName === 'AbortError')){
safeToast('ℹ️ ยกเลิกการเลือกหน้าจอแล้วค่ะ (กดปุ่ม "📱 โหมดจอแอป" เพื่อแชร์เฉพาะหน้าจอแอปได้ทันทีค่ะ)');
updateScreenSharePreviewUI();
return{ok:false,cancelledByUser:true};
}
chosenMode = 'app_dom_canvas';
}
}else{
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
?'🖥️ เปิดแชร์หน้าจอสดให้ AI เรียบร้อยแล้วค่ะ ถาม-ตอบจากสิ่งที่เห็นบนจอได้เลย!'
:'📱 เปิดโหมดแชร์จอแอปสดให้ AI เรียบร้อยแล้วค่ะ ถาม-ตอบจากข้อมูลบนจอได้เลย!';
safeToast(modeToastLabel);
if(!skipVoiceAutoStart){
if(!isUserSessionActive){
pendingScreenSharePromptAfterConnect = true;
await startPeaLiveVoiceSession();
}else if(isLiveConnected && liveWs && liveWs.readyState === WebSocket.OPEN){
setTimeout(()=>{
if(isScreenShareActive && isLiveConnected){
sendClientTextPrompt(buildScreenShareReadyCuePrompt());
}
},180);
}else{
pendingScreenSharePromptAfterConnect = true;
}
}
return{
ok:true,
mode:screenShareMode,
framesSent:screenShareFramesSent,
hasPreview:Boolean(screenShareLastDataUrl)
};
}
function stopPeaLiveScreenShare(silent = false){
const wasActive = isScreenShareActive;
isScreenShareActive = false;
screenShareMode = 'none';
pendingScreenSharePromptAfterConnect = false;
screenShareLastFrameAtMs = 0;
screenShareLastDataUrl = '';
if(screenShareFrameTimer){
clearInterval(screenShareFrameTimer);
screenShareFrameTimer = null;
}
if(scadaMapLiveShareDebounceTimer){
clearTimeout(scadaMapLiveShareDebounceTimer);
scadaMapLiveShareDebounceTimer = null;
}
if(screenShareStream){
try{
screenShareStream.getTracks().forEach(t =>{
try{t.onended = null;t.stop();}catch(e){}
});
}catch(e){}
screenShareStream = null;
}
if(screenShareVideoEl){
try{
screenShareVideoEl.pause();
screenShareVideoEl.srcObject = null;
}catch(e){}
screenShareVideoEl = null;
}
updateScreenSharePreviewUI();
if(wasActive){
updateVoiceDockStatusUI();
if(!silent){
safeToast('🛑 หยุดแชร์หน้าจอสดให้ AI เรียบร้อยแล้วค่ะ');
}
}
return{ok:true,active:false};
}
async function togglePeaLiveScreenShare(options ={}){
if(isScreenShareActive && !options.forceModeSwitch){
return stopPeaLiveScreenShare(false);
}
return await startPeaLiveScreenShare(options);
}
function askAiAboutCurrentSharedScreenNow(){
if(!isScreenShareActive){
startPeaLiveScreenShare({preferAppCanvas:false}).catch(()=>{});
return;
}
captureAndSendScreenShareFrameOnce(true).then(()=>{
const prompt = 'ช่วยตรวจสอบภาพหน้าจอสดที่แชร์อยู่ตอนนี้ ร่วมกับเรียก inspectVisibleScreenData("all") แล้วสรุปข้อมูลสำคัญที่ปรากฏบนหน้าจอตอนนี้ให้ฟังแบบชัดเจน พร้อมบอกว่าช่วยกรอกหรือแก้ไขช่องไหนต่อได้บ้างค่ะ (ห้ามพูดชื่อไฟล์โค้ด)';
sendPeaVoiceQuickTopic(prompt,false);
}).catch(()=>{});
}
function maybePerformPendingGoAwaySwap(){
if(!pendingGoAwayReconnect || !isUserSessionActive)return;
if(pendingToolCallCount > 0 || isAiSpeakingNow || isServerTurnGenerating || isInteractionInProgress)return;
pendingGoAwayReconnect = false;
seamlessRenewCount++;
reconnectLiveSessionSeamlessly('goaway_idle_swap');
}
function sendClientTextPrompt(promptText){
const clean = stripCodeFilenamesForVoiceSpeech(promptText);
if(!clean)return;
turnInterruptionSeq++;
lastClientPromptInterruptAtMs = Date.now();
bargeInHoldUntilMs = 0;
stopVoiceAutoScroll();
stopAiAudioPlaybackImmediately();
if(!liveWs || liveWs.readyState !== WebSocket.OPEN || !isLiveConnected){
pendingTopicCueAfterConnect = clean;
return;
}
if(pendingToolCallCount > 0){
deferredClientPromptAfterTools = clean;
return;
}
deferredClientPromptAfterTools = '';
hasGreetedInSession = true;
try{
liveWs.send(JSON.stringify({
clientContent:{
turns:[{role:'user',parts:[{text:clean}]}],
turnComplete:true
}
}));
}catch(e){}
}
function buildAutoFullPresentationPrompt(){
const acc = getVoiceAccessProfile();
const scopeLabel = getVoiceScopeDisplayLabel();
if(acc.isTechPage){
const viewerClause = acc.isReadOnlyViewer
?'โดยย้ำว่าเป็นโหมดผู้สำรวจ (ดูข้อมูลอย่างเดียว) จึงไม่อธิบายปุ่มแก้ไขหรือส่งผลปิดงานจริง'
:'โดยอธิบายตามสิทธิ์ของช่างภาคสนามจริง และงดพูดชื่อไฟล์โค้ดทุกชนิด';
return[
`สวัสดีค่ะน้องพีอา ช่วยพรีเซนต์แนะนำการใช้งาน "หน้าปฏิบัติงานช่างภาคสนาม" ของ "${scopeLabel}" ให้ชมครบทุกส่วนที่มีบนหน้านี้หน่อยค่ะ (${viewerClause})`,
`กติกาสำคัญ: ให้เรียกเครื่องมือทีละ 1 คำสั่ง แล้วพูดบรรยายสั้นๆ ให้ผู้ชมเห็นหน้าจอก่อนเรียกคำสั่งถัดไป ห้ามรวบหลายคำสั่งพร้อมกันในครั้งเดียว และห้ามพูดชื่อไฟล์โค้ดเด็ดขาด ตามลำดับนี้:`,
`1) ดึงข้อมูลภาคสนามจริงด้วย getBranchLiveSummary แล้วทักทายเปิดงาน`,
`2) เปิดแท็บรายการใบงานช่างด้วย navigateAppScreen("tech_dispatch") แนะนำกระดานใบงานเรียลไทม์แยกสีความเร่งด่วน ระบบติดตามงานไฟฟ้า 4 ประเภท ตารางเวรประจำกะ ปุ่มจุดเสี่ยงลาดตระเวนสาย ระบบส่งมอบงานกะ พิกัดนำทาง GPS โหมดประหยัดแบต GPS คลังพัสดุสนาม กฟภ. แท็บหนังสือยินยอมชดใช้ค่าเสียหาย AI สแกนบัตรประชาชน และการปิดงานหน้างานตามสิทธิ์`,
`3) เปิดแท็บแผนที่ผังสายส่งสกาด้าด้วย navigateAppScreen("scada_map") แนะนำผังวงจรแยกสีอัตโนมัติ ตัวกรองเฟสสายส่ง ที่ปรึกษาสับพ่วง Tie Advisor เรดาร์ฝนสดซ้อนทับผังสายส่ง การตรวจความต่อเนื่องเฟสและลำดับฟิวส์ ระบบโทรกลุ่มออนไลน์ทะลุ 4G/5G แผนที่ออฟไลน์ และมาตรฐานความปลอดภัย Zero Accident ทั้งป้ายล็อก LOTO เตือนไฟย้อนกลับ Solar/ผู้ใช้ไฟวิกฤต และเช็กลิสต์ KYT 30 วินาทีพร้อม AI ตรวจชุด PPE`,
`4) สาธิตชี้เป้าพิกัดสงสัยฟอลต์บนผังจำลองด้วย demoScadaFaultSearch(ระยะ 4.2 กม. กระแส 1850 แอมป์)`,
`5) สาธิตซ้อมปลดสวิตช์ตัดตอนกั้นโซนฟอลต์ด้วย demoScadaSwitchSimulation("open_switch") แล้วพูดอธิบายก่อน`,
`6) สาธิตซ้อมสับสวิตช์พ่วงจ่ายไฟย้อนช่วยในโหมดจำลองด้วย demoScadaSwitchSimulation("close_switch")`,
`7) เปิดตารางปฏิทินแผนงานบำรุงรักษา PM ด้วย demoPmOutageRadarStep("open_calendar") แนะนำตารางแผนดับไฟล่วงหน้า สถานะเตรียมการดับไฟและการแจ้งเตือนพุช`,
`8) ปิดท้ายด้วยแผนที่เรดาร์พื้นที่ไฟดับสำหรับประชาชน demoPmOutageRadarStep("open_public_radar")`
].join(' ');
}
const mainViewerClause = acc.isReadOnlyViewer
?'โดยบรรยายในมุมมองผู้สำรวจ (ดูข้อมูลอย่างเดียว) ไม่ชวนกดบันทึกหรือแก้ไขข้อมูลจริง'
:'';
return[
`สวัสดีค่ะน้องพีอา ช่วยพรีเซนต์สาธิตระบบศูนย์สั่งการหลักของ "${scopeLabel}" แบบครบวงจรให้ผู้บริหารและทีมงานชมหน่อยค่ะ (งดพูดชื่อไฟล์โค้ดทุกชนิด) ${mainViewerClause}`,
`กติกาสำคัญ: ให้เรียกเครื่องมือสลับหน้าจอทีละ 1 คำสั่ง แล้วพูดบรรยายสั้นๆ ให้ผู้ชมเห็นหน้าจอนั้นชัดเจนก่อนเรียกคำสั่งถัดไป ห้ามรวบหลายคำสั่งพร้อมกันในรอบเดียว และห้ามข้ามขั้นตอนใดเลย ตามลำดับดังนี้:`,
`1) ดึงข้อมูลจริงด้วย getBranchLiveSummary แล้วทักทายเปิดงานอย่างน่าประทับใจ`,
`2) เปิดแท็บ 1 รายงานเหตุสายส่งและหม้อแปลง ด้วย navigateAppScreen("fault_form") อธิบายการเลือกวงจรจากชื่อเบรกเกอร์สถานีต้นทาง CB และรีโคลสเซอร์ RC โดยตรง การเก็บกระแสลัดวงจร A/B/C/G อุปกรณ์สวิตช์ และดึงสภาพอากาศสด Rain Alarm`,
`3) เปิดแท็บ 2 รับแจ้งขัดข้อง ด้วย navigateAppScreen("outage_form") อธิบายตารางเวรแก้กระแสไฟฟ้าขัดข้องอัจฉริยะประจำกะที่ซิงค์รายชื่อ พนักงาน E/O พนักงานซ่อมไฟ และ ชชง. อัตโนมัติ อ่านไฟล์ตารางเวรทั้งเดือนด้วย AI ส่งรายงานเข้าไลน์ ช่องตรวจจับเลขสัญญาผู้ใช้ไฟ 12 หลักค้างจ่าย และกล่าวถึงระบบติดตามงานไฟฟ้า 4 ประเภทบนหัวแอป`,
`4) สาธิตแท็บ 3 คำนวณฟิวส์เมน 22kV ด้วย demoCalculate22kVFuse(160)`,
`5) เปิดแท็บ 4 แดชบอร์ดสถิติกราฟ ด้วย navigateAppScreen("dashboard_stats") พร้อมแนะนำการสร้างภาพอินโฟกราฟิกสรุปผู้บริหาร แท็บ 5 ใบรายงานเหตุการณ์ราชการ A4 แท็บ 6 หนังสือยินยอมชดใช้ค่าเสียหาย AI สแกนบัตรประชาชน ระบบวิทยุขอดับไฟฟ้า ร.29 เซ็นอนุมัติผ่าน LINE และการค้นหาครอบจักรวาล`,
`6) สาธิตค้นหาจุดฟอลต์บนผังสกาด้าจำลอง demoScadaFaultSearch(ระยะ 4.2 กม. กระแส 1850 แอมป์) พร้อมกล่าวถึงที่ปรึกษาสับพ่วง Tie Advisor เรดาร์ฝนสดซ้อนทับผังสายส่ง ระบบจุดเสี่ยงลาดตระเวน การตรวจความต่อเนื่องเฟสและลำดับฟิวส์ และระบบโทรกลุ่มออนไลน์ทะลุ 4G/5G`,
`7) สาธิตซ้อมปลดสวิตช์ตัดตอนกั้นโซนฟอลต์ด้วย demoScadaSwitchSimulation("open_switch") พร้อมกล่าวถึงมาตรฐานความปลอดภัยป้ายล็อก LOTO ระบบเตือนไฟย้อนกลับ Solar/ผู้ใช้ไฟวิกฤต และเช็กลิสต์ KYT 30 วินาทีก่อนปฏิบัติงาน`,
`8) สาธิตซ้อมสับสวิตช์พ่วงจ่ายไฟย้อนช่วยด้วย demoScadaSwitchSimulation("close_switch")`,
`9) เปิดปฏิทินแผนงานบำรุงรักษา PM ด้วย demoPmOutageRadarStep("open_calendar") อธิบายตารางวางแผนดับไฟล่วงหน้า ผูกอุปกรณ์ไฟดับหลายวงจร หน้าสรุปแผนส่ง LINE ที่แสดงสถานะเตรียมการดับไฟและแจ้งหน้างาน ร่างประกาศส่งไลน์และเฟซบุ๊ก และการแจ้งเตือนล่วงหน้า (ห้ามข้ามขั้นตอนนี้เด็ดขาด)`,
`10) ปิดท้ายด้วยการเปิดหน้าเรดาร์ตรวจสอบไฟดับสำหรับประชาชน demoPmOutageRadarStep("open_public_radar")`
].join(' ');
}
function buildInitialGreetingCuePrompt(){
const acc = getVoiceAccessProfile();
const scope = getVoiceScopeDisplayLabel();
if(acc.isTechPage){
if(acc.isReadOnlyViewer){
return `ทักทายสั้นๆ แนะนำตัวว่าเป็นน้องพีอา ผู้ช่วยเสียงสดประจำหน้าปฏิบัติงานช่างภาคสนามของ ${scope} (โหมดผู้สำรวจ ดูข้อมูลอย่างเดียว) พร้อมพาชมรายการใบงาน ผังสายส่ง และตอบคำถามภาพรวมระบบครบทุกฟังก์ชันทั้ง 9 หมวดค่ะ (ห้ามพูดชื่อไฟล์โค้ด)`;
}
return `ทักทายสั้นๆ แนะนำตัวว่าเป็นน้องพีอา ผู้ช่วยเสียงสดประจำหน้าปฏิบัติงานช่างภาคสนามของ ${scope} พร้อมช่วยจัดการกระดานใบงานช่าง ระบบติดตามงานไฟฟ้า ผังสายส่งสกาด้า ตารางแผนงาน PM หนังสือยินยอมชดใช้ค่าเสียหาย และอธิบายภาพรวมระบบครบทุกฟังก์ชันทั้ง 9 หมวดค่ะ (ห้ามพูดชื่อไฟล์โค้ด)`;
}
if(acc.isReadOnlyViewer){
return `ทักทายสั้นๆ แนะนำตัวว่าเป็นน้องพีอา ผู้ช่วยเสียงสดประจำศูนย์สั่งการ ${scope} (โหมดผู้สำรวจ ดูข้อมูลอย่างเดียว) พร้อมพาชมภาพรวมระบบครบทุกฟังก์ชันทั้ง 9 หมวดและสถิติค่ะ (ห้ามพูดชื่อไฟล์โค้ด)`;
}
return `ทักทายสั้นๆ แนะนำตัวว่าเป็นน้องพีอา ผู้ช่วยเสียงสดประจำศูนย์สั่งการ ${scope} พร้อมช่วยสั่งงาน บรรยายพรีเซนต์ และอธิบายภาพรวมระบบครบทุกฟังก์ชันทั้ง 9 หมวดค่ะ (ห้ามพูดชื่อไฟล์โค้ด)`;
}
function decodeRawWsFrameSync(rawData){
if(typeof rawData === 'string')return rawData;
if(rawData instanceof ArrayBuffer){
const bytes = new Uint8Array(rawData);
if(utf8Decoder)return utf8Decoder.decode(bytes);
let s = '';
for(let i = 0;i < bytes.length;i += 8192){
s += String.fromCharCode.apply(null,bytes.subarray(i,i + 8192));
}
return s;
}
return null;
}
function handleIncomingParsedMessage(msg,myEpoch,wsRef){
if(!msg || myEpoch !== sessionEpoch || wsRef._peaDisposed)return;
if(msg.setupComplete !== undefined){
isLiveConnected = true;
isLiveConnecting = false;
isReconnecting = false;
reconnectAttemptCount = 0;
updateVoiceDockStatusUI();
const nowSetupMs = Date.now();
const useLegacyMediaChunks = isLegacy20LiveModel(activeConnectedModel);
while(handoverAudioRingBuffer.length > 0 && liveWs?.readyState === WebSocket.OPEN){
const item = handoverAudioRingBuffer.shift();
if(pendingAutoPresentAfterConnect || pendingTopicCueAfterConnect)continue;
if(!item)continue;
try{
if(typeof item === 'string'){
liveWs.send(item);
}else if(item.b64 &&(nowSetupMs - Number(item.ts || 0)<= 3500)){
const realtimeBody = useLegacyMediaChunks
?{mediaChunks:[{mimeType:'audio/pcm;rate=16000',data:item.b64}]}
:{audio:{mimeType:'audio/pcm;rate=16000',data:item.b64}};
liveWs.send(JSON.stringify({realtimeInput:realtimeBody}));
}
}catch(e){
break;
}
}
if(isScreenShareActive){
setTimeout(()=>{
if(isScreenShareActive && isLiveConnected && myEpoch === sessionEpoch){
captureAndSendScreenShareFrameOnce(true).catch(()=>{});
}
},120);
}
if(voiceSessionMode === 'interpreter'){
pendingAutoPresentAfterConnect = false;
pendingScreenSharePromptAfterConnect = false;
hasGreetedInSession = true;
if(pendingTopicCueAfterConnect){
const cue = pendingTopicCueAfterConnect;
pendingTopicCueAfterConnect = '';
setTimeout(()=> sendClientTextPrompt(cue),180);
}else{
const cfg = getInterpreterPairConfig(interpreterPairId);
safeToast(`🌐 โหมดล่ามสดพร้อมแล้ว (${cfg.flag} ${cfg.shortCode}) พูดได้ทันทีค่ะ`);
}
return;
}
if(pendingAutoPresentAfterConnect){
pendingAutoPresentAfterConnect = false;
pendingTopicCueAfterConnect = '';
pendingScreenSharePromptAfterConnect = false;
hasGreetedInSession = true;
setDockMinimized(true);
setTimeout(()=> sendClientTextPrompt(buildAutoFullPresentationPrompt()),220);
}else if(pendingTopicCueAfterConnect){
const cue = pendingTopicCueAfterConnect;
pendingTopicCueAfterConnect = '';
pendingScreenSharePromptAfterConnect = false;
hasGreetedInSession = true;
setTimeout(()=> sendClientTextPrompt(cue),200);
}else if(pendingScreenSharePromptAfterConnect && isScreenShareActive){
pendingScreenSharePromptAfterConnect = false;
hasGreetedInSession = true;
setTimeout(()=>{
if(isLiveConnected && myEpoch === sessionEpoch && isScreenShareActive){
sendClientTextPrompt(buildScreenShareReadyCuePrompt());
}
},260);
}else if(!hasGreetedInSession && seamlessRenewCount === 0 && !loadValidResumptionState(activeConnectedModel)){
hasGreetedInSession = true;
setTimeout(()=>{
if(isLiveConnected && myEpoch === sessionEpoch){
sendClientTextPrompt(isScreenShareActive?buildScreenShareReadyCuePrompt():buildInitialGreetingCuePrompt());
}
},220);
}
return;
}
if(msg.error){
const errMsg = String(msg.error?.message || msg.error?.status || JSON.stringify(msg.error));
const errCode = Number(msg.error?.code || 0);
isServerTurnGenerating = false;
isInteractionInProgress = false;
bargeInHoldUntilMs = 0;
updateVoiceDockStatusUI();
const cls = classifyWsServerErrorReason(errMsg);
if(cls.isInvalidKey || errCode === 401 || errCode === 403){
stopPeaLiveVoiceSession(true);
safeToast('❌ Gemini API Key ไม่ถูกต้องหรือถูกจำกัดสิทธิ์');
openKeySetupModalFallback();
return;
}
if(errCode >= 500 || /internal|unavailable|deadline|session|expired|goaway/i.test(errMsg)){
reconnectLiveSessionSeamlessly('mid_session_server_error');
return;
}
if(pendingToolCallCount === 0 && deferredClientPromptAfterTools && isLiveConnected && liveWs?.readyState === WebSocket.OPEN){
const nextPrompt = deferredClientPromptAfterTools;
deferredClientPromptAfterTools = '';
setTimeout(()=>{
if(myEpoch === sessionEpoch && isUserSessionActive){
sendClientTextPrompt(nextPrompt);
}
},80);
}
return;
}
if(msg.sessionResumptionUpdate){
const upd = msg.sessionResumptionUpdate;
if(upd.newHandle && upd.resumable !== false){
saveResumptionHandleState(upd.newHandle,activeConnectedModel);
}
}
if(msg.goAway){
pendingGoAwayReconnect = true;
if(goAwaySwapTimer)clearTimeout(goAwaySwapTimer);
goAwaySwapTimer = setTimeout(()=>{
if(pendingGoAwayReconnect && isUserSessionActive){
pendingGoAwayReconnect = false;
reconnectLiveSessionSeamlessly('goaway_deadline');
}
},6500);
maybePerformPendingGoAwaySwap();
}
if(msg.toolCallCancellation){
turnInterruptionSeq++;
stopVoiceAutoScroll();
if(Array.isArray(msg.toolCallCancellation.ids)){
msg.toolCallCancellation.ids.forEach(cid =>{
if(cid)cancelledToolCallIds.add(String(cid));
});
if(cancelledToolCallIds.size > 200){
const first = cancelledToolCallIds.values().next().value;
if(first)cancelledToolCallIds.delete(first);
}
}
}
if(msg.toolCall && Array.isArray(msg.toolCall.functionCalls)){
const calls = msg.toolCall.functionCalls;
if(calls.some(c => c && c.name === 'fillSubWindowForm')){
txLiveTurnHadFillCall = true;
}
const callInterruptSnapshot = turnInterruptionSeq;
bargeInHoldUntilMs = 0;
if(myEpoch === sessionEpoch){
pendingToolCallCount += calls.length;
updateVoiceDockStatusUI();
}
toolCallChain = toolCallChain.then(async()=>{
const responses =[];
let executedVisualCountInBatch = 0;
try{
for(const fc of calls){
if(myEpoch !== sessionEpoch)return;
if(fc.id && cancelledToolCallIds.has(String(fc.id))){
cancelledToolCallIds.delete(String(fc.id));
continue;
}
const isVisualTool = PRESENTATION_SYNC_TOOLS.has(fc.name);
if(isVisualTool){
await waitForAudioPlaybackDrainBeforeVisualSwitch(myEpoch,callInterruptSnapshot,fc.id);
}
if(isVisualTool && executedVisualCountInBatch > 0){
for(let w = 0;w < 20;w++){
if(myEpoch !== sessionEpoch ||(fc.id && cancelledToolCallIds.has(String(fc.id))))break;
if(callInterruptSnapshot !== turnInterruptionSeq &&
(Date.now()- lastUserSpeechAtMs < POST_TURN_BARGE_WINDOW_MS ||
Date.now()- lastClientPromptInterruptAtMs < POST_TURN_BARGE_WINDOW_MS ||
deferredClientPromptAfterTools ||
pendingTopicCueAfterConnect))break;
await new Promise(r => setTimeout(r,140));
}
}
const interruptedByUser = callInterruptSnapshot !== turnInterruptionSeq &&
(Date.now()- lastUserSpeechAtMs < POST_TURN_BARGE_WINDOW_MS ||
Date.now()- lastClientPromptInterruptAtMs < POST_TURN_BARGE_WINDOW_MS ||
deferredClientPromptAfterTools ||
pendingTopicCueAfterConnect);
if(isVisualTool && interruptedByUser){
responses.push({id:fc.id,name:fc.name,result:{skipped:true,reason:'user_interrupted',activeScreenNow:detectCurrentVisibleScreenState()}});
continue;
}
const res = await executeVoiceToolCall(fc.name,fc.args ||{});
if(isVisualTool)executedVisualCountInBatch++;
if(fc.id && cancelledToolCallIds.has(String(fc.id))){
cancelledToolCallIds.delete(String(fc.id));
continue;
}
responses.push({id:fc.id,name:fc.name,result:res});
}
if(myEpoch === sessionEpoch && liveWs && liveWs.readyState === WebSocket.OPEN && responses.length > 0){
bargeInHoldUntilMs = 0;
const useAsyncSched = isExtendedThinkingLiveModel(activeConnectedModel);
liveWs.send(JSON.stringify({
toolResponse:{
functionResponses:responses.map(r => Object.assign({
id:r.id,
name:r.name,
response:{result:sanitizePayloadCodeNamesForVoice(r.result)}
},useAsyncSched?{scheduling:'WHEN_IDLE'}:{}))
}
}));
}
}finally{
if(myEpoch === sessionEpoch){
pendingToolCallCount = Math.max(0,pendingToolCallCount - calls.length);
updateVoiceDockStatusUI();
if(pendingToolCallCount === 0 && deferredClientPromptAfterTools && isLiveConnected && liveWs?.readyState === WebSocket.OPEN){
const nextPrompt = deferredClientPromptAfterTools;
deferredClientPromptAfterTools = '';
setTimeout(()=>{
if(myEpoch === sessionEpoch && isUserSessionActive){
sendClientTextPrompt(nextPrompt);
}
},60);
}else{
maybePerformPendingGoAwaySwap();
}
}
}
}).catch(()=>{});
}
if(msg.serverContent){
const sc = msg.serverContent;
if(voiceSessionMode === 'interpreter'){
const inTxt = sc.inputTranscription?.text;
if(typeof inTxt === 'string' && inTxt.trim()){
appendInterpreterSubtitleChunk('user',inTxt);
}
const outTxt = sc.outputTranscription?.text;
if(typeof outTxt === 'string' && outTxt.trim()){
appendInterpreterSubtitleChunk('ai',outTxt);
}
}else{
const inTxt = sc.inputTranscription?.text;
if(typeof inTxt === 'string' && inTxt){
const curAcc = getVoiceAccessProfile();
if(curAcc.isTxLoadPage && !curAcc.isReadOnlyViewer){
suppressRedundantTxFillToolUntilMs = 0;
txLiveTurnInputTranscript =(txLiveTurnInputTranscript + ' ' + inTxt).replace(/\s+/g,' ').trim();
}
}
}
if(sc.interactionStatus){
const stUpper = String(sc.interactionStatus).toUpperCase();
isInteractionInProgress = stUpper === 'IN_PROGRESS';
if(stUpper === 'IDLE'){
isServerTurnGenerating = false;
maybePerformPendingGoAwaySwap();
}
}
if(sc.interrupted){
turnInterruptionSeq++;
bargeInHoldUntilMs = 0;
isServerTurnGenerating = false;
isInteractionInProgress = false;
txLiveTurnInputTranscript = '';
txLiveTurnHadFillCall = false;
suppressRedundantTxFillToolUntilMs = 0;
if(voiceSessionMode === 'interpreter')finalizeInterpreterSubtitleTurns();
stopAiAudioPlaybackImmediately();
stopVoiceAutoScroll();
return;
}
if(sc.modelTurn && Array.isArray(sc.modelTurn.parts)){
isServerTurnGenerating = true;
for(const part of sc.modelTurn.parts){
const inl = part?.inlineData;
if(inl?.data && String(inl.mimeType || '').startsWith('audio/pcm')){
const rateMatch = String(inl.mimeType || '').match(/rate=(\d+)/i);
const rate = rateMatch?parseInt(rateMatch[1],10):24000;
scheduleAiPcmChunk(inl.data,rate || 24000);
}
}
}
if(sc.turnComplete){
const completedTxSpoken = txLiveTurnInputTranscript.trim();
const hadTxFillCall = txLiveTurnHadFillCall;
txLiveTurnInputTranscript = '';
txLiveTurnHadFillCall = false;
suppressRedundantTxFillToolUntilMs = 0;
if(!hadTxFillCall && completedTxSpoken && voiceSessionMode !== 'interpreter'){
const curAcc = getVoiceAccessProfile();
if(curAcc.isTxLoadPage && !curAcc.isReadOnlyViewer && window.PeaTxLoadFormApi && window.PeaTxLoadAiAssist){
const isPureQuestion = /(?:คืออะไร|เท่าไหร่|กี่แอมป์|กี่โวลต์|กี่วงจร|ยังไง|อย่างไร|อธิบาย|\?)/.test(completedTxSpoken);
if(!isPureQuestion){
const bareSlot = detectPendingTxFieldSlotFromBarePrompt(completedTxSpoken);
if(bareSlot){
txPendingFieldSlot = bareSlot;
}else{
let effectiveSpokenCmd = completedTxSpoken;
if(txPendingFieldSlot && txPendingFieldSlot.expiresAt > Date.now()){
const directCheck = window.PeaTxLoadAiAssist.parseTxLoadThaiCommandToPatch(completedTxSpoken,window.PeaTxLoadFormApi.getSnapshot?.());
if(!directCheck || Object.keys(directCheck).length === 0){
effectiveSpokenCmd = `${txPendingFieldSlot.prefix} ${completedTxSpoken}`;
}
}
const autoPatch = window.PeaTxLoadAiAssist.parseTxLoadThaiCommandToPatch(effectiveSpokenCmd,window.PeaTxLoadFormApi.getSnapshot?.());
if(autoPatch && Object.keys(autoPatch).length > 0){
txPendingFieldSlot = null;
window.PeaTxLoadFormApi.applyPatch?.(autoPatch,{sourceBadge:'🎙️ กรอกอัตโนมัติจากเสียงสด'});
}
}
}
}
}
isServerTurnGenerating = false;
bargeInHoldUntilMs = 0;
if(voiceSessionMode === 'interpreter')finalizeInterpreterSubtitleTurns();
if(activePlaybackSources.size === 0){
isAiSpeakingNow = false;
serverTurnCompletedWhilePlaying = false;
updateVoiceDockStatusUI();
if(!isInteractionInProgress){
maybePerformPendingGoAwaySwap();
}
}else{
serverTurnCompletedWhilePlaying = true;
}
}
}
}
function connectSingleModelAttempt(apiKey,modelName,myEpoch,attemptOpts ={}){
return new Promise((resolve,reject)=>{
const keyTag = String(apiKey || '').slice(-10);
const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(apiKey)}`;
const ws = new WebSocket(wsUrl);
ws.binaryType = 'arraybuffer';
let settled = false;
const setupTimeout = setTimeout(()=>{
if(!settled){
settled = true;
disposeWebSocketCleanly(ws,'setup_timeout');
reject(new Error(`หมดเวลาเชื่อมต่อโมเดล ${modelName}`));
}
},9000);
ws.onopen =()=>{
if(myEpoch !== sessionEpoch || ws._peaDisposed){
clearTimeout(setupTimeout);
disposeWebSocketCleanly(ws,'stale_epoch');
return;
}
const isInterpreter = voiceSessionMode === 'interpreter';
const isExtThinking = !isInterpreter && isExtendedThinkingLiveModel(modelName);
const rawTools = isInterpreter?[]:buildVoiceToolsDeclaration();
const setupTools = isExtThinking
?rawTools.map(group => Object.assign({},group,{
functionDeclarations:(group.functionDeclarations ||[]).map(decl => Object.assign({},decl,{behavior:'NON_BLOCKING'}))
}))
:rawTools;
const genCfg ={
responseModalities:['AUDIO'],
speechConfig:{
voiceConfig:{
prebuiltVoiceConfig:{voiceName:selectedFemaleVoice}
}
}
};
if(isExtThinking){
genCfg.thinkingConfig ={thinkingLevel:'LOW'};
}
const setupObj ={
model:modelName,
generationConfig:genCfg,
systemInstruction:{
parts:[{text:isInterpreter?buildPeaInterpreterSystemInstruction():buildPeaSystemInstruction()}]
}
};
if(!isInterpreter && setupTools.length > 0){
setupObj.tools = setupTools;
}
if(!isLegacy20LiveModel(modelName)){
if(!attemptOpts.disableTranscription &&(isInterpreter || getVoiceAccessProfile().isTxLoadPage)){
setupObj.inputAudioTranscription ={};
if(isInterpreter){
setupObj.outputAudioTranscription ={};
}
}
setupObj.contextWindowCompression ={slidingWindow:{}};
const resume = loadValidResumptionState(modelName);
setupObj.sessionResumption = resume?.handle?{handle:resume.handle}:{};
}
try{
ws.send(JSON.stringify({setup:setupObj}));
}catch(err){
clearTimeout(setupTimeout);
settled = true;
reject(err);
}
};
const processTextFrame =(textJson)=>{
if(!textJson || myEpoch !== sessionEpoch || ws._peaDisposed)return;
let msg = null;
try{msg = JSON.parse(textJson);}catch(e){return;}
if(!msg)return;
if(msg.error){
const errMsg = String(msg.error.message || JSON.stringify(msg.error));
if(!settled){
settled = true;
clearTimeout(setupTimeout);
disposeWebSocketCleanly(ws,'setup_server_error');
const err = new Error(errMsg);
err.wsReason = errMsg;
reject(err);
return;
}
}
if(!settled && msg.setupComplete !== undefined){
settled = true;
clearTimeout(setupTimeout);
liveWs = ws;
activeConnectedModel = modelName;
resolve(ws);
}
if(settled || msg.sessionResumptionUpdate){
handleIncomingParsedMessage(msg,myEpoch,ws);
}
};
let pendingBlobCount = 0;
ws.onmessage =(ev)=>{
if(myEpoch !== sessionEpoch || ws._peaDisposed)return;
const syncText = pendingBlobCount === 0?decodeRawWsFrameSync(ev.data):null;
if(syncText !== null){
processTextFrame(syncText);
return;
}
pendingBlobCount++;
wsMessageChain = wsMessageChain.then(async()=>{
try{
if(myEpoch !== sessionEpoch || ws._peaDisposed)return;
const direct = decodeRawWsFrameSync(ev.data);
if(direct !== null){
processTextFrame(direct);
return;
}
if(ev.data instanceof Blob){
const buf = await ev.data.arrayBuffer();
if(myEpoch !== sessionEpoch || ws._peaDisposed)return;
processTextFrame(decodeRawWsFrameSync(buf));
}
}finally{
pendingBlobCount = Math.max(0,pendingBlobCount - 1);
}
}).catch(()=>{});
};
ws.onerror =()=>{
if(!settled){
settled = true;
clearTimeout(setupTimeout);
disposeWebSocketCleanly(ws,'ws_error');
reject(new Error(`เชื่อมต่อ WebSocket ไม่สำเร็จ (${modelName})`));
}
};
ws.onclose =(ev)=>{
clearTimeout(setupTimeout);
const reasonStr = String(ev?.reason || '');
const cls = classifyWsServerErrorReason(reasonStr);
if(cls.isModelNotFound){
unsupportedLiveModels.add(`${keyTag}:${modelName}`);
}
if(!settled){
settled = true;
const err = new Error(reasonStr || `ปิดการเชื่อมต่อ (${ev?.code || 0})`);
err.wsCloseCode = ev?.code;
err.wsReason = reasonStr;
reject(err);
return;
}
if(ws._peaDisposed || myEpoch !== sessionEpoch || !isUserSessionActive)return;
isLiveConnected = false;
isServerTurnGenerating = false;
isInteractionInProgress = false;
bargeInHoldUntilMs = 0;
updateVoiceDockStatusUI();
if(cls.isInvalidKey){
stopPeaLiveVoiceSession(true);
safeToast('❌ Gemini API Key ไม่ถูกต้องหรือหมดอายุ กรุณาตรวจสอบคีย์ประจำกลุ่ม');
openKeySetupModalFallback();
return;
}
if(/session.*not.*found|invalid.*handle|resumption/i.test(reasonStr)){
clearResumptionHandleState();
}
reconnectLiveSessionSeamlessly('unexpected_close');
};
});
}
function reconnectLiveSessionSeamlessly(reason = 'auto'){
if(!isUserSessionActive)return;
if(reconnectTimer){
clearTimeout(reconnectTimer);
reconnectTimer = null;
}
if(goAwaySwapTimer){
clearTimeout(goAwaySwapTimer);
goAwaySwapTimer = null;
}
pendingGoAwayReconnect = false;
if(reconnectAttemptCount >= MAX_AUTO_RECONNECT_ATTEMPTS || navigator.onLine === false){
activateAutoLowDataFallback(navigator.onLine === false?'offline':'ws_unstable');
return;
}
if(liveWs){
disposeWebSocketCleanly(liveWs,`reconnect_${reason}`);
liveWs = null;
}
sessionEpoch++;
const nextEpoch = sessionEpoch;
if(deferredClientPromptAfterTools && !pendingTopicCueAfterConnect){
pendingTopicCueAfterConnect = deferredClientPromptAfterTools;
}
deferredClientPromptAfterTools = '';
pendingToolCallCount = 0;
isServerTurnGenerating = false;
isInteractionInProgress = false;
bargeInHoldUntilMs = 0;
txLiveTurnInputTranscript = '';
txLiveTurnHadFillCall = false;
suppressRedundantTxFillToolUntilMs = 0;
cancelledToolCallIds.clear();
reconnectAttemptCount++;
isReconnecting = true;
isLiveConnected = false;
isLiveConnecting = false;
updateVoiceDockStatusUI();
const baseDelay = reason.startsWith('goaway')
?120
:Math.min(5000,600 * Math.pow(1.65,reconnectAttemptCount - 1));
const waitMs = navigator.onLine === false?Math.max(2500,baseDelay):baseDelay;
reconnectTimer = setTimeout(()=>{
reconnectTimer = null;
if(!isUserSessionActive || nextEpoch !== sessionEpoch)return;
const apiKey = getGroupApiKey();
if(!apiKey){
stopPeaLiveVoiceSession(true);
return;
}
openLiveSessionWithFailover(apiKey,nextEpoch).catch((err)=>{
if(!isUserSessionActive || nextEpoch !== sessionEpoch)return;
if(err?.isInvalidKey)return;
reconnectLiveSessionSeamlessly('retry_after_fail');
});
},waitMs);
}
async function openLiveSessionWithFailover(apiKey,myEpoch){
isLiveConnecting = true;
updateVoiceDockStatusUI();
const keyTag = String(apiKey || '').slice(-10);
const candidates = await resolveLiveModelsForKey(apiKey);
let lastErr = null;
for(const modelName of candidates){
if(myEpoch !== sessionEpoch || !isUserSessionActive)return;
try{
if(liveWs)disposeWebSocketCleanly(liveWs,'switching_model');
await connectSingleModelAttempt(apiKey,modelName,myEpoch);
return;
}catch(err){
lastErr = err;
const cls = classifyWsServerErrorReason(err?.wsReason || err?.message || '');
if(cls.isInvalidKey || err?.isInvalidKey){
stopPeaLiveVoiceSession(true);
safeToast('❌ Gemini API Key ไม่ถูกต้องหรือถูกจำกัดสิทธิ์');
openKeySetupModalFallback();
err.isInvalidKey = true;
throw err;
}
if(cls.isModelNotFound){
unsupportedLiveModels.add(`${keyTag}:${modelName}`);
continue;
}
if(/resumption|handle/i.test(String(err?.wsReason || ''))){
clearResumptionHandleState();
try{
await connectSingleModelAttempt(apiKey,modelName,myEpoch);
return;
}catch(e2){
lastErr = e2;
}
}
if((voiceSessionMode === 'interpreter' || getVoiceAccessProfile().isTxLoadPage) && /transcription|invalid argument/i.test(String(err?.wsReason || err?.message || ''))){
try{
await connectSingleModelAttempt(apiKey,modelName,myEpoch,{disableTranscription:true});
return;
}catch(e3){
lastErr = e3;
}
}
}
}
isLiveConnecting = false;
updateVoiceDockStatusUI();
throw lastErr || new Error('ไม่พบโมเดล Gemini Live ที่พร้อมใช้งานในขณะนี้');
}
async function startPeaLiveVoiceSession(options ={}){
if(!isLoggedIn()){
safeToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานผู้ช่วยเสียงสดค่ะ');
return;
}
const acc = getVoiceAccessProfile();
if(!acc.canAccessCurrentPage){
safeToast('🔒 บัญชีช่างเทคนิคมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่างภาคสนามเท่านั้นค่ะ');
return;
}
const netCondAtStart = getEffectiveLowDataNetworkState();
if(voiceSessionMode !== 'interpreter' && netCondAtStart.shouldUseLowDataMode && !options.forceLiveWs){
if(options.initialTopic){
await dispatchPeaOfflineOrLowDataCommand(String(options.initialTopic));
return;
}
setDockMinimized(false);
const offlineApi = await ensureOfflineVoiceAssistLoaded();
if(offlineApi && offlineApi.isSpeechRecognitionSupported(window) && !netCondAtStart.isOffline){
togglePeaVoicePushToTalk();
}else{
const helpMsg = offlineApi
?offlineApi.buildOfflineHelpReplyTh({
isTechPage:acc.isTechPage,
isTxLoadPage:acc.isTxLoadPage
})
:'ขณะนี้อยู่ในโหมดประหยัดเน็ต/ออฟไลน์ พิมพ์คำสั่งในช่องข้อความด้านล่างเพื่อสั่งงานในเครื่องได้ทันทีค่ะ';
renderPeaOfflineReplyBox(helpMsg,netCondAtStart.isOffline?'📴 โหมดออฟไลน์ในเครื่อง':'📶 โหมดประหยัดเน็ต');
const inpEl = document.getElementById('peaVoiceTextPromptInput');
try{inpEl?.focus();}catch(e){}
}
return;
}
const apiKey = getGroupApiKey();
if(!apiKey){
if(voiceSessionMode !== 'interpreter'){
setDockMinimized(false);
renderPeaOfflineReplyBox(
'ยังไม่ได้ตั้งค่าคีย์คุยเสียงสด แต่สามารถพิมพ์คำสั่งหรือกด "🎙️ พูดสั่งประหยัดเน็ต" เพื่อสั่งเปิดหน้าจอ สรุปใบงาน ค้นหาหมุด คำนวณฟิวส์ หรือกรอกใบวัดโหลดในเครื่องได้ทันทีค่ะ',
'⚡ สั่งงานในเครื่องได้ทันที'
);
}
safeToast(`🔑 กรุณาตั้งค่า Gemini API Key ประจำกลุ่ม (${getActiveVoiceGroup()}) ก่อนเริ่มคุยเสียงสด (หรือสั่งงานผ่านช่องข้อความโหมดในเครื่องได้ทันทีค่ะ)`);
openKeySetupModalFallback();
return;
}
const gcState = window.__peaGroupCallState;
if(gcState && gcState.inCall && !gcState.isMuted){
safeToast('📞 สายโทรกลุ่มยังเปิดไมค์อยู่ เสียงพูดคุยกับ AI อาจดังเข้าห้องโทรกลุ่มด้วยค่ะ');
}
lastKnownGroupApiKey = apiKey;
lastKnownScopeLabel = getVoiceScopeDisplayLabel();
lastKnownUserRole = acc.role;
lastKnownPageKind = acc.pageKind;
lastKnownLoggedInState = true;
if(options.autoFullPresent){
pendingAutoPresentAfterConnect = true;
}else if(options.initialTopic){
pendingTopicCueAfterConnect = String(options.initialTopic);
}
if(isUserSessionActive &&(isLiveConnected || isLiveConnecting || isReconnecting)){
if(!isVoiceScreenWakeLockHeld()){
acquireVoiceScreenWakeLock('session_start').catch(()=>{});
}
if(isLiveConnected && liveWs && liveWs.readyState === WebSocket.OPEN){
if(pendingAutoPresentAfterConnect){
pendingAutoPresentAfterConnect = false;
setDockMinimized(true);
sendClientTextPrompt(buildAutoFullPresentationPrompt());
}else if(pendingTopicCueAfterConnect){
const t = pendingTopicCueAfterConnect;
pendingTopicCueAfterConnect = '';
sendClientTextPrompt(t);
}
}else if(pendingAutoPresentAfterConnect){
setDockMinimized(true);
}
return;
}
sessionEpoch++;
const myEpoch = sessionEpoch;
if(goAwaySwapTimer){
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
txLiveTurnInputTranscript = '';
txLiveTurnHadFillCall = false;
suppressRedundantTxFillToolUntilMs = 0;
cancelledToolCallIds.clear();
ensureOutputAudioContext();
acquireVoiceScreenWakeLock('session_start').catch(()=>{});
startFrozenAudioWatchdog();
updateVoiceDockStatusUI();
try{
await initMicrophonePipeline();
if(myEpoch !== sessionEpoch || !isUserSessionActive)return;
await openLiveSessionWithFailover(apiKey,myEpoch);
startVisualizerLoop();
}catch(err){
if(myEpoch === sessionEpoch){
stopPeaLiveVoiceSession(true);
if(!err?.isInvalidKey){
if(navigator.onLine === false || getEffectiveLowDataNetworkState().isWeakNetwork){
activateAutoLowDataFallback(navigator.onLine === false?'offline':'ws_unstable');
}else{
lowDataWsFailCount++;
if(lowDataWsFailCount >= 2){
activateAutoLowDataFallback('ws_unstable');
}else{
safeToast(`⚠️ เริ่มระบบเสียงสดไม่สำเร็จ: ${err?.message || 'กรุณาลองใหม่อีกครั้ง'}`);
}
}
}
}
}
}
function stopPeaLiveVoiceSession(silent = false){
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
txLiveTurnInputTranscript = '';
txLiveTurnHadFillCall = false;
txPendingFieldSlot = null;
suppressRedundantTxFillToolUntilMs = 0;
handoverAudioRingBuffer.length = 0;
cancelledToolCallIds.clear();
[reconnectTimer,restartSessionTimer,goAwaySwapTimer,playbackIdleWatchdogTimer].forEach(t =>{
if(t)clearTimeout(t);
});
if(frozenAudioCheckTimer)clearInterval(frozenAudioCheckTimer);
reconnectTimer = restartSessionTimer = goAwaySwapTimer = playbackIdleWatchdogTimer = frozenAudioCheckTimer = null;
stopVoiceAutoScroll();
stopAiAudioPlaybackImmediately();
teardownMicrophonePipeline();
stopPeaLiveScreenShare(true);
releaseVoiceScreenWakeLock();
if(liveWs){
disposeWebSocketCleanly(liveWs,'user_stopped');
liveWs = null;
}
if(visualizerAnimId){
cancelAnimationFrame(visualizerAnimId);
visualizerAnimId = null;
}
closePeaLivePublicRadarPreview();
if(!silent && openedSubToolModalByVoice){
closePeaVoiceSubToolModal();
}
closeVoiceOpenedPmDraftOnly();
if(openedPmCalendarByVoice){
openedPmCalendarByVoice = false;
const calModal = document.getElementById('pmCalendarModal');
if(calModal)calModal.style.zIndex = '';
window.closePmCalendarModal?.();
}
closeVoiceOpenedLeftDockIfNeeded();
finalizeInterpreterSubtitleTurns();
updateVoiceDockStatusUI();
if(!silent)safeToast(voiceSessionMode === 'interpreter'
?'🛑 หยุดโหมดล่ามแปลภาษาสดเรียบร้อยแล้วค่ะ'
:'🛑 จบการสนทนาเสียงสดและคืนค่าหน้าจอเรียบร้อยแล้วค่ะ');
}
function togglePeaLiveMicMute(){
if(!isUserSessionActive){
startPeaLiveVoiceSession();
return;
}
isMicMuted = !isMicMuted;
if(isMicMuted && liveWs && liveWs.readyState === WebSocket.OPEN && isLiveConnected && !isLegacy20LiveModel(activeConnectedModel)){
try{liveWs.send(JSON.stringify({realtimeInput:{audioStreamEnd:true}}));}catch(e){}
}
updateVoiceDockStatusUI();
safeToast(isMicMuted?'🔇 ปิดไมค์ชั่วคราว (น้องพีอายังบรรยายต่อได้ค่ะ)':'🎙️ เปิดไมค์รับเสียงพูดแล้วค่ะ');
}
function reconnectLiveSessionForConfigChange(toastMsg,reasonTag = 'config_switch'){
if(!isUserSessionActive)return;
const curKey = getGroupApiKey();
if(!curKey){
stopPeaLiveVoiceSession(false);
openKeySetupModalFallback();
return;
}
finalizeInterpreterSubtitleTurns();
if(toastMsg)safeToast(toastMsg);
if(reconnectTimer){clearTimeout(reconnectTimer);reconnectTimer = null;}
if(goAwaySwapTimer){clearTimeout(goAwaySwapTimer);goAwaySwapTimer = null;}
pendingGoAwayReconnect = false;
if(liveWs){disposeWebSocketCleanly(liveWs,reasonTag);liveWs = null;}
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
openLiveSessionWithFailover(curKey,currentEpoch).catch((err)=>{
if(isUserSessionActive && currentEpoch === sessionEpoch && !err?.isInvalidKey){
reconnectLiveSessionSeamlessly(`${reasonTag}_retry`);
}
});
}
function switchPeaFemaleVoice(voiceId){
if(!FEMALE_VOICE_PROFILES[voiceId]|| voiceId === selectedFemaleVoice)return;
selectedFemaleVoice = voiceId;
try{localStorage.setItem(VOICE_PREF_STORAGE_KEY,voiceId);}catch(e){}
clearResumptionHandleState();
updateVoiceDockStatusUI();
if(isUserSessionActive){
reconnectLiveSessionForConfigChange(`🌸 สลับเป็นเสียง ${FEMALE_VOICE_PROFILES[voiceId].label} กำลังเชื่อมต่อใหม่...`,'switch_voice');
}
}
function switchPeaVoiceSessionMode(modeId,options ={}){
const nextMode = normalizeVoiceSessionMode(modeId);
const changed = nextMode !== voiceSessionMode;
voiceSessionMode = nextMode;
try{localStorage.setItem(INTERPRETER_MODE_STORAGE_KEY,voiceSessionMode);}catch(e){}
if(nextMode === 'interpreter'){
finalizeInterpreterSubtitleTurns();
if(isScreenShareActive)stopPeaLiveScreenShare(true);
}
updateVoiceDockStatusUI();
renderPeaVoiceInterpreterTranscriptUI();
const cfg = getInterpreterPairConfig(interpreterPairId);
if(changed){
if(isUserSessionActive && !options.skipReconnect){
clearResumptionHandleState();
reconnectLiveSessionForConfigChange(
options.silent?'':(nextMode === 'interpreter'
?`🌐 สลับเข้าสู่โหมดล่ามสด (${cfg.flag} ${cfg.shortCode}) กำลังเชื่อมต่อใหม่...`
:'🌸 สลับกลับโหมดผู้ช่วยน้องพีอา กำลังเชื่อมต่อใหม่...'),
'switch_session_mode'
);
}else if(!options.silent){
safeToast(
nextMode === 'interpreter'
?`🌐 เปิดโหมดล่ามแปลภาษาสด (${cfg.labelTh}) แล้ว กดเริ่มล่ามสดได้เลยค่ะ`
:'🌸 สลับกลับโหมดผู้ช่วยน้องพีอาเรียบร้อยค่ะ'
);
}
}
}
function setPeaVoiceInterpreterPair(pairId,options ={}){
const nextPair = normalizeInterpreterPairId(pairId);
const changed = nextPair !== interpreterPairId;
interpreterPairId = nextPair;
try{localStorage.setItem(INTERPRETER_PAIR_STORAGE_KEY,interpreterPairId);}catch(e){}
updateVoiceDockStatusUI();
renderPeaVoiceInterpreterTranscriptUI();
const cfg = getInterpreterPairConfig(interpreterPairId);
if(changed && !options.skipReconnect){
if(isUserSessionActive && voiceSessionMode === 'interpreter'){
clearResumptionHandleState();
reconnectLiveSessionForConfigChange(options.silent?'':`🌐 เปลี่ยนคู่ภาษาล่ามเป็น ${cfg.labelTh} กำลังเชื่อมต่อใหม่...`,'switch_interp_pair');
}else if(!options.silent){
safeToast(`🌐 เลือกคู่ภาษาล่าม: ${cfg.labelTh}`);
}
}
}
function setPeaVoiceInterpreterDirection(dirId,options ={}){
const nextDir = normalizeInterpreterDirection(dirId);
const changed = nextDir !== interpreterDirection;
interpreterDirection = nextDir;
try{localStorage.setItem(INTERPRETER_DIR_STORAGE_KEY,interpreterDirection);}catch(e){}
updateVoiceDockStatusUI();
const cfg = getInterpreterPairConfig(interpreterPairId);
if(changed && !options.skipReconnect){
if(isUserSessionActive && voiceSessionMode === 'interpreter'){
clearResumptionHandleState();
reconnectLiveSessionForConfigChange(options.silent?'':`🔄 ปรับทิศทางแปลเป็น ${getInterpreterDirectionLabelTh(nextDir,cfg)} กำลังเชื่อมต่อใหม่...`,'switch_interp_dir');
}else if(!options.silent){
safeToast(`🔄 ทิศทางการแปล: ${getInterpreterDirectionLabelTh(nextDir,cfg)}`);
}
}
}
function canDispatchInterpreterLivePrompt(){
if(!isLoggedIn()){
safeToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานล่ามแปลภาษาสดค่ะ');
return false;
}
const acc = getVoiceAccessProfile();
if(!acc.canAccessCurrentPage){
safeToast('🔒 บัญชีช่างเทคนิคมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่างภาคสนามเท่านั้นค่ะ');
return false;
}
if(!getGroupApiKey()){
safeToast(`🔑 กรุณาตั้งค่า Gemini API Key ประจำกลุ่ม (${getActiveVoiceGroup()}) ก่อนใช้งานล่ามสดค่ะ`);
openKeySetupModalFallback();
return false;
}
return true;
}
function sendPeaVoiceInterpreterPhrase(phraseId){
const phrase = INTERPRETER_FIELD_PHRASES.find(p => p.id === phraseId);
if(!phrase)return;
if(!canDispatchInterpreterLivePrompt())return;
const prompt = buildInterpreterTextTranslatePrompt(phrase.textTh,interpreterPairId,'to_foreign');
const needsModeSwitch = voiceSessionMode !== 'interpreter';
if(needsModeSwitch){
pendingTopicCueAfterConnect = prompt;
switchPeaVoiceSessionMode('interpreter',{silent:true});
}
appendInterpreterSubtitleChunk('user',phrase.textTh);
finalizeInterpreterSubtitleTurns();
if(needsModeSwitch && isUserSessionActive){
return;
}
sendPeaVoiceQuickTopic(prompt,false);
}
function sendPeaVoiceQuickTopic(topicPrompt,minimizeAfter = true){
if(!isLoggedIn()){
safeToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานผู้ช่วยเสียงสดค่ะ');
return;
}
const acc = getVoiceAccessProfile();
if(!acc.canAccessCurrentPage){
safeToast('🔒 บัญชีช่างเทคนิคมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่างภาคสนามเท่านั้นค่ะ');
return;
}
if(minimizeAfter)setDockMinimized(true);
if(!isUserSessionActive){
startPeaLiveVoiceSession({initialTopic:topicPrompt});
return;
}
sendClientTextPrompt(topicPrompt);
}
function startPeaAutoFullPresentation(){
if(!isLoggedIn()){
safeToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานผู้ช่วยเสียงสดค่ะ');
return;
}
const acc = getVoiceAccessProfile();
if(!acc.canAccessCurrentPage){
safeToast('🔒 บัญชีช่างเทคนิคมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่างภาคสนามเท่านั้นค่ะ');
return;
}
setDockMinimized(true);
if(!isUserSessionActive || !isLiveConnected || !liveWs || liveWs.readyState !== WebSocket.OPEN){
startPeaLiveVoiceSession({autoFullPresent:true});
return;
}
sendClientTextPrompt(buildAutoFullPresentationPrompt());
}
function buildFocusedCurrentScreenPrompt(det,isManualSwitch = false){
const acc = getVoiceAccessProfile();
const viewerClause = acc.isReadOnlyViewer
?' (บรรยายในมุมมองผู้สำรวจ ดูข้อมูลอย่างเดียว ไม่ชวนกดบันทึกหรือแก้ไขข้อมูลจริง)'
:'';
const hiText = Array.isArray(det.visibleHighlights)&& det.visibleHighlights.length > 0
?` ข้อมูลจริงที่แสดงอยู่บนหน้าจอตอนนี้คือ: ${det.visibleHighlights.join(' | ')}.`
:'';
if(isManualSwitch){
return `ขณะนี้ผู้ใช้งานเพิ่งคลิกสลับหน้าจอด้วยตนเองมาเปิดดู "${det.screenLabelTh}" ค่ะ${hiText} ช่วยหยุดบทพูดหน้าเดิมแล้วเปลี่ยนมาบรรยายแนะนำเฉพาะหน้าจอ "${det.screenLabelTh}" ที่กำลังเปิดอยู่ตรงหน้านี้ให้สอดคล้องกับสายตาผู้ชมทันที โดยไม่ต้องสลับหนีไปหน้าอื่นและห้ามพูดชื่อไฟล์โค้ดค่ะ${viewerClause}`;
}
return `ขณะนี้ผู้ใช้งานกำลังเปิดดูหน้าจอ "${det.screenLabelTh}" อยู่ค่ะ${hiText} ช่วยเรียก getCurrentScreenState หรืออ้างอิงข้อมูลหน้าจอนี้ แล้วบรรยายพรีเซนต์จุดเด่นและวิธีใช้งานเฉพาะหน้าจอ "${det.screenLabelTh}" ที่เปิดอยู่ตรงหน้านี้ให้ตรงกับภาพบนจอ 100% โดยห้ามสลับหนีไปแท็บอื่นและห้ามพูดชื่อไฟล์โค้ดค่ะ${viewerClause}`;
}
function presentCurrentDetectedScreen(){
if(!isLoggedIn()){
safeToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานผู้ช่วยเสียงสดค่ะ');
return;
}
const acc = getVoiceAccessProfile();
if(!acc.canAccessCurrentPage){
safeToast('🔒 บัญชีช่างเทคนิคมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่างภาคสนามเท่านั้นค่ะ');
return;
}
const det = detectCurrentVisibleScreenState();
lastDetectedScreenId = det.screenId;
lastAutoSyncedScreenId = det.screenId;
updateVoiceDockScreenBadgeUI(det);
safeToast(`🎯 กำลังบรรยายหน้าจอปัจจุบัน: ${det.shortBadgeTh}`);
sendPeaVoiceQuickTopic(buildFocusedCurrentScreenPrompt(det,false),true);
}
function togglePeaVoiceAutoScreenSync(){
isAutoFollowScreenEnabled = !isAutoFollowScreenEnabled;
try{
localStorage.setItem(AUTO_SCREEN_SYNC_PREF_KEY,isAutoFollowScreenEnabled?'1':'0');
}catch(e){}
updateVoiceDockScreenBadgeUI();
safeToast(isAutoFollowScreenEnabled
?'👁️ เปิดซิงค์หน้าจออัตโนมัติ: คลิกเปิดหน้าไหน น้องพีอาจะบรรยายหน้านั้นตามทันทีค่ะ'
:'⏸️ ปิดซิงค์ตามการคลิกหน้าจออัตโนมัติชั่วคราวค่ะ');
}
function updateVoiceDockScreenBadgeUI(detectedOpt){
const det = detectedOpt || detectCurrentVisibleScreenState();
if(det && det.screenId){
lastDetectedScreenId = det.screenId;
}
const badgeEl = document.getElementById('peaVoiceDetectedScreenBadge');
if(badgeEl && det){
badgeEl.textContent = det.shortBadgeTh;
badgeEl.title = det.screenLabelTh;
}
const syncBtn = document.getElementById('peaVoiceAutoSyncToggleBtn');
if(syncBtn){
syncBtn.textContent = isAutoFollowScreenEnabled
?'👁️ ซิงค์ตามจออัตโนมัติ: เปิด'
:'⏸️ ซิงค์ตามจออัตโนมัติ: ปิด';
syncBtn.setAttribute('aria-pressed',isAutoFollowScreenEnabled?'true':'false');
syncBtn.className = isAutoFollowScreenEnabled
?'px-2.5 py-1.5 rounded-xl text-[10px] font-extrabold bg-cyan-500/25 hover:bg-cyan-500/35 text-cyan-100 border border-cyan-300/45 transition shrink-0'
:'px-2.5 py-1.5 rounded-xl text-[10px] font-bold bg-white/10 hover:bg-white/20 text-slate-300 border border-white/15 transition shrink-0';
}
}
function evaluateDetectedScreenChange(fromTrustedUserAction = false){
if(voiceSessionMode === 'interpreter')return;
const prevScreenId = lastDetectedScreenId;
const det = detectCurrentVisibleScreenState();
updateVoiceDockScreenBadgeUI(det);
if(!prevScreenId){
lastAutoSyncedScreenId = det.screenId;
return;
}
if(det.screenId === prevScreenId && det.screenId === lastAutoSyncedScreenId){
return;
}
const now = Date.now();
const userInitiatedRecently = fromTrustedUserAction ||(now - lastTrustedUserOutsideDockAtMs < 1800);
if(!isAutoFollowScreenEnabled || !isUserSessionActive || !isLiveConnected)return;
if(isProgrammaticVoiceNavInProgress || pendingToolCallCount > 0)return;
if(now - lastProgrammaticNavAtMs < 1800)return;
if(!userInitiatedRecently)return;
if(manualScreenSyncTimer)clearTimeout(manualScreenSyncTimer);
manualScreenSyncTimer = setTimeout(()=>{
manualScreenSyncTimer = null;
if(!isAutoFollowScreenEnabled || !isUserSessionActive || !isLiveConnected)return;
if(isProgrammaticVoiceNavInProgress || pendingToolCallCount > 0)return;
if(Date.now()- lastProgrammaticNavAtMs < 1800)return;
const latest = detectCurrentVisibleScreenState();
updateVoiceDockScreenBadgeUI(latest);
if(!latest.screenId || latest.screenId === lastAutoSyncedScreenId)return;
lastAutoSyncedScreenId = latest.screenId;
safeToast(`👁️ ซิงค์บทบรรยายตามหน้าจอ: ${latest.shortBadgeTh}`);
sendClientTextPrompt(buildFocusedCurrentScreenPrompt(latest,true));
},720);
}
const VOICE_DOCK_POS_STORAGE_KEY = 'elec_pea_voice_dock_pos_v1';
function loadSavedVoiceDockPos(){
try{
const raw = rawGet(VOICE_DOCK_POS_STORAGE_KEY);
if(!raw)return null;
const parsed = JSON.parse(raw);
const rightPx = Number(parsed?.rightPx);
const bottomPx = Number(parsed?.bottomPx);
if(!Number.isFinite(rightPx)|| !Number.isFinite(bottomPx))return null;
return{
rightPx:Math.max(8,Math.round(rightPx)),
bottomPx:Math.max(12,Math.round(bottomPx))
};
}catch(e){
return null;
}
}
function saveVoiceDockPos(pos){
if(!pos || !Number.isFinite(pos.rightPx)|| !Number.isFinite(pos.bottomPx))return;
rawSet(VOICE_DOCK_POS_STORAGE_KEY,JSON.stringify({
rightPx:Math.max(8,Math.round(pos.rightPx)),
bottomPx:Math.max(12,Math.round(pos.bottomPx)),
updatedAt:Date.now()
}));
}
let userManualDockPos = loadSavedVoiceDockPos();
const MODAL_CLEARANCE_SELECTORS =[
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
'#peaEnterpriseSecurityModal',
'#peaOfflineMapPreCacheModal',
'#monthlyResetArchiveModal',
'#peaWorkTrackingOverlay',
'#peaOutageRadioOverlay',
'#orRemoteLineSignOverlay',
'#customAlertModal',
'#customConfirmModal',
'#customPromptModal'
];
function collectVisibleModalBottomObstacleRects(){
const rects =[];
const activeIds =[];
for(const sel of MODAL_CLEARANCE_SELECTORS){
const modalEl = document.querySelector(sel);
if(!isDomElementVisibleNow(modalEl))continue;
activeIds.push(sel);
const dialogEl = modalEl.firstElementChild || modalEl;
const dRect = dialogEl.getBoundingClientRect();
if(dRect.width <= 0 || dRect.height <= 0)continue;
const lastChild = dialogEl.lastElementChild;
if(lastChild && lastChild !== dialogEl.firstElementChild){
const fRect = lastChild.getBoundingClientRect();
if(fRect.width > 0 && fRect.height > 0 && fRect.height <= 130 && fRect.bottom >= dRect.bottom - 30){
rects.push({left:fRect.left,top:fRect.top,right:fRect.right,bottom:fRect.bottom});
continue;
}
}
rects.push({
left:dRect.left,
top:Math.max(dRect.top,dRect.bottom - 72),
right:dRect.right,
bottom:dRect.bottom
});
}
[
'#pmCalendarModal:not(.hidden) #pmCalendarMapPanel:not(.hidden) #btnCalMapDropPin',
'.pm-pin-drop-banner',
'#mobileScadaReturnBar:not(.hidden)',
'#scadaDrawActivePanel:not(.hidden)',
'#scadaMoveWirePanel:not(.hidden)',
'#scadaMovePinPanel:not(.hidden)',
'#scadaFaultLocatorPanel:not(.hidden)',
'#scadaTieAdvisorPanel:not(.hidden)'
].forEach(extraSel =>{
const el = document.querySelector(extraSel);
if(!isDomElementVisibleNow(el))return;
const r = el.getBoundingClientRect();
if(r.width > 0 && r.height > 0){
activeIds.push(extraSel);
rects.push({left:r.left,top:r.top,right:r.right,bottom:r.bottom});
}
});
return{rects,signature:activeIds.join('|')};
}
function computeSafeDockBottomFromObstacles(vw,vh,dockW,dockH,rightPx,obstacleRects){
const defaultBottom = 12;
const clearance = 10;
if(!(vw > 0 && vh > 0 && dockW > 0 && dockH > 0))return defaultBottom;
let candidateBottom = defaultBottom;
const dockLeft = vw - rightPx - dockW;
const dockRight = vw - rightPx;
for(let pass = 0;pass < 4;pass++){
const dockBottomY = vh - candidateBottom;
const dockTopY = dockBottomY - dockH;
let highestBlockingTop = null;
for(const r of obstacleRects){
if(!r || r.right <= r.left || r.bottom <= r.top)continue;
const horizOverlap = dockLeft < r.right + clearance && dockRight > r.left - clearance;
const vertOverlap = dockTopY < r.bottom + clearance && dockBottomY > r.top - clearance;
if(horizOverlap && vertOverlap){
if(highestBlockingTop === null || r.top < highestBlockingTop){
highestBlockingTop = r.top;
}
}
}
if(highestBlockingTop === null)break;
const nextBottom = Math.ceil(vh - highestBlockingTop + clearance);
if(nextBottom <= candidateBottom)break;
candidateBottom = nextBottom;
}
const maxAllowedBottom = Math.max(defaultBottom,vh - dockH - 12);
return Math.min(maxAllowedBottom,Math.max(defaultBottom,candidateBottom));
}
function cleanupStaleVoiceModalOverridesIfHidden(){
const calModal = document.getElementById('pmCalendarModal');
if(calModal && !isDomElementVisibleNow(calModal)){
if(calModal.style.zIndex)calModal.style.zIndex = '';
openedPmCalendarByVoice = false;
document.getElementById('peaVoiceDemoPmPreviewCard')?.remove();
}
const formModal = document.getElementById('pmPlanFormModal');
if(formModal && !isDomElementVisibleNow(formModal)){
if(formModal.style.zIndex)formModal.style.zIndex = '';
if(formModal.dataset?.voiceEditingPlanId)delete formModal.dataset.voiceEditingPlanId;
if(formModal.dataset?.voiceManualExistingEdit)delete formModal.dataset.voiceManualExistingEdit;
if(formModal.dataset?.voiceDemoDraft)delete formModal.dataset.voiceDemoDraft;
}
const annModal = document.getElementById('pmPublicAnnounceModal');
if(annModal && !isDomElementVisibleNow(annModal)){
if(annModal.style.zIndex)annModal.style.zIndex = '';
if(annModal.dataset?.voiceDemoFallback)delete annModal.dataset.voiceDemoFallback;
}
const pmKeyModal = document.getElementById('pmAiKeyConfigModal');
if(pmKeyModal && !isDomElementVisibleNow(pmKeyModal)&& pmKeyModal.style.zIndex){
pmKeyModal.style.zIndex = '';
}
const mainKeyModal = document.getElementById('apiKeyModal');
if(mainKeyModal && !isDomElementVisibleNow(mainKeyModal)&& mainKeyModal.style.zIndex){
mainKeyModal.style.zIndex = '';
}
}
function isBlockingSystemModalOpen(){
return isDomElementVisibleNow(document.getElementById('peaGasStudioModal'))||
isDomElementVisibleNow(document.getElementById('peaGasConfirmModal'));
}
function shouldHideFullVoiceDock(acc,loggedNow){
const activeSession = Boolean(isUserSessionActive || isLiveConnecting);
if(!loggedNow || !acc.canAccessCurrentPage || isBootSplashBlocking())return true;
if(!activeSession && isBlockingSystemModalOpen())return true;
return false;
}
function syncVoiceDockModalClearance(){
cleanupStaleVoiceModalOverridesIfHidden();
const dock = document.getElementById('peaLiveVoiceDock');
if(!dock)return;
const acc = getVoiceAccessProfile();
const loggedNow = isLoggedIn();
const activeSession = Boolean(isUserSessionActive || isLiveConnecting);
dock.setAttribute('data-pea-voice-session-active',activeSession?'1':'0');
const hideNow = shouldHideFullVoiceDock(acc,loggedNow);
if(dock.classList.contains('hidden')!== hideNow){
dock.classList.toggle('hidden',hideNow);
}
if(hideNow)return;
const vw = window.innerWidth || document.documentElement.clientWidth || 0;
const vh = window.innerHeight || document.documentElement.clientHeight || 0;
const{rects}= collectVisibleModalBottomObstacleRects();
if(!isDockMinimized){
if(userManualDockPos && vw > 0 && vh > 0){
const expEl = document.getElementById('peaVoiceExpandedCard')|| dock;
const expRect = expEl.getBoundingClientRect();
const expW = Math.max(300,Math.round(expRect.width || 378));
const expH = Math.max(220,Math.round(expRect.height || 460));
const clampedExpRight = Math.max(8,Math.min(Math.max(8,vw - expW - 8),userManualDockPos.rightPx));
const clampedExpBottom = Math.max(12,Math.min(Math.max(12,vh - expH - 12),userManualDockPos.bottomPx));
dock.style.right = `${clampedExpRight}px`;
dock.style.bottom = `${clampedExpBottom}px`;
return;
}
dock.style.bottom = '12px';
dock.style.right = '12px';
return;
}
const fabEl = document.getElementById('peaVoiceFloatingBar')|| dock;
const fabRect = fabEl.getBoundingClientRect();
const dockW = Math.max(175,Math.round(fabRect.width || 215));
const dockH = Math.max(38,Math.round(fabRect.height || 42));
if(userManualDockPos){
const clampedRight = Math.max(8,Math.min(Math.max(8,vw - dockW - 8),userManualDockPos.rightPx));
const clampedBottom = Math.max(12,Math.min(Math.max(12,vh - dockH - 12),userManualDockPos.bottomPx));
dock.style.right = `${clampedRight}px`;
dock.style.bottom = `${clampedBottom}px`;
return;
}
dock.style.right = '12px';
if(rects.length === 0){
dock.style.bottom = '12px';
return;
}
const safeBottom = computeSafeDockBottomFromObstacles(vw,vh,dockW,dockH,12,rects);
dock.style.bottom = `${safeBottom}px`;
}
function bindFloatingDockDragSupport(dock){
if(!dock || dock._peaDragBound)return;
dock._peaDragBound = true;
let dragState = null;
let suppressNextClick = false;
dock.addEventListener('click',(ev)=>{
if(suppressNextClick){
suppressNextClick = false;
ev.preventDefault();
ev.stopPropagation();
}
},true);
dock.addEventListener('pointerdown',(ev)=>{
if(ev.button !== undefined && ev.button !== 0)return;
if(!isDockMinimized){
const headerEl = ev.target?.closest?.('#peaVoiceExpandedDragHeader');
if(!headerEl || ev.target?.closest?.('button, a, input, select, textarea'))return;
}
const rect = dock.getBoundingClientRect();
const vw = window.innerWidth || document.documentElement.clientWidth || 0;
const vh = window.innerHeight || document.documentElement.clientHeight || 0;
dragState ={
pointerId:ev.pointerId,
startX:ev.clientX,
startY:ev.clientY,
startRight:Math.max(8,vw - rect.right),
startBottom:Math.max(12,vh - rect.bottom),
width:rect.width ||(isDockMinimized?215:378),
height:rect.height ||(isDockMinimized?42:460),
moved:false
};
},{passive:true});
window.addEventListener('pointermove',(ev)=>{
if(!dragState || ev.pointerId !== dragState.pointerId)return;
const dx = ev.clientX - dragState.startX;
const dy = ev.clientY - dragState.startY;
if(!dragState.moved && Math.hypot(dx,dy)< 6)return;
const firstMove = !dragState.moved;
if(firstMove){
dragState.moved = true;
try{dock.setPointerCapture?.(dragState.pointerId);}catch(e){}
}
const vw = window.innerWidth || document.documentElement.clientWidth || 0;
const vh = window.innerHeight || document.documentElement.clientHeight || 0;
const nextRight = Math.round(Math.max(8,Math.min(Math.max(8,vw - dragState.width - 8),dragState.startRight - dx)));
const nextBottom = Math.round(Math.max(12,Math.min(Math.max(12,vh - dragState.height - 12),dragState.startBottom - dy)));
userManualDockPos ={
rightPx:nextRight,
bottomPx:nextBottom
};
dock.setAttribute('data-pea-manual-pos','1');
dock.style.transition = 'none';
dock.style.right = `${nextRight}px`;
dock.style.bottom = `${nextBottom}px`;
if(firstMove)saveVoiceDockPos(userManualDockPos);
},{passive:true});
const finishDrag =(ev)=>{
if(!dragState ||(ev && ev.pointerId !== undefined && ev.pointerId !== dragState.pointerId))return;
const ptrId = dragState.pointerId;
const didMove = dragState.moved;
dragState = null;
try{
if(dock.hasPointerCapture?.(ptrId))dock.releasePointerCapture(ptrId);
}catch(e){}
if(didMove){
if(userManualDockPos)saveVoiceDockPos(userManualDockPos);
suppressNextClick = true;
setTimeout(()=>{suppressNextClick = false;},240);
}
dock.style.transition = '';
};
window.addEventListener('pointerup',finishDrag,{passive:true});
window.addEventListener('pointercancel',finishDrag,{passive:true});
}
function scheduleScreenStateCheck(fromTrustedUserAction = false){
if(screenCheckRafPending)return;
screenCheckRafPending = true;
setTimeout(()=>{
screenCheckRafPending = false;
syncVoiceDockModalClearance();
evaluateDetectedScreenChange(fromTrustedUserAction);
},32);
}
function attachIframeScreenHooksIfNeeded(){
if(typeof window.openInspectModal === 'function' && !window.openInspectModal._peaVoiceKeyTrackerWrapped){
const origOpenInspect = window.openInspectModal;
const wrappedOpenInspect = function(key,jobType){
const ret = origOpenInspect.apply(this,arguments);
try{
const m = document.getElementById('inspectModal');
if(m && key){
m.dataset.voiceEditingJobKey = String(key);
m.dataset.voiceEditingJobType = String(jobType || 'outage');
}
}catch(e){}
return ret;
};
wrappedOpenInspect._peaVoiceKeyTrackerWrapped = true;
window.openInspectModal = wrappedOpenInspect;
}
['leftBrowserIframe','peaVoiceSubToolIframe'].forEach(iframeId =>{
const iframe = document.getElementById(iframeId);
if(!iframe)return;
if(!iframe._peaLoadHookBound){
iframe._peaLoadHookBound = true;
iframe.addEventListener('load',()=>{
attachIframeScreenHooksIfNeeded();
scheduleScreenStateCheck(false);
},{passive:true});
}
try{
const subDoc = iframe.contentWindow?.document;
if(!subDoc || !subDoc.body)return;
const subHref = String(iframe.contentWindow?.location?.href || '');
const rawSrc = String(iframe.getAttribute('src')|| '');
if(subHref === 'about:blank' &&(!rawSrc || rawSrc === 'about:blank'))return;
if(hookedIframeDocs && hookedIframeDocs.has(subDoc))return;
if(hookedIframeDocs)hookedIframeDocs.add(subDoc);
['pointerdown','click','keydown'].forEach(evName =>{
subDoc.addEventListener(evName,(ev)=>{
if(!ev.isTrusted)return;
lastTrustedUserOutsideDockAtMs = Date.now();
setTimeout(()=> scheduleScreenStateCheck(true),120);
},{passive:true,capture:true});
});
if(typeof MutationObserver !== 'undefined'){
const subObs = new MutationObserver(()=> scheduleScreenStateCheck(false));
subObs.observe(subDoc.body,{attributes:true,attributeFilter:['class','style'],subtree:true});
}
}catch(e){}
});
}
function bindLiveDomScreenWatcher(){
if(domScreenObserverBound)return;
domScreenObserverBound = true;
['pointerdown','click','keydown'].forEach(evName =>{
window.addEventListener(evName,(ev)=>{
if(!ev.isTrusted)return;
const dock = document.getElementById('peaLiveVoiceDock');
if(dock && ev.target && dock.contains(ev.target))return;
lastTrustedUserOutsideDockAtMs = Date.now();
setTimeout(()=> scheduleScreenStateCheck(true),110);
},{passive:true,capture:true});
});
['resize','orientationchange'].forEach(evName =>{
window.addEventListener(evName,()=> scheduleScreenStateCheck(false),{passive:true});
});
if(typeof MutationObserver !== 'undefined' && document.body){
const isOnlyInsideVoiceDock =(records)=>{
const dock = document.getElementById('peaLiveVoiceDock');
if(!dock || !Array.isArray(records)|| records.length === 0)return false;
return records.every(r => r && r.target && r.target !== dock && dock.contains(r.target));
};
const obs = new MutationObserver((records)=>{
if(isOnlyInsideVoiceDock(records))return;
scheduleScreenStateCheck(false);
});
obs.observe(document.body,{attributes:true,attributeFilter:['class','style'],subtree:true});
const bodyChildObs = new MutationObserver((records)=>{
if(isOnlyInsideVoiceDock(records))return;
scheduleScreenStateCheck(false);
});
bodyChildObs.observe(document.body,{childList:true});
}
attachIframeScreenHooksIfNeeded();
}
let voiceCartoonController = null;
function getSafeCartoonStorage(){
try{return typeof localStorage !== 'undefined' ? localStorage : null;}catch(e){return null;}
}
function syncPeaVoiceCartoonOverlayUI(){
const sceneApi = window.PeaAiCartoonScene;
const overlayEl = document.getElementById('peaVoiceCartoonOverlay');
const reopenBtn = document.getElementById('peaVoiceCartoonReopenBtn');
const modeBtn = document.getElementById('peaVoiceCartoonModeBtn');
const canvasEl = document.getElementById('peaVoiceCartoonCanvas');
if(!overlayEl || !canvasEl)return;
if(!sceneApi){
overlayEl.classList.add('hidden');
if(reopenBtn)reopenBtn.classList.add('hidden');
if(!syncPeaVoiceCartoonOverlayUI._loadingScene){
if(typeof window.ensureCartoonSceneIdleLoaded === 'function'){
syncPeaVoiceCartoonOverlayUI._loadingScene = true;
Promise.resolve(window.ensureCartoonSceneIdleLoaded()).finally(()=>{
syncPeaVoiceCartoonOverlayUI._loadingScene = false;
if(window.PeaAiCartoonScene)syncPeaVoiceCartoonOverlayUI();
});
}else if(!isDockMinimized && !shouldSuppressNestedVoiceDockInCurrentFrame() && typeof document !== 'undefined' && typeof document.createElement === 'function' && (document.head || document.documentElement)){
syncPeaVoiceCartoonOverlayUI._loadingScene = true;
const sc = document.createElement('script');
sc.src = 'pea-ai-cartoon-scene.js?v=365';
sc.async = true;
sc.onload =()=>{
syncPeaVoiceCartoonOverlayUI._loadingScene = false;
if(window.PeaAiCartoonScene)syncPeaVoiceCartoonOverlayUI();
};
sc.onerror =()=>{
syncPeaVoiceCartoonOverlayUI._loadingScene = false;
};
(document.head || document.documentElement).appendChild(sc);
}
}
return;
}
const store = getSafeCartoonStorage();
const isHidden = sceneApi.readCartoonHiddenPref(store);
overlayEl.classList.toggle('hidden',isHidden);
if(reopenBtn)reopenBtn.classList.toggle('hidden',!isHidden);
if(isHidden){
if(voiceCartoonController)voiceCartoonController.pause();
return;
}
const defaultMode = 'duo';
const activeMode = sceneApi.readCartoonModePref(store,defaultMode);
if(modeBtn){
modeBtn.textContent = sceneApi.getCartoonModeLabelTh(activeMode);
}
if(voiceCartoonController && voiceCartoonController.canvas && voiceCartoonController.canvas !== canvasEl){
try{voiceCartoonController.destroy();}catch(e){}
voiceCartoonController = null;
}
if(!voiceCartoonController){
voiceCartoonController = sceneApi.mountPeaAiCartoonOverlay(canvasEl,{
mode:activeMode,
autoStart:!isDockMinimized,
isSpeaking:()=> Boolean(isAiSpeakingNow)
});
}else if(voiceCartoonController.getMode()!== activeMode){
voiceCartoonController.setMode(activeMode);
}
if(!voiceCartoonController)return;
if(isDockMinimized){
voiceCartoonController.pause();
}else{
voiceCartoonController.start();
}
}
function closePeaVoiceCartoonOverlay(){
const sceneApi = window.PeaAiCartoonScene;
const store = getSafeCartoonStorage();
if(sceneApi)sceneApi.writeCartoonHiddenPref(store,true);
else rawSet('elec_pea_voice_cartoon_hidden_v1','1');
syncPeaVoiceCartoonOverlayUI();
const inp = document.getElementById('peaVoiceTextPromptInput');
if(inp){
try{inp.focus();}catch(e){}
}
}
function openPeaVoiceCartoonOverlay(){
const sceneApi = window.PeaAiCartoonScene;
const store = getSafeCartoonStorage();
if(sceneApi)sceneApi.writeCartoonHiddenPref(store,false);
else try{store?.removeItem('elec_pea_voice_cartoon_hidden_v1');}catch(e){}
syncPeaVoiceCartoonOverlayUI();
}
function cyclePeaVoiceCartoonMode(){
const sceneApi = window.PeaAiCartoonScene;
if(!sceneApi)return;
const store = getSafeCartoonStorage();
const cur = sceneApi.readCartoonModePref(store,'duo');
const next = sceneApi.getNextCartoonMode(cur);
sceneApi.writeCartoonModePref(store,next);
syncPeaVoiceCartoonOverlayUI();
}
function sendPeaVoiceTextPrompt(){
const inp = document.getElementById('peaVoiceTextPromptInput');
const txt = String(inp?.value || '').trim();
if(!txt){
safeToast(voiceSessionMode === 'interpreter'
?'🌐 กรุณาพิมพ์ข้อความที่ต้องการให้ล่ามแปลออกเสียงก่อนค่ะ'
:'💬 กรุณาพิมพ์ข้อความหรือคำสั่งที่ต้องการถามน้องพีอาก่อนค่ะ');
try{inp?.focus();}catch(e){}
return;
}
if(voiceSessionMode === 'interpreter'){
if(!canDispatchInterpreterLivePrompt())return;
if(inp)inp.value = '';
appendInterpreterSubtitleChunk('user',txt);
finalizeInterpreterSubtitleTurns();
sendPeaVoiceQuickTopic(buildInterpreterTextTranslatePrompt(txt),false);
return;
}
const acc = getVoiceAccessProfile();
if(acc.isTxLoadPage && !acc.isReadOnlyViewer && window.PeaTxLoadFormApi){
if(/^(?:ย้อนค่า|ย้อนคืน|เลิกทำ|ยกเลิกที่แก้|undo)(?:\s*(?:ก่อนแก้|ล่าสุด))?$/i.test(txt)){
txPendingFieldSlot = null;
if(inp)inp.value = '';
window.PeaTxLoadFormApi.undoLastChange?.();
return;
}
if(/(?:ตรวจ(?:สอบ|ทาน)?\s*(?:จุดไม่ตรง|ตกหล่น|ใบวัดโหลด|ข้อมูล))/.test(txt)){
txPendingFieldSlot = null;
if(inp)inp.value = '';
window.PeaTxLoadFormApi.auditDiscrepancies?.();
return;
}
const bareSlot = detectPendingTxFieldSlotFromBarePrompt(txt);
if(bareSlot){
txPendingFieldSlot = bareSlot;
if(inp){
inp.value = '';
inp.placeholder = `พิมพ์ค่าของ "${bareSlot.label}" ต่อได้เลย เช่น ${bareSlot.example}`;
try{inp.focus();}catch(e){}
}
window.PeaTxLoadFormApi.highlightFields?.([bareSlot.domId]);
safeToast(`📝 พร้อมกรอก "${bareSlot.label}" — พิมพ์หรือพูดค่าต่อได้เลยค่ะ (เช่น ${bareSlot.example})`);
return;
}
let effectiveCmd = txt;
const curSnap = window.PeaTxLoadFormApi.getSnapshot?.();
let parsedPatch = window.PeaTxLoadAiAssist?.parseTxLoadThaiCommandToPatch?.(txt,curSnap);
if((!parsedPatch || Object.keys(parsedPatch).length === 0)&& txPendingFieldSlot && txPendingFieldSlot.expiresAt > Date.now()){
const synthesized = `${txPendingFieldSlot.prefix} ${txt}`;
const synPatch = window.PeaTxLoadAiAssist?.parseTxLoadThaiCommandToPatch?.(synthesized,curSnap);
if(synPatch && Object.keys(synPatch).length > 0){
effectiveCmd = synthesized;
parsedPatch = synPatch;
}
}
if(parsedPatch && Object.keys(parsedPatch).length > 0){
txPendingFieldSlot = null;
if(inp){
inp.value = '';
inp.placeholder = 'พิมพ์สั่งกรอกค่า (เช่น เลขที่คำร้อง 160) เพิ่มวงจร หรือแก้จุดไม่ตรง...';
}
const res = typeof window.PeaTxLoadFormApi.applyPatch === 'function'
?window.PeaTxLoadFormApi.applyPatch(parsedPatch,{sourceBadge:'🎙️ ผู้ช่วย AI วัดโหลด'})
:window.PeaTxLoadFormApi.applyCommandText?.(effectiveCmd,false);
if(isUserSessionActive && isLiveConnected && liveWs?.readyState === WebSocket.OPEN){
suppressRedundantTxFillToolUntilMs = Date.now()+ 5000;
sendClientTextPrompt(`[SYSTEM_NOTE: ข้อมูลถูกกรอกลงช่องบนหน้าจอเสร็จสมบูรณ์แล้ว ห้ามเรียก tool fillSubWindowForm ซ้ำในเทิร์นนี้] ผู้ใช้งานเพิ่งสั่งอัปเดตใบวัดโหลดว่า "${effectiveCmd}" และระบบกรอกลงช่องบนหน้าจอให้เรียบร้อยแล้ว ช่วยขานทวนรับทราบสั้นๆ โดยไม่ต้องถามซ้ำค่ะ`);
}
return res;
}
if(!isUserSessionActive && typeof window.PeaTxLoadFormApi.applyCommandText === 'function'){
if(inp)inp.value = '';
return window.PeaTxLoadFormApi.applyCommandText(txt,true);
}
}
const netNowForPrompt = getEffectiveLowDataNetworkState();
const liveWsOpenNow = Boolean(isUserSessionActive && isLiveConnected && liveWs && liveWs.readyState === WebSocket.OPEN);
if(netNowForPrompt.shouldUseLowDataMode || !liveWsOpenNow){
const handledLocalOrLowData = tryHandlePromptViaOfflineOrLowDataSync(txt,inp,liveWsOpenNow,netNowForPrompt);
if(handledLocalOrLowData !== false){
return handledLocalOrLowData;
}
}
if(inp)inp.value = '';
return sendPeaVoiceQuickTopic(txt,!acc.isTxLoadPage);
}

const OFFLINE_ASSIST_SCRIPT_URL = 'pea-offline-voice-assist.js?v=365';
let offlineAssistLoadPromise = null;
let lowDataWsFailCount = 0;
let lowDataAutoFallbackActive = false;
let activePttSession = null;
let isPttListening = false;
let isLowDataRequestInFlight = false;

function getSafeVoiceLocalStorage(){
try{return typeof localStorage !== 'undefined'?localStorage:null;}catch(e){return null;}
}
function readCurrentLowDataPrefMode(){
const api = window.PeaOfflineVoiceAssist;
const store = getSafeVoiceLocalStorage();
if(api && typeof api.readLowDataPrefMode === 'function'){
return api.readLowDataPrefMode(store);
}
const raw = String(rawGet('elec_pea_voice_low_data_mode_v1')|| 'auto').trim().toLowerCase();
return['auto','forced_on','forced_off'].includes(raw)?raw:'auto';
}
function isOfflineTtsCurrentlyEnabled(){
const api = window.PeaOfflineVoiceAssist;
const store = getSafeVoiceLocalStorage();
if(api && typeof api.readOfflineTtsEnabled === 'function'){
return api.readOfflineTtsEnabled(store);
}
const v = rawGet('elec_pea_voice_offline_tts_v1');
return v === null || v === undefined || v === '' ||(v !== '0' && v !== 'false');
}
function getEffectiveLowDataNetworkState(){
const prefMode = readCurrentLowDataPrefMode();
const navObj = typeof navigator !== 'undefined'?navigator:{onLine:true};
const stats ={
prefMode,
wsFailCount:lowDataWsFailCount,
reconnectAttemptCount,
autoFallbackActive:lowDataAutoFallbackActive
};
const api = window.PeaOfflineVoiceAssist;
if(api && typeof api.evaluateNetworkCondition === 'function'){
return api.evaluateNetworkCondition(navObj,stats);
}
const isOffline = navObj && navObj.onLine === false;
const conn = navObj &&(navObj.connection || navObj.mozConnection || navObj.webkitConnection);
const eff = String((conn && conn.effectiveType)|| '').toLowerCase();
const isWeak = Boolean(
!isOffline &&(
lowDataAutoFallbackActive ||
lowDataWsFailCount >= 2 ||
reconnectAttemptCount >= 2 ||
(conn && conn.saveData === true)||
eff === 'slow-2g' || eff === '2g' || eff === '3g' ||
(conn && Number(conn.rtt)>= 850)
)
);
const shouldUseLowDataMode = Boolean(isOffline || prefMode === 'forced_on' ||(prefMode === 'auto' && isWeak));
return{
prefMode,
state:isOffline?'offline':(prefMode === 'forced_on'?'forced_low_data':(shouldUseLowDataMode?'weak_net':'normal')),
isOffline,
isWeakNetwork:isWeak,
shouldUseLowDataMode,
badgeLabelTh:isOffline
?'📴 ออฟไลน์ (สั่งงานในเครื่อง 0 ms)'
:(shouldUseLowDataMode?'🟡 โหมดประหยัดเน็ต (ไม่สตรีมเสียงสด)':'🟢 เน็ตปกติ (พร้อมคุยเสียงสด)'),
shortMiniBadgeTh:isOffline?'📴 ออฟไลน์':(shouldUseLowDataMode?'🟡 ประหยัดเน็ต':'🟢 เน็ตปกติ')
};
}
function ensureOfflineVoiceAssistLoaded(){
if(window.PeaOfflineVoiceAssist)return Promise.resolve(window.PeaOfflineVoiceAssist);
if(offlineAssistLoadPromise)return offlineAssistLoadPromise;
if(typeof document === 'undefined' || typeof document.createElement !== 'function' || !(document.head || document.documentElement)){
return Promise.resolve(null);
}
offlineAssistLoadPromise = new Promise((resolve)=>{
const sc = document.createElement('script');
sc.src = OFFLINE_ASSIST_SCRIPT_URL;
sc.async = true;
sc.onload =()=>{
offlineAssistLoadPromise = null;
updateVoiceLowDataBarUI();
resolve(window.PeaOfflineVoiceAssist || null);
};
sc.onerror =()=>{
offlineAssistLoadPromise = null;
resolve(window.PeaOfflineVoiceAssist || null);
};
(document.head || document.documentElement).appendChild(sc);
});
return offlineAssistLoadPromise;
}
function updateVoiceLowDataBarUI(){
const net = getEffectiveLowDataNetworkState();
const badgeEl = document.getElementById('peaVoiceNetHealthBadge');
const modeBtn = document.getElementById('peaVoiceLowDataModeBtn');
const ttsBtn = document.getElementById('peaVoiceOfflineTtsBtn');
const pttBtn = document.getElementById('peaVoicePttBtn');
const api = window.PeaOfflineVoiceAssist;
if(badgeEl){
badgeEl.textContent = net.badgeLabelTh;
badgeEl.className = net.isOffline
?'text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-rose-500/25 text-rose-200 border border-rose-400/45 truncate'
:(net.shouldUseLowDataMode
?'text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500/25 text-amber-200 border border-amber-300/45 truncate'
:'text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/35 truncate');
}
if(modeBtn){
const modeTxt = api && typeof api.getLowDataPrefModeLabelTh === 'function'
?api.getLowDataPrefModeLabelTh(net.prefMode)
:(net.prefMode === 'forced_on'?'📶 ประหยัดเน็ต: เปิดตลอด':(net.prefMode === 'forced_off'?'📶 ประหยัดเน็ต: ปิด':'📶 ประหยัดเน็ต: อัตโนมัติ'));
modeBtn.textContent = modeTxt;
modeBtn.setAttribute('data-low-data-mode',net.prefMode);
}
if(ttsBtn){
const ttsOn = isOfflineTtsCurrentlyEnabled();
ttsBtn.textContent = ttsOn?'🔊 อ่านไทย':'🔇 ปิดเสียงอ่าน';
ttsBtn.setAttribute('aria-pressed',ttsOn?'true':'false');
}
if(pttBtn){
if(isPttListening){
pttBtn.textContent = '🛑 กำลังฟังประโยค... (แตะเพื่อส่งคำสั่งทันที)';
pttBtn.className = 'w-full py-2 px-3 rounded-xl font-extrabold text-[11px] bg-gradient-to-r from-emerald-400 to-teal-500 text-slate-950 shadow border border-emerald-200 animate-pulse flex items-center justify-center gap-1.5 transition';
}else if(isLowDataRequestInFlight){
pttBtn.textContent = '⏳ กำลังประมวลผลโหมดประหยัดเน็ต...';
pttBtn.className = 'w-full py-2 px-3 rounded-xl font-extrabold text-[11px] bg-slate-700 text-amber-200 border border-amber-300/35 flex items-center justify-center gap-1.5 transition';
}else{
pttBtn.textContent = net.isOffline
?'⌨️ โหมดออฟไลน์ 100% — แตะพูดในเครื่อง หรือพิมพ์สั่งด้านล่าง'
:'🎙️ พูดสั่งทีละประโยค (ประหยัดเน็ต 50 เท่า • ไม่สตรีมเสียงสด)';
pttBtn.className = net.shouldUseLowDataMode
?'w-full py-2 px-3 rounded-xl font-extrabold text-[11px] bg-gradient-to-r from-amber-300 via-yellow-300 to-teal-300 hover:brightness-105 text-slate-950 shadow border border-amber-200 flex items-center justify-center gap-1.5 transition'
:'w-full py-1.5 px-3 rounded-xl font-bold text-[11px] bg-slate-800/90 hover:bg-slate-700/90 text-amber-200 border border-amber-300/30 flex items-center justify-center gap-1.5 transition';
}
}
}
function renderPeaOfflineReplyBox(replyText,sourceBadgeTh = '⚡ สั่งงานในเครื่อง'){
const box = document.getElementById('peaVoiceOfflineReplyBox');
const badge = document.getElementById('peaVoiceOfflineReplyBadge');
const body = document.getElementById('peaVoiceOfflineReplyText');
const clean = stripCodeFilenamesForVoiceSpeech(String(replyText || '').trim());
if(!clean)return;
if(badge)badge.textContent = sourceBadgeTh;
if(body)body.textContent = clean;
if(box)box.classList.remove('hidden');
}
function closePeaVoiceOfflineReplyBox(){
const box = document.getElementById('peaVoiceOfflineReplyBox');
if(box)box.classList.add('hidden');
if(window.PeaOfflineVoiceAssist){
window.PeaOfflineVoiceAssist.stopOfflineSpeech(window);
}
}
function speakOfflineReplyIfEnabled(replyText){
const api = window.PeaOfflineVoiceAssist;
if(!api || !isOfflineTtsCurrentlyEnabled())return;
if(isUserSessionActive && isLiveConnected)return;
api.speakThaiOffline(window,replyText,{
enabled:true,
onStart:()=>{
isAiSpeakingNow = true;
syncPeaVoiceCartoonOverlayUI();
},
onEnd:()=>{
isAiSpeakingNow = false;
syncPeaVoiceCartoonOverlayUI();
}
});
}
function cyclePeaVoiceLowDataMode(){
const cur = readCurrentLowDataPrefMode();
const next = cur === 'auto'?'forced_on':(cur === 'forced_on'?'forced_off':'auto');
const store = getSafeVoiceLocalStorage();
if(window.PeaOfflineVoiceAssist && typeof window.PeaOfflineVoiceAssist.writeLowDataPrefMode === 'function'){
window.PeaOfflineVoiceAssist.writeLowDataPrefMode(store,next);
}else{
rawSet('elec_pea_voice_low_data_mode_v1',next);
}
if(next === 'forced_on' && isUserSessionActive){
stopPeaLiveVoiceSession(true);
}
if(next === 'forced_off'){
lowDataAutoFallbackActive = false;
}
updateVoiceDockStatusUI();
const msg = next === 'forced_on'
?'📶 เปิดโหมดประหยัดเน็ตตลอดเวลา: ปิดสตรีมเสียงสด ใช้พูดทีละประโยคหรือพิมพ์สั่งงานทันทีค่ะ'
:(next === 'forced_off'
?'🎙️ ปิดโหมดประหยัดเน็ต: ใช้การคุยเสียงสด Gemini Live ตามปกติ (ยกเว้นกรณีเน็ตตัดขาด)'
:'📶 ตั้งค่าประหยัดเน็ตเป็น "อัตโนมัติ": สลับเองทันทีเมื่อเน็ตอ่อนหรือออฟไลน์ค่ะ');
safeToast(msg);
return next;
}
function togglePeaVoiceOfflineTts(){
const next = !isOfflineTtsCurrentlyEnabled();
const store = getSafeVoiceLocalStorage();
if(window.PeaOfflineVoiceAssist && typeof window.PeaOfflineVoiceAssist.writeOfflineTtsEnabled === 'function'){
window.PeaOfflineVoiceAssist.writeOfflineTtsEnabled(store,next);
}else{
rawSet('elec_pea_voice_offline_tts_v1',next?'1':'0');
}
if(!next && window.PeaOfflineVoiceAssist){
window.PeaOfflineVoiceAssist.stopOfflineSpeech(window);
}
updateVoiceLowDataBarUI();
safeToast(next?'🔊 เปิดเสียงอ่านตอบกลับภาษาไทยในเครื่องแล้วค่ะ':'🔇 ปิดเสียงอ่านตอบกลับในเครื่องแล้วค่ะ');
return next;
}
function activateAutoLowDataFallback(reasonCode = 'ws_unstable'){
lowDataAutoFallbackActive = true;
stopPeaLiveVoiceSession(true);
setDockMinimized(false);
updateVoiceDockStatusUI();
const isOff = typeof navigator !== 'undefined' && navigator.onLine === false;
const fallbackMsg = isOff
?'ขณะนี้ไม่มีสัญญาณอินเทอร์เน็ต น้องพีอาสลับเป็น "โหมดออฟไลน์สั่งงานในเครื่อง" อัตโนมัติแล้วค่ะ พิมพ์สั่งเปิดหน้าจอ สรุปใบงาน ค้นหาหมุด คำนวณฟิวส์ ปิดงานช่าง หรือกรอกใบวัดโหลดได้ทันที 0 ms ค่ะ'
:'สัญญาณอินเทอร์เน็ตอ่อนหรือเสียงสดสะดุด น้องพีอาสลับเป็น "โหมดประหยัดเน็ตอัตโนมัติ" ให้แล้วค่ะ กดปุ่ม "🎙️ พูดสั่งทีละประโยค" หรือพิมพ์สั่งงานต่อได้โดยไม่สะดุดค่ะ';
renderPeaOfflineReplyBox(fallbackMsg,isOff?'📴 สลับออฟไลน์อัตโนมัติ':'🟡 สลับประหยัดเน็ตอัตโนมัติ');
safeToast(isOff?'📴 ออฟไลน์: สลับโหมดสั่งงานในเครื่องอัตโนมัติแล้วค่ะ':'📶 เน็ตอ่อน: สลับเป็นโหมดประหยัดเน็ตอัตโนมัติ สั่งงานต่อได้ทันทีค่ะ');
speakOfflineReplyIfEnabled(fallbackMsg);
}
async function executeOfflineParsedIntent(intent,acc){
if(!intent || !intent.matched)return{ok:false};
if(intent.blocked){
renderPeaOfflineReplyBox(intent.replyText,'🔒 จำกัดสิทธิ์ตามบทบาท');
safeToast(`🔒 ${intent.replyText}`);
speakOfflineReplyIfEnabled(intent.replyText);
return{ok:false,blocked:true,replyText:intent.replyText};
}
const api = window.PeaOfflineVoiceAssist;
let finalReply = intent.replyText || 'ดำเนินการตามคำสั่งเรียบร้อยแล้วค่ะ';
let badgeLabel = '⚡ สั่งงานในเครื่อง 0 ms';

if(intent.kind === 'offline_help' || intent.kind === 'local_answer'){
renderPeaOfflineReplyBox(finalReply,badgeLabel);
safeToast(`💡 ${finalReply}`);
speakOfflineReplyIfEnabled(finalReply);
return{ok:true,replyText:finalReply};
}
if(intent.kind === 'tx_undo'){
window.PeaTxLoadFormApi?.undoLastChange?.();
renderPeaOfflineReplyBox(finalReply,badgeLabel);
speakOfflineReplyIfEnabled(finalReply);
return{ok:true,replyText:finalReply};
}
if(intent.kind === 'tx_audit'){
window.PeaTxLoadFormApi?.auditDiscrepancies?.();
renderPeaOfflineReplyBox(finalReply,badgeLabel);
speakOfflineReplyIfEnabled(finalReply);
return{ok:true,replyText:finalReply};
}
if(intent.kind === 'tx_patch' && intent.patch && window.PeaTxLoadFormApi){
const res = typeof window.PeaTxLoadFormApi.applyPatch === 'function'
?window.PeaTxLoadFormApi.applyPatch(intent.patch,{sourceBadge:'⚡ โหมดออฟไลน์/ประหยัดเน็ต'})
:window.PeaTxLoadFormApi.applyCommandText?.(intent.rawCommand,false);
renderPeaOfflineReplyBox(finalReply,badgeLabel);
speakOfflineReplyIfEnabled(finalReply);
return{ok:true,result:res,replyText:finalReply};
}
if(intent.kind === 'dom_action'){
if(intent.domAction === 'set_dark_mode'){
const wantDark = Boolean(intent.targetDark);
const isDarkNow = document.documentElement.classList.contains('dark')|| document.body?.classList.contains('dark-mode');
if(typeof window.toggleDarkMode === 'function'){
if(isDarkNow !== wantDark)window.toggleDarkMode();
}else if(typeof window.toggleTechDarkMode === 'function'){
if(isDarkNow !== wantDark)window.toggleTechDarkMode();
}else{
document.documentElement.classList.toggle('dark',wantDark);
}
}else if(intent.domAction === 'toggle_gps_saver'){
if(typeof window.toggleTechGpsBatterySaver === 'function'){
window.toggleTechGpsBatterySaver();
}else{
const btn = document.getElementById('btnTechGpsSaver')|| document.querySelector('[onclick*="GpsBatterySaver"]');
btn?.click?.();
}
}
renderPeaOfflineReplyBox(finalReply,badgeLabel);
safeToast(`✅ ${finalReply}`);
speakOfflineReplyIfEnabled(finalReply);
return{ok:true,replyText:finalReply};
}
if(intent.kind === 'local_scada_search' && api){
const searchRes = api.searchLocalCachedScadaPins(intent.keyword,{
rawGet,
branchGroup:getActiveVoiceGroup(),
adminAll:isAdminAllMode()
});
finalReply = searchRes.replyText;
if(searchRes.count > 0 && !acc.isTxLoadPage){
await executeVoiceToolCall('navigateAppScreen',{screen:'scada_map'});
const topPin = searchRes.matches[0];
if(topPin && Number.isFinite(topPin.lat)&& Number.isFinite(topPin.lng)){
const mapInst = window.scadaMap || window.techScadaMap || window.techMap;
try{mapInst?.setView?.([topPin.lat,topPin.lng],16);}catch(e){}
}
}
renderPeaOfflineReplyBox(finalReply,badgeLabel);
safeToast(`🔎 ${finalReply}`);
speakOfflineReplyIfEnabled(finalReply);
return{ok:true,searchRes,replyText:finalReply};
}
if(intent.kind === 'branch_summary'){
const sumRes = await executeVoiceToolCall('getBranchLiveSummary',{});
if(api && typeof api.formatBranchSummaryReplyTh === 'function'){
finalReply = api.formatBranchSummaryReplyTh(sumRes,getVoiceScopeDisplayLabel());
}
renderPeaOfflineReplyBox(finalReply,badgeLabel);
safeToast(`📊 ${finalReply}`);
speakOfflineReplyIfEnabled(finalReply);
return{ok:true,summary:sumRes,replyText:finalReply};
}
if(intent.kind === 'pm_query'){
const pmRes = await executeVoiceToolCall('queryPmCalendarPlans',intent.toolArgs ||{});
const plans = Array.isArray(pmRes?.plans)?pmRes.plans:(Array.isArray(pmRes?.items)?pmRes.items:[]);
const cnt = Number.isFinite(Number(pmRes?.totalMatched))?Number(pmRes.totalMatched):plans.length;
if(cnt === 0){
finalReply = `ตารางแผนงาน PM ของ${intent.dateLabelTh || 'วันนี้'}ในเครื่อง ไม่มีรายการค้างค่ะ`;
}else{
const previewNames = plans.slice(0,3).map(p => p?.title || p?.equipCode || 'แผน PM').join(', ');
finalReply = `พบแผนงาน PM ของ${intent.dateLabelTh || 'วันนี้'}ในเครื่องจำนวน ${cnt} งาน ได้แก่ ${previewNames} ค่ะ`;
}
renderPeaOfflineReplyBox(finalReply,badgeLabel);
safeToast(`📅 ${finalReply}`);
speakOfflineReplyIfEnabled(finalReply);
return{ok:true,pmRes,replyText:finalReply};
}
if(intent.toolName){
const wasExpandedBeforeTool = !isDockMinimized;
const toolRes = await executeVoiceToolCall(intent.toolName,intent.toolArgs ||{});
if(toolRes && toolRes.ok === false && toolRes.error){
finalReply = String(toolRes.error);
badgeLabel = '⚠️ แจ้งเตือนคำสั่งในเครื่อง';
}
const INLINE_TAB_SCREENS = new Set(['fault_form','outage_form','fuse_calc','dashboard_stats','incident_report','damage_consent','tech_dispatch']);
const keepCardOpen = wasExpandedBeforeTool &&(
intent.toolName !== 'navigateAppScreen' ||
INLINE_TAB_SCREENS.has(String(intent.toolArgs?.screen || ''))
)&& intent.toolArgs?.commitAction !== 'close_window';
if(keepCardOpen && isDockMinimized){
setDockMinimized(false);
}
renderPeaOfflineReplyBox(finalReply,badgeLabel);
safeToast(`⚡ ${finalReply}`);
speakOfflineReplyIfEnabled(finalReply);
return{ok:toolRes?.ok !== false,toolRes,replyText:finalReply};
}
return{ok:false};
}
function tryHandlePromptViaOfflineOrLowDataSync(txt,inpEl,liveWsOpenNow,netState){
const acc = getVoiceAccessProfile();
const api = window.PeaOfflineVoiceAssist;
if(api){
const parsed = api.parseOfflineVoiceIntent(txt,{
pageKind:acc.pageKind,
role:acc.role,
isTechPage:acc.isTechPage,
isTxLoadPage:acc.isTxLoadPage,
isReadOnlyViewer:acc.isReadOnlyViewer,
branchGroup:getActiveVoiceGroup(),
txLoadParser:window.PeaTxLoadAiAssist?.parseTxLoadThaiCommandToPatch,
currentTxSnapshot:window.PeaTxLoadFormApi?.getSnapshot?.()
});
if(parsed && parsed.matched){
if(inpEl)inpEl.value = '';
return executeOfflineParsedIntent(parsed,acc);
}
}
if(netState.shouldUseLowDataMode || netState.isOffline || !getGroupApiKey()){
if(inpEl)inpEl.value = '';
return dispatchPeaOfflineOrLowDataCommand(txt);
}
return false;
}
async function dispatchPeaOfflineOrLowDataCommand(rawPrompt){
const txt = String(rawPrompt || '').trim();
if(!txt)return{ok:false};
if(!isLoggedIn()){
safeToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานผู้ช่วยน้องพีอาค่ะ');
return{ok:false};
}
const acc = getVoiceAccessProfile();
if(!acc.canAccessCurrentPage){
const msg = 'บัญชีช่างเทคนิคมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่างภาคสนามและใบวัดโหลดหม้อแปลงเท่านั้นค่ะ';
safeToast(`🔒 ${msg}`);
return{ok:false,error:msg};
}
const api = await ensureOfflineVoiceAssistLoaded();
if(api){
const parsed = api.parseOfflineVoiceIntent(txt,{
pageKind:acc.pageKind,
role:acc.role,
isTechPage:acc.isTechPage,
isTxLoadPage:acc.isTxLoadPage,
isReadOnlyViewer:acc.isReadOnlyViewer,
branchGroup:getActiveVoiceGroup(),
txLoadParser:window.PeaTxLoadAiAssist?.parseTxLoadThaiCommandToPatch,
currentTxSnapshot:window.PeaTxLoadFormApi?.getSnapshot?.()
});
if(parsed && parsed.matched){
return executeOfflineParsedIntent(parsed,acc);
}
}
const net = getEffectiveLowDataNetworkState();
if(net.isOffline || typeof fetch !== 'function'){
const offlineHelp = api
?api.buildOfflineHelpReplyTh({isTechPage:acc.isTechPage,isTxLoadPage:acc.isTxLoadPage})
:'ขณะนี้ออฟไลน์อยู่ค่ะ สามารถสั่งเปิดหน้าจอ สรุปใบงาน ค้นหาหมุด คำนวณฟิวส์ หรือกรอกใบวัดโหลดในเครื่องได้ทันทีค่ะ';
const reply = `ขณะนี้ไม่มีสัญญาณเน็ตสำหรับถามคำถามอิสระค่ะ (${offlineHelp})`;
renderPeaOfflineReplyBox(reply,'📴 โหมดออฟไลน์ 100%');
safeToast('📴 ออฟไลน์: แสดงรายการคำสั่งที่ใช้ในเครื่องได้ทันทีบนการ์ดน้องพีอาแล้วค่ะ');
speakOfflineReplyIfEnabled(reply);
return{ok:true,offlineFallback:true,replyText:reply};
}
isLowDataRequestInFlight = true;
updateVoiceLowDataBarUI();
try{
const det = detectCurrentVisibleScreenState();
const headers ={'Content-Type':'application/json'};
const grpKey = getGroupApiKey();
if(grpKey)headers['x-pea-group-ai-key'] = grpKey;
const resp = await fetch('./api/nong-pr/low-data-assist',{
method:'POST',
headers,
body:JSON.stringify({
prompt:txt,
pageKind:acc.pageKind,
role:acc.role,
branchGroup:getActiveVoiceGroup(),
activeScreen:det?.shortBadgeTh || det?.screenId || ''
})
});
const data = await resp.json().catch(()=>({}));
if(!resp.ok || !data || data.ok === false){
const errMsg = String(data?.error || 'สัญญาณเน็ตอ่อนเกินไปชั่วคราว แต่ยังสั่งเปิดหน้าจอ สรุปงาน ค้นหาหมุด หรือกรอกฟอร์มในเครื่องได้ทันทีค่ะ');
renderPeaOfflineReplyBox(errMsg,'⚠️ สัญญาณเน็ตอ่อน');
safeToast(`📶 ${errMsg}`);
return{ok:false,error:errMsg};
}
if(data.suggestedScreen){
await executeVoiceToolCall('navigateAppScreen',{screen:data.suggestedScreen});
}
const replyText = String(data.replyText || 'น้องพีอารับทราบค่ะ');
renderPeaOfflineReplyBox(replyText,'📶 ตอบกลับประหยัดเน็ต (<2KB)');
safeToast(`🌸 ${replyText}`);
speakOfflineReplyIfEnabled(replyText);
return{ok:true,replyText,suggestedScreen:data.suggestedScreen || ''};
}catch(err){
const fallbackHelp = api
?api.buildOfflineHelpReplyTh({isTechPage:acc.isTechPage,isTxLoadPage:acc.isTxLoadPage})
:'สามารถสั่งเปิดแท็บ สรุปใบงาน ค้นหาหมุด หรือกรอกใบวัดโหลดในเครื่องได้ทันทีค่ะ';
const msg = `เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ชั่วคราว ระบบสลับใช้คำสั่งในเครื่องแทนค่ะ (${fallbackHelp})`;
renderPeaOfflineReplyBox(msg,'📴 สลับใช้คำสั่งในเครื่อง');
safeToast('📴 เน็ตขาดช่วง: ใช้คำสั่งในเครื่องแบบออฟไลน์ได้ทันทีค่ะ');
return{ok:false,error:msg};
}finally{
isLowDataRequestInFlight = false;
updateVoiceLowDataBarUI();
}
}
async function togglePeaVoicePushToTalk(){
if(!isLoggedIn()){
safeToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานผู้ช่วยน้องพีอาค่ะ');
return;
}
const acc = getVoiceAccessProfile();
if(!acc.canAccessCurrentPage){
safeToast('🔒 บัญชีช่างเทคนิคมีสิทธิ์ใช้งานเฉพาะหน้าปฏิบัติงานช่างภาคสนามเท่านั้นค่ะ');
return;
}
if(isPttListening && activePttSession){
activePttSession.stop();
return;
}
const api = await ensureOfflineVoiceAssistLoaded();
if(!api || !api.isSpeechRecognitionSupported(window)){
const inp = document.getElementById('peaVoiceTextPromptInput');
try{inp?.focus();}catch(e){}
renderPeaOfflineReplyBox(
'เบราว์เซอร์นี้ไม่รองรับไมค์แปลงคำพูดในเครื่อง กรุณาพิมพ์คำสั่งหรือใช้ไมค์บนแป้นพิมพ์มือถือในช่องข้อความด้านล่างแทนค่ะ (ทำงานออฟไลน์ 100%)',
'⌨️ พิมพ์หรือใช้ไมค์แป้นพิมพ์'
);
safeToast('⌨️ กรุณาพิมพ์คำสั่งหรือใช้ปุ่มไมค์บนแป้นพิมพ์มือถือในช่องข้อความค่ะ');
return;
}
api.stopOfflineSpeech(window);
const inp = document.getElementById('peaVoiceTextPromptInput');
isPttListening = true;
updateVoiceLowDataBarUI();
activePttSession = api.createPushToTalkSession(window,{
lang:'th-TH',
maxDurationMs:11000,
onInterim:(previewTxt)=>{
if(inp)inp.value = previewTxt;
},
onEnd:(finalTxt)=>{
isPttListening = false;
activePttSession = null;
updateVoiceLowDataBarUI();
const clean = String(finalTxt || inp?.value || '').trim();
if(!clean){
safeToast('🎙️ ไม่ได้ยินประโยคคำสั่ง กรุณาแตะพูดใหม่อีกครั้งหรือพิมพ์สั่งในช่องข้อความค่ะ');
return;
}
if(inp)inp.value = '';
dispatchPeaOfflineOrLowDataCommand(clean);
},
onError:(errObj)=>{
isPttListening = false;
activePttSession = null;
updateVoiceLowDataBarUI();
const msg = String(errObj?.message || 'ไม่สามารถแปลงเสียงได้ กรุณาพิมพ์สั่งงานในช่องข้อความแทนค่ะ');
renderPeaOfflineReplyBox(msg,'🎙️ แจ้งเตือนไมค์ประหยัดเน็ต');
safeToast(`🎙️ ${msg}`);
try{inp?.focus();}catch(e){}
}
});
}
function clearPeaVoiceConversationMemory(){
clearResumptionHandleState();
safeToast('🧹 ล้างความจำบทสนทนาเดิมเรียบร้อยแล้วค่ะ');
}
function setDockMinimized(minimized){
isDockMinimized = Boolean(minimized);
const panel = document.getElementById('peaVoiceExpandedCard');
const fabWrap = document.getElementById('peaVoiceFloatingBar');
if(panel)panel.classList.toggle('hidden',isDockMinimized);
if(fabWrap)fabWrap.classList.toggle('hidden',!isDockMinimized);
updateVoiceDockStatusUI();
syncVoiceDockModalClearance();
syncPeaVoiceCartoonOverlayUI();
}
function togglePeaLiveVoiceDock(){
if(!isLoggedIn()){
safeToast('🔐 กรุณาเข้าสู่ระบบก่อนใช้งานผู้ช่วยเสียงสดค่ะ');
return;
}
setDockMinimized(!isDockMinimized);
}
function updateMemoryBadgeUI(){
const el = document.getElementById('peaVoiceMemBadge');
if(!el)return;
const hasMem = Boolean(loadValidResumptionState());
const baseLabel = hasMem?'🧠 จำบทสนทนาต่อเนื่อง':'✨ เซสชันใหม่';
const wakeSuffix =(isUserSessionActive && isVoiceScreenWakeLockHeld())?' • 🔆 จอไม่ดับ':'';
el.textContent = baseLabel + wakeSuffix;
}
function buildQuickTopicButtonsHtml(acc){
if(acc.isTxLoadPage){
if(acc.isReadOnlyViewer){
return `
                    <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยอ่านและสรุปผลข้อมูลในใบวัดโหลดหม้อแปลงจำหน่ายที่แสดงอยู่บนหน้าจอตอนนี้ให้ฟังหน่อยค่ะ')" class="col-span-2 py-1.5 px-3 rounded-xl bg-cyan-500/25 hover:bg-cyan-500/35 text-cyan-100 text-center font-extrabold text-[11px] border border-cyan-300/45 truncate">📊 อ่านสรุปผลใบวัดโหลดบนหน้าจอ</button>
                `;
}
return `
                <button type="button" onclick="sendPeaVoiceQuickTopic('พร้อมรับคำสั่งกรอกข้อมูลใบวัดโหลดหม้อแปลงจำหน่ายค่ะ เมื่อผู้ใช้งานบอกค่าใดก็ตาม เช่น เลขที่คำร้อง วันที่วัด รหัส PEA ขนาดหม้อแปลง สถานที่ เพิ่มวงจร กระแส หรือแรงดัน ให้เรียก fillSubWindowForm กรอกลงช่องทันทีในรอบเดียวโดยไม่ต้องถามซ้ำค่ะ', false)" class="col-span-2 py-1.5 px-3 rounded-xl bg-cyan-500/25 hover:bg-cyan-500/35 text-cyan-100 text-center font-extrabold text-[11px] border border-cyan-300/45 truncate">🎙️ สั่งกรอก/แก้ไขใบวัดโหลดด้วยเสียงสด</button>
                <button type="button" onclick="window.PeaTxLoadFormApi && window.PeaTxLoadFormApi.addCircuit && window.PeaTxLoadFormApi.addCircuit()" class="py-1.5 px-2.5 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/35 text-indigo-100 text-left font-extrabold text-[11px] border border-indigo-300/45 truncate">➕ เพิ่มวงจร (+1 วงจร)</button>
                <button type="button" onclick="window.PeaTxLoadFormApi && window.PeaTxLoadFormApi.auditDiscrepancies && window.PeaTxLoadFormApi.auditDiscrepancies()" class="py-1.5 px-2.5 rounded-xl bg-amber-500/25 hover:bg-amber-500/35 text-amber-100 text-left font-extrabold text-[11px] border border-amber-300/45 truncate">🔍 ตรวจจุดไม่ตรง/ตกหล่น</button>
                <button type="button" onclick="window.PeaTxLoadFormApi && window.PeaTxLoadFormApi.undoLastChange && window.PeaTxLoadFormApi.undoLastChange()" class="col-span-2 py-1.5 px-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-100 text-center font-extrabold text-[11px] border border-emerald-300/40 truncate">↩️ ย้อนค่าก่อนแก้ล่าสุด</button>
            `;
}
const explainAllBtn = `
            <button type="button" onclick="sendPeaVoiceQuickTopic('ช่วยอธิบายภาพรวมระบบทั้งหมดครบทุกฟังก์ชันแยกเป็น 9 หมวดการใช้งานหลักให้ฟังแบบกระชับเข้าใจง่าย โดยงดพูดชื่อไฟล์โค้ดทุกชนิดค่ะ')" class="col-span-2 py-1.5 px-3 rounded-xl bg-violet-500/25 hover:bg-violet-500/35 text-violet-100 text-center font-extrabold text-[11px] border border-violet-300/45 truncate">📚 อธิบายภาพรวมครบทุกฟังก์ชัน (9 หมวด)</button>
        `;
if(acc.isTechPage){
if(acc.isReadOnlyViewer){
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
if(acc.isReadOnlyViewer){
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
function startVisualizerLoop(){
if(visualizerAnimId)cancelAnimationFrame(visualizerAnimId);
const tick =()=>{
if(!isUserSessionActive)return;
const bars = document.querySelectorAll('.pea-voice-wave-bar');
const activeLvl = isAiSpeakingNow?(0.35 + Math.random()* 0.6):currentMicLevel;
bars.forEach((b,idx)=>{
const h = Math.max(4,Math.min(22,Math.round(4 + activeLvl * 18 *((idx % 3 + 1)/ 2.2))));
b.style.height = `${h}px`;
});
visualizerAnimId = requestAnimationFrame(tick);
};
visualizerAnimId = requestAnimationFrame(tick);
}
function updateVoiceDockStatusUI(){
const acc = getVoiceAccessProfile();
const loggedNow = isLoggedIn();
const shouldHideDock = shouldHideFullVoiceDock(acc,loggedNow);
const dockRoot = document.getElementById('peaLiveVoiceDock');
if(dockRoot){
dockRoot.setAttribute('data-pea-voice-session-active',(isUserSessionActive || isLiveConnecting)?'1':'0');
dockRoot.classList.toggle('hidden',shouldHideDock);
}
const grpEl = document.getElementById('peaVoiceGroupLabel');
if(grpEl)grpEl.textContent = getVoiceScopeDisplayLabel();
const modeEl = document.getElementById('peaVoiceModeBadge');
if(modeEl)modeEl.textContent = acc.modeBadgeText;
const autoPresTextEl = document.getElementById('peaVoiceAutoPresentText');
if(autoPresTextEl){
autoPresTextEl.textContent = acc.isTxLoadPage
?'🎬 แนะนำวิธีใช้งาน & ตรวจใบวัดโหลดหม้อแปลง'
:(acc.isTechPage
?'🎬 พรีเซนต์หน้าช่างครบทุกฟีเจอร์ (Auto-Scroll)'
:'🎬 พรีเซนต์ศูนย์สั่งการครบทุกฟีเจอร์ (Auto-Scroll)');
}
const textInpEl = document.getElementById('peaVoiceTextPromptInput');
if(textInpEl && acc.isTxLoadPage && voiceSessionMode !== 'interpreter'){
textInpEl.placeholder = 'พิมพ์สั่งกรอกค่า เพิ่มวงจร แก้จุดไม่ตรง หรือถามน้องพีอา...';
}
const quickGridEl = document.getElementById('peaVoiceQuickTopicsGrid');
const quickKey = `${acc.pageKind}|${acc.role}`;
if(quickGridEl && quickKey !== lastRenderedQuickTopicsKey){
lastRenderedQuickTopicsKey = quickKey;
quickGridEl.innerHTML = buildQuickTopicButtonsHtml(acc);
}
const keyBtnEl = document.getElementById('peaVoiceKeySetupBtn');
if(keyBtnEl){
keyBtnEl.classList.toggle('hidden',acc.isReadOnlyViewer);
}
const statusBadge = document.getElementById('peaVoiceStatusText');
const miniStatus = document.getElementById('peaVoiceMiniStatusText');
const mainBtn = document.getElementById('peaVoiceMainActionBtn');
const muteBtn = document.getElementById('peaVoiceMuteBtn');
const miniStopBtn = document.getElementById('peaVoiceMiniStopBtn');
const miniMuteBtn = document.getElementById('peaVoiceMiniMuteBtn');
const dotEl = document.getElementById('peaVoiceLiveDot');
const isInterp = voiceSessionMode === 'interpreter';
const interpCfg = getInterpreterPairConfig(interpreterPairId);
const interpDirLabel = getInterpreterDirectionLabelTh(interpreterDirection,interpCfg);
let statusStr = isInterp
?`🌐 โหมดล่ามสด ${interpCfg.flag} ${interpDirLabel}`
:(acc.isTxLoadPage
?'ช่วยกรอกข้อมูล เพิ่มวงจร & แก้ไขจุดไม่ตรงในใบวัดโหลด'
:(acc.isTechPage
?'พร้อมอธิบายครบทุกฟังก์ชัน & ช่วยงานช่างภาคสนาม'
:'พร้อมอธิบายครบทุกฟังก์ชัน 9 หมวด & สั่งงานด้วยเสียง'));
let miniStr = isInterp
?`🌐 ล่าม ${interpCfg.shortCode}`
:(acc.isTxLoadPage
?'🎙️ ผู้ช่วย AI วัดโหลด'
:(acc.isTechPage?'🎙️ ผู้ช่วย AI หน้าช่าง':'🎙️ ผู้ช่วย AI พรีเซนต์'));
const detectedForUi = detectCurrentVisibleScreenState();
updateVoiceDockScreenBadgeUI(detectedForUi);
const sharePrefix = (!isInterp && isScreenShareActive)?'🖥️ ':'';
if(isLiveConnecting || isReconnecting){
statusStr = isReconnecting?`🔄 กำลังต่อสัญญาณเสียงอัตโนมัติ (${reconnectAttemptCount}/${MAX_AUTO_RECONNECT_ATTEMPTS})...`:(isInterp?`⏳ กำลังเชื่อมต่อล่ามสด (${interpCfg.shortCode})...`:'⏳ กำลังเชื่อมต่อน้องพีอา...');
miniStr = '⏳ กำลังเชื่อมต่อ...';
}else if(isLiveConnected){
if(isInterp){
if(isAiSpeakingNow){
statusStr = `🌐 กำลังแปลเสียงสด (${interpCfg.flag} ${interpCfg.shortCode}) • พูดแทรกได้`;
miniStr = `🌐 กำลังแปล ${interpCfg.shortCode}`;
}else if(isMicMuted){
statusStr = `🔇 ปิดไมค์ล่ามชั่วคราว • ${interpCfg.shortCode}`;
miniStr = '🔇 ปิดไมค์ล่าม';
}else{
statusStr = `🎤 ล่ามสดกำลังฟัง (${interpCfg.flag} ${interpDirLabel})`;
miniStr = `🎤 ล่าม ${interpCfg.shortCode}`;
}
}else if(pendingToolCallCount > 0){
statusStr = `⚡ ${sharePrefix}กำลังสลับหน้าจอ: ${detectedForUi.shortBadgeTh}`;
miniStr = `⚡ ${detectedForUi.shortBadgeTh}`;
}else if(isAiSpeakingNow){
statusStr = `🌸 ${sharePrefix}กำลังบรรยาย: ${detectedForUi.shortBadgeTh} (พูดแทรกได้)`;
miniStr = `🌸 ${detectedForUi.shortBadgeTh}`;
}else if(isMicMuted){
statusStr = `🔇 ${sharePrefix}ปิดไมค์ชั่วคราว • ${detectedForUi.shortBadgeTh}`;
miniStr = '🔇 ปิดไมค์อยู่';
}else{
statusStr = `🎤 ${sharePrefix}กำลังฟังคุณอยู่ • ${detectedForUi.shortBadgeTh}`;
miniStr = `🎤 ${detectedForUi.shortBadgeTh}`;
}
}else if(!isInterp && isScreenShareActive){
statusStr = `🖥️ แชร์จอสดพร้อมแล้ว • กดเริ่มคุยสดเพื่อถามจากหน้าจอได้เลยค่ะ`;
miniStr = `🖥️ แชร์จอสดอยู่`;
}
const netCondUi = getEffectiveLowDataNetworkState();
if(!isLiveConnected && !isLiveConnecting && !isReconnecting && !isInterp && netCondUi.shouldUseLowDataMode){
statusStr = netCondUi.isOffline
?`📴 โหมดออฟไลน์ในเครื่อง • สั่งเปิดหน้าจอ/กรอกฟอร์ม/สรุปงานได้ทันที`
:`📶 โหมดประหยัดเน็ต • พูดทีละประโยคหรือพิมพ์สั่งงานไม่สะดุด`;
miniStr = netCondUi.isOffline?'📴 AI ออฟไลน์':'📶 AI ประหยัดเน็ต';
}
if(statusBadge)statusBadge.textContent = statusStr;
if(miniStatus)miniStatus.textContent = miniStr;
updateVoiceLowDataBarUI();
if(dotEl){
dotEl.className = isLiveConnected
?'w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping shrink-0'
:((isLiveConnecting || isReconnecting)?'w-2.5 h-2.5 rounded-full bg-amber-300 animate-pulse shrink-0':'w-2.5 h-2.5 rounded-full bg-rose-200 shrink-0');
}
if(mainBtn){
if(isUserSessionActive){
mainBtn.textContent = isInterp?'⏹️ หยุดล่ามแปลภาษาสด':'⏹️ จบการสนทนา / คืนค่าหน้าจอ';
mainBtn.className = 'w-full py-2.5 px-4 rounded-2xl font-extrabold text-xs sm:text-sm text-white bg-rose-600 hover:bg-rose-700 shadow-lg transition';
mainBtn.onclick =()=> stopPeaLiveVoiceSession(false);
}else if(isInterp){
mainBtn.textContent = `🌐 เริ่มล่ามแปลภาษาสด (${interpCfg.shortCode})`;
mainBtn.className = 'w-full py-2.5 px-4 rounded-2xl font-extrabold text-xs sm:text-sm text-white bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-600 hover:brightness-110 shadow-lg transition';
mainBtn.onclick =()=> startPeaLiveVoiceSession();
}else{
mainBtn.textContent = '🎙️ เริ่มคุยสดกับน้องพีอา (Gemini Live)';
mainBtn.className = 'w-full py-2.5 px-4 rounded-2xl font-extrabold text-xs sm:text-sm text-slate-950 bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 hover:brightness-105 shadow-lg transition';
mainBtn.onclick =()=> startPeaLiveVoiceSession();
}
}
if(muteBtn){
muteBtn.classList.toggle('hidden',!isUserSessionActive);
muteBtn.textContent = isMicMuted?'🔇 เปิดไมค์':'🎙️ ปิดไมค์';
}
if(miniStopBtn)miniStopBtn.classList.toggle('hidden',!isUserSessionActive);
if(miniMuteBtn){
miniMuteBtn.classList.toggle('hidden',!isUserSessionActive);
miniMuteBtn.textContent = isMicMuted?'🔇':'🎙️';
}
document.querySelectorAll('[data-pea-voice-opt]').forEach(btn =>{
const active = btn.getAttribute('data-pea-voice-opt')=== selectedFemaleVoice;
btn.className = active
?'flex-1 py-1.5 px-2 rounded-xl text-[11px] font-extrabold bg-pink-500 text-white shadow border border-pink-300'
:'flex-1 py-1.5 px-2 rounded-xl text-[11px] font-bold bg-white/10 text-slate-200 hover:bg-white/20 border border-white/15';
});
document.querySelectorAll('[data-pea-session-mode]').forEach(btn =>{
const active = btn.getAttribute('data-pea-session-mode')=== voiceSessionMode;
btn.setAttribute('aria-pressed',active?'true':'false');
btn.classList.toggle('is-active',active);
});
const assistantSecEl = document.getElementById('peaVoiceAssistantSections');
const interpPanelEl = document.getElementById('peaVoiceInterpreterPanel');
if(assistantSecEl)assistantSecEl.classList.toggle('hidden',isInterp);
if(interpPanelEl)interpPanelEl.classList.toggle('hidden',!isInterp);
if(quickGridEl)quickGridEl.classList.toggle('hidden',isInterp);
const pairSelectEl = document.getElementById('peaVoiceInterpPairSelect');
if(pairSelectEl && pairSelectEl.value !== interpreterPairId){
pairSelectEl.value = interpreterPairId;
}
document.querySelectorAll('[data-pea-interp-dir]').forEach(btn =>{
const active = btn.getAttribute('data-pea-interp-dir')=== interpreterDirection;
btn.setAttribute('aria-pressed',active?'true':'false');
btn.classList.toggle('is-active',active);
});
const promptInpEl = document.getElementById('peaVoiceTextPromptInput');
const promptHintEl = document.getElementById('peaVoicePromptHintText');
if(promptInpEl){
if(isInterp){
promptInpEl.placeholder = `พิมพ์ข้อความไทยหรือ${interpCfg.foreignNameTh}เพื่อให้ล่ามแปลออกเสียง...`;
}else if(acc.isTxLoadPage){
const activePending = txPendingFieldSlot && txPendingFieldSlot.expiresAt > Date.now()?txPendingFieldSlot:null;
promptInpEl.placeholder = activePending
?`พิมพ์ค่าของ "${activePending.label}" ต่อได้เลย เช่น ${activePending.example}`
:'พิมพ์สั่งกรอกค่า (เช่น เลขที่คำร้อง 160) เพิ่มวงจร หรือแก้จุดไม่ตรง...';
}else{
promptInpEl.placeholder = 'พิมพ์ถามน้องพีอา หรือสั่งเปิดฟังก์ชันต่างๆ...';
}
}
if(promptHintEl){
promptHintEl.textContent = isInterp
?`แปลออกเสียงทันที (${interpCfg.flag} ${interpDirLabel})`
:(acc.isTxLoadPage?'พิมพ์หรือพูดสั่งกรอกใบวัดโหลดได้ทุกช่องทันที':'ถามวิธีใช้ หรือสั่งเปิดหน้าจอได้ทันที');
}
if(isInterp){
renderPeaVoiceInterpreterTranscriptUI();
}
updateScreenSharePreviewUI();
updateMemoryBadgeUI();
syncVoiceDockModalClearance();
}
function syncRuntimeAuthAndGroupChanges(){
const acc = getVoiceAccessProfile();
const loggedNow = isLoggedIn();
const shouldHideDock = shouldHideFullVoiceDock(acc,loggedNow);
const dockRoot = document.getElementById('peaLiveVoiceDock');
if((isUserSessionActive || isLiveConnecting || isScreenShareActive)&&(!loggedNow || !acc.canAccessCurrentPage)){
lastKnownLoggedInState = loggedNow;
lastKnownGroupApiKey = getGroupApiKey();
stopPeaLiveScreenShare(true);
stopPeaLiveVoiceSession(true);
safeToast(!loggedNow
?'🛑 ปิดผู้ช่วยเสียงสดอัตโนมัติเนื่องจากออกจากระบบแล้วค่ะ'
:'🔒 ปิดผู้ช่วยเสียงสดอัตโนมัติเนื่องจากสิทธิ์บัญชีไม่ตรงกับหน้าปัจจุบันค่ะ');
return;
}
const curScope = getVoiceScopeDisplayLabel();
const curKey = getGroupApiKey();
const loginChanged =(loggedNow !== lastKnownLoggedInState);
const scopeChanged = Boolean(lastKnownScopeLabel && curScope !== lastKnownScopeLabel);
const roleChanged = Boolean(lastKnownUserRole && acc.role !== lastKnownUserRole);
const pageChanged = Boolean(lastKnownPageKind && acc.pageKind !== lastKnownPageKind);
const keyChanged = Boolean((curKey || lastKnownGroupApiKey)&& curKey !== lastKnownGroupApiKey);
const visibilityMismatch = Boolean(dockRoot && dockRoot.classList.contains('hidden')!== shouldHideDock);
if((isUserSessionActive || isLiveConnecting)&& !curKey){
lastKnownLoggedInState = loggedNow;
lastKnownScopeLabel = curScope;
lastKnownUserRole = acc.role;
lastKnownPageKind = acc.pageKind;
lastKnownGroupApiKey = '';
stopPeaLiveVoiceSession(true);
safeToast(`🔑 หยุดผู้ช่วยเสียงสดชั่วคราว เนื่องจากสาขา (${getActiveVoiceGroup()}) ยังไม่ได้ตั้งค่า Gemini API Key ค่ะ`);
return;
}
if(loginChanged || scopeChanged || roleChanged || pageChanged || keyChanged || visibilityMismatch){
lastKnownLoggedInState = loggedNow;
lastKnownScopeLabel = curScope;
lastKnownUserRole = acc.role;
lastKnownPageKind = acc.pageKind;
lastKnownGroupApiKey = curKey;
updateVoiceDockStatusUI();
if((scopeChanged || roleChanged || pageChanged || keyChanged)&& isUserSessionActive && curKey && loggedNow && acc.canAccessCurrentPage){
if(reconnectTimer){clearTimeout(reconnectTimer);reconnectTimer = null;}
if(goAwaySwapTimer){clearTimeout(goAwaySwapTimer);goAwaySwapTimer = null;}
pendingGoAwayReconnect = false;
if(liveWs){disposeWebSocketCleanly(liveWs,'context_or_role_updated');liveWs = null;}
sessionEpoch++;
const currentEpoch = sessionEpoch;
if(deferredClientPromptAfterTools && !pendingTopicCueAfterConnect){
pendingTopicCueAfterConnect = deferredClientPromptAfterTools;
}
deferredClientPromptAfterTools = '';
isReconnecting = true;
isLiveConnected = false;
isLiveConnecting = false;
isServerTurnGenerating = false;
isInteractionInProgress = false;
bargeInHoldUntilMs = 0;
txLiveTurnInputTranscript = '';
txLiveTurnHadFillCall = false;
suppressRedundantTxFillToolUntilMs = 0;
cancelledToolCallIds.clear();
pendingToolCallCount = 0;
reconnectAttemptCount = 0;
stopAiAudioPlaybackImmediately();
openLiveSessionWithFailover(curKey,currentEpoch).catch((err)=>{
if(isUserSessionActive && currentEpoch === sessionEpoch && !err?.isInvalidKey){
reconnectLiveSessionSeamlessly('context_switch_retry');
}
});
}
}else{
lastKnownUserRole = acc.role;
lastKnownPageKind = acc.pageKind;
if(curScope !==(document.getElementById('peaVoiceGroupLabel')?.textContent || '')||
`${acc.pageKind}|${acc.role}` !== lastRenderedQuickTopicsKey){
updateVoiceDockStatusUI();
}
}
}
function bindCoreRealtimeEventsIfNeeded(){
const Core = getCore();
if(!coreRealtimeHooked && Core && typeof Core.onRealtimeChange === 'function'){
coreRealtimeHooked = true;
Core.onRealtimeChange((keys)=>{
if(!Array.isArray(keys))return;
if(keys.some(k => k === 'elec_app_logged_in' || k === 'elec_app_current_group' || k === 'elec_app_current_role' || k === 'gemini_api_key' || String(k).startsWith(SHARED_GROUP_AI_KEY_PREFIX))){
syncRuntimeAuthAndGroupChanges();
}
});
}
}
function injectPeaLiveVoiceDockUI(){
bindCoreRealtimeEventsIfNeeded();
let inheritedBottom = '';
let inheritedRight = '';
const existingDock = document.getElementById('peaLiveVoiceDock');
if(existingDock){
if(existingDock.getAttribute('data-pea-voice-stub')=== '1'){
inheritedBottom = existingDock.style.bottom || '';
inheritedRight = existingDock.style.right || '';
const manualFlag = existingDock.getAttribute('data-pea-manual-pos');
if(manualFlag &&(inheritedBottom || inheritedRight)){
userManualDockPos ={
rightPx:Math.max(8,parseInt(inheritedRight,10)|| 12),
bottomPx:Math.max(12,parseInt(inheritedBottom,10)|| 12)
};
saveVoiceDockPos(userManualDockPos);
}
existingDock.remove();
}else{
return;
}
}
if(!userManualDockPos){
userManualDockPos = loadSavedVoiceDockPos();
}
if(userManualDockPos){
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
if(!guardStyleEl){
guardStyleEl = document.createElement('style');
guardStyleEl.id = 'peaLiveVoiceGuardStyle';
document.head.appendChild(guardStyleEl);
}
guardStyleEl.textContent = `
            body:has(#loginScreen:not(.hidden)) #peaLiveVoiceDock,
            body:has(#techLoginScreen:not(.hidden)) #peaLiveVoiceDock,
            body:has(#peaBootSplash:not(.splash-hide)) #peaLiveVoiceDock,
            body:has(#peaWorkTrackingOverlay:not(.hidden), #techTxLoadDrawerModal:not(.hidden), #peaOutageRadioOverlay:not(.hidden), #orRemoteLineSignOverlay:not(.hidden), #peaGasStudioModal:not(.hidden), #peaGasConfirmModal:not(.hidden), #peaDutyRosterModal:not(.hidden), #inspectModal:not(.hidden), #techMaterialSummaryModal:not(.hidden), #techMaterialCatalogModal:not(.hidden), #pmPlanFormModal:not(.hidden), #peaUniversalGpsPickerModal:not(.hidden), #peaPinMainlineFuseModal:not(.hidden), #peaSystemManageDrawer:not(.hidden), #pmFormMiniMapWrap.fixed) #peaLiveVoiceDock:not([data-pea-voice-session-active="1"]) {
                display: none !important;
            }
            #peaVoiceChatCartoonBox {
                position: relative;
                border-radius: 22px;
                min-height: 92px;
                background: linear-gradient(145deg, rgba(15, 23, 42, 0.92), rgba(30, 41, 59, 0.94));
                border: 1px solid rgba(125, 211, 252, 0.32);
                box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 8px 20px rgba(2, 6, 23, 0.35);
                overflow: hidden;
                transition: border-color 0.16s ease, box-shadow 0.16s ease;
            }
            #peaVoiceChatCartoonBox:focus-within {
                border-color: rgba(56, 189, 248, 0.85);
                box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 0 0 2px rgba(56, 189, 248, 0.28), 0 8px 20px rgba(2, 6, 23, 0.38);
            }
            #peaVoiceTextPromptInput {
                width: 100%;
                background: transparent;
                color: #f8fafc;
                font-size: 12px;
                line-height: 1.45;
                font-weight: 500;
                border: none;
                outline: none !important;
                box-shadow: none !important;
                padding: 2px 30px 2px 2px;
            }
            #peaVoiceTextPromptInput::placeholder {
                color: #94a3b8;
            }
            #peaVoiceTextPromptSendBtn {
                width: 28px;
                height: 28px;
                border-radius: 9999px;
                background: linear-gradient(135deg, #38bdf8, #6366f1);
                color: #ffffff;
                border: 1px solid rgba(255, 255, 255, 0.35);
                display: inline-flex;
                align-items: center;
                justify-content: center;
                font-size: 14px;
                font-weight: 800;
                line-height: 1;
                cursor: pointer;
                box-shadow: 0 3px 10px rgba(56, 189, 248, 0.38);
                transition: transform 0.14s ease, filter 0.14s ease;
            }
            #peaVoiceTextPromptSendBtn:hover {
                filter: brightness(1.12);
                transform: translateY(-1px);
            }
            #peaVoiceCartoonOverlay {
                position: absolute;
                inset: 0;
                z-index: 12;
                border-radius: 22px;
                background: linear-gradient(155deg, rgba(14, 116, 144, 0.44) 0%, rgba(10, 31, 58, 0.56) 52%, rgba(12, 74, 110, 0.48) 100%);
                backdrop-filter: blur(3.5px) saturate(1.24);
                -webkit-backdrop-filter: blur(3.5px) saturate(1.24);
                border: 1.5px solid rgba(186, 230, 253, 0.72);
                box-shadow: inset 0 0 18px rgba(125, 211, 252, 0.34), inset 0 1px 2px rgba(255, 255, 255, 0.45), inset 0 -10px 18px rgba(8, 20, 38, 0.44);
                overflow: hidden;
            }
            #peaVoiceCartoonCanvas {
                width: 100%;
                height: 100%;
                display: block;
                image-rendering: -moz-crisp-edges;
                image-rendering: crisp-edges;
                image-rendering: pixelated;
            }
            #peaVoiceCartoonCloseBtn {
                position: absolute;
                top: 7px;
                right: 7px;
                z-index: 25;
                width: 26px;
                height: 26px;
                border-radius: 9999px;
                background: rgba(15, 23, 42, 0.80);
                color: #f8fafc;
                border: 1px solid rgba(255, 255, 255, 0.28);
                display: flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                transition: transform 0.14s ease, background-color 0.14s ease;
            }
            #peaVoiceCartoonCloseBtn:hover {
                background: rgba(15, 23, 42, 0.96);
                transform: scale(1.06);
            }
            #peaVoiceCartoonModeBtn {
                position: absolute;
                bottom: 6px;
                left: 8px;
                z-index: 25;
                padding: 2px 8px;
                border-radius: 9999px;
                background: rgba(15, 23, 42, 0.62);
                color: #e0f2fe;
                border: 1px solid rgba(186, 230, 253, 0.34);
                font-size: 10px;
                font-weight: 700;
                cursor: pointer;
                backdrop-filter: blur(4px);
                -webkit-backdrop-filter: blur(4px);
                transition: background-color 0.14s ease;
            }
            #peaVoiceCartoonModeBtn:hover {
                background: rgba(15, 23, 42, 0.88);
            }
            #peaVoiceModeSwitchBar {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 6px;
                padding: 4px;
                border-radius: 14px;
                background: rgba(15, 23, 42, 0.72);
                border: 1px solid rgba(148, 163, 184, 0.28);
            }
            .pea-session-mode-btn {
                padding: 6px 8px;
                border-radius: 10px;
                font-size: 11px;
                font-weight: 800;
                color: #cbd5e1;
                background: transparent;
                border: 1px solid transparent;
                cursor: pointer;
                transition: all 0.15s ease;
                text-align: center;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            .pea-session-mode-btn:hover {
                color: #ffffff;
                background: rgba(255, 255, 255, 0.08);
            }
            .pea-session-mode-btn[data-pea-session-mode="assistant"].is-active {
                background: linear-gradient(135deg, #ec4899, #8b5cf6);
                color: #ffffff;
                border-color: rgba(249, 168, 212, 0.55);
                box-shadow: 0 3px 10px rgba(236, 72, 153, 0.35);
            }
            .pea-session-mode-btn[data-pea-session-mode="interpreter"].is-active {
                background: linear-gradient(135deg, #10b981, #0ea5e9);
                color: #ffffff;
                border-color: rgba(110, 231, 183, 0.6);
                box-shadow: 0 3px 10px rgba(16, 185, 129, 0.35);
            }
            #peaVoiceInterpreterPanel {
                border-radius: 18px;
                background: linear-gradient(160deg, rgba(6, 78, 59, 0.36), rgba(15, 23, 42, 0.88));
                border: 1px solid rgba(52, 211, 153, 0.42);
                padding: 10px;
                display: flex;
                flex-direction: column;
                gap: 8px;
            }
            #peaVoiceInterpreterPanel.hidden {
                display: none !important;
            }
            #peaVoiceInterpPairSelect {
                width: 100%;
                border-radius: 12px;
                background: rgba(15, 23, 42, 0.92);
                color: #f8fafc;
                border: 1px solid rgba(52, 211, 153, 0.48);
                padding: 7px 10px;
                font-size: 12px;
                font-weight: 700;
                outline: none;
            }
            #peaVoiceInterpPairSelect:focus {
                border-color: #34d399;
                box-shadow: 0 0 0 2px rgba(52, 211, 153, 0.25);
            }
            .pea-interp-dir-row {
                display: grid;
                grid-template-columns: repeat(3, 1fr);
                gap: 5px;
            }
            .pea-interp-dir-btn {
                padding: 5px 4px;
                border-radius: 10px;
                font-size: 10px;
                font-weight: 800;
                color: #cbd5e1;
                background: rgba(15, 23, 42, 0.65);
                border: 1px solid rgba(148, 163, 184, 0.26);
                cursor: pointer;
                transition: all 0.14s ease;
                text-align: center;
            }
            .pea-interp-dir-btn.is-active {
                background: rgba(16, 185, 129, 0.28);
                color: #a7f3d0;
                border-color: rgba(52, 211, 153, 0.72);
            }
            #peaVoiceInterpreterTranscript {
                min-height: 74px;
                max-height: 132px;
                overflow-y: auto;
                border-radius: 12px;
                background: rgba(2, 6, 23, 0.72);
                border: 1px solid rgba(148, 163, 184, 0.22);
                padding: 8px;
                display: flex;
                flex-direction: column;
                gap: 6px;
            }
            .pea-interp-empty {
                font-size: 11px;
                line-height: 1.45;
                color: #94a3b8;
                text-align: center;
                padding: 8px 4px;
            }
            .pea-interp-bubble {
                padding: 6px 8px;
                border-radius: 10px;
                font-size: 11px;
                line-height: 1.4;
                display: flex;
                flex-direction: column;
                gap: 2px;
            }
            .pea-interp-user {
                background: rgba(51, 65, 85, 0.65);
                border: 1px solid rgba(148, 163, 184, 0.28);
                color: #e2e8f0;
            }
            .pea-interp-ai {
                background: rgba(6, 95, 70, 0.55);
                border: 1px solid rgba(52, 211, 153, 0.48);
                color: #ecfdf5;
            }
            .pea-interp-tag {
                font-size: 9px;
                font-weight: 800;
                opacity: 0.85;
            }
            .pea-interp-text {
                word-break: break-word;
            }
            .pea-interp-phrase-grid {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 5px;
            }
            .pea-interp-phrase-btn {
                padding: 6px 7px;
                border-radius: 10px;
                font-size: 10px;
                font-weight: 800;
                color: #e0f2fe;
                background: rgba(14, 116, 144, 0.28);
                border: 1px solid rgba(56, 189, 248, 0.36);
                text-align: left;
                cursor: pointer;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                transition: background-color 0.14s ease;
            }
            .pea-interp-phrase-btn:hover {
                background: rgba(14, 116, 144, 0.52);
            }
        `;
const dock = document.createElement('div');
dock.id = 'peaLiveVoiceDock';
dock.className = 'fixed bottom-3 right-3 z-[1490] max-w-[calc(100vw-1.25rem)] select-none transition-[bottom,right] duration-150 ease-out touch-none';
if(inheritedBottom)dock.style.bottom = inheritedBottom;
if(inheritedRight)dock.style.right = inheritedRight;
if(userManualDockPos)dock.setAttribute('data-pea-manual-pos','1');
dock.innerHTML = `
            <div id="peaVoiceFloatingBar" class="cursor-grab flex items-center gap-1.5 bg-gradient-to-r from-fuchsia-700 via-rose-600 to-indigo-800 text-white px-3 py-2 rounded-full shadow-2xl border-2 border-white/40 backdrop-blur-md">
                <button type="button" onclick="togglePeaLiveVoiceDock()" class="flex items-center gap-2 text-left min-w-0">
                    <span id="peaVoiceLiveDot" class="w-2.5 h-2.5 rounded-full bg-rose-200 shrink-0"></span>
                    <span id="peaVoiceMiniStatusText" class="text-xs font-extrabold truncate max-w-[155px]">${acc.isTxLoadPage?'🎙️ ผู้ช่วย AI วัดโหลด':(acc.isTechPage?'🎙️ ผู้ช่วย AI หน้าช่าง':'🎙️ ผู้ช่วย AI พรีเซนต์')}</span>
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
                        <div id="peaVoiceStatusText" class="text-[11px] text-pink-100 truncate mt-0.5">${acc.isTxLoadPage?'พิมพ์หรือพูดสั่งกรอก เพิ่มวงจร หรือแก้ไขใบวัดโหลดได้ทุกช่อง':'พร้อมอธิบายครบทุกฟังก์ชัน 9 หมวด &amp; สั่งงานด้วยเสียง'}</div>
                    </div>
                    <button type="button" onclick="setDockMinimized(true)" class="px-2.5 py-1 rounded-xl bg-black/25 hover:bg-black/40 text-xs font-extrabold border border-white/25 shrink-0">ย่อลง ▾</button>
                </div>

                <div class="p-3.5 space-y-2.5 text-xs max-h-[80vh] overflow-y-auto">
                    <div id="peaVoiceModeSwitchBar" role="tablist" aria-label="สลับโหมดผู้ช่วย AI หรือโหมดล่ามแปลภาษาสด">
                        <button type="button" class="pea-session-mode-btn is-active" data-pea-session-mode="assistant" onclick="switchPeaVoiceSessionMode('assistant')" aria-pressed="true">🌸 ผู้ช่วยน้องพีอา</button>
                        <button type="button" class="pea-session-mode-btn" data-pea-session-mode="interpreter" onclick="switchPeaVoiceSessionMode('interpreter')" aria-pressed="false">🌐 ล่ามแปลภาษาสด</button>
                    </div>

                    <div class="flex items-center gap-1.5">
                        <button type="button" data-pea-voice-opt="Aoede" onclick="switchPeaFemaleVoice('Aoede')">🌸 นุ่มนวล (Aoede)</button>
                        <button type="button" data-pea-voice-opt="Kore" onclick="switchPeaFemaleVoice('Kore')">✨ สดใส (Kore)</button>
                    </div>

                    <div class="flex gap-1.5">
                        <button id="peaVoiceMainActionBtn" type="button" class="w-full py-2.5 px-4 rounded-2xl font-extrabold text-xs sm:text-sm text-slate-950 bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 shadow-lg">🎙️ เริ่มคุยสดกับน้องพีอา (Gemini Live)</button>
                        <button id="peaVoiceMuteBtn" type="button" onclick="togglePeaLiveMicMute()" class="hidden shrink-0 px-3 py-2 rounded-2xl font-extrabold text-xs bg-slate-700 hover:bg-slate-600 border border-white/20">🎙️ ปิดไมค์</button>
                    </div>

                    <div id="peaVoiceLowDataBar" class="rounded-2xl bg-slate-800/95 border border-amber-300/35 p-2.5 space-y-1.5">
                        <div class="flex items-center justify-between gap-1.5 flex-wrap">
                            <span id="peaVoiceNetHealthBadge" class="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/35 truncate">🟢 เน็ตปกติ (พร้อมคุยเสียงสด)</span>
                            <div class="flex items-center gap-1 shrink-0">
                                <button id="peaVoiceLowDataModeBtn" type="button" onclick="cyclePeaVoiceLowDataMode()" aria-label="สลับโหมดประหยัดเน็ตและออฟไลน์อัตโนมัติ" class="px-2 py-0.5 rounded-lg text-[10px] font-extrabold bg-white/10 hover:bg-white/20 text-amber-200 border border-amber-300/35 transition">📶 ประหยัดเน็ต: อัตโนมัติ</button>
                                <button id="peaVoiceOfflineTtsBtn" type="button" onclick="togglePeaVoiceOfflineTts()" aria-label="สลับเสียงอ่านตอบกลับภาษาไทยในเครื่อง" aria-pressed="true" class="px-1.5 py-0.5 rounded-lg text-[10px] font-bold bg-white/10 hover:bg-white/20 text-sky-200 border border-sky-300/30 transition">🔊 อ่านไทย</button>
                            </div>
                        </div>
                        <button id="peaVoicePttBtn" type="button" onclick="togglePeaVoicePushToTalk()" aria-label="พูดสั่งงานทีละประโยคแบบประหยัดเน็ตและออฟไลน์" class="w-full py-1.5 px-3 rounded-xl font-bold text-[11px] bg-slate-800/90 hover:bg-slate-700/90 text-amber-200 border border-amber-300/30 flex items-center justify-center gap-1.5 transition">🎙️ พูดสั่งทีละประโยค (ประหยัดเน็ต 50 เท่า • ไม่สตรีมเสียงสด)</button>
                        <div id="peaVoiceOfflineReplyBox" class="hidden rounded-xl bg-slate-950/90 border border-teal-400/45 p-2 space-y-1">
                            <div class="flex items-center justify-between gap-1.5">
                                <span id="peaVoiceOfflineReplyBadge" class="text-[10px] font-extrabold text-teal-300">⚡ สั่งงานในเครื่อง 0 ms</span>
                                <button type="button" onclick="closePeaVoiceOfflineReplyBox()" aria-label="ปิดกล่องข้อความตอบกลับ" class="text-[10px] font-bold text-slate-400 hover:text-white px-1">✕</button>
                            </div>
                            <p id="peaVoiceOfflineReplyText" class="text-[11px] leading-relaxed text-slate-100 break-words"></p>
                        </div>
                    </div>

                    <div id="peaVoiceInterpreterPanel" class="hidden">
                        <div class="flex items-center justify-between gap-2">
                            <span class="text-[11px] font-extrabold text-emerald-300">🌐 เลือกคู่ภาษาล่ามสด (10 ภาษา)</span>
                            <span class="text-[10px] font-bold text-teal-200 bg-emerald-500/20 border border-emerald-400/35 px-2 py-0.5 rounded-full">แปลทันที + ซับสด</span>
                        </div>
                        <select id="peaVoiceInterpPairSelect" aria-label="เลือกคู่ภาษาล่ามแปลภาษาสด" onchange="setPeaVoiceInterpreterPair(this.value)">
                            ${INTERPRETER_LANGUAGE_PAIRS.map(p => `<option value="${p.id}"${p.id === interpreterPairId?' selected':''}>${safeEsc(p.labelTh)}</option>`).join('')}
                        </select>
                        <div class="pea-interp-dir-row" role="group" aria-label="ทิศทางการแปลภาษาสด">
                            <button type="button" class="pea-interp-dir-btn" data-pea-interp-dir="bi" onclick="setPeaVoiceInterpreterDirection('bi')">⇄ สลับ 2 ทาง</button>
                            <button type="button" class="pea-interp-dir-btn" data-pea-interp-dir="to_foreign" onclick="setPeaVoiceInterpreterDirection('to_foreign')">ไทย → ต่างชาติ</button>
                            <button type="button" class="pea-interp-dir-btn" data-pea-interp-dir="to_thai" onclick="setPeaVoiceInterpreterDirection('to_thai')">ต่างชาติ → ไทย</button>
                        </div>
                        <div class="flex items-center justify-between gap-2 pt-0.5">
                            <span class="text-[10px] font-bold text-slate-300">💬 ซับไตเติลแปลสด (โชว์ลูกค้าอ่านได้)</span>
                            <div class="flex items-center gap-2">
                                <button type="button" onclick="copyPeaVoiceInterpreterTranscript()" class="text-[10px] font-bold text-emerald-300 hover:text-emerald-200">📋 คัดลอก</button>
                                <button type="button" onclick="clearPeaVoiceInterpreterTranscript()" class="text-[10px] font-bold text-slate-400 hover:text-white">🧹 ล้าง</button>
                            </div>
                        </div>
                        <div id="peaVoiceInterpreterTranscript" aria-live="polite"></div>
                        <div class="space-y-1">
                            <span class="text-[10px] font-bold text-cyan-200">⚡ ประโยคด่วนหน้างาน กฟภ. (กดแล้วแปลออกเสียงทันที)</span>
                            <div class="pea-interp-phrase-grid">
                                ${INTERPRETER_FIELD_PHRASES.map(ph => `<button type="button" class="pea-interp-phrase-btn" onclick="sendPeaVoiceInterpreterPhrase('${ph.id}')" title="${safeEsc(ph.textTh)}">${safeEsc(ph.btnLabel)}</button>`).join('')}
                            </div>
                        </div>
                    </div>

                    <div id="peaVoiceAssistantSections" class="space-y-2.5">
                        <button type="button" onclick="startPeaAutoFullPresentation()" class="w-full py-2 px-3 rounded-2xl font-extrabold text-xs bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110 text-white shadow flex items-center justify-center gap-1.5 border border-emerald-300/40">
                            <span id="peaVoiceAutoPresentText">${acc.isTechPage?'🎬 พรีเซนต์หน้าช่างครบทุกฟีเจอร์ (Auto-Scroll)':'🎬 พรีเซนต์ศูนย์สั่งการครบทุกฟีเจอร์ (Auto-Scroll)'}</span>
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
                    </div>

                    <div id="peaVoiceChatCartoonBox">
                        <div class="p-3 space-y-2.5">
                            <input id="peaVoiceTextPromptInput" type="text" onkeydown="if(event.key==='Enter' && !event.isComposing){ event.preventDefault(); sendPeaVoiceTextPrompt(); }" placeholder="พิมพ์ถามน้องพีอา หรือสั่งเปิดฟังก์ชันต่างๆ..." aria-label="พิมพ์ข้อความถามน้องพีอา AI" />
                            <div class="flex items-center justify-between gap-2 pt-1">
                                <span id="peaVoicePromptHintText" class="text-[10px] text-slate-400 truncate">ถามวิธีใช้ หรือสั่งเปิดหน้าจอได้ทันที</span>
                                <div class="flex items-center gap-1.5 shrink-0">
                                    <button type="button" onclick="togglePeaVoicePushToTalk()" title="พูดสั่งประหยัดเน็ต / ออฟไลน์" aria-label="พูดสั่งประหยัดเน็ตทีละประโยค" class="w-7 h-7 rounded-full bg-amber-400/20 hover:bg-amber-400/35 text-amber-200 border border-amber-300/35 flex items-center justify-center text-xs transition">📶</button>
                                    <button type="button" onclick="startPeaLiveVoiceSession()" title="เริ่มคุยเสียงสด" aria-label="เริ่มคุยเสียงสดกับน้องพีอา" class="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center text-xs transition">🎙️</button>
                                    <button id="peaVoiceTextPromptSendBtn" type="button" onclick="sendPeaVoiceTextPrompt()" title="ส่งข้อความให้น้องพีอา" aria-label="ส่งข้อความให้น้องพีอา"><svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M7 11.5V2.5M7 2.5L3 6.5M7 2.5L11 6.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
                                </div>
                            </div>
                        </div>

                        <div id="peaVoiceCartoonOverlay">
                            <canvas id="peaVoiceCartoonCanvas" class="w-full h-full block cursor-pointer" title="แตะเล่นกับช่างไฟตัวจิ๋วและน้องพีอา"></canvas>
                            <button id="peaVoiceCartoonModeBtn" type="button" onclick="cyclePeaVoiceCartoonMode()" aria-label="สลับตัวการ์ตูนบนกล่องแชท">⚡ ช่างไฟ + น้องพีอา</button>
                            <button id="peaVoiceCartoonCloseBtn" type="button" onclick="closePeaVoiceCartoonOverlay()" aria-label="ปิดการ์ตูนบนกล่องแชท AI" title="ปิดการ์ตูนเพื่อพิมพ์แชท"><svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.2 2.2L9.8 9.8M9.8 2.2L2.2 9.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>
                        </div>
                    </div>

                    <div id="peaVoiceQuickTopicsGrid" class="grid grid-cols-2 gap-1.5 pt-0.5">
                        ${buildQuickTopicButtonsHtml(acc)}
                    </div>

                    <div class="flex items-center justify-between pt-1 border-t border-white/10 text-[10px] text-slate-300">
                        <span id="peaVoiceMemBadge">✨ เซสชันใหม่</span>
                        <div class="flex items-center gap-2">
                            <button id="peaVoiceCartoonReopenBtn" type="button" onclick="openPeaVoiceCartoonOverlay()" class="hidden text-sky-300 hover:text-sky-200 font-bold">⚡ เปิดการ์ตูน</button>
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
syncPeaVoiceCartoonOverlayUI();
if(!stateMonitorInterval){
stateMonitorInterval = setInterval(()=>{
bindCoreRealtimeEventsIfNeeded();
attachIframeScreenHooksIfNeeded();
syncRuntimeAuthAndGroupChanges();
syncVoiceDockModalClearance();
},1800);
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
window.sendPeaVoiceTextPrompt = sendPeaVoiceTextPrompt;
window.closePeaVoiceCartoonOverlay = closePeaVoiceCartoonOverlay;
window.openPeaVoiceCartoonOverlay = openPeaVoiceCartoonOverlay;
window.cyclePeaVoiceCartoonMode = cyclePeaVoiceCartoonMode;
window.switchPeaVoiceSessionMode = switchPeaVoiceSessionMode;
window.setPeaVoiceInterpreterPair = setPeaVoiceInterpreterPair;
window.setPeaVoiceInterpreterDirection = setPeaVoiceInterpreterDirection;
window.sendPeaVoiceInterpreterPhrase = sendPeaVoiceInterpreterPhrase;
window.clearPeaVoiceInterpreterTranscript = clearPeaVoiceInterpreterTranscript;
window.copyPeaVoiceInterpreterTranscript = copyPeaVoiceInterpreterTranscript;
window.__peaVoiceInterpreterApi ={
getLanguagePairs:()=> INTERPRETER_LANGUAGE_PAIRS.slice(),
getFieldPhrases:()=> INTERPRETER_FIELD_PHRASES.slice(),
getState:()=>({mode:voiceSessionMode,pairId:interpreterPairId,direction:interpreterDirection,subtitles:interpreterSubtitles.slice()}),
normalizeVoiceSessionMode,
normalizeInterpreterPairId,
normalizeInterpreterDirection,
getInterpreterPairConfig,
getInterpreterDirectionLabelTh,
buildPeaInterpreterSystemInstruction,
buildInterpreterTextTranslatePrompt,
appendInterpreterSubtitleChunk,
finalizeInterpreterSubtitleTurns
};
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
window.cyclePeaVoiceLowDataMode = cyclePeaVoiceLowDataMode;
window.togglePeaVoiceOfflineTts = togglePeaVoiceOfflineTts;
window.togglePeaVoicePushToTalk = togglePeaVoicePushToTalk;
window.closePeaVoiceOfflineReplyBox = closePeaVoiceOfflineReplyBox;
window.dispatchPeaOfflineOrLowDataCommand = dispatchPeaOfflineOrLowDataCommand;
window.__peaVoiceGetLowDataState = getEffectiveLowDataNetworkState;
window.__peaVoiceRunDemoTool =(name,args)=> executeVoiceToolCall(name,args ||{});
window.__peaVoiceGetDeclaredToolNames =()=>(buildVoiceToolsDeclaration()?.[0]?.functionDeclarations ||[]).map(d => d.name);
window.__peaVoiceGetToolDeclarations =()=> buildVoiceToolsDeclaration();
window.__peaVoiceBuildFullPresentationPrompt = buildAutoFullPresentationPrompt;
window.__peaVoiceDetectScreen = detectCurrentVisibleScreenState;
window.__peaVoiceGetScreenShareState =()=>({
active:isScreenShareActive,
mode:screenShareMode,
framesSent:screenShareFramesSent,
lastFrameAtMs:screenShareLastFrameAtMs,
hasPreviewDataUrl:Boolean(screenShareLastDataUrl)
});
window.__peaVoiceInternals ={
formatLocalTodayIsoVoice,
normalizeVoiceDateIso,
parseVoicePmQueryRangeObj,
getVoiceJobDateThai,
stripCodeFilenamesForVoiceSpeech,
sanitizePayloadCodeNamesForVoice,
formatScadaPinViewportLabel,
collectVisibleScadaMapViewportSnapshot,
cleanupStaleVoiceModalOverridesIfHidden,
buildPeaSystemInstruction,
resolveSubWindowTargetType,
doesVoiceScreenMatchToolTarget,
simulateIncomingLiveServerMessage:(msg)=> handleIncomingParsedMessage(msg,sessionEpoch,liveWs ||{_peaDisposed:false}),
collectBranchLiveSummary,
collectVisibleScreenDeepInspection,
PEA_VOICE_SYSTEM_KNOWLEDGE_8_CATEGORIES,
PEA_VOICE_SYSTEM_KNOWLEDGE_9_CATEGORIES,
PEA_VOICE_ALL_FUNCTIONS_DIRECTORY,
rawGet,
rawSet,
syncRuntimeAuthAndGroupChanges,
getSessionDiagState:()=>({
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
handoverBufferLen:handoverAudioRingBuffer.length
})
};
window.__peaVoiceGetWakeLockState =()=>({
isUserSessionActive,
active:isVoiceScreenWakeLockHeld(),
mode:(voiceWakeLockSentinel && voiceWakeLockSentinel.released === false)
?'native_wakelock'
:((voiceWakeLockFallbackVideo && !voiceWakeLockFallbackVideo.paused)?'canvas_video_fallback':'none'),
supported:Boolean(typeof navigator !== 'undefined' && navigator.wakeLock && typeof navigator.wakeLock.request === 'function')
});
window.addEventListener('storage',(ev)=>{
if(!ev.key || ev.key === VOICE_DOCK_POS_STORAGE_KEY){
const latestPos = loadSavedVoiceDockPos();
if(latestPos)userManualDockPos = latestPos;
syncVoiceDockModalClearance();
}
if(!ev.key || ev.key === 'elec_app_logged_in' || ev.key === 'elec_app_current_group' || ev.key === 'elec_app_current_role' || ev.key === 'gemini_api_key' || ev.key.startsWith(SHARED_GROUP_AI_KEY_PREFIX)){
syncRuntimeAuthAndGroupChanges();
}
});
window.addEventListener('online',()=>{
lowDataAutoFallbackActive = false;
lowDataWsFailCount = 0;
updateVoiceDockStatusUI();
if(isUserSessionActive && !isLiveConnected && !isLiveConnecting){
reconnectAttemptCount = Math.min(reconnectAttemptCount,1);
reconnectLiveSessionSeamlessly('network_online');
}
});
window.addEventListener('offline',()=>{
if(isUserSessionActive){
activateAutoLowDataFallback('offline');
}else{
updateVoiceDockStatusUI();
}
});
try{
const netConn = typeof navigator !== 'undefined'?(navigator.connection || navigator.mozConnection || navigator.webkitConnection):null;
if(netConn && typeof netConn.addEventListener === 'function'){
netConn.addEventListener('change',()=> updateVoiceDockStatusUI());
}
}catch(e){}
window.addEventListener('pageshow',(ev)=>{
if(ev && ev.persisted){
syncPeaVoiceCartoonOverlayUI();
}
});
window.addEventListener('pagehide',()=>{
try{
if(voiceCartoonController){voiceCartoonController.pause();}
stopPeaLiveScreenShare(true);
releaseVoiceScreenWakeLock();
exitVoiceActivatedSimModeIfNeeded();
restoreTab1DemoBackupIfNeeded();
closeVoiceOpenedPmDraftOnly();
stopAiAudioPlaybackImmediately();
teardownMicrophonePipeline();
if(outputAudioCtx){
try{outputAudioCtx.close().catch(()=>{});}catch(e){}
outputAudioCtx = null;
nextPlayTimeSec = 0;
}
if(liveWs){
disposeWebSocketCleanly(liveWs,'pagehide');
liveWs = null;
}
}catch(e){}
});
if(document.readyState === 'loading'){
document.addEventListener('DOMContentLoaded',()=>{
injectPeaLiveVoiceDockUI();
ensureTab1ManualEditGuardBound();
});
}else{
injectPeaLiveVoiceDockUI();
ensureTab1ManualEditGuardBound();
}
})();
