(function(){
'use strict';
const pathLower = String(window.location?.pathname || '').toLowerCase();
if(/(?:outage-map|meter-form|tx-load-form)\.html$/i.test(pathLower))return;
const ASSET_VER = 'v=363';
const PM_CALENDAR_SCRIPT_URL = `pm-calendar.js?${ASSET_VER}`;
const GROUP_CALL_SCRIPT_URL = `pea-group-call.js?${ASSET_VER}`;
const APPS_SCRIPT_STUDIO_URL = 'apps-script-sync.js?v=363';
const DUTY_ROSTER_SCRIPT_URL = `duty-roster.js?${ASSET_VER}`;
const NODE_BALANCER_SCRIPT_URL = `node-balancer.js?${ASSET_VER}`;
const SCADA_PHASE_FILTER_URL = `scada-phase-filter.js?${ASSET_VER}`;
const SCADA_GRID_OPS_CORE_URL = `scada-grid-ops-core.js?${ASSET_VER}`;
const SCADA_ENGINE_URL = `scada-engine.js?${ASSET_VER}`;
const SCADA_FAULT_LOCATOR_URL = `scada-fault-locator.js?${ASSET_VER}`;
const SCADA_TIE_ADVISOR_URL = `scada-tie-advisor.js?${ASSET_VER}`;
const SCADA_SAFETY_GUARD_URL = `scada-safety-guard.js?${ASSET_VER}`;
const SCADA_KYT_GUARD_URL = `scada-kyt-guard.js?${ASSET_VER}`;
const SCADA_OPS_SUITE_URL = `scada-ops-suite.js?${ASSET_VER}`;
const INCIDENT_REPORT_SCRIPT_URL = 'incident-report.js?v=363';
const DAMAGE_CONSENT_SCRIPT_URL = 'damage-consent.js?v=363';
const WORK_TRACKING_SCRIPT_URL = 'work-tracking.js?v=363';
const OUTAGE_RADIO_SCRIPT_URL = 'outage-radio-form.js?v=363';
const FIELD_SUITE_SCRIPT_URL = 'pea-field-suite.js?v=363';
const CARTOON_SCENE_SCRIPT_URL = 'pea-ai-cartoon-scene.js?v=363';
const PENDING_OPEN_PM_SESSION_KEY = 'elec_pm_pending_open_after_login_v1';
const AUTO_ONLINE_GC_SESSION_KEY = 'pea_group_call_auto_online_v1';
const LEGACY_AUTO_ONLINE_GC_SESSION_KEY = 'elec_pea_gc_auto_online_v1';
const TECH_ACTIVE_TAB_STORAGE_KEY = 'elec_tech_active_main_tab_v1';
const isIndexMainPage = Boolean(document.getElementById('mainAppContent'))&& !document.getElementById('techMainApp');
const isTechMainPage = Boolean(document.getElementById('techMainApp'))&& !document.getElementById('mainAppContent');
const hasDeferredScadaSuite = isIndexMainPage || isTechMainPage;
let pmLoadPromise = null;
let isPmLoaded = false;
let gcLoadPromise = null;
let isGcLoaded = false;
let gasLoadPromise = null;
let isGasStudioLoaded = false;
let dutyRosterLoadPromise = null;
let isDutyRosterLoaded = typeof window.openPeaDutyRosterModal === 'function' && !window.openPeaDutyRosterModal.__isPeaDutyLazyStub;
let incidentReportLoadPromise = null;
let isIncidentReportLoaded = Boolean(window.PeaIncidentReport && !window.PeaIncidentReport.__isPeaIrLazyStub);
let damageConsentLoadPromise = null;
let isDamageConsentLoaded = Boolean(window.PeaDamageConsent && !window.PeaDamageConsent.__isPeaDcLazyStub);
let workTrackingLoadPromise = null;
let isWorkTrackingLoaded = Boolean(window.PeaWorkTracking && !window.PeaWorkTracking.__isPeaWtLazyStub);
let outageRadioLoadPromise = null;
let isOutageRadioLoaded = Boolean(window.PeaOutageRadio && !window.PeaOutageRadio.__isPeaOrLazyStub);
let fieldSuiteLoadPromise = null;
let isFieldSuiteLoaded = Boolean(window.PeaFieldSuite);
let cartoonSceneLoadPromise = null;
let isCartoonSceneLoaded = Boolean(window.PeaAiCartoonScene);
let activeTechMainTabName = 'jobs';
let nodeBalancerLoadPromise = null;
let isNodeBalancerLoaded = !isIndexMainPage || Boolean(window.PeaNodeBalancer && !window.PeaNodeBalancer.__isPeaNbLazyStub);
const pendingNbServerMetadata =[];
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
function rawGet(key){
try{
if(window.PeaCore && typeof window.PeaCore.rawStorageGet === 'function'){
return window.PeaCore.rawStorageGet(key);
}
return localStorage.getItem(key);
}catch(e){
return null;
}
}
function rawSet(key,val){
try{
if(window.PeaCore && typeof window.PeaCore.rawStorageSet === 'function'){
window.PeaCore.rawStorageSet(key,val);
return;
}
localStorage.setItem(key,val);
}catch(e){}
}
function safeSessionGet(key){
try{
return sessionStorage.getItem(key);
}catch(e){
return null;
}
}
function safeSessionSet(key,val){
try{
sessionStorage.setItem(key,val);
}catch(e){}
}
function normalizeTechMainTabName(rawTab){
const t = String(rawTab || '').trim().toLowerCase();
if(t === 'map' || t === 'consent' || t === 'jobs')return t;
return '';
}
function syncTechMainTabUrlQuery(mode,preserveFocusPin = true){
if(!isTechMainPage)return;
try{
if(!window.history || typeof window.history.replaceState !== 'function' || !window.location)return;
const rawHref = String(window.location.href || '');
const baseOrigin = String(window.location.origin || 'http://localhost');
const u = rawHref?new URL(rawHref,baseOrigin):null;
if(!u)return;
let changed = false;
if(mode === 'map' || mode === 'consent'){
if(u.searchParams.get('tab')!== mode){
u.searchParams.set('tab',mode);
changed = true;
}
if(mode !== 'map' && u.searchParams.has('focusPin')){
u.searchParams.delete('focusPin');
changed = true;
}
}else{
if(u.searchParams.has('tab')){
u.searchParams.delete('tab');
changed = true;
}
if(!preserveFocusPin && u.searchParams.has('focusPin')){
u.searchParams.delete('focusPin');
changed = true;
}
}
if(changed){
const nextRel = `${u.pathname}${u.search}${u.hash || ''}`;
window.history.replaceState(window.history.state || null,'',nextRel);
}
}catch(e){}
}
function persistTechMainTabSelection(tabName,syncUrl = true,preserveFocusPin = false){
const mode = normalizeTechMainTabName(tabName)|| 'jobs';
if(!isTechMainPage)return mode;
safeSessionSet(TECH_ACTIVE_TAB_STORAGE_KEY,mode);
rawSet(TECH_ACTIVE_TAB_STORAGE_KEY,mode);
if(syncUrl)syncTechMainTabUrlQuery(mode,preserveFocusPin);
return mode;
}
function resolveInitialTechMainTab(){
if(!isTechMainPage)return 'jobs';
try{
const q = new URLSearchParams(window.location?.search || '');
if(String(q.get('focusPin')|| '').trim()){
return persistTechMainTabSelection('map',true,true);
}
const explicitTab = normalizeTechMainTabName(q.get('tab'));
if(explicitTab){
return persistTechMainTabSelection(explicitTab,explicitTab !== 'jobs',false);
}
const jobType = String(q.get('jobType')|| '').trim().toLowerCase();
if(jobType === 'fault' || jobType === 'outage'){
return persistTechMainTabSelection('jobs',false,false);
}
}catch(e){}
const fromSession = normalizeTechMainTabName(safeSessionGet(TECH_ACTIVE_TAB_STORAGE_KEY));
if(fromSession){
syncTechMainTabUrlQuery(fromSession,false);
rawSet(TECH_ACTIVE_TAB_STORAGE_KEY,fromSession);
return fromSession;
}
const fromLocal = normalizeTechMainTabName(rawGet(TECH_ACTIVE_TAB_STORAGE_KEY));
if(fromLocal){
safeSessionSet(TECH_ACTIVE_TAB_STORAGE_KEY,fromLocal);
syncTechMainTabUrlQuery(fromLocal,false);
return fromLocal;
}
return 'jobs';
}
activeTechMainTabName = isTechMainPage?resolveInitialTechMainTab():'jobs';
function isLoginOverlayBlocking(){
const mainLogin = document.getElementById('loginScreen');
if(mainLogin && !mainLogin.classList.contains('hidden'))return true;
const techLogin = document.getElementById('techLoginScreen');
if(techLogin && !techLogin.classList.contains('hidden'))return true;
return false;
}
function isLoggedIn(){
return rawGet('elec_app_logged_in')=== 'true' && !isLoginOverlayBlocking();
}
function isViewerRole(){
const role = String(rawGet('elec_app_current_role')|| '').split('::')[0].trim().toLowerCase();
return role === 'viewer';
}
function isAdminRole(){
const role = String(rawGet('elec_app_current_role')|| '').split('::')[0].trim().toLowerCase();
return role === 'admin';
}
function isCurrentAdminUser(){
return isLoggedIn()&& isAdminRole();
}
function isNestedAppSubframe(){
if(window.self === window.top)return false;
try{
const fe = window.frameElement;
if(fe){
const fid = String(fe.id || '').trim().toLowerCase();
if(
fid === 'leftbrowseriframe' ||
fid === 'peavoicesubtooliframe' ||
fid === 'pealivepublicradariframe' ||
fe.hasAttribute('data-pea-subframe')
){
return true;
}
}
}catch(e){
return false;
}
try{
const pDoc = window.parent && window.parent !== window.self?window.parent.document:null;
if(pDoc &&(pDoc.getElementById('mainAppContent')|| pDoc.getElementById('leftBrowserIframe'))){
return true;
}
}catch(e){
return false;
}
return false;
}
function notifyToast(msg){
if(typeof window.showToast === 'function'){
window.showToast(msg);
}
}
let lastUserBusyAtMs = 0;
['keydown','input','touchmove','wheel'].forEach((evName)=>{
window.addEventListener(evName,()=>{lastUserBusyAtMs = Date.now();},{passive:true});
});
function runWhenIdle(fn,timeoutMs){
if(typeof window.requestIdleCallback === 'function'){
window.requestIdleCallback(()=> fn(),{timeout:timeoutMs || 2200});
}else{
setTimeout(fn,120);
}
}
function runWhenUserQuietIdle(fn,quietMs = 850,timeoutMs = 1500){
const attempt =()=>{
if(document.hidden){
setTimeout(attempt,900);
return;
}
const elapsed = Date.now()- lastUserBusyAtMs;
if(lastUserBusyAtMs > 0 && elapsed < quietMs){
setTimeout(attempt,Math.max(180,quietMs - elapsed));
return;
}
runWhenIdle(fn,timeoutMs);
};
attempt();
}
function loadScriptUrlOnce(scriptUrl){
if(sharedScriptPromises.has(scriptUrl)){
return sharedScriptPromises.get(scriptUrl);
}
const p = new Promise((resolve)=>{
const script = document.createElement('script');
script.src = scriptUrl;
script.async = true;
script.onload =()=> resolve(true);
script.onerror =()=>{
sharedScriptPromises.delete(scriptUrl);
resolve(false);
};
(document.head || document.documentElement).appendChild(script);
});
sharedScriptPromises.set(scriptUrl,p);
return p;
}
function ensurePmCalendarLoaded(showLoadingHint = false){
if(isPmLoaded)return Promise.resolve(true);
if(pmLoadPromise)return pmLoadPromise;
window.__peaLazyModulesState.pmLoading = true;
if(showLoadingHint){
notifyToast('⏳ กำลังเปิดระบบปฏิทินแผนงาน PM...');
}
pmLoadPromise = loadScriptUrlOnce(PM_CALENDAR_SCRIPT_URL).then((ok)=>{
window.__peaLazyModulesState.pmLoading = false;
if(!ok){
pmLoadPromise = null;
if(showLoadingHint){
notifyToast('⚠️ โหลดระบบปฏิทินแผนงาน PM ไม่สำเร็จ กรุณาตรวจสอบสัญญาณอินเทอร์เน็ต');
}
return false;
}
isPmLoaded = true;
window.__peaLazyModulesState.pmLoaded = true;
if(typeof window.updatePmPushButtonUI === 'function'){
try{window.updatePmPushButtonUI();}catch(e){}
}
return true;
});
return pmLoadPromise;
}
function ensurePeaGroupCallLoaded(showLoadingHint = false){
if(isGcLoaded || window.__peaGroupCallState){
isGcLoaded = true;
window.__peaLazyModulesState.groupCallLoaded = true;
window.__peaLazyModulesState.groupCallLoading = false;
return Promise.resolve(true);
}
if(gcLoadPromise)return gcLoadPromise;
window.__peaLazyModulesState.groupCallLoading = true;
if(showLoadingHint){
notifyToast('⏳ กำลังเปิดระบบโทรกลุ่มออนไลน์...');
}
gcLoadPromise = loadScriptUrlOnce(GROUP_CALL_SCRIPT_URL).then((ok)=>{
window.__peaLazyModulesState.groupCallLoading = false;
if(!ok){
gcLoadPromise = null;
if(showLoadingHint){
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
function ensureAppsScriptStudioLoaded(showLoadingHint = true){
if(!isCurrentAdminUser()){
if(typeof window.showCustomAlert === 'function'){
window.showCustomAlert('⛔ เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถจัดการโค้ด Google Apps Script ได้','🔒 จำกัดสิทธิ์การเข้าถึง');
}
return Promise.resolve(false);
}
if(isGasStudioLoaded ||(window.PeaAppsScriptSync && !window.PeaAppsScriptSync.__isPeaGasLazyStub)){
isGasStudioLoaded = true;
window.__peaLazyModulesState.gasStudioLoaded = true;
window.__peaLazyModulesState.gasStudioLoading = false;
return Promise.resolve(true);
}
if(gasLoadPromise)return gasLoadPromise;
window.__peaLazyModulesState.gasStudioLoading = true;
if(showLoadingHint){
notifyToast('⏳ กำลังเปิดศูนย์จัดการโค้ด Google Apps Script...');
}
gasLoadPromise = loadScriptUrlOnce(APPS_SCRIPT_STUDIO_URL).then((ok)=>{
window.__peaLazyModulesState.gasStudioLoading = false;
if(!ok){
gasLoadPromise = null;
if(showLoadingHint){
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
function ensureDutyRosterLoaded(showLoadingHint = true){
if(isDutyRosterLoaded ||(typeof window.openPeaDutyRosterModal === 'function' && !window.openPeaDutyRosterModal.__isPeaDutyLazyStub)){
isDutyRosterLoaded = true;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.dutyRosterLoaded = true;
window.__peaLazyModulesState.dutyRosterLoading = false;
}
return Promise.resolve(true);
}
if(dutyRosterLoadPromise)return dutyRosterLoadPromise;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.dutyRosterLoading = true;
}
if(showLoadingHint){
notifyToast('⏳ กำลังเปิดตารางเวรปฏิบัติงาน...');
}
dutyRosterLoadPromise = loadScriptUrlOnce(DUTY_ROSTER_SCRIPT_URL).then((ok)=>{
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.dutyRosterLoading = false;
}
if(!ok){
dutyRosterLoadPromise = null;
if(showLoadingHint){
notifyToast('⚠️ โหลดโมดูลตารางเวรไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ต');
}
return false;
}
isDutyRosterLoaded = true;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.dutyRosterLoaded = true;
}
if(isTechMainPage && typeof window.renderJobCards === 'function'){
try{window.renderJobCards(true);}catch(e){}
}
return true;
});
return dutyRosterLoadPromise;
}
function wireOfflinePhotoQueueBackgroundLoaders(){
const suite = window.PeaFieldSuite;
if(!suite || typeof suite.registerOfflinePhotoQueueModuleLoader !== 'function')return;
suite.registerOfflinePhotoQueueModuleLoader('dc',()=> loadScriptUrlOnce(DAMAGE_CONSENT_SCRIPT_URL).then((ok)=>{
if(ok){
isDamageConsentLoaded = true;
if(window.__peaLazyModulesState)window.__peaLazyModulesState.damageConsentLoaded = true;
}
return ok;
}));
suite.registerOfflinePhotoQueueModuleLoader('ir',()=> loadScriptUrlOnce(INCIDENT_REPORT_SCRIPT_URL).then((ok)=>{
if(ok){
isIncidentReportLoaded = true;
if(window.__peaLazyModulesState)window.__peaLazyModulesState.incidentReportLoaded = true;
}
return ok;
}));
try{
if(navigator.onLine !== false && suite.readOfflinePhotoQueue?.().length > 0){
setTimeout(()=>{suite.flushOfflinePhotoSyncQueue?.();},600);
}
}catch(e){}
}
function ensureFieldSuiteLoaded(){
if(isFieldSuiteLoaded || window.PeaFieldSuite){
isFieldSuiteLoaded = true;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.fieldSuiteLoaded = true;
window.__peaLazyModulesState.fieldSuiteLoading = false;
}
wireOfflinePhotoQueueBackgroundLoaders();
try{window.PeaFieldSuite?.startOfflinePhotoQueueDaemon?.();}catch(e){}
return Promise.resolve(true);
}
if(fieldSuiteLoadPromise)return fieldSuiteLoadPromise;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.fieldSuiteLoading = true;
}
fieldSuiteLoadPromise = loadScriptUrlOnce(FIELD_SUITE_SCRIPT_URL).then((ok)=>{
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.fieldSuiteLoading = false;
}
if(!ok){
fieldSuiteLoadPromise = null;
return false;
}
isFieldSuiteLoaded = true;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.fieldSuiteLoaded = true;
}
wireOfflinePhotoQueueBackgroundLoaders();
try{window.PeaFieldSuite?.startOfflinePhotoQueueDaemon?.();}catch(e){}
if(typeof window.updateGpsBatterySaverButtonUI === 'function'){
try{window.updateGpsBatterySaverButtonUI();}catch(e){}
}
return true;
});
return fieldSuiteLoadPromise;
}
function ensureCartoonSceneIdleLoaded(){
if(isNestedAppSubframe()|| isCartoonSceneLoaded || window.PeaAiCartoonScene){
isCartoonSceneLoaded = true;
if(window.__peaLazyModulesState)window.__peaLazyModulesState.cartoonSceneLoaded = true;
return Promise.resolve(true);
}
if(cartoonSceneLoadPromise)return cartoonSceneLoadPromise;
cartoonSceneLoadPromise = loadScriptUrlOnce(CARTOON_SCENE_SCRIPT_URL).then((ok)=>{
if(!ok){
cartoonSceneLoadPromise = null;
return false;
}
isCartoonSceneLoaded = true;
if(window.__peaLazyModulesState)window.__peaLazyModulesState.cartoonSceneLoaded = true;
return true;
});
return cartoonSceneLoadPromise;
}
function ensureIncidentReportLoaded(showLoadingHint = true){
if(isIncidentReportLoaded ||(window.PeaIncidentReport && !window.PeaIncidentReport.__isPeaIrLazyStub)){
isIncidentReportLoaded = true;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.incidentReportLoaded = true;
window.__peaLazyModulesState.incidentReportLoading = false;
}
ensureFieldSuiteLoaded();
return Promise.resolve(true);
}
if(incidentReportLoadPromise)return incidentReportLoadPromise;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.incidentReportLoading = true;
}
const mountEl = document.getElementById('peaIncidentReportMount');
if(mountEl && !mountEl.children.length){
mountEl.innerHTML =
'<div class="p-6 rounded-xl border border-slate-200 bg-slate-50 text-center text-xs font-semibold text-slate-600">' +
'⏳ กำลังเปิดโมดูลใบรายงานเหตุการณ์...' +
'</div>';
}
if(showLoadingHint){
notifyToast('⏳ กำลังเปิดใบรายงานเหตุการณ์...');
}
incidentReportLoadPromise = Promise.all([
ensureFieldSuiteLoaded(),
loadScriptUrlOnce(INCIDENT_REPORT_SCRIPT_URL)
]).then(([,ok])=>{
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.incidentReportLoading = false;
}
if(!ok){
incidentReportLoadPromise = null;
if(mountEl){
mountEl.innerHTML =
'<div class="p-5 rounded-xl border border-rose-200 bg-rose-50 text-center space-y-2">' +
'<div class="text-xs font-bold text-rose-700">⚠️ โหลดโมดูลใบรายงานเหตุการณ์ไม่สำเร็จ</div>' +
'<button type="button" onclick="window.ensureIncidentReportLoaded && window.ensureIncidentReportLoaded(true)" class="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold">ลองโหลดใหม่</button>' +
'</div>';
}
if(showLoadingHint){
notifyToast('⚠️ โหลดโมดูลใบรายงานเหตุการณ์ไม่สำเร็จ กรุณาลองใหม่');
}
return false;
}
isIncidentReportLoaded = true;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.incidentReportLoaded = true;
}
try{window.PeaIncidentReport?.onTabActivated?.();}catch(e){}
return true;
});
return incidentReportLoadPromise;
}
function ensureDamageConsentLoaded(showLoadingHint = true){
const mountId = isTechMainPage?'peaDamageConsentTechMount':'peaDamageConsentMount';
if(isDamageConsentLoaded ||(window.PeaDamageConsent && !window.PeaDamageConsent.__isPeaDcLazyStub)){
isDamageConsentLoaded = true;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.damageConsentLoaded = true;
window.__peaLazyModulesState.damageConsentLoading = false;
}
ensureFieldSuiteLoaded();
try{window.PeaDamageConsent?.onTabActivated?.(mountId);}catch(e){}
return Promise.resolve(true);
}
if(damageConsentLoadPromise)return damageConsentLoadPromise;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.damageConsentLoading = true;
}
const mountEl = document.getElementById(mountId);
if(mountEl && !mountEl.children.length){
mountEl.innerHTML =
'<div class="p-6 rounded-xl border border-slate-200 bg-slate-50 text-center text-xs font-semibold text-slate-600">' +
'⏳ กำลังเปิดโมดูลหนังสือยินยอมชดใช้ค่าเสียหาย...' +
'</div>';
}
if(showLoadingHint){
notifyToast('⏳ กำลังเปิดหนังสือยินยอมชดใช้ค่าเสียหาย...');
}
damageConsentLoadPromise = Promise.all([
ensureFieldSuiteLoaded(),
loadScriptUrlOnce(DAMAGE_CONSENT_SCRIPT_URL)
]).then(([,ok])=>{
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.damageConsentLoading = false;
}
if(!ok){
damageConsentLoadPromise = null;
if(mountEl){
mountEl.innerHTML =
'<div class="p-5 rounded-xl border border-rose-200 bg-rose-50 text-center space-y-2">' +
'<div class="text-xs font-bold text-rose-700">⚠️ โหลดโมดูลหนังสือยินยอมชดใช้ไม่สำเร็จ</div>' +
'<button type="button" onclick="window.ensureDamageConsentLoaded && window.ensureDamageConsentLoaded(true)" class="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold">ลองโหลดใหม่</button>' +
'</div>';
}
if(showLoadingHint){
notifyToast('⚠️ โหลดโมดูลหนังสือยินยอมชดใช้ไม่สำเร็จ กรุณาลองใหม่');
}
return false;
}
isDamageConsentLoaded = true;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.damageConsentLoaded = true;
}
try{window.PeaDamageConsent?.onTabActivated?.(mountId);}catch(e){}
return true;
});
return damageConsentLoadPromise;
}
function ensureWorkTrackingLoaded(showLoadingHint = true){
if(isWorkTrackingLoaded ||(window.PeaWorkTracking && !window.PeaWorkTracking.__isPeaWtLazyStub)){
isWorkTrackingLoaded = true;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.workTrackingLoaded = true;
window.__peaLazyModulesState.workTrackingLoading = false;
}
return Promise.resolve(true);
}
if(workTrackingLoadPromise)return workTrackingLoadPromise;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.workTrackingLoading = true;
}
if(showLoadingHint){
notifyToast('⏳ กำลังเปิดระบบติดตามงานไฟฟ้า...');
}
workTrackingLoadPromise = loadScriptUrlOnce(WORK_TRACKING_SCRIPT_URL).then((ok)=>{
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.workTrackingLoading = false;
}
if(!ok){
workTrackingLoadPromise = null;
if(showLoadingHint){
notifyToast('⚠️ โหลดระบบติดตามงานไฟฟ้าไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่');
}
return false;
}
isWorkTrackingLoaded = true;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.workTrackingLoaded = true;
}
return true;
});
return workTrackingLoadPromise;
}
function ensureOutageRadioLoaded(showLoadingHint = true){
if(isTechMainPage)return Promise.resolve(false);
if(isOutageRadioLoaded ||(window.PeaOutageRadio && !window.PeaOutageRadio.__isPeaOrLazyStub)){
isOutageRadioLoaded = true;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.outageRadioLoaded = true;
window.__peaLazyModulesState.outageRadioLoading = false;
}
return Promise.resolve(true);
}
if(outageRadioLoadPromise)return outageRadioLoadPromise;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.outageRadioLoading = true;
}
if(showLoadingHint){
notifyToast('⏳ กำลังเปิดระบบวิทยุขอดับไฟฟ้า (ร.29)...');
}
outageRadioLoadPromise = loadScriptUrlOnce(OUTAGE_RADIO_SCRIPT_URL).then((ok)=>{
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.outageRadioLoading = false;
}
if(!ok){
outageRadioLoadPromise = null;
if(showLoadingHint){
notifyToast('⚠️ โหลดระบบวิทยุขอดับไฟฟ้าไม่สำเร็จ กรุณาลองใหม่');
}
return false;
}
isOutageRadioLoaded = true;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.outageRadioLoaded = true;
}
return true;
});
return outageRadioLoadPromise;
}
function ensureNodeBalancerLoaded(showLoadingHint = false){
if(isNodeBalancerLoaded ||(window.PeaNodeBalancer && !window.PeaNodeBalancer.__isPeaNbLazyStub)){
isNodeBalancerLoaded = true;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.nodeBalancerLoaded = true;
window.__peaLazyModulesState.nodeBalancerLoading = false;
}
return Promise.resolve(true);
}
if(nodeBalancerLoadPromise)return nodeBalancerLoadPromise;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.nodeBalancerLoading = true;
}
if(showLoadingHint){
notifyToast('⏳ กำลังเปิดระบบแบ่งโหนดคลาวด์อัตโนมัติ...');
}
nodeBalancerLoadPromise = loadScriptUrlOnce(NODE_BALANCER_SCRIPT_URL).then((ok)=>{
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.nodeBalancerLoading = false;
}
if(!ok){
nodeBalancerLoadPromise = null;
if(showLoadingHint){
notifyToast('⚠️ โหลดโมดูลแบ่งโหนดไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ต');
}
return false;
}
isNodeBalancerLoaded = true;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.nodeBalancerLoaded = true;
}
const realNb = window.PeaNodeBalancer;
if(realNb && !realNb.__isPeaNbLazyStub){
while(pendingNbServerMetadata.length > 0){
const item = pendingNbServerMetadata.shift();
try{realNb.ingestServerNodeMetadata?.(item);}catch(e){}
}
try{realNb.refreshUI?.();}catch(e){}
}
return true;
});
return nodeBalancerLoadPromise;
}
function ensureIndexPhaseFilterLoaded(){
if(!hasDeferredScadaSuite || window.PeaScadaPhase)return Promise.resolve(true);
return loadScriptUrlOnce(SCADA_PHASE_FILTER_URL);
}
function ensureIndexGridOpsCoreLoaded(){
if(!hasDeferredScadaSuite || window.PeaGridOpsCore)return Promise.resolve(true);
return ensureIndexPhaseFilterLoaded().then((ok)=>(ok?loadScriptUrlOnce(SCADA_GRID_OPS_CORE_URL):false));
}
function ensureTechScadaCoreLoaded(showLoadingHint = false){
if(!isTechMainPage || isTechScadaCoreLoaded || window.__peascadaTestHooks){
isTechScadaCoreLoaded = true;
if(window.__peaLazyModulesState){
window.__peaLazyModulesState.techScadaCoreLoaded = true;
window.__peaLazyModulesState.techScadaCoreLoading = false;
}
return Promise.resolve(true);
}
if(techScadaCoreLoadPromise)return techScadaCoreLoadPromise;
if(window.__peaLazyModulesState)window.__peaLazyModulesState.techScadaCoreLoading = true;
if(showLoadingHint)notifyToast('⏳ กำลังเปิดแผนที่อุปกรณ์ไฟฟ้าและผังวงจร SCADA...');
techScadaCoreLoadPromise = ensureIndexGridOpsCoreLoaded()
.then((ok)=>(ok?loadScriptUrlOnce(SCADA_ENGINE_URL):false))
.then((ok)=>{
if(window.__peaLazyModulesState)window.__peaLazyModulesState.techScadaCoreLoading = false;
if(!ok){
techScadaCoreLoadPromise = null;
if(showLoadingHint)notifyToast('⚠️ โหลดแผนที่อุปกรณ์ไฟฟ้าไม่สำเร็จ กรุณาลองใหม่');
return false;
}
isTechScadaCoreLoaded = true;
if(window.__peaLazyModulesState)window.__peaLazyModulesState.techScadaCoreLoaded = true;
if(pendingCloudEquipRegistry && typeof window.__mergeCloudEquipRegistry === 'function' && !window.__mergeCloudEquipRegistry.__isPeaScadaCoreStub){
try{window.__mergeCloudEquipRegistry(pendingCloudEquipRegistry);}catch(e){}
pendingCloudEquipRegistry = null;
}
injectInstantPlaceholderButtons();
return true;
});
return techScadaCoreLoadPromise;
}
function ensureIndexFaultLocatorLoaded(showLoadingHint = false){
if(isIndexFaultLoaded)return Promise.resolve(true);
if(showLoadingHint)notifyToast('⏳ กำลังเตรียมระบบชี้จุดฟอลต์บนผัง SCADA...');
const preReq = isTechMainPage?ensureTechScadaCoreLoaded(false):ensureIndexPhaseFilterLoaded();
return preReq
.then((ok)=>(ok?loadScriptUrlOnce(SCADA_FAULT_LOCATOR_URL):false))
.then((ok)=>{
if(ok){
isIndexFaultLoaded = true;
window.__peaLazyModulesState.indexFaultLoaded = true;
}else if(showLoadingHint){
notifyToast('⚠️ โหลดโมดูลคำนวณจุดฟอลต์ไม่สำเร็จ กรุณาลองใหม่');
}
return ok;
});
}
function ensureIndexSafetyGuardLoaded(showLoadingHint = false){
if(isIndexSafetyLoaded)return Promise.resolve(true);
if(showLoadingHint)notifyToast('⏳ กำลังเปิดฐานข้อมูลโซลาร์ / ผู้ใช้ไฟวิกฤต...');
const preReq = isTechMainPage?ensureTechScadaCoreLoaded(false):Promise.resolve(true);
return preReq
.then((ok)=>(ok?loadScriptUrlOnce(SCADA_SAFETY_GUARD_URL):false))
.then((ok)=>{
if(ok){
isIndexSafetyLoaded = true;
window.__peaLazyModulesState.indexSafetyLoaded = true;
}else if(showLoadingHint){
notifyToast('⚠️ โหลดระบบความปลอดภัยโครงข่ายไม่สำเร็จ กรุณาลองใหม่');
}
return ok;
});
}
function ensureIndexKytGuardLoaded(showLoadingHint = false){
if(isIndexKytLoaded)return Promise.resolve(true);
if(showLoadingHint)notifyToast('⏳ กำลังเปิดเช็กลิสต์ความปลอดภัย Digital KYT...');
return loadScriptUrlOnce(SCADA_KYT_GUARD_URL).then((ok)=>{
if(ok){
isIndexKytLoaded = true;
window.__peaLazyModulesState.indexKytLoaded = true;
}else if(showLoadingHint){
notifyToast('⚠️ โหลดระบบเช็กลิสต์ KYT ไม่สำเร็จ กรุณาลองใหม่');
}
return ok;
});
}
function ensureIndexOpsSuiteLoaded(showLoadingHint = false){
if(isIndexOpsLoaded)return Promise.resolve(true);
if(showLoadingHint)notifyToast('⏳ กำลังเปิดระบบส่งมอบกะและจุดเสี่ยงลาดตระเวน...');
const preReq = isTechMainPage?ensureTechScadaCoreLoaded(false):ensureIndexGridOpsCoreLoaded();
return preReq
.then((ok)=>(ok?loadScriptUrlOnce(SCADA_OPS_SUITE_URL):false))
.then((ok)=>{
if(ok){
isIndexOpsLoaded = true;
window.__peaLazyModulesState.indexOpsLoaded = true;
}else if(showLoadingHint){
notifyToast('⚠️ โหลดระบบปฏิบัติการภาคสนามไม่สำเร็จ กรุณาลองใหม่');
}
return ok;
});
}
function ensureTechTieAdvisorLoaded(showLoadingHint = false){
if(isTechTieLoaded)return Promise.resolve(true);
if(showLoadingHint)notifyToast('⏳ กำลังเปิดระบบวิเคราะห์สับพ่วง (Tie Advisor)...');
return ensureTechScadaCoreLoaded(false)
.then((ok)=>(ok?loadScriptUrlOnce(SCADA_TIE_ADVISOR_URL):false))
.then((ok)=>{
if(ok){
isTechTieLoaded = true;
window.__peaLazyModulesState.techTieLoaded = true;
}else if(showLoadingHint){
notifyToast('⚠️ โหลดระบบแนะนำสับพ่วงไม่สำเร็จ กรุณาลองใหม่');
}
return ok;
});
}
function isAllIndexScadaHydrated(){
const dutyOk = !isIndexMainPage || isDutyRosterLoaded;
const nbOk = !isIndexMainPage || !isCurrentAdminUser()|| isNodeBalancerLoaded;
return isFieldSuiteLoaded && isTechScadaCoreLoaded && isIndexFaultLoaded && isTechTieLoaded && isIndexSafetyLoaded && isIndexKytLoaded && isIndexOpsLoaded && dutyOk && nbOk;
}
window.__peaLazyModulesState ={
pmLoaded:false,
pmLoading:false,
pmScriptUrl:PM_CALENDAR_SCRIPT_URL,
groupCallLoaded:false,
groupCallLoading:false,
groupCallScriptUrl:GROUP_CALL_SCRIPT_URL,
gasStudioLoaded:false,
gasStudioLoading:false,
gasStudioScriptUrl:APPS_SCRIPT_STUDIO_URL,
dutyRosterLoaded:isDutyRosterLoaded,
dutyRosterLoading:false,
dutyRosterScriptUrl:DUTY_ROSTER_SCRIPT_URL,
incidentReportLoaded:isIncidentReportLoaded,
incidentReportLoading:false,
incidentReportScriptUrl:INCIDENT_REPORT_SCRIPT_URL,
damageConsentLoaded:isDamageConsentLoaded,
damageConsentLoading:false,
damageConsentScriptUrl:DAMAGE_CONSENT_SCRIPT_URL,
workTrackingLoaded:isWorkTrackingLoaded,
workTrackingLoading:false,
workTrackingScriptUrl:WORK_TRACKING_SCRIPT_URL,
outageRadioLoaded:isOutageRadioLoaded,
outageRadioLoading:false,
outageRadioScriptUrl:OUTAGE_RADIO_SCRIPT_URL,
fieldSuiteLoaded:isFieldSuiteLoaded,
fieldSuiteLoading:false,
fieldSuiteScriptUrl:FIELD_SUITE_SCRIPT_URL,
cartoonSceneLoaded:isCartoonSceneLoaded,
cartoonSceneScriptUrl:CARTOON_SCENE_SCRIPT_URL,
nodeBalancerLoaded:isNodeBalancerLoaded,
nodeBalancerLoading:false,
nodeBalancerScriptUrl:NODE_BALANCER_SCRIPT_URL,
techScadaCoreLoaded:isTechScadaCoreLoaded,
techScadaCoreLoading:false,
techScadaCoreScriptUrl:SCADA_ENGINE_URL,
indexFaultLoaded:isIndexFaultLoaded,
techTieLoaded:isTechTieLoaded,
indexSafetyLoaded:isIndexSafetyLoaded,
indexKytLoaded:isIndexKytLoaded,
indexOpsLoaded:isIndexOpsLoaded,
ensurePmCalendarLoaded,
ensurePeaGroupCallLoaded,
ensureAppsScriptStudioLoaded,
ensureDutyRosterLoaded,
ensureIncidentReportLoaded,
ensureDamageConsentLoaded,
ensureWorkTrackingLoaded,
ensureOutageRadioLoaded,
ensureFieldSuiteLoaded,
ensureCartoonSceneIdleLoaded,
ensureNodeBalancerLoaded,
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
window.ensureDutyRosterLoaded = ensureDutyRosterLoaded;
window.ensureIncidentReportLoaded = ensureIncidentReportLoaded;
window.ensureDamageConsentLoaded = ensureDamageConsentLoaded;
window.ensureWorkTrackingLoaded = ensureWorkTrackingLoaded;
window.ensureOutageRadioLoaded = ensureOutageRadioLoaded;
window.ensureFieldSuiteLoaded = ensureFieldSuiteLoaded;
window.ensureCartoonSceneIdleLoaded = ensureCartoonSceneIdleLoaded;
window.ensureNodeBalancerLoaded = ensureNodeBalancerLoaded;
window.ensureTechScadaCoreLoaded = ensureTechScadaCoreLoaded;
window.ensureIndexFaultLocatorLoaded = ensureIndexFaultLocatorLoaded;
window.ensureTechTieAdvisorLoaded = ensureTechTieAdvisorLoaded;
window.ensureIndexSafetyGuardLoaded = ensureIndexSafetyGuardLoaded;
window.ensureIndexKytGuardLoaded = ensureIndexKytGuardLoaded;
window.ensureIndexOpsSuiteLoaded = ensureIndexOpsSuiteLoaded;
function createGenericLazyStub(loaderFn,methodName,flagProp,showHintOnLoad = false){
const stubFn = function(...args){
return loaderFn(showHintOnLoad).then((ok)=>{
if(!ok)return false;
const realFn = window[methodName];
if(typeof realFn === 'function' && !realFn[flagProp]){
return realFn.apply(window,args);
}
return undefined;
});
};
stubFn[flagProp]= true;
return stubFn;
}
function createPmLazyActionStub(methodName,showHintOnLoad = false){
return createGenericLazyStub(ensurePmCalendarLoaded,methodName,'__isPeaPmLazyStub',showHintOnLoad);
}
function createGcLazyActionStub(methodName,showHintOnLoad = false){
const stubFn = function(...args){
if(methodName === 'openPeaGroupCallModal' && isNestedAppSubframe()){
try{
if(window.parent && typeof window.parent.openPeaGroupCallModal === 'function'){
return window.parent.openPeaGroupCallModal(...args);
}
}catch(e){}
}
return ensurePeaGroupCallLoaded(showHintOnLoad).then((ok)=>{
if(!ok)return false;
const realFn = window[methodName];
if(typeof realFn === 'function' && !realFn.__isPeaGcLazyStub){
return realFn.apply(window,args);
}
return undefined;
});
};
stubFn.__isPeaGcLazyStub = true;
return stubFn;
}
const PM_PASSIVE_ARRAY_METHODS =['getActiveCalendarMapPinItems','getPlottablePmMapPins'];
const PM_PASSIVE_NOOP_METHODS =[
'closePmCalendarModal','cancelPmMapInteractiveModes','closePmPlanFormModal',
'closePmLineSummaryModal','closePmPhotoLightbox','closePmLineShareReadyModal',
'closePmPublicAnnounceModal','closePmAiKeyModal','closePmLiveRadarStatusModal'
];
const PM_ACTIVE_ENTRY_METHODS =[
'openPmCalendarModal','onPmModalAdminBranchChange',
'setPmDesktopModalWidth','changePmCalendarMonth','jumpPmCalendarToday',
'selectPmCalendarDate','setPmListStatusFilter','toggleShowScadaDueOnCalendar','togglePmTechStripCollapse',
'switchCalendarLeftViewMode','fitCalendarEmbeddedMapPins','toggleShowPmPinsOnMaps','cyclePmMapFilterMode',
'togglePmPinDropMode','startMovePmPlanPinOnMap','focusPmPlanPinOnMap',
'togglePmQuickInlineBox','focusQuickInlineInputForDate','startPmQuickVoiceInput','expandQuickInputToFullModal',
'submitQuickInlinePmPlan','quickEditPmPlanTitle','syncQuickAlertTimeLabel','clearQuickAlertTimeInput',
'onPmAlertModeChange','addPmCustomTimeChip','removePmCustomTimeChip',
'selectPmFormPinColor','selectPmSwitchingStatus','selectPmSiteNotifyStatus','quickCyclePmPrepStatus',
'setFormMiniMapPickTarget','activatePmMiniMapEquipPick',
'addPmEquipCircuitGroup','removePmEquipCircuitGroup','onPmEquipCircuitInput',
'addPmEquipChainSlot','removePmEquipChainSlot',
'clearPmEquipChainSlots','onPmEquipSlotInput','onPmScadaChainDropdownPick',
'onLegacyPmEquipCodeInputSync','onLegacyPmFeederInputSync',
'onFormMiniMapScadaPinClick','openPmPlanInScadaSimulation','returnFromScadaSimToPmModal',
'togglePmFormMiniMap','onPmCoordTextManualInput','onPmScadaEquipPick','fillPmCurrentMobileGps',
'openPmPlanFormModal','savePmPlanFromModal','deletePmPlanFromModal','quickDeletePmPlanCard',
'autoResizePmNoteInput','ensurePmNoteVisibleOnFocus','startPmNoteVoiceInput',
'togglePmPlanCompleteStatus','navigatePmPlanGps','shareSinglePmPlanToLine','shareDailyOrAlertSummaryToLine',
'openPmLineSummaryModal','setPmLineSummaryMode','setPmLineSummaryIncludeDone',
'onPmLineSummaryDayInputChange','stepPmLineSummaryDay','setPmLineSummaryDayPreset',
'onPmLineSummaryWeekStartChange','stepPmLineSummaryWeek','setPmLineSummaryWeekPreset',
'stepPmLineSummaryMonth','resetPmLineSummaryMonthPreset','copyPmLineSummaryTextOnly','confirmSendPmLineSummaryToLine',
'buildPmLineSummaryPayload','buildSinglePmPlanShareTexts','resolvePmSummaryLocationUrl',
'exportPmPlansToExcel','togglePmSoundSetting','togglePmRepeatEveryMinSetting','acknowledgeCurrentPmAlertRound',
'triggerPmPhotoInput','handlePmModalPhotoSelect','removePmModalPhotoAt','handlePmQuickPhotoSelect','removePmQuickPhotoAt',
'openPmPhotoLightbox','openPmRawPhotoLightbox','stepPmPhotoLightbox','shareFromPmPhotoLightbox',
'confirmPendingPmLineFileShare','sendPendingPmLineStep2Text','copyPendingPmLineTextOnly',
'copyPendingPmCombinedImageToClipboard','copySinglePendingPmPhotoToClipboard','copyPendingPmLineTextForPc',
'downloadPendingPmSharePhotos','fallbackPendingPmLineTextOnly','rememberPmPhotoBlob',
'onTogglePmPublicOutage','setPmZoneDrawSubMode','onPmCircleRadiusInput',
'undoLastPmZonePolyPoint','clearPmZonePolygon','togglePmMiniMapFullscreen',
'openPublicOutageMapPage','copyPublicOutageMapLink',
'extractPlacesInCurrentOutageZone','addManualTempPubPlace','removeTempPubPlaceAt',
'clearAllTempPubPlaces','onPubPlacesTextareaInput','startPmZonePlaceVoiceInput',
'openPmPublicAnnounceModal','switchPmAnnounceStyle',
'copyPmPublicAnnounceText','sharePmPublicAnnounceToLine',
'saveDraftFromAnnounceModalOnly','enableRadarAndSaveDraftFromAnnounce',
'openPmAiKeyModal','savePmGroupAiKeyFromModal',
'clearPmGroupAiKeyFromModal','skipAiAndExtractBasicZonePlaces',
'openPmLiveRadarStatusModal',
'selectQuickLiveRadarState','saveQuickPmLiveRadarStatus',
'onFormLiveRadarStateChange','applyQuickLiveEtaPreset',
'appendCriticalPlacesNoteToPmForm','focusConflictPmPlanFromAlert',
'analyzeCurrentDraftZoneConflictsPm','updatePmZoneConflictAlertUI',
'createPmPlanFromLinePatrol','openScadaEquipOperateFromPm'
];
const PM_HINT_METHODS = new Set([
'openPmCalendarModal','openPmPlanFormModal','openPmLineSummaryModal',
'openPmPublicAnnounceModal','openPmLiveRadarStatusModal',
'toggleShowPmPinsOnMaps','togglePmPinDropMode'
]);
if(typeof window.__peaPmGetCurrentDraftOutageZone !== 'function'){
const draftStub = function(){return null;};
draftStub.__isPeaPmLazyStub = true;
window.__peaPmGetCurrentDraftOutageZone = draftStub;
}
PM_PASSIVE_ARRAY_METHODS.forEach((fnName)=>{
if(typeof window[fnName]!== 'function'){
const s = function(){return[];};
s.__isPeaPmLazyStub = true;
window[fnName]= s;
}
});
PM_PASSIVE_NOOP_METHODS.forEach((fnName)=>{
if(typeof window[fnName]!== 'function'){
const s = function(){return undefined;};
s.__isPeaPmLazyStub = true;
window[fnName]= s;
}
});
PM_ACTIVE_ENTRY_METHODS.forEach((fnName)=>{
if(typeof window[fnName]!== 'function'){
window[fnName]= createPmLazyActionStub(fnName,PM_HINT_METHODS.has(fnName));
}
});
const GC_PASSIVE_NOOP_METHODS =[
'closePeaGroupCallModal','goOfflinePeaGroupCall','leavePeaGroupCall','stopPeaGroupCallRinging'
];
const GC_ACTIVE_ENTRY_METHODS =[
'openPeaGroupCallModal','togglePeaGroupCallOnline','goOnlinePeaGroupCall',
'startOrJoinPeaGroupCall','joinPeaGroupCall','togglePeaGroupCallMute',
'selectPeaGroupCallPresetRoom','getPeaGroupCallSecurityStatus'
];
GC_PASSIVE_NOOP_METHODS.forEach((fnName)=>{
if(typeof window[fnName]!== 'function'){
const s = function(){return undefined;};
s.__isPeaGcLazyStub = true;
window[fnName]= s;
}
});
GC_ACTIVE_ENTRY_METHODS.forEach((fnName)=>{
if(typeof window[fnName]!== 'function'){
window[fnName]= createGcLazyActionStub(fnName,fnName === 'openPeaGroupCallModal');
}
});
if(hasDeferredScadaSuite){
[
['triggerFaultLocatorFromMainForm',true],
['openScadaFaultLocatorFromTab1',true],
['toggleScadaFaultLocatorPanel',true],
['openScadaFaultLocatorPanel',true],
['runScadaFaultLocatorSearch',true],
['clearQuickFaultLocatorFromMainForm',false],
['syncMainFormFaultCurrentsToQuickBar',false],
['onQuickFaultKmBarInput',false]
].forEach(([fnName,hint])=>{
if(typeof window[fnName]!== 'function'){
window[fnName]= createGenericLazyStub(ensureIndexFaultLocatorLoaded,fnName,'__isPeaFaultLazyStub',hint);
}
});
['clearFaultLocatorOverlay'].forEach((fnName)=>{
if(typeof window[fnName]!== 'function'){
const s = function(){return undefined;};
s.__isPeaFaultLazyStub = true;
window[fnName]= s;
}
});
if(isTechMainPage){
if(!isTechScadaCoreLoaded){
if(typeof window.__mergeCloudEquipRegistry !== 'function'){
const mergeStub = function(locReg){pendingCloudEquipRegistry = locReg;};
mergeStub.__isPeaScadaCoreStub = true;
window.__mergeCloudEquipRegistry = mergeStub;
}
if(typeof window.switchTechMainTab !== 'function'){
const techTabActiveCls = 'py-2.5 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-xs leading-snug text-center font-extrabold transition-all flex items-center justify-center gap-1 sm:gap-1.5 bg-gradient-to-r from-teal-700 to-emerald-600 text-white border-2 border-amber-300 shadow-md ring-2 ring-teal-500/25';
const techTabIdleCls = 'py-2.5 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-xs leading-snug text-center font-extrabold transition-all flex items-center justify-center gap-1 sm:gap-1.5 bg-teal-50/90 text-teal-900 border-2 border-teal-500 shadow-sm hover:bg-teal-100';
const applyPreScadaTechTabVisibility =(mode)=>{
const techApp = document.getElementById('techMainApp');
if(!techApp)return;
const consentWrap = document.getElementById('techDamageConsentViewWrapper');
const headerEl = techApp.querySelector('.bg-gradient-to-r');
const footerEl = techApp.lastElementChild;
const phBar = document.getElementById('mainViewSwitcherPlaceholder');
let mapPreloadCard = document.getElementById('techMapPreloadPlaceholder');
if(mode === 'map' && !isTechScadaCoreLoaded && !document.getElementById('labeledMapViewWrapper')&& footerEl && typeof techApp.insertBefore === 'function'){
if(!mapPreloadCard && typeof document.createElement === 'function'){
const cand = document.createElement('div');
if(cand && typeof cand === 'object'){
cand.id = 'techMapPreloadPlaceholder';
cand.className = 'p-6 sm:p-10 text-center bg-slate-50 border-b border-slate-200 text-teal-900 font-bold text-xs sm:text-sm';
cand.innerHTML = '⚡ กำลังโหลดแผนที่อุปกรณ์ไฟฟ้าและผังวงจร SCADA...';
try{
techApp.insertBefore(cand,footerEl);
mapPreloadCard = document.getElementById('techMapPreloadPlaceholder')|| cand;
}catch(e){}
}
}
}else if(mapPreloadCard && typeof mapPreloadCard.remove === 'function'){
mapPreloadCard.remove();
mapPreloadCard = null;
}
const hideJobsChildren = mode === 'consent' ||(mode === 'map' && !isTechScadaCoreLoaded && !document.getElementById('labeledMapViewWrapper'));
Array.from(techApp.children ||[]).forEach((ch)=>{
if(!ch || ch === headerEl || ch === footerEl || ch === phBar || ch === mapPreloadCard)return;
if(consentWrap && ch === consentWrap){
ch.classList?.toggle?.('hidden',mode !== 'consent');
}else if(hideJobsChildren){
if(!ch.classList?.contains?.('hidden'))ch.setAttribute?.('data-dc-pre-hidden','1');
ch.classList?.add?.('hidden');
}else if(ch.getAttribute?.('data-dc-pre-hidden')=== '1'){
ch.removeAttribute?.('data-dc-pre-hidden');
ch.classList?.remove?.('hidden');
}
});
const btnJ = document.getElementById('mainTabBtnPh-jobs');
const btnM = document.getElementById('mainTabBtnPh-map');
const btnC = document.getElementById('mainTabBtnPh-consent');
if(btnJ)btnJ.className = mode === 'jobs'?techTabActiveCls:techTabIdleCls;
if(btnM)btnM.className = mode === 'map'?techTabActiveCls:techTabIdleCls;
if(btnC)btnC.className = mode === 'consent'?techTabActiveCls:techTabIdleCls;
};
window.__peaApplyPreScadaTechTabVisibility = applyPreScadaTechTabVisibility;
const tabStub = function(tabName){
if(tabName === 'consent'){
activeTechMainTabName = persistTechMainTabSelection('consent',true,false);
applyPreScadaTechTabVisibility('consent');
ensureDamageConsentLoaded(true);
return;
}
if(tabName === 'jobs'){
activeTechMainTabName = persistTechMainTabSelection('jobs',true,false);
applyPreScadaTechTabVisibility('jobs');
return;
}
if(tabName !== 'map')return;
activeTechMainTabName = persistTechMainTabSelection('map',true,true);
applyPreScadaTechTabVisibility('map');
ensureTechScadaCoreLoaded(true).then((ok)=>{
if(ok && activeTechMainTabName === 'map' && typeof window.switchTechMainTab === 'function' && !window.switchTechMainTab.__isPeaScadaCoreStub){
window.switchTechMainTab('map');
}
});
};
tabStub.__isPeaScadaCoreStub = true;
window.switchTechMainTab = tabStub;
}
['openEquipPinModal','startLabeledPlaceNavigation','focusSinglePinOnMap'].forEach((fnName)=>{
if(typeof window[fnName]!== 'function'){
window[fnName]= createGenericLazyStub(ensureTechScadaCoreLoaded,fnName,'__isPeaScadaCoreStub',true);
}
});
}
[
['toggleScadaTieAdvisorPanel',true],
['openTieAdvisorForScadaEdge',true],
['importFaultToTieAdvisor',true],
['runScadaTieAdvisorAnalysis',true],
['startTieAdvisorMapPickMode',true]
].forEach(([fnName,hint])=>{
if(typeof window[fnName]!== 'function'){
window[fnName]= createGenericLazyStub(ensureTechTieAdvisorLoaded,fnName,'__isPeaTieLazyStub',hint);
}
});
['clearTieAdvisorOverlay','restoreTieAdvisorSimPreview'].forEach((fnName)=>{
if(typeof window[fnName]!== 'function'){
const s = function(){return undefined;};
s.__isPeaTieLazyStub = true;
window[fnName]= s;
}
});
}
[
['openPeaGridSafetyModal',true],
['openCriticalImpactAlertModal',false],
['evaluatePmDraftSafetyImpact',false],
['evaluateTab1FaultFormSafetyImpact',false]
].forEach(([fnName,hint])=>{
if(typeof window[fnName]!== 'function'){
window[fnName]= createGenericLazyStub(ensureIndexSafetyGuardLoaded,fnName,'__isPeaSafetyLazyStub',hint);
}
});
['closePeaGridSafetyModal','refreshPeaGridSafetyMapLayer'].forEach((fnName)=>{
if(typeof window[fnName]!== 'function'){
const s = function(){return undefined;};
s.__isPeaSafetyLazyStub = true;
window[fnName]= s;
}
});
[
['openPeaKytModal',true],
['openPeaKytForPmPlan',true],
['openPeaKytForPmPlanById',true],
['openPeaKytForScadaPin',true],
['openPeaKytForScadaPinById',true]
].forEach(([fnName,hint])=>{
if(typeof window[fnName]!== 'function'){
window[fnName]= createGenericLazyStub(ensureIndexKytGuardLoaded,fnName,'__isPeaKytLazyStub',hint);
}
});
['closePeaKytModal','refreshPeaKytBadges'].forEach((fnName)=>{
if(typeof window[fnName]!== 'function'){
const s = function(){return undefined;};
s.__isPeaKytLazyStub = true;
window[fnName]= s;
}
});
[
['openShiftHandoverModal',true],
['openLinePatrolModal',true],
['openScadaEngAuditModal',true],
['openPinMainlineFuseCalcModal',true],
['openLinePatrolForScadaPin',true],
['openLinePatrolAndSelect',true],
['toggleWeatherRadarLayer',true]
].forEach(([fnName,hint])=>{
if(typeof window[fnName]!== 'function'){
window[fnName]= createGenericLazyStub(ensureIndexOpsSuiteLoaded,fnName,'__isPeaOpsLazyStub',hint);
}
});
['closeShiftHandoverModal','closeLinePatrolModal','closeScadaEngAuditModal'].forEach((fnName)=>{
if(typeof window[fnName]!== 'function'){
const s = function(){return undefined;};
s.__isPeaOpsLazyStub = true;
window[fnName]= s;
}
});
}
function syncPlaceholderAdminGasBtn(){
if(isGasStudioLoaded)return;
const hdr = document.getElementById('mainHeaderActionBtns');
if(!hdr)return;
const adminOk = isCurrentAdminUser();
let btn = document.getElementById('adminGasSyncBtn');
if(!btn && adminOk){
btn = document.createElement('button');
btn.type = 'button';
btn.id = 'adminGasSyncBtn';
btn.setAttribute('aria-label','จัดการและตรวจสอบโค้ด Google Apps Script');
btn.onclick =()=> window.openAppsScriptStudioModal();
btn.className = 'hidden bg-violet-600/95 hover:bg-violet-500 text-white px-2.5 py-1.5 rounded-xl text-xs transition shadow-sm items-center gap-1 font-semibold border border-violet-300/45';
btn.innerHTML = '🔧 <span>Apps Script</span>';
const userBtn = document.getElementById('adminUserManageBtn');
if(userBtn && userBtn.nextSibling){
hdr.insertBefore(btn,userBtn.nextSibling);
}else if(userBtn){
hdr.appendChild(btn);
}else{
hdr.insertBefore(btn,hdr.firstChild);
}
}
if(btn){
btn.classList.toggle('hidden',!adminOk);
btn.classList.toggle('flex',adminOk);
}
}
if(typeof window.openAppsScriptStudioModal !== 'function'){
const gasOpenStub = function(...args){
return ensureAppsScriptStudioLoaded(true).then((ok)=>{
if(!ok)return false;
const realFn = window.openAppsScriptStudioModal;
if(typeof realFn === 'function' && !realFn.__isPeaGasLazyStub){
return realFn.apply(window,args);
}
return false;
});
};
gasOpenStub.__isPeaGasLazyStub = true;
window.openAppsScriptStudioModal = gasOpenStub;
}
if(!window.PeaAppsScriptSync){
window.PeaAppsScriptSync ={
__isPeaGasLazyStub:true,
openModal:(...args)=> window.openAppsScriptStudioModal(...args),
syncAdminButton:syncPlaceholderAdminGasBtn
};
}
if(typeof window.openPeaDutyRosterModal !== 'function'){
const dutyOpenStub = function(...args){
return ensureDutyRosterLoaded(true).then((ok)=>{
if(!ok)return false;
const toastEl = document.getElementById('toast');
if(toastEl && String(toastEl.textContent || '').includes('กำลังเปิดตารางเวร')){
clearTimeout(toastEl.__hideTimer);
toastEl.classList.remove('opacity-100');
toastEl.classList.add('opacity-0','pointer-events-none');
}
const realFn = window.openPeaDutyRosterModal;
if(typeof realFn === 'function' && !realFn.__isPeaDutyLazyStub){
return realFn.apply(window,args);
}
return false;
});
};
dutyOpenStub.__isPeaDutyLazyStub = true;
window.openPeaDutyRosterModal = dutyOpenStub;
}
[
['renderPeaDutyRosterCard',false],
['refreshPeaDutyRosterCard',false],
['refreshPeaDutyRoster',false],
['selectPeaDutyRosterShift',true],
['copyCurrentPeaDutyRosterLine',true],
['sendCurrentPeaDutyRosterToLine',true],
['copySingleShiftDutyRosterLine',true],
['sendSingleShiftDutyRosterToLine',true],
['copyAll3ShiftsDutyRosterLine',true],
['sendAll3ShiftsDutyRosterToLine',true],
['togglePeaDutyRosterPreview',false]
].forEach(([fnName,hint])=>{
if(typeof window[fnName]!== 'function'){
window[fnName]= createGenericLazyStub(ensureDutyRosterLoaded,fnName,'__isPeaDutyLazyStub',hint);
}
});
if(typeof window.closePeaDutyRosterModal !== 'function'){
const closeDutyStub = function(){return undefined;};
closeDutyStub.__isPeaDutyLazyStub = true;
window.closePeaDutyRosterModal = closeDutyStub;
}
if(isIndexMainPage && !window.PeaNodeBalancer){
const makeNbActionStub =(methodName,showHint)=> function(...args){
return ensureNodeBalancerLoaded(showHint).then((ok)=>{
if(!ok)return false;
const realNb = window.PeaNodeBalancer;
if(realNb && !realNb.__isPeaNbLazyStub && typeof realNb[methodName]=== 'function'){
return realNb[methodName](...args);
}
return undefined;
});
};
window.PeaNodeBalancer ={
__isPeaNbLazyStub:true,
ingestServerNodeMetadata(data){
if(data && typeof data === 'object'){
if(pendingNbServerMetadata.length >= 10)pendingNbServerMetadata.shift();
pendingNbServerMetadata.push(data);
}
},
getDraftExtraGroups(){return[];},
getNodeLabelForGroup(){return '';},
buildSaveUsersRoutingPayload(){return{};},
refreshUI(){
const modal = document.getElementById('userManageModal');
if(modal && !modal.classList.contains('hidden'))ensureNodeBalancerLoaded(false);
},
refreshPreview(){
const modal = document.getElementById('userManageModal');
if(modal && !modal.classList.contains('hidden'))ensureNodeBalancerLoaded(false);
},
togglePanel:makeNbActionStub('togglePanel',true),
openPanel:makeNbActionStub('openPanel',true),
syncToMaster:makeNbActionStub('syncToMaster',true),
runAutoBalance:makeNbActionStub('runAutoBalance',true),
runClusterHealthCheck:makeNbActionStub('runClusterHealthCheck',true),
submitAddWorker:makeNbActionStub('submitAddWorker',true),
quickCreateGroups:makeNbActionStub('quickCreateGroups',true),
setGroupNode:makeNbActionStub('setGroupNode',true),
removeWorker:makeNbActionStub('removeWorker',true),
setAutoAssign:makeNbActionStub('setAutoAssign',false)
};
}
function estimateBranchActiveWorkTrackingCount(){
try{
const normFn =(g)=>{
if(window.PeaCore && typeof window.PeaCore.normalizePeaGroupName === 'function'){
return window.PeaCore.normalizePeaGroupName(g)|| '';
}
if(window.PEA_SMART_GRID_CONFIG && typeof window.PEA_SMART_GRID_CONFIG.normalizeBranchName === 'function'){
return window.PEA_SMART_GRID_CONFIG.normalizeBranchName(g)|| '';
}
return String(g || '').trim();
};
const activeGrp = normFn(window.PeaCore?.getCurrentUserGroup?.()|| rawGet('elec_app_current_group')|| rawGet('elec_last_logged_group_name')|| '')|| 'กฟส.บึง';
const finalByType ={
load:'ส่งผลแผนกบริการแล้ว/เสร็จสิ้น',
voltage:'แล้วเสร็จ',
pole:'แล้วเสร็จ',
splice:'เชื่อมสายแล้ว/เสร็จสิ้น'
};
const getRecBeYear =(rec)=>{
const raw = String(rec?.createdAt || rec?.updatedAt || '').trim();
if(raw){
const d = new Date(raw);
if(!isNaN(d.getTime())){
const y = d.getFullYear();
return String(y >= 2400?y:y + 543);
}
const m = raw.match(/^(\d{4})/);
if(m){
const y2 = parseInt(m[1],10);
if(Number.isFinite(y2))return String(y2 >= 2400?y2:y2 + 543);
}
}
const curY = new Date().getFullYear();
return String(curY >= 2400?curY:curY + 543);
};
let allResetAtMs = 0;
const yearResetAtMs ={};
const mergeResetMeta =(metaObj)=>{
if(!metaObj || typeof metaObj !== 'object')return;
const aMs = Number(metaObj.allResetAtMs)|| 0;
if(aMs > allResetAtMs)allResetAtMs = aMs;
if(metaObj.yearResetAtMs && typeof metaObj.yearResetAtMs === 'object'){
Object.keys(metaObj.yearResetAtMs).forEach((yk)=>{
const yMs = Number(metaObj.yearResetAtMs[yk])|| 0;
if(yMs >(yearResetAtMs[yk]|| 0))yearResetAtMs[yk]= yMs;
});
}
};
try{
const localResetMap = JSON.parse(rawGet('elec_work_tracking_reset_meta_v1')|| '{}');
if(localResetMap && typeof localResetMap === 'object')mergeResetMeta(localResetMap[activeGrp]);
}catch(e){}
const byId = new Map();
const getRecTs =(r)=> Number(r?.updatedAtMs || r?.deletedAtMs)|| Date.parse(r?.updatedAt || r?.createdAt || '')|| 0;
const ingestArr =(arr)=>{
if(!Array.isArray(arr))return;
arr.forEach((r)=>{
if(!r || typeof r !== 'object' || !r.id)return;
const prev = byId.get(r.id);
const nextMs = getRecTs(r);
const prevMs = prev?getRecTs(prev):-1;
const nextDel = Boolean(r._deleted);
const prevDel = Boolean(prev && prev._deleted);
if(!prev || nextMs > prevMs ||(nextMs === prevMs &&(nextDel || !prevDel)))byId.set(r.id,r);
});
};
try{ingestArr(JSON.parse(rawGet('elec_work_tracking_jobs_meta_v1')|| '[]'));}catch(e){}
try{
const tMap = JSON.parse(rawGet('elec_tech_locations_map')|| '{}');
const shard = tMap && tMap['__SYSTEM_WORK_TRACKING__' + activeGrp];
if(shard && typeof shard === 'object'){
mergeResetMeta(shard.annualResetMeta);
if(typeof shard.recordsJson === 'string' && shard.recordsJson.trim()){
const parsed = JSON.parse(shard.recordsJson);
if(Array.isArray(parsed)){
ingestArr(parsed);
}else if(parsed && typeof parsed === 'object'){
mergeResetMeta(parsed.annualResetMeta);
if(Array.isArray(parsed.records))ingestArr(parsed.records);
}
}
if(Array.isArray(shard.records))ingestArr(shard.records);
}
}catch(e){}
let cnt = 0;
byId.forEach((rec)=>{
if(rec._deleted)return;
const recGrp = normFn(rec.ownerGroup || '')|| 'กฟส.บึง';
if(recGrp !== activeGrp)return;
const recTs = getRecTs(rec);
const yBe = getRecBeYear(rec);
const cutoffMs = Math.max(allResetAtMs,Number(yearResetAtMs[yBe])|| 0);
if(cutoffMs > 0 && recTs > 0 && recTs <= cutoffMs)return;
const fin = finalByType[rec.type]|| 'แล้วเสร็จ';
if(String(rec.status || '').trim()!== fin)cnt++;
});
return cnt;
}catch(e){
return 0;
}
}
function syncPreloadWorkTrackingBadges(){
if(isWorkTrackingLoaded && window.PeaWorkTracking && typeof window.PeaWorkTracking.updateEntryBadgesInHostPages === 'function'){
try{window.PeaWorkTracking.updateEntryBadgesInHostPages();}catch(e){}
return;
}
const cnt = estimateBranchActiveWorkTrackingCount();
['wtMainActiveCountBadge','wtTechTabCountBadge','wtTechTabPhCountBadge'].forEach((id)=>{
const el = document.getElementById(id);
if(!el)return;
el.textContent = String(cnt);
el.classList.toggle('hidden',!(cnt > 0));
});
}
if(typeof window.openWorkTrackingWorkspace !== 'function'){
const wtOpenStub = function(...args){
if(!isLoggedIn())return Promise.resolve(false);
return ensureWorkTrackingLoaded(true).then((ok)=>{
if(!ok || !isLoggedIn())return false;
const realFn = window.openWorkTrackingWorkspace;
if(typeof realFn === 'function' && !realFn.__isPeaWtLazyStub){
return realFn.apply(window,args);
}
if(window.PeaWorkTracking && !window.PeaWorkTracking.__isPeaWtLazyStub && typeof window.PeaWorkTracking.openWorkspace === 'function'){
return window.PeaWorkTracking.openWorkspace(...args);
}
return false;
});
};
wtOpenStub.__isPeaWtLazyStub = true;
window.openWorkTrackingWorkspace = wtOpenStub;
}
if(typeof window.closeWorkTrackingWorkspace !== 'function'){
const wtCloseStub = function(){return undefined;};
wtCloseStub.__isPeaWtLazyStub = true;
window.closeWorkTrackingWorkspace = wtCloseStub;
}
if(!window.PeaWorkTracking){
window.PeaWorkTracking ={
__isPeaWtLazyStub:true,
openWorkspace:(...args)=> window.openWorkTrackingWorkspace(...args),
closeWorkspace:()=> window.closeWorkTrackingWorkspace(),
updateEntryBadgesInHostPages:syncPreloadWorkTrackingBadges
};
}
function estimateBranchSavedOutageRadioCount(){
if(isTechMainPage || !isLoggedIn())return 0;
try{
const normFn =(g)=>{
const s = String(g || '').trim();
if(!s || s === 'ทั้งหมด' || s === '__ALL__' || s === 'all')return '';
if(window.PeaCore && typeof window.PeaCore.normalizePeaGroupName === 'function'){
return String(window.PeaCore.normalizePeaGroupName(s)|| '').trim();
}
return /^(กฟส\.|กฟอ\.|กฟจ\.|กฟย\.)/.test(s)?s:('กฟส.' + s);
};
const activeGrp = normFn(
(window.PeaCore && typeof window.PeaCore.getCurrentUserGroup === 'function' && window.PeaCore.getCurrentUserGroup())||
rawGet('elec_app_current_group')||
rawGet('elec_last_logged_group_name')||
'กฟส.บึง'
)|| 'กฟส.บึง';
let allResetAtMs = 0;
const yearResetAtMs ={};
const mergeResetMeta =(m)=>{
if(!m || typeof m !== 'object')return;
allResetAtMs = Math.max(allResetAtMs,Number(m.allResetAtMs)|| 0);
if(m.yearResetAtMs && typeof m.yearResetAtMs === 'object'){
Object.keys(m.yearResetAtMs).forEach((yk)=>{
const ts = Number(m.yearResetAtMs[yk])|| 0;
if(ts > 0)yearResetAtMs[yk]= Math.max(Number(yearResetAtMs[yk])|| 0,ts);
});
}
};
try{
const localResetMap = JSON.parse(rawGet('elec_outage_radio_reset_meta_v1')|| '{}');
if(localResetMap && typeof localResetMap === 'object')mergeResetMeta(localResetMap[activeGrp]);
}catch(e){}
const byId = new Map();
const getRecTs =(r)=> Number(r?.updatedAtMs)|| Date.parse(r?.updatedAt || r?.createdAt || '')|| 0;
const ingestArr =(arr)=>{
if(!Array.isArray(arr))return;
arr.forEach((r)=>{
if(!r || typeof r !== 'object' || !r.id)return;
const prev = byId.get(r.id);
const nextMs = getRecTs(r);
const prevMs = prev?getRecTs(prev):-1;
const nextDel = Boolean(r._deleted);
const prevDel = Boolean(prev && prev._deleted);
if(!prev || nextMs > prevMs ||(nextMs === prevMs &&(nextDel || !prevDel)))byId.set(r.id,r);
});
};
try{ingestArr(JSON.parse(rawGet('elec_outage_radio_records_v1')|| '[]'));}catch(e){}
try{
const tMap = JSON.parse(rawGet('elec_tech_locations_map')|| '{}');
const shard = tMap && tMap['__SYSTEM_OUTAGE_RADIO__' + activeGrp];
if(shard && typeof shard === 'object'){
mergeResetMeta(shard.annualResetMeta);
if(typeof shard.recordsJson === 'string' && shard.recordsJson.trim()){
const parsed = JSON.parse(shard.recordsJson);
if(Array.isArray(parsed))ingestArr(parsed);
}
if(Array.isArray(shard.records))ingestArr(shard.records);
}
}catch(e){}
const deriveRecBeYear =(rec)=>{
const explicitBe = String(rec?.beYear || '').trim();
if(/^(25\d{2}|26\d{2})$/.test(explicitBe))return explicitBe;
const dObj = rec?.data && typeof rec.data === 'object'?rec.data:null;
if(dObj){
const cands =[dObj.outageDateText,dObj.docDateText];
for(let i = 0;i < cands.length;i++){
const m = String(cands[i]|| '').match(/(25\d{2}|26\d{2})/);
if(m)return m[1];
}
}
const rawIso = String(rec?.createdAt || rec?.updatedAt || '').trim();
if(rawIso){
const dt = new Date(rawIso);
if(!Number.isNaN(dt.getTime())){
const y = dt.getFullYear();
return String(y >= 2400?y:y + 543);
}
}
return String(new Date().getFullYear()+ 543);
};
let cnt = 0;
byId.forEach((rec)=>{
if(rec._deleted)return;
const recGrp = normFn(rec.ownerGroup || '')|| 'กฟส.บึง';
if(recGrp !== activeGrp)return;
const recTs = getRecTs(rec);
const yBe = deriveRecBeYear(rec);
const cutoffMs = Math.max(allResetAtMs,Number(yearResetAtMs[yBe])|| 0);
if(cutoffMs > 0 &&(recTs <= 0 || recTs <= cutoffMs))return;
cnt++;
});
return cnt;
}catch(e){
return 0;
}
}
function syncPreloadOutageRadioBadges(){
if(isTechMainPage)return;
if(isOutageRadioLoaded && window.PeaOutageRadio && typeof window.PeaOutageRadio.updateEntryBadgesInHostPages === 'function'){
try{window.PeaOutageRadio.updateEntryBadgesInHostPages();}catch(e){}
return;
}
const cnt = estimateBranchSavedOutageRadioCount();
['orMainSavedCountBadge','orPmHeaderCountBadge'].forEach((id)=>{
const el = document.getElementById(id);
if(!el)return;
el.textContent = String(cnt);
el.classList.toggle('hidden',!(cnt > 0));
});
}
if(!isTechMainPage){
if(typeof window.openOutageRadioWorkspace !== 'function'){
const orOpenStub = function(...args){
if(isTechMainPage || !isLoggedIn())return Promise.resolve(false);
return ensureOutageRadioLoaded(true).then((ok)=>{
if(!ok || !isLoggedIn())return false;
const realFn = window.openOutageRadioWorkspace;
if(typeof realFn === 'function' && !realFn.__isPeaOrLazyStub){
return realFn.apply(window,args);
}
if(window.PeaOutageRadio && !window.PeaOutageRadio.__isPeaOrLazyStub && typeof window.PeaOutageRadio.openWorkspace === 'function'){
return window.PeaOutageRadio.openWorkspace(...args);
}
return false;
});
};
orOpenStub.__isPeaOrLazyStub = true;
window.openOutageRadioWorkspace = orOpenStub;
}
if(typeof window.openOutageRadioFromPmPlan !== 'function'){
const orPmStub = function(...args){
if(isTechMainPage || !isLoggedIn())return Promise.resolve(false);
return ensureOutageRadioLoaded(true).then((ok)=>{
if(!ok || !isLoggedIn())return false;
const realFn = window.openOutageRadioFromPmPlan;
if(typeof realFn === 'function' && !realFn.__isPeaOrLazyStub){
return realFn.apply(window,args);
}
if(window.PeaOutageRadio && !window.PeaOutageRadio.__isPeaOrLazyStub && typeof window.PeaOutageRadio.openFromPmPlan === 'function'){
return window.PeaOutageRadio.openFromPmPlan(...args);
}
return false;
});
};
orPmStub.__isPeaOrLazyStub = true;
window.openOutageRadioFromPmPlan = orPmStub;
}
if(typeof window.closeOutageRadioWorkspace !== 'function'){
const orCloseStub = function(){return undefined;};
orCloseStub.__isPeaOrLazyStub = true;
window.closeOutageRadioWorkspace = orCloseStub;
}
if(!window.PeaOutageRadio){
window.PeaOutageRadio ={
__isPeaOrLazyStub:true,
openWorkspace:(...args)=> window.openOutageRadioWorkspace(...args),
openFromPmPlan:(...args)=> window.openOutageRadioFromPmPlan(...args),
closeWorkspace:()=> window.closeOutageRadioWorkspace(),
updateEntryBadgesInHostPages:syncPreloadOutageRadioBadges
};
}
}
function injectInstantPlaceholderButtons(){
syncPlaceholderAdminGasBtn();
syncPreloadWorkTrackingBadges();
syncPreloadOutageRadioBadges();
let scadaTouched = false;
if(!isGcLoaded){
const defaultBtnClass = 'bg-sky-600/95 hover:bg-sky-500 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-sky-300/45 whitespace-nowrap shrink-0';
const compactBtnClass = 'bg-slate-700 hover:bg-slate-600 text-slate-100 border border-slate-500 px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-sm transition flex items-center gap-1 whitespace-nowrap shrink-0';
const mainHeaderBar = document.getElementById('mainHeaderActionBtns');
if(mainHeaderBar && !document.getElementById('peaGroupCallMainBtn')){
const btn = document.createElement('button');
btn.type = 'button';
btn.id = 'peaGroupCallMainBtn';
btn.className = defaultBtnClass;
btn.innerHTML = '📞 <span>โทรกลุ่ม</span>';
btn.onclick =()=> window.openPeaGroupCallModal();
const pmBtn = document.getElementById('pmMainHeaderBtn');
if(pmBtn && pmBtn.parentNode === mainHeaderBar){
mainHeaderBar.insertBefore(btn,pmBtn);
}else{
mainHeaderBar.insertBefore(btn,mainHeaderBar.firstChild);
}
}
const leftHeroQuickWrap = document.querySelector('#leftLogoPanel .flex.flex-wrap.gap-2\\.5');
if(leftHeroQuickWrap && !document.getElementById('peaGroupCallLeftHeroBtn')){
const heroBtn = document.createElement('button');
heroBtn.type = 'button';
heroBtn.id = 'peaGroupCallLeftHeroBtn';
heroBtn.className = defaultBtnClass;
heroBtn.innerHTML = '📞 <span>โทรกลุ่ม</span>';
heroBtn.onclick =()=> window.openPeaGroupCallModal();
leftHeroQuickWrap.appendChild(heroBtn);
}
const gpsBtn = document.getElementById('gpsToggleBtn');
const techHeaderBar = gpsBtn?gpsBtn.parentElement:null;
if(techHeaderBar && !document.getElementById('peaGroupCallTechBtn')&& !isNestedAppSubframe()){
const tBtn = document.createElement('button');
tBtn.type = 'button';
tBtn.id = 'peaGroupCallTechBtn';
tBtn.className = defaultBtnClass;
tBtn.innerHTML = '📞 <span>โทรกลุ่ม</span>';
tBtn.onclick =()=> window.openPeaGroupCallModal();
techHeaderBar.insertBefore(tBtn,gpsBtn);
}
const scadaSafetySlot = document.getElementById('scadaCatSafetySlot')||
document.querySelector('#scadaControlToolbar .flex.items-center.gap-1\\.5.flex-wrap:last-child');
if(scadaSafetySlot && !document.getElementById('btnScadaToolbarGroupCall')){
const sBtn = document.createElement('button');
sBtn.type = 'button';
sBtn.id = 'btnScadaToolbarGroupCall';
sBtn.className = compactBtnClass;
sBtn.innerHTML = '📞 <span>โทรกลุ่ม</span>';
sBtn.onclick =()=> window.openPeaGroupCallModal();
scadaSafetySlot.appendChild(sBtn);
scadaTouched = true;
}
}
if(!isPmLoaded){
const techHeaderGrp = document.querySelector('#techMainApp .bg-gradient-to-r .flex.flex-wrap.items-center.gap-1\\.5');
if(techHeaderGrp && !document.getElementById('pmTechHeaderBtn')){
const btn = document.createElement('button');
btn.type = 'button';
btn.id = 'pmTechHeaderBtn';
btn.onclick =()=> window.openPmCalendarModal();
btn.className = 'bg-indigo-500/90 hover:bg-indigo-600 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-indigo-300/40';
btn.innerHTML = '📅 <span>แผน PM</span><span id="pmTechAlertCountBadge" class="hidden bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-full">0</span>';
techHeaderGrp.insertBefore(btn,techHeaderGrp.firstChild);
}
const scadaOpsSlot = document.getElementById('scadaCatOpsSlot')||
document.querySelector('#scadaControlToolbar .flex.items-center.gap-1\\.5.flex-wrap:last-child');
if(scadaOpsSlot && !document.getElementById('btnTogglePmMapPins')){
const toggleBtn = document.createElement('button');
toggleBtn.type = 'button';
toggleBtn.id = 'btnTogglePmMapPins';
toggleBtn.className = 'bg-indigo-700 hover:bg-indigo-600 text-indigo-100 border border-indigo-400/60 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition';
toggleBtn.textContent = '📅 หมุดแผน';
toggleBtn.onclick =()=> window.toggleShowPmPinsOnMaps();
scadaOpsSlot.appendChild(toggleBtn);
scadaTouched = true;
}
if(scadaOpsSlot && !document.getElementById('btnDropNewPmPinOnScada')){
const dropBtn = document.createElement('button');
dropBtn.type = 'button';
dropBtn.id = 'btnDropNewPmPinOnScada';
dropBtn.className = 'pm-edit-only bg-indigo-500 hover:bg-indigo-400 text-white px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition';
dropBtn.textContent = '📍 ปักหมุดแผน';
if(isViewerRole())dropBtn.style.display = 'none';
dropBtn.onclick =()=> window.togglePmPinDropMode(undefined,'scada');
scadaOpsSlot.appendChild(dropBtn);
scadaTouched = true;
}
}
if(isIndexMainPage){
const mainHeaderBar = document.getElementById('mainHeaderActionBtns');
if(mainHeaderBar && !isIndexOpsLoaded){
if(!document.getElementById('indexHeaderShiftHandoverBtn')){
const btnShift = document.createElement('button');
btnShift.type = 'button';
btnShift.id = 'indexHeaderShiftHandoverBtn';
btnShift.className = 'bg-teal-600/95 hover:bg-teal-700 text-white px-2.5 py-1.5 rounded-xl text-xs transition shadow-sm flex items-center gap-1 font-semibold border border-teal-300/50 whitespace-nowrap shrink-0';
btnShift.innerHTML = '<span>📋 ส่งมอบกะ</span><span id="indexShiftAlertCountBadge" class="hidden pea-ops-num bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
btnShift.onclick =()=> window.openShiftHandoverModal();
const pmBtn = document.getElementById('pmMainHeaderBtn');
if(pmBtn && pmBtn.parentElement === mainHeaderBar){
mainHeaderBar.insertBefore(btnShift,pmBtn.nextSibling);
}else{
mainHeaderBar.appendChild(btnShift);
}
}
if(!document.getElementById('indexHeaderLinePatrolBtn')){
const btnPatrol = document.createElement('button');
btnPatrol.type = 'button';
btnPatrol.id = 'indexHeaderLinePatrolBtn';
btnPatrol.className = 'bg-amber-600/95 hover:bg-amber-700 text-white px-2.5 py-1.5 rounded-xl text-xs transition shadow-sm flex items-center gap-1 font-semibold border border-amber-300/50 whitespace-nowrap shrink-0';
btnPatrol.innerHTML = '<span>🚧 จุดเสี่ยงลาดตระเวน</span><span id="indexPatrolOpenCountBadge" class="hidden pea-ops-num bg-slate-900 text-amber-300 text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
btnPatrol.onclick =()=> window.openLinePatrolModal();
const shiftBtn = document.getElementById('indexHeaderShiftHandoverBtn');
if(shiftBtn && shiftBtn.parentElement === mainHeaderBar){
mainHeaderBar.insertBefore(btnPatrol,shiftBtn.nextSibling);
}else{
mainHeaderBar.appendChild(btnPatrol);
}
}
}
const heroCallBtn = document.getElementById('peaGroupCallLeftHeroBtn');
const tab1ActionBar = document.getElementById('tab1ScadaActionBtns');
if(!isIndexSafetyLoaded){
if(tab1ActionBar && !document.getElementById('btnOpenPeaGridSafetyTab1')){
const btn = document.createElement('button');
btn.type = 'button';
btn.id = 'btnOpenPeaGridSafetyTab1';
btn.className = 'bg-rose-700 hover:bg-rose-800 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-sm transition whitespace-nowrap shrink-0 pea-safety-tabular';
btn.textContent = 'โซลาร์ / ผู้ใช้ไฟวิกฤต (0)';
btn.onclick =()=> window.openPeaGridSafetyModal();
tab1ActionBar.appendChild(btn);
}
if(heroCallBtn?.parentElement && !document.getElementById('btnOpenPeaGridSafetyHero')){
const btn = document.createElement('button');
btn.type = 'button';
btn.id = 'btnOpenPeaGridSafetyHero';
btn.className = 'flex items-center gap-1 bg-rose-700 hover:bg-rose-800 text-white px-3 py-1.5 rounded-lg shadow-sm transition whitespace-nowrap shrink-0 pea-safety-tabular';
btn.textContent = 'โซลาร์ / ผู้ใช้ไฟวิกฤต (0)';
btn.onclick =()=> window.openPeaGridSafetyModal();
heroCallBtn.parentElement.appendChild(btn);
}
}
if(!isIndexKytLoaded){
if(heroCallBtn?.parentElement && !document.getElementById('btnOpenPeaKytHero')){
const btn = document.createElement('button');
btn.type = 'button';
btn.id = 'btnOpenPeaKytHero';
btn.className = 'flex items-center gap-1 bg-teal-700 hover:bg-teal-800 text-white px-3 py-1.5 rounded-lg shadow-sm transition whitespace-nowrap shrink-0 pea-kyt-tabular';
btn.textContent = 'เช็กลิสต์ KYT (0)';
btn.onclick =()=> window.openPeaKytModal({tab:'checklist'});
heroCallBtn.parentElement.appendChild(btn);
}
if(tab1ActionBar && !document.getElementById('btnOpenPeaKytTab1')){
const btn = document.createElement('button');
btn.type = 'button';
btn.id = 'btnOpenPeaKytTab1';
btn.className = 'bg-teal-700 hover:bg-teal-800 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-sm transition whitespace-nowrap shrink-0 pea-kyt-tabular';
btn.textContent = 'เช็กลิสต์ KYT (0)';
btn.onclick =()=>{
const feeder =(document.getElementById('circuitSelect')?.value || '').trim();
const dev =(document.getElementById('deviceInput')?.value || '').trim();
window.openPeaKytModal({
tab:'checklist',
prefill:{
workType:'hv_line',
jobRef:feeder?`งานแก้ไขเหตุวงจร ${feeder}${dev?` (${dev})`:''}`:(dev || ''),
feeder,
sourceType:'tab1_fault'
}
});
};
tab1ActionBar.appendChild(btn);
}
}
if(!isIndexFaultLoaded){
const currBox = document.getElementById('currentsField');
if(currBox && !document.getElementById('tab1FaultLocatorQuickBox')){
const bar = document.createElement('div');
bar.id = 'tab1FaultLocatorQuickBox';
bar.className = 'mx-2 mt-2 px-2.5 py-2 rounded-xl bg-gradient-to-r from-emerald-50 via-slate-50 to-rose-50 border border-emerald-200/80 flex flex-wrap items-center justify-between gap-2';
bar.innerHTML =
'<div id="tab1QuickFaultPhaseSummary" class="text-[11px] font-medium text-slate-600 min-w-0 flex-1 truncate">🌿 กรอกกระแส A, B, C, G หรือระยะสาย (กม.) เพื่อชี้จุดฟอลต์ (ใช้ค่ากระแสสูงสุด • ลงดิน 1 เฟส LG)</div>' +
'<div class="flex items-center gap-1.5 shrink-0 flex-wrap">' +
'<input type="number" id="tab1QuickFaultKmInput" step="0.01" min="0" inputmode="decimal" aria-label="ระยะสายหาฟอลต์ (กม.)" placeholder="📏 ระยะสาย (กม.)" oninput="onQuickFaultKmBarInput(this.value);syncMainFormFaultCurrentsToQuickBar();" class="w-28 px-2 py-1 text-[11px] font-semibold bg-white border border-emerald-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500">' +
'<button type="button" id="btnTab1LocateFaultOnScada" onclick="triggerFaultLocatorFromMainForm()" class="shrink-0 bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 rounded-lg text-[11px] font-extrabold shadow-sm transition whitespace-nowrap">🎯 ชี้จุดฟอลต์บนผัง SCADA</button>' +
'</div>';
currBox.appendChild(bar);
}
['phaseSelect','currA','currB','currC','currG','distanceInput'].forEach((id)=>{
const el = document.getElementById(id);
if(el && !el.__peaLazyFaultInputBound){
el.__peaLazyFaultInputBound = true;
const onLazyFaultInp =()=>{if(!isIndexFaultLoaded)window.syncMainFormFaultCurrentsToQuickBar?.();};
el.addEventListener('input',onLazyFaultInp);
el.addEventListener('change',onLazyFaultInp);
}
});
const distZoneBox = document.getElementById('distanceZoneField');
if(distZoneBox && !document.getElementById('tab1FaultLocator115QuickBox')){
const bar115 = document.createElement('div');
bar115.id = 'tab1FaultLocator115QuickBox';
bar115.className = 'mx-2 mt-2 px-2.5 py-2 rounded-xl bg-gradient-to-r from-emerald-50 via-slate-50 to-rose-50 border border-emerald-200/80 flex flex-wrap items-center justify-between gap-2';
bar115.innerHTML =
'<div class="text-[11px] font-medium text-slate-600 min-w-0 flex-1 truncate">📏 ใช้ระยะทาง (km) ด้านบนชี้จุดฟอลต์ตามแนวสายของวงจรที่เลือกบนผัง SCADA</div>' +
'<button type="button" id="btnTab1LocateFault115OnScada" onclick="triggerFaultLocatorFromMainForm()" class="shrink-0 bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 rounded-lg text-[11px] font-extrabold shadow-sm transition whitespace-nowrap">🎯 ชี้จุดฟอลต์บนผัง SCADA</button>';
distZoneBox.appendChild(bar115);
}
}
}
if(isTechMainPage){
const techTabActiveCls = 'py-2.5 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-xs leading-snug text-center font-extrabold transition-all flex items-center justify-center gap-1 sm:gap-1.5 bg-gradient-to-r from-teal-700 to-emerald-600 text-white border-2 border-amber-300 shadow-md ring-2 ring-teal-500/25';
const techTabIdleCls = 'py-2.5 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-xs leading-snug text-center font-extrabold transition-all flex items-center justify-center gap-1 sm:gap-1.5 bg-teal-50/90 text-teal-900 border-2 border-teal-500 shadow-sm hover:bg-teal-100';
const applyUnifiedTechSwitcherStyles =(mode)=>{
const btnJ = document.getElementById('mainTabBtn-jobs');
const btnM = document.getElementById('mainTabBtn-map');
const btnC = document.getElementById('mainTabBtn-consent');
const pinBdg = document.getElementById('mapTabPinCountBadge');
if(btnJ){const clsJ = mode === 'jobs'?techTabActiveCls:techTabIdleCls;if(btnJ.className !== clsJ)btnJ.className = clsJ;}
if(btnM){const clsM = mode === 'map'?techTabActiveCls:techTabIdleCls;if(btnM.className !== clsM)btnM.className = clsM;}
if(btnC){const clsC = mode === 'consent'?techTabActiveCls:techTabIdleCls;if(btnC.className !== clsC)btnC.className = clsC;}
if(pinBdg){
const bdgCls = mode === 'map'
?'bg-white text-teal-800 text-[10px] px-2 py-0.5 rounded-full font-extrabold shadow-sm shrink-0'
:'bg-teal-700 text-white text-[10px] px-2 py-0.5 rounded-full font-extrabold shadow-sm shrink-0';
if(pinBdg.className !== bdgCls)pinBdg.className = bdgCls;
}
};
if(!isTechScadaCoreLoaded && !document.getElementById('mainViewSwitcher')&& !document.getElementById('mainViewSwitcherPlaceholder')){
const techApp = document.getElementById('techMainApp');
const headerEl = techApp?.querySelector('.bg-gradient-to-r');
if(techApp && headerEl){
let estPinCount = 0;
try{
const rawPins = JSON.parse(rawGet('elec_labeled_places_list')|| '[]');
const curGrp = window.PeaCore?.normalizePeaGroupName?.(window.PeaCore?.getCurrentUserGroup?.()|| '')|| '';
const adminAll = isAdminRole()&& !curGrp;
if(Array.isArray(rawPins)){
estPinCount = adminAll
?rawPins.length
:rawPins.filter(p => p &&(window.PeaCore?.normalizePeaGroupName?.(p.ownerGroup || 'กฟส.บึง')|| 'กฟส.บึง')===(curGrp || 'กฟส.บึง')).length;
}
}catch(e){}
const phBar = document.createElement('div');
phBar.id = 'mainViewSwitcherPlaceholder';
phBar.className = 'grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 p-2 sm:p-2.5 bg-slate-100 border-b border-slate-200';
const estWtCnt = estimateBranchActiveWorkTrackingCount();
phBar.innerHTML =
`<button type="button" id="mainTabBtnPh-jobs" onclick="switchTechMainTab('jobs')" class="${activeTechMainTabName === 'jobs'?techTabActiveCls:techTabIdleCls}"><span>📋 รายการใบงานซ่อม</span></button>` +
`<button type="button" id="mainTabBtnPh-map" onclick="switchTechMainTab('map')" class="${activeTechMainTabName === 'map'?techTabActiveCls:techTabIdleCls}"><span>⚡ แผนที่ อุปกรณ์ ไฟฟ้า</span><span class="bg-teal-700 text-white text-[10px] px-2 py-0.5 rounded-full font-extrabold shadow-sm shrink-0">${estPinCount}</span></button>` +
`<button type="button" id="mainTabBtnPh-consent" onclick="switchTechMainTab('consent')" title="หนังสือยินยอมชดใช้ค่าเสียหาย" class="${activeTechMainTabName === 'consent'?techTabActiveCls:techTabIdleCls}"><span>📝 หนังสือยินยอมชดใช้</span></button>` +
`<button type="button" id="mainTabBtnPh-worktracking" onclick="openWorkTrackingWorkspace()" title="ระบบติดตามงานไฟฟ้า (ภายในกลุ่ม กฟส.)" class="py-2.5 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-xs leading-snug text-center font-extrabold transition-all flex items-center justify-center gap-1 sm:gap-1.5 bg-gradient-to-r from-indigo-950 via-indigo-900 to-purple-800 text-amber-200 border-2 border-amber-400 shadow-sm hover:brightness-110"><span>⚡ ระบบติดตามงานไฟฟ้า</span><span id="wtTechTabPhCountBadge" class="${estWtCnt > 0?'':'hidden '}bg-amber-400 text-slate-950 text-[10px] px-1.5 py-0.5 rounded-full font-extrabold shadow-sm shrink-0">${estWtCnt}</span></button>`;
techApp.insertBefore(phBar,headerEl.nextSibling);
}
}
if(!isTechScadaCoreLoaded && !document.getElementById('mainViewSwitcher')&&(activeTechMainTabName === 'map' || activeTechMainTabName === 'consent')&& typeof window.__peaApplyPreScadaTechTabVisibility === 'function'){
window.__peaApplyPreScadaTechTabVisibility(activeTechMainTabName);
}
const realSwitcher = document.getElementById('mainViewSwitcher');
const techAppEl = document.getElementById('techMainApp');
const consentWrapEl = document.getElementById('techDamageConsentViewWrapper');
if(realSwitcher){
document.getElementById('techMapPreloadPlaceholder')?.remove?.();
}
if(realSwitcher && techAppEl && consentWrapEl){
if(consentWrapEl.parentElement !== techAppEl){
const footerEl = techAppEl.lastElementChild;
techAppEl.insertBefore(consentWrapEl,footerEl);
document.querySelectorAll('#jobsMainViewWrapper [data-dc-pre-hidden="1"]').forEach((el)=>{
el.removeAttribute('data-dc-pre-hidden');
el.classList.remove('hidden');
});
}
if(!document.getElementById('mainTabBtn-consent')){
realSwitcher.className = 'grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 p-2 sm:p-2.5 bg-slate-100 border-b border-slate-200';
const cBtn = document.createElement('button');
cBtn.type = 'button';
cBtn.id = 'mainTabBtn-consent';
cBtn.title = 'หนังสือยินยอมชดใช้ค่าเสียหาย';
cBtn.className = activeTechMainTabName === 'consent'?techTabActiveCls:techTabIdleCls;
cBtn.innerHTML = '<span>📝 หนังสือยินยอมชดใช้</span>';
cBtn.onclick =()=> window.switchTechMainTab('consent');
realSwitcher.appendChild(cBtn);
applyUnifiedTechSwitcherStyles(activeTechMainTabName);
}
if(!document.getElementById('mainTabBtn-worktracking')){
realSwitcher.className = 'grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 p-2 sm:p-2.5 bg-slate-100 border-b border-slate-200';
const estWtReal = estimateBranchActiveWorkTrackingCount();
const wtBtn = document.createElement('button');
wtBtn.type = 'button';
wtBtn.id = 'mainTabBtn-worktracking';
wtBtn.title = 'ระบบติดตามงานไฟฟ้า (ภายในกลุ่ม กฟส.)';
wtBtn.className = 'py-2.5 px-1.5 sm:px-3 rounded-xl text-[11px] sm:text-xs leading-snug text-center font-extrabold transition-all flex items-center justify-center gap-1 sm:gap-1.5 bg-gradient-to-r from-indigo-950 via-indigo-900 to-purple-800 text-amber-200 border-2 border-amber-400 shadow-sm hover:brightness-110';
wtBtn.innerHTML = `<span>⚡ ระบบติดตามงานไฟฟ้า</span><span id="wtTechTabCountBadge" class="${estWtReal > 0?'':'hidden '}bg-amber-400 text-slate-950 text-[10px] px-1.5 py-0.5 rounded-full font-extrabold shadow-sm shrink-0">${estWtReal}</span>`;
wtBtn.onclick =()=> window.openWorkTrackingWorkspace();
realSwitcher.appendChild(wtBtn);
}
if(typeof window.switchTechMainTab === 'function' && !window.switchTechMainTab.__isPeaScadaCoreStub && !window.switchTechMainTab.__peaDcTechWrapped){
const origSwitchTechTab = window.switchTechMainTab;
const wrappedTechSwitch = function(tabName,...rest){
const cWrap = document.getElementById('techDamageConsentViewWrapper');
const jWrap = document.getElementById('jobsMainViewWrapper');
const mWrap = document.getElementById('labeledMapViewWrapper');
if(tabName === 'consent'){
activeTechMainTabName = persistTechMainTabSelection('consent',true,false);
jWrap?.classList.add('hidden');
if(mWrap){
mWrap.classList.add('hidden');
mWrap.classList.remove('flex','lg:grid');
}
cWrap?.classList.remove('hidden');
applyUnifiedTechSwitcherStyles('consent');
ensureDamageConsentLoaded(true);
return;
}
const nextMode = tabName === 'map'?'map':'jobs';
activeTechMainTabName = persistTechMainTabSelection(nextMode,true,nextMode === 'map');
cWrap?.classList.add('hidden');
const out = origSwitchTechTab.call(this,tabName,...rest);
applyUnifiedTechSwitcherStyles(activeTechMainTabName);
return out;
};
wrappedTechSwitch.__peaDcTechWrapped = true;
wrappedTechSwitch.__pmWrapped = Boolean(origSwitchTechTab.__pmWrapped);
window.switchTechMainTab = wrappedTechSwitch;
}
const jWrapAfterMount = document.getElementById('jobsMainViewWrapper');
const mWrapAfterMount = document.getElementById('labeledMapViewWrapper');
if(activeTechMainTabName === 'consent' && typeof window.switchTechMainTab === 'function' &&(consentWrapEl.classList.contains('hidden')||(jWrapAfterMount && !jWrapAfterMount.classList.contains('hidden'))||(mWrapAfterMount && !mWrapAfterMount.classList.contains('hidden')))){
window.switchTechMainTab('consent');
}else if(activeTechMainTabName === 'map' && typeof window.switchTechMainTab === 'function' && !window.switchTechMainTab.__isPeaScadaCoreStub &&((mWrapAfterMount && mWrapAfterMount.classList.contains('hidden'))||(jWrapAfterMount && !jWrapAfterMount.classList.contains('hidden')))){
window.switchTechMainTab('map');
}else{
applyUnifiedTechSwitcherStyles(activeTechMainTabName);
}
if(!realSwitcher.__peaDcStyleGuardBound && typeof MutationObserver === 'function'){
realSwitcher.__peaDcStyleGuardBound = true;
let syncingGuard = false;
const guardObs = new MutationObserver(()=>{
if(syncingGuard)return;
syncingGuard = true;
try{
const cWrapNow = document.getElementById('techDamageConsentViewWrapper');
const mWrapNow = document.getElementById('labeledMapViewWrapper');
const jWrapNow = document.getElementById('jobsMainViewWrapper');
if(activeTechMainTabName === 'consent'){
if(cWrapNow && !cWrapNow.classList.contains('hidden')&&((mWrapNow && !mWrapNow.classList.contains('hidden'))||(jWrapNow && !jWrapNow.classList.contains('hidden')))){
cWrapNow.classList.add('hidden');
activeTechMainTabName =(mWrapNow && !mWrapNow.classList.contains('hidden'))?'map':'jobs';
}
}
applyUnifiedTechSwitcherStyles(activeTechMainTabName);
}finally{
syncingGuard = false;
}
});
guardObs.observe(realSwitcher,{subtree:true,attributes:true,attributeFilter:['class']});
}
}
if(!isIndexOpsLoaded && !isNestedAppSubframe()){
const techHeaderGrp = document.querySelector('#techMainApp .bg-gradient-to-r .flex.flex-wrap.items-center.gap-1\\.5');
if(techHeaderGrp && !document.getElementById('techHeaderLinePatrolBtn')){
const btnPatrol = document.createElement('button');
btnPatrol.type = 'button';
btnPatrol.id = 'techHeaderLinePatrolBtn';
btnPatrol.className = 'bg-amber-600/95 hover:bg-amber-700 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-amber-300/50 whitespace-nowrap shrink-0';
btnPatrol.innerHTML = '<span>🚧 จุดเสี่ยงลาดตระเวน</span><span id="techPatrolOpenCountBadge" class="hidden pea-ops-num bg-slate-900 text-amber-300 text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
btnPatrol.onclick =()=> window.openLinePatrolModal();
const pmBtn = document.getElementById('pmTechHeaderBtn');
const searchBtn = document.getElementById('techGlobalSearchBtn');
if(pmBtn && pmBtn.parentElement === techHeaderGrp){
techHeaderGrp.insertBefore(btnPatrol,pmBtn.nextSibling);
}else if(searchBtn && searchBtn.parentElement === techHeaderGrp){
techHeaderGrp.insertBefore(btnPatrol,searchBtn);
}else{
techHeaderGrp.insertBefore(btnPatrol,techHeaderGrp.firstChild);
}
}
const techPatrolBdg = document.getElementById('techPatrolOpenCountBadge');
if(techPatrolBdg){
try{
const rawPatrol = JSON.parse(rawGet('elec_scada_line_patrol_v1')|| '[]');
const curGrp = window.PeaCore?.normalizePeaGroupName?.(window.PeaCore?.getCurrentUserGroup?.()|| '')|| '';
const adminAll = isAdminRole()&& !curGrp;
const openCnt = Array.isArray(rawPatrol)
?rawPatrol.filter((d)=> d && !d.deleted && !d._deleted && d.status !== 'scheduled' && d.status !== 'resolved' &&(adminAll || !d.ownerGroup ||(window.PeaCore?.normalizePeaGroupName?.(d.ownerGroup)|| d.ownerGroup)===(curGrp || 'กฟส.บึง'))).length
:0;
techPatrolBdg.textContent = String(openCnt);
techPatrolBdg.classList.toggle('hidden',!(openCnt > 0));
}catch(e){}
}
}
if(!isIndexKytLoaded){
const matTopBtn = document.getElementById('openMatSummaryTopBtn');
if(matTopBtn?.parentElement && !document.getElementById('btnOpenPeaKytTechHeader')){
const btn = document.createElement('button');
btn.type = 'button';
btn.id = 'btnOpenPeaKytTechHeader';
btn.className = 'bg-teal-900/90 hover:bg-teal-950 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-teal-200/40 whitespace-nowrap shrink-0 pea-kyt-tabular';
btn.textContent = 'เช็กลิสต์ KYT (0)';
btn.onclick =()=> window.openPeaKytModal({tab:'checklist'});
matTopBtn.parentElement.appendChild(btn);
}
}
const scadaTb = document.getElementById('scadaControlToolbar');
if(scadaTb){
const opsSlot = document.getElementById('scadaCatOpsSlot')|| scadaTb;
const safetySlot = document.getElementById('scadaCatSafetySlot')|| scadaTb;
const displaySlot = document.getElementById('scadaCatDisplaySlot')|| scadaTb;
const simBtn = document.getElementById('btnToggleScadaSimMode');
if(!isIndexFaultLoaded && !document.getElementById('btnToggleFaultLocator')){
const btn = document.createElement('button');
btn.type = 'button';
btn.id = 'btnToggleFaultLocator';
btn.className = 'bg-rose-900/90 hover:bg-rose-800 text-rose-100 border border-rose-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow';
btn.innerHTML = '🎯 วัดระยะ/กระแสฟอลต์';
btn.onclick =()=> window.toggleScadaFaultLocatorPanel();
if(simBtn?.parentElement)simBtn.parentElement.insertBefore(btn,simBtn);
else opsSlot.appendChild(btn);
scadaTouched = true;
}
if(!isTechTieLoaded && !document.getElementById('btnToggleTieAdvisor')){
const btn = document.createElement('button');
btn.type = 'button';
btn.id = 'btnToggleTieAdvisor';
btn.className = 'bg-teal-900/90 hover:bg-teal-800 text-teal-100 border border-teal-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow';
btn.innerHTML = '🔀 แนะนำสับพ่วง (Tie)';
btn.onclick =()=> window.toggleScadaTieAdvisorPanel();
if(simBtn?.parentElement)simBtn.parentElement.insertBefore(btn,simBtn);
else opsSlot.appendChild(btn);
scadaTouched = true;
}
if(!isIndexOpsLoaded){
if(!document.getElementById('btnOpenScadaPhaseFuseAudit')){
const btnAudit = document.createElement('button');
btnAudit.type = 'button';
btnAudit.id = 'btnOpenScadaPhaseFuseAudit';
btnAudit.className = 'bg-indigo-700 hover:bg-indigo-600 text-white border border-indigo-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0 inline-flex items-center gap-1';
btnAudit.innerHTML = '<span>🔍 ตรวจเฟส &amp; ฟิวส์</span><span id="scadaAuditAlertCountBadge" class="hidden pea-ops-num bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
btnAudit.onclick =()=> window.openScadaEngAuditModal('phase');
opsSlot.appendChild(btnAudit);
scadaTouched = true;
}
if(!document.getElementById('btnOpenLinePatrolModal')){
const btnPatrol = document.createElement('button');
btnPatrol.type = 'button';
btnPatrol.id = 'btnOpenLinePatrolModal';
btnPatrol.className = 'bg-amber-600 hover:bg-amber-500 text-white border border-amber-300/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0 inline-flex items-center gap-1';
btnPatrol.innerHTML = '<span>🚧 จุดเสี่ยงลาดตระเวน</span><span id="scadaPatrolOpenCountBadge" class="hidden pea-ops-num bg-slate-950 text-amber-300 text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
btnPatrol.onclick =()=> window.openLinePatrolModal();
opsSlot.appendChild(btnPatrol);
scadaTouched = true;
}
if(!document.getElementById('btnOpenShiftHandoverModal')){
const btnShift = document.createElement('button');
btnShift.type = 'button';
btnShift.id = 'btnOpenShiftHandoverModal';
btnShift.className = 'bg-teal-700 hover:bg-teal-600 text-white border border-teal-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0 inline-flex items-center gap-1';
btnShift.innerHTML = '<span>📋 ส่งมอบกะ</span><span id="scadaShiftAlertCountBadge" class="hidden pea-ops-num bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-md">0</span>';
btnShift.onclick =()=> window.openShiftHandoverModal();
safetySlot.appendChild(btnShift);
scadaTouched = true;
}
if(!document.getElementById('btnToggleWeatherRadarLayer')){
const btnRadar = document.createElement('button');
btnRadar.type = 'button';
btnRadar.id = 'btnToggleWeatherRadarLayer';
btnRadar.className = 'bg-slate-800 hover:bg-slate-700 text-sky-200 border border-slate-600 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0';
btnRadar.textContent = '🌧️ เรดาร์ฝนสด: ปิด';
btnRadar.onclick =()=> window.toggleWeatherRadarLayer();
displaySlot.appendChild(btnRadar);
scadaTouched = true;
}
}
if(!isIndexKytLoaded && !document.getElementById('btnOpenPeaKytScadaToolbar')){
const btn = document.createElement('button');
btn.type = 'button';
btn.id = 'btnOpenPeaKytScadaToolbar';
btn.className = 'bg-teal-700 hover:bg-teal-600 text-white border border-teal-300/50 px-2.5 py-1 rounded-xl text-[11px] font-bold shadow transition whitespace-nowrap shrink-0 pea-kyt-tabular';
btn.textContent = 'เช็กลิสต์ KYT (0)';
btn.onclick =()=> window.openPeaKytModal({tab:'checklist'});
safetySlot.appendChild(btn);
scadaTouched = true;
}
if(!isIndexSafetyLoaded && !document.getElementById('btnOpenPeaGridSafetyScada')){
const btn = document.createElement('button');
btn.type = 'button';
btn.id = 'btnOpenPeaGridSafetyScada';
btn.className = 'bg-rose-700 hover:bg-rose-600 text-white border border-rose-400/50 px-2.5 py-1 rounded-xl text-[11px] font-bold shadow transition whitespace-nowrap shrink-0 pea-safety-tabular';
btn.textContent = 'โซลาร์ / ผู้ใช้ไฟวิกฤต (0)';
btn.onclick =()=> window.openPeaGridSafetyModal();
safetySlot.appendChild(btn);
scadaTouched = true;
}
}
}
if(scadaTouched && typeof window.organizeScadaToolbarCategories === 'function'){
try{window.organizeScadaToolbarCategories();}catch(e){}
}
}
function wireIndexFormEarlyPrewarmHooks(){
if(!isIndexMainPage)return;
const dutyCard = document.getElementById('peaDutyRosterCard');
if(dutyCard && !isDutyRosterLoaded && !dutyCard.children.length){
dutyCard.innerHTML =
'<div class="p-3 rounded-xl bg-gradient-to-r from-violet-50 via-indigo-50 to-slate-50 border border-violet-200/80 flex items-center justify-between gap-2 shadow-sm">' +
'<div class="text-xs font-bold text-violet-900 truncate">📅 ตารางเวรปฏิบัติงานแก้กระแสไฟฟ้าขัดข้อง</div>' +
'<button type="button" onclick="window.openPeaDutyRosterModal(\'daily\')" class="shrink-0 bg-violet-600 hover:bg-violet-700 text-white px-3 py-1.5 rounded-lg text-[11px] font-bold shadow-sm transition">เปิดตารางเวร</button>' +
'</div>';
}
if(typeof window.openIncidentReportTab !== 'function'){
const irStub = function(){
if(typeof window.switchTab === 'function')window.switchTab('tab5');
return ensureIncidentReportLoaded(true);
};
irStub.__isPeaIrLazyStub = true;
window.openIncidentReportTab = irStub;
}
if(typeof window.openDamageConsentTab !== 'function'){
const dcStub = function(){
if(typeof window.switchTab === 'function')window.switchTab('tab6');
return ensureDamageConsentLoaded(true);
};
dcStub.__isPeaDcLazyStub = true;
window.openDamageConsentTab = dcStub;
}
if(typeof window.switchTab === 'function' && !window.switchTab.__peaDutyWrapped){
const origSwitchTab = window.switchTab;
const wrappedSwitchTab = function(tabId,...rest){
const res = origSwitchTab.call(this,tabId,...rest);
if(tabId === 'tab2' && !isDutyRosterLoaded){
ensureDutyRosterLoaded(false);
}else if(tabId === 'tab5'){
if(!isIncidentReportLoaded){
ensureIncidentReportLoaded(true);
}else{
try{window.PeaIncidentReport?.onTabActivated?.();}catch(e){}
}
}else if(tabId === 'tab6'){
if(!isDamageConsentLoaded){
ensureDamageConsentLoaded(true);
}else{
try{window.PeaDamageConsent?.onTabActivated?.('peaDamageConsentMount');}catch(e){}
}
}
return res;
};
wrappedSwitchTab.__peaDutyWrapped = true;
window.switchTab = wrappedSwitchTab;
}
if(typeof window.openUserManageModal === 'function' && !window.openUserManageModal.__peaNbWrapped){
const origOpenUserManage = window.openUserManageModal;
const wrappedOpenUserManage = function(...args){
if(isCurrentAdminUser()&& !isNodeBalancerLoaded){
ensureNodeBalancerLoaded(false);
}
return origOpenUserManage.apply(this,args);
};
wrappedOpenUserManage.__peaNbWrapped = true;
window.openUserManageModal = wrappedOpenUserManage;
}
if(!isDutyRosterLoaded && document.getElementById('tab2')?.classList.contains('active')&& isLoggedIn()){
ensureDutyRosterLoaded(false);
}
if(!isIncidentReportLoaded && document.getElementById('tab5')?.classList.contains('active')&& isLoggedIn()){
ensureIncidentReportLoaded(false);
}
if(!isDamageConsentLoaded && document.getElementById('tab6')?.classList.contains('active')&& isLoggedIn()){
ensureDamageConsentLoaded(false);
}
const currField = document.getElementById('currentsField');
if(currField && !currField.__peaLazyFaultPrewarmed){
currField.__peaLazyFaultPrewarmed = true;
currField.addEventListener('focusin',()=>{
if(isLoggedIn())ensureIndexFaultLocatorLoaded(false);
},{once:true,passive:true});
}
['circuitSelect','deviceInput','disconnectDeviceInput'].forEach((id)=>{
const el = document.getElementById(id);
if(el && !el.__peaLazySafetyPrewarmed){
el.__peaLazySafetyPrewarmed = true;
el.addEventListener('focus',()=>{
if(isLoggedIn())ensureIndexSafetyGuardLoaded(false);
},{once:true,passive:true});
}
});
}
function scheduleServiceWorkerDeferredCacheWarm(){
if(deferredSwWarmTriggered || isNestedAppSubframe())return;
if(typeof navigator === 'undefined' || !('serviceWorker' in navigator))return;
if(navigator.onLine === false || navigator.connection?.saveData)return;
deferredSwWarmTriggered = true;
setTimeout(()=>{
runWhenIdle(()=>{
if(navigator.onLine === false || navigator.connection?.saveData)return;
try{
const postWarm =(sw)=>{
try{sw?.postMessage({type:'WARM_DEFERRED_CACHE'});}catch(e){}
};
if(navigator.serviceWorker.controller){
postWarm(navigator.serviceWorker.controller);
}else{
navigator.serviceWorker.ready
.then((reg)=> postWarm(reg?.active))
.catch(()=>{});
}
}catch(e){}
},4000);
},6500);
}
window.__peaOnScadaToolbarMounted = function(){
injectInstantPlaceholderButtons();
};
function hydrateIndexScadaSuiteSequentially(){
if(!hasDeferredScadaSuite || !isLoggedIn()|| isAllIndexScadaHydrated())return;
const steps =[
()=>(isFieldSuiteLoaded?Promise.resolve(true):ensureFieldSuiteLoaded()),
()=>(!isIndexMainPage || isDutyRosterLoaded?Promise.resolve(true):ensureDutyRosterLoaded(false)),
()=>(!isIndexMainPage || !isCurrentAdminUser()|| isNodeBalancerLoaded?Promise.resolve(true):ensureNodeBalancerLoaded(false)),
()=>(isTechScadaCoreLoaded?Promise.resolve(true):ensureTechScadaCoreLoaded(false)),
()=>(isIndexSafetyLoaded?Promise.resolve(true):ensureIndexSafetyGuardLoaded(false)),
()=>(isIndexKytLoaded?Promise.resolve(true):ensureIndexKytGuardLoaded(false)),
()=>(isIndexFaultLoaded?Promise.resolve(true):ensureIndexFaultLocatorLoaded(false)),
()=>(isTechTieLoaded?Promise.resolve(true):ensureTechTieAdvisorLoaded(false)),
()=>(isIndexOpsLoaded?Promise.resolve(true):ensureIndexOpsSuiteLoaded(false)),
()=>(isCartoonSceneLoaded?Promise.resolve(true):ensureCartoonSceneIdleLoaded())
];
let idx = 0;
const runNext =()=>{
if(!isLoggedIn()|| idx >= steps.length){
if(isLoggedIn())scheduleServiceWorkerDeferredCacheWarm();
return;
}
const task = steps[idx++];
runWhenUserQuietIdle(()=>{
if(!isLoggedIn())return;
task().finally(()=>{
setTimeout(runNext,180);
});
},850,1500);
};
setTimeout(runNext,150);
}
function scheduleLoggedInBackgroundHydration(){
if(!isLoggedIn())return;
injectInstantPlaceholderButtons();
wireIndexFormEarlyPrewarmHooks();
if(!isFieldSuiteLoaded && rawGet('elec_offline_photo_upload_queue_v1')){
ensureFieldSuiteLoaded();
}
if(isIndexMainPage && !isDutyRosterLoaded &&(document.getElementById('tab2')?.classList.contains('active')|| rawGet('last_active_tab')=== 'tab2')){
ensureDutyRosterLoaded(false);
}
if(isIndexMainPage && !isIncidentReportLoaded &&(document.getElementById('tab5')?.classList.contains('active')|| rawGet('last_active_tab')=== 'tab5')){
ensureIncidentReportLoaded(false);
}
if(isIndexMainPage && !isDamageConsentLoaded &&(document.getElementById('tab6')?.classList.contains('active')|| rawGet('last_active_tab')=== 'tab6')){
ensureDamageConsentLoaded(false);
}
if(isIndexMainPage && !isTechMainPage && !isOutageRadioLoaded && rawGet('elec_outage_radio_records_v1')){
runWhenUserQuietIdle(()=>{
if(isLoggedIn()&& !isOutageRadioLoaded)ensureOutageRadioLoaded(false);
},900,1800);
}
if(isTechMainPage && !isTechScadaCoreLoaded){
let wantsMapNow = activeTechMainTabName === 'map';
try{
const q = new URLSearchParams(window.location.search || '');
if(q.get('tab')=== 'map' || Boolean(String(q.get('focusPin')|| '').trim()))wantsMapNow = true;
}catch(e){}
if(wantsMapNow){
ensureTechScadaCoreLoaded(false).then((ok)=>{
if(ok && activeTechMainTabName === 'map' && typeof window.switchTechMainTab === 'function' && !window.switchTechMainTab.__isPeaScadaCoreStub){
window.switchTechMainTab('map');
}
});
}
}
if(isTechMainPage && !isDamageConsentLoaded && activeTechMainTabName === 'consent'){
ensureDamageConsentLoaded(false);
}
if(isTechMainPage && !isIndexFaultLoaded &&(rawGet('elec_scada_fault_locator_pkt')|| rawGet('elec_scada_pending_fault_locator_pkt'))){
ensureIndexFaultLocatorLoaded(false);
}
let hasOpenPmUrl = false;
try{
hasOpenPmUrl = new URLSearchParams(window.location.search || '').get('openPm')=== '1';
}catch(e){}
const hasPendingOpenPm = Number(safeSessionGet(PENDING_OPEN_PM_SESSION_KEY)|| 0)> 0;
if((hasOpenPmUrl || hasPendingOpenPm)&& !isPmLoaded){
ensurePmCalendarLoaded(false);
}
const hasAutoOnlineGc = safeSessionGet(AUTO_ONLINE_GC_SESSION_KEY)=== '1' || safeSessionGet(LEGACY_AUTO_ONLINE_GC_SESSION_KEY)=== '1';
if(hasAutoOnlineGc && !isGcLoaded && !isNestedAppSubframe()){
ensurePeaGroupCallLoaded(false);
}
const nestedSubframe = isNestedAppSubframe();
const pmSatisfied = isPmLoaded ||(nestedSubframe && !hasOpenPmUrl && !hasPendingOpenPm);
if(idleHydrationScheduled ||(pmSatisfied &&(isGcLoaded || nestedSubframe)&& isAllIndexScadaHydrated()))return;
idleHydrationScheduled = true;
const startSequentialIdleLoad =()=>{
if(!isLoggedIn()){
idleHydrationScheduled = false;
return;
}
runWhenUserQuietIdle(()=>{
if(!isLoggedIn()){
idleHydrationScheduled = false;
return;
}
const subNow = isNestedAppSubframe();
const p1 =(isPmLoaded ||(subNow && !hasOpenPmUrl && !hasPendingOpenPm))?Promise.resolve(true):ensurePmCalendarLoaded(false);
p1.finally(()=>{
if(!isLoggedIn())return;
if(isGcLoaded || isNestedAppSubframe()){
hydrateIndexScadaSuiteSequentially();
if(!hasDeferredScadaSuite)scheduleServiceWorkerDeferredCacheWarm();
return;
}
setTimeout(()=>{
if(!isLoggedIn())return;
runWhenUserQuietIdle(()=>{
ensurePeaGroupCallLoaded(false).finally(()=>{
hydrateIndexScadaSuiteSequentially();
if(!hasDeferredScadaSuite)scheduleServiceWorkerDeferredCacheWarm();
});
},850,1500);
},180);
});
},850,1500);
};
idleHydrationTimer = setTimeout(startSequentialIdleLoad,1600);
}
function hasOutageRadioSignUrlParam(){
if(!isIndexMainPage || isTechMainPage)return false;
try{
const q = new URLSearchParams(window.location.search || '');
if(String(q.get('r29')|| q.get('or_sign')|| q.get('openOrHist')|| '').trim())return true;
}catch(e){}
return false;
}
function bootPeaLazyModules(){
const nestedSubframe = isNestedAppSubframe();
injectInstantPlaceholderButtons();
wireIndexFormEarlyPrewarmHooks();
if(hasOutageRadioSignUrlParam()){
ensureOutageRadioLoaded(false).then(()=>{
if(typeof window.PeaOutageRadio?.handleIncomingSignUrlIfPresent === 'function'){
window.PeaOutageRadio.handleIncomingSignUrlIfPresent();
}
if(typeof window.PeaOutageRadio?.handleIncomingOpenHistoryUrlIfPresent === 'function'){
window.PeaOutageRadio.handleIncomingOpenHistoryUrlIfPresent();
}
});
}
if(isLoggedIn()){
scheduleLoggedInBackgroundHydration();
}else if(!nestedSubframe){
setTimeout(()=>{runWhenUserQuietIdle(()=> ensureCartoonSceneIdleLoaded(),900,1800);},2200);
}
if(window.PeaCore && typeof window.PeaCore.onRealtimeChange === 'function'){
window.PeaCore.onRealtimeChange((keys)=>{
if(!Array.isArray(keys))return;
if(keys.includes('elec_app_logged_in')|| keys.includes('elec_app_current_role')){
syncPlaceholderAdminGasBtn();
if(isLoggedIn())scheduleLoggedInBackgroundHydration();
}
if(
keys.includes('elec_tech_locations_map')||
keys.includes('elec_work_tracking_jobs_meta_v1')||
keys.includes('elec_work_tracking_reset_meta_v1')||
keys.includes('elec_outage_radio_records_v1')||
keys.includes('elec_outage_radio_reset_meta_v1')||
keys.includes('elec_app_current_group')||
keys.includes('elec_app_logged_in')
){
syncPreloadWorkTrackingBadges();
syncPreloadOutageRadioBadges();
}
});
}
window.addEventListener('storage',(ev)=>{
if(!ev || !ev.key || ev.key === 'elec_app_logged_in' || ev.key === 'elec_app_current_role'){
syncPlaceholderAdminGasBtn();
if(isLoggedIn())scheduleLoggedInBackgroundHydration();
}
if(
isTechMainPage &&
!isIndexFaultLoaded &&
(ev?.key === 'elec_scada_fault_locator_pkt' || ev?.key === 'elec_scada_pending_fault_locator_pkt')&&
isLoggedIn()
){
ensureIndexFaultLocatorLoaded(false);
}
if(
!ev ||
!ev.key ||
ev.key === 'elec_tech_locations_map' ||
ev.key === 'elec_work_tracking_jobs_meta_v1' ||
ev.key === 'elec_work_tracking_reset_meta_v1' ||
ev.key === 'elec_outage_radio_records_v1' ||
ev.key === 'elec_outage_radio_reset_meta_v1' ||
ev.key === 'elec_app_current_group' ||
ev.key === 'elec_app_logged_in'
){
syncPreloadWorkTrackingBadges();
syncPreloadOutageRadioBadges();
}
},{passive:true});
if(isTechMainPage){
const forwardPreloadFaultPkt =(pkt)=>{
if(!pkt || typeof pkt !== 'object' || isIndexFaultLoaded)return;
const t = pkt.type;
if(t !== 'SCADA_LOCATE_FAULT_DISTANCE' && t !== 'PEA_SCADA_FAULT_LOCATOR' && t !== 'SCADA_CLEAR_FAULT_LOCATOR')return;
ensureIndexFaultLocatorLoaded(false).then((ok)=>{
if(!ok)return;
if(t === 'SCADA_CLEAR_FAULT_LOCATOR')window.resetFaultLocatorInputs?.(true);
else window.__peaFaultLocatorTestHooks?.applyIncomingFaultPacket?.(pkt);
});
};
window.addEventListener('message',(ev)=>{
if(!ev ||(window.location.origin && window.location.origin !== 'null' && ev.origin !== window.location.origin))return;
const isTrusted =(ev.source === window || ev.source === window.parent ||(window.opener && ev.source === window.opener));
if(!isTrusted)return;
forwardPreloadFaultPkt(ev.data);
});
try{
if('BroadcastChannel' in window){
const preFaultBc = new BroadcastChannel('pea_scada_fault_locator_v1');
preFaultBc.onmessage =(ev)=>{
if(isIndexFaultLoaded){try{preFaultBc.close();}catch(e){}return;}
forwardPreloadFaultPkt(ev?.data);
};
}
}catch(e){}
}
const watchTimer = setInterval(()=>{
syncPlaceholderAdminGasBtn();
const pmReady = isPmLoaded || nestedSubframe;
const gcReady = isGcLoaded || nestedSubframe;
if(pmReady && gcReady && isAllIndexScadaHydrated()){
clearInterval(watchTimer);
if(idleHydrationTimer){
clearTimeout(idleHydrationTimer);
idleHydrationTimer = null;
}
return;
}
injectInstantPlaceholderButtons();
if(isLoggedIn()){
scheduleLoggedInBackgroundHydration();
}
},1000);
}
if(document.readyState === 'loading'){
document.addEventListener('DOMContentLoaded',bootPeaLazyModules);
}else{
bootPeaLazyModules();
}
})();
