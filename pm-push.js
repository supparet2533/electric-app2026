(function(){
'use strict';
const FIREBASE_WEB_CONFIG ={
apiKey:"AIzaSyCarWjdeay4cNJJ9PYYPcpL0dcznDbDDbU",
authDomain:"samsrikacha-da210.firebaseapp.com",
projectId:"samsrikacha-da210",
storageBucket:"samsrikacha-da210.firebasestorage.app",
messagingSenderId:"590526339452",
appId:"1:590526339452:web:bfd057319595709f1e2cf9"
};
const FIREBASE_VAPID_PUBLIC_KEY = "BOBDNQzpcQGdg3cCu4oSfjnSJc2P-LAoPFqEmlIwJSf8lUqnxxuKyA7aGbiCulbSuJ4nY8imwZKWEBAnmG0UuPI";
const PUSH_TOKEN_KEY = 'elec_pm_fcm_token_v1';
const PUSH_TOKEN_GRP_KEY = 'elec_pm_fcm_group_v1';
const PUSH_TOKEN_API_KEY = 'elec_pm_fcm_api_url_v1';
const PUSH_TOKEN_ALL_BRANCHES_KEY = 'elec_pm_fcm_all_branches_v1';
const PUSH_TOKEN_EXTRA_URLS_KEY = 'elec_pm_fcm_extra_urls_v1';
const PUSH_CONNECTING_KEY = 'elec_pm_fcm_connecting_ts_v1';
const PUSH_MANUAL_LOGOUT_KEY = 'elec_pm_fcm_manual_logout_ts_v1';
const PENDING_UNREG_KEY = 'elec_pm_fcm_pending_unreg_v1';
const PENDING_OPEN_PM_SESSION_KEY = 'elec_pm_pending_open_after_login_v1';
const PUSH_BACKEND_HEALTH_KEY = 'elec_pm_push_backend_health_v1';
const PUSH_SESSION_HEARTBEAT_KEY = 'elec_pm_push_hb_ts_v1';
const SESSION_HEARTBEAT_TTL_MS = 20 * 60 * 1000;
const SYNC_LEASE_KEY = 'elec_pm_push_sync_lease_v1';
const SAVED_SCHED_SIG_LEGACY_KEY = 'elec_pm_push_sched_sig_v1';
const SAVED_SCHED_SIG_MAP_KEY = 'elec_pm_push_sched_sig_map_v2';
const PM_STORAGE_KEY = 'elec_pm_calendar_plans_v1';
const PM_TOMBSTONES_KEY = 'elec_pm_tombstones_v1';
const TECH_LOCATIONS_KEY = 'elec_tech_locations_map';
const PM_LOC_PREFIX = '__PM_SCHEDULE__';
const PM_SYNC_CHANNEL = 'pea_pm_live_sync_v1';
const MAX_PUSH_SCHEDULE_ITEMS = 55;
const MAX_PUSH_JSON_BYTES = 15000;
const MAX_OVERDUE_PUSH_DAYS = 60;
const MAX_DONE_IDS_SYNC = 50;
const SW_READY_TIMEOUT_MS = 10000;
const FCM_TOKEN_TIMEOUT_MS = 15000;
const SCRIPT_LOAD_TIMEOUT_MS = 15000;
const POST_GAS_TIMEOUT_MS = 18000;
const SYNC_LEASE_TTL_MS = 20000;
const FG_DEDUP_WINDOW_MS = 8000;
const MAX_SYNC_BACKOFF_RETRIES = 5;
const MAX_UNREG_ATTEMPTS = 5;
const MAX_UNREG_AGE_MS = 3 * 86400000;
const MAX_MAINT_COOLDOWN_MS = 10 * 60 * 1000;
function detectInternalSubframePush(){
if(window.self === window.top)return false;
try{
const sp = new URLSearchParams(window.location.search || '');
if(sp.get('dock')=== '1' || sp.get('subframe')=== '1')return true;
}catch(e){}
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
if(pDoc &&(pDoc.getElementById('mainAppContent')|| pDoc.getElementById('leftBrowserDock')|| pDoc.getElementById('leftBrowserIframe'))){
return true;
}
}catch(e){
return false;
}
return false;
}
const isEmbeddedFrame =(window.PeaCore && typeof window.PeaCore.isEmbeddedIframe === 'boolean')
?window.PeaCore.isEmbeddedIframe
:detectInternalSubframePush();
const clientTabId = 'pmpush_' + Date.now()+ '_' + Math.random().toString(36).slice(2,7);
const scriptPromises = new Map();
const recentFgNotifMap = new Map();
const learnedWrongNodeRedirects = new Map();
let fcmMessagingInstance = null;
let foregroundListenerAttached = false;
let bgSessionInitStarted = false;
let hasVerifiedTokenThisBoot = false;
let isTokenMaintInFlight = false;
let bgInitFailCount = 0;
let bgInitCooldownUntil = 0;
let rebindFailCount = 0;
let rebindCooldownUntil = 0;
let lastRebindTargetKey = '';
let syncDebounceTimer = null;
let syncRetryTimer = null;
let syncRetryCount = 0;
let isSyncInFlight = false;
let pendingSyncAfterFlight = false;
let pendingSyncForce = false;
let pendingSyncAllowEmbedded = false;
let pendingExplicitGroupsSet = new Set();
let pendingFollowUpDeferred = null;
let deferredSyncDuringSim = false;
let isEnablingPush = false;
let isTestingDelayedPush = false;
let isRebindingBranch = false;
let isUnregisteringToken = false;
let isUpdatingBtnDom = false;
let pendingOpenPmOnLogin = false;
let wasLoggedInSession = false;
let lastKnownBangkokDay = 0;
let lastSeenTechLocPmFingerprint = null;
let lastActiveAuthSnapshot = null;
let lastBoundTokenSnapshot = null;
let openPmPollTimer = null;
let permBtnObserver = null;
let observedPermBtnEl = null;
let pmBc = null;
function rawGetPush(key){
try{
const Core = window.PeaCore;
return Core && typeof Core.rawStorageGet === 'function'
?Core.rawStorageGet(key)
:localStorage.getItem(key);
}catch(e){
return null;
}
}
function safeLocalSet(key,val){
try{
localStorage.setItem(key,String(val??''));
return true;
}catch(e){
return false;
}
}
function safeLocalRemove(key){
try{
localStorage.removeItem(key);
}catch(e){}
}
function safeSessionGet(key){
try{return window.sessionStorage.getItem(key);}catch(e){return null;}
}
function safeSessionSet(key,val){
try{window.sessionStorage.setItem(key,String(val??''));}catch(e){}
}
function safeSessionRemove(key){
try{window.sessionStorage.removeItem(key);}catch(e){}
}
function notifyMsg(msg){
if(typeof window.showToast === 'function')window.showToast(msg);
else console.log('[PM-Push]',msg);
}
function getCurrentPmPageTargetUrl(){
return /(?:^|\/)page2(?:\.html)?$/i.test(location.pathname)
?'./page2.html?openPm=1'
:'./index.html?openPm=1';
}
function extractGasDeploymentId(urlStr){
const m = String(urlStr || '').trim().match(/\/s\/([a-zA-Z0-9_-]{20,})(?:\/|$)/i);
return m?m[1]:'';
}
function areDifferentGasDeployments(urlA,urlB){
const idA = extractGasDeploymentId(urlA);
const idB = extractGasDeploymentId(urlB);
return Boolean(idA && idB && idA !== idB);
}
function isTrustedPushBackendUrl(urlStr){
const s = String(urlStr || '').trim();
if(!s || s.length > 500)return false;
return /^https:\/\/(?:script\.google\.com\/(?:a\/macros\/[^/]+\/|macros\/)s\/[a-zA-Z0-9_-]{20,}|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.workers\.dev(?:\/|$))/i.test(s);
}
function withTimeout(promise,ms,timeoutMsg){
let timer = null;
const tPromise = new Promise((_,reject)=>{
timer = setTimeout(()=> reject(new Error(timeoutMsg || 'การเชื่อมต่อใช้เวลานานเกินกำหนด')),ms);
});
return Promise.race([promise,tPromise]).finally(()=>{
if(timer)clearTimeout(timer);
});
}
function isNetworkTimeoutOrOfflineError(err){
if(navigator.onLine === false)return true;
const msg = String(err?.message || err || '').toLowerCase();
return /timeout|เกินเวลา|นานเกินกำหนด|network|failed to fetch|load failed|abort/i.test(msg);
}
function calcMaintCooldownMs(failCount){
const step = Math.max(0,Math.min(6,(Number(failCount)|| 1)- 1));
return Math.min(MAX_MAINT_COOLDOWN_MS,15000 * Math.pow(2,step));
}
function resetMaintCooldowns(){
bgInitFailCount = 0;
bgInitCooldownUntil = 0;
rebindFailCount = 0;
rebindCooldownUntil = 0;
}
function cyrb53Hash(str,seed = 0){
const s = String(str??'');
let h1 = 0xdeadbeef ^ seed,h2 = 0x41c6ce57 ^ seed;
for(let i = 0;i < s.length;i++){
const ch = s.charCodeAt(i);
h1 = Math.imul(h1 ^ ch,2654435761);
h2 = Math.imul(h2 ^ ch,1597334677);
}
h1 = Math.imul(h1 ^(h1 >>> 16),2246822507)^ Math.imul(h2 ^(h2 >>> 13),3266489909);
h2 = Math.imul(h2 ^(h2 >>> 16),2246822507)^ Math.imul(h1 ^(h1 >>> 13),3266489909);
return(4294967296 *(2097151 & h2)+(h1 >>> 0)).toString(36);
}
function buildCompactScheduleSig(grp,todayDays,apiUrl,strippedArr,doneIdsArr =[]){
const jsonStr = JSON.stringify(strippedArr ||[]);
const doneStr = Array.isArray(doneIdsArr)&& doneIdsArr.length > 0?doneIdsArr.join(','):'';
const hA = cyrb53Hash(jsonStr,0);
const hB = cyrb53Hash(jsonStr + '|' + doneStr,7);
const uHash = cyrb53Hash(String(apiUrl || '').split('?')[0],3);
return `v312|${grp}|${todayDays}|${uHash}|${strippedArr.length}:${doneIdsArr.length}:${jsonStr.length}:${hA}${hB}`;
}
function isBackendResponseOk(data){
if(!data || typeof data !== 'object')return false;
if(data.ok === false || data.status === 'error' || data.skippedViewer || data.wrongNode || data.busy)return false;
return data.ok === true || data.status === 'ok';
}
function extractBackendError(data,fallbackMsg){
return String(data?.error || data?.message || data?.detail || fallbackMsg || 'เซิร์ฟเวอร์ปฏิเสธคำขอ');
}
function readBackendPushHealth(){
try{
const parsed = JSON.parse(rawGetPush(PUSH_BACKEND_HEALTH_KEY)|| 'null');
return(parsed && typeof parsed === 'object')?parsed:null;
}catch(e){
return null;
}
}
function clearBackendPushHealth(){
safeLocalRemove(PUSH_BACKEND_HEALTH_KEY);
safeSessionRemove(PUSH_SESSION_HEARTBEAT_KEY);
}
function getBackendPushHealthIssue(healthObj = undefined){
const h = healthObj !== undefined?healthObj:readBackendPushHealth();
if(!h || typeof h !== 'object')return '';
if(h.pushModuleMissing === true)return 'missing_module';
if(h.serviceAccountValid === false)return 'missing_sa';
if(h.cronTriggerReady === false && h.cronActiveOrRelayed !== true)return 'missing_cron';
return '';
}
function ingestBackendPushHealth(data,sourceApiUrl = ''){
if(!data || typeof data !== 'object' || data.beaconQueued || data.wrongNode)return;
const hasModuleMissing = data.pushModuleMissing === true;
const hasSaFlag = typeof data.serviceAccountValid === 'boolean';
const hasCronFlag = typeof data.cronTriggerReady === 'boolean';
const hasRelayCronFlag = typeof data.cronActiveOrRelayed === 'boolean';
if(!hasModuleMissing && !hasSaFlag && !hasCronFlag && !hasRelayCronFlag)return;
const prev = readBackendPushHealth()||{};
const hasDistinctMasterRelay = Boolean(sourceApiUrl && getDistinctMasterMirrorApiUrl(sourceApiUrl));
const isWorkerMissingLocalSaWithMasterRelay = Boolean(
hasSaFlag &&
data.serviceAccountValid === false &&
data.nodeMode === 'worker' &&
(prev.serviceAccountValid === true || hasDistinctMasterRelay)
);
const isWorkerPendingFirstMasterCronRelay = Boolean(
data.nodeMode === 'worker' &&
hasDistinctMasterRelay &&
hasCronFlag &&
data.cronTriggerReady === false &&
data.cronActiveOrRelayed !== true &&
(prev.cronActiveOrRelayed === true || prev.cronTriggerReady === true || typeof prev.cronTriggerReady !== 'boolean')
);
const resolvedSaValid = isWorkerMissingLocalSaWithMasterRelay
?(typeof prev.serviceAccountValid === 'boolean'?prev.serviceAccountValid:undefined)
:(hasSaFlag?data.serviceAccountValid:(typeof prev.serviceAccountValid === 'boolean'?prev.serviceAccountValid:undefined));
const resolvedCronReady = isWorkerPendingFirstMasterCronRelay
?(typeof prev.cronTriggerReady === 'boolean'?prev.cronTriggerReady:undefined)
:(hasCronFlag?data.cronTriggerReady:(typeof prev.cronTriggerReady === 'boolean'?prev.cronTriggerReady:undefined));
const resolvedCronActiveOrRelayed = isWorkerPendingFirstMasterCronRelay
?true
:(hasRelayCronFlag?data.cronActiveOrRelayed:(hasCronFlag && data.cronTriggerReady === true?true:(typeof prev.cronActiveOrRelayed === 'boolean'?prev.cronActiveOrRelayed:undefined)));
const next ={
pushModuleMissing:hasModuleMissing?true:((hasSaFlag || hasCronFlag || hasRelayCronFlag)?false:Boolean(prev.pushModuleMissing)),
serviceAccountValid:resolvedSaValid,
cronTriggerReady:resolvedCronReady,
cronActiveOrRelayed:resolvedCronActiveOrRelayed,
lastCronRunAt:typeof data.lastCronRunAt === 'string' && data.lastCronRunAt?data.lastCronRunAt:(prev.lastCronRunAt || ''),
nodeMode:(isWorkerMissingLocalSaWithMasterRelay || isWorkerPendingFirstMasterCronRelay)?(prev.nodeMode || 'worker'):(typeof data.nodeMode === 'string'?data.nodeMode:(prev.nodeMode || '')),
updatedAt:Date.now()
};
safeLocalSet(PUSH_BACKEND_HEALTH_KEY,JSON.stringify(next));
if(typeof updatePushBtnUI === 'function')updatePushBtnUI();
}
function normPushGrpRaw(raw){
if(typeof window.normalizePeaGroupName === 'function'){
const norm = window.normalizePeaGroupName(raw)|| '';
if(!norm || norm.toLowerCase()=== 'admin' || norm.toUpperCase()=== 'ALL' || norm === '__ALL__' || norm === '__ADMIN_ALL__')return '';
return norm;
}
let g = String(raw || '').replace(/[\r\n\t]+/g,' ').trim().replace(/\s+/g,' ');
if(!g || g.toLowerCase()=== 'admin' || g.toUpperCase()=== 'ALL' || g === '__ALL__' || g === '__ADMIN_ALL__')return '';
if(/[()[\]{}<>\\\/]/.test(g)|| /^\d+$/.test(g))return '';
g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/,'$1.')
.replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/,'$1.')
.replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/,'$1.');
return g.trim();
}
function normPushGrp(raw){
return normPushGrpRaw(raw)|| 'กฟส.บึง';
}
function extractItemOwnerGroup(item){
return normPushGrp(item?.ownerGroup || item?.peaGroup || item?.group || '');
}
function isViewerOnly(){
if(typeof window.isViewerRole === 'function')return Boolean(window.isViewerRole());
return String(rawGetPush('elec_app_current_role')|| '').trim()=== 'viewer';
}
function isAdminRolePush(){
if(typeof window.isCurrentUserAdmin === 'function')return Boolean(window.isCurrentUserAdmin());
return String(rawGetPush('elec_app_current_role')|| '').trim()=== 'admin';
}
function isAdminAllBranchesMode(){
return Boolean(isAdminRolePush());
}
function getDistinctMasterMirrorApiUrl(targetApiUrl){
const cleanTarget = String(targetApiUrl || '').trim();
if(!cleanTarget)return '';
let masterUrl = '';
try{
if(typeof window.PeaCore?.getMasterCloudApiUrl === 'function'){
masterUrl = String(window.PeaCore.getMasterCloudApiUrl()|| '').trim();
}else if(typeof window.getActiveCloudApiUrl === 'function'){
masterUrl = String(window.getActiveCloudApiUrl(true)|| '').trim();
}
if(!masterUrl){
masterUrl = String(rawGetPush('elec_login_master_api_url')|| window.PEA_FALLBACK_CLOUD_API_URL || '').trim();
}
}catch(e){}
if(!masterUrl || !isTrustedPushBackendUrl(masterUrl))return '';
if(masterUrl === cleanTarget || !areDifferentGasDeployments(masterUrl,cleanTarget))return '';
return masterUrl;
}
async function mirrorBranchTokenOnMasterQuietly(token,grp,workerApiUrl,pageFile){
const masterMirrorUrl = getDistinctMasterMirrorApiUrl(workerApiUrl);
if(!masterMirrorUrl || !token || !grp)return;
await postToGas(
{
action:'pmPushRegister',
token,
group:grp,
localNodeOnly:true,
mirrorBackupOnly:true,
pageUrl:pageFile
},
grp,
masterMirrorUrl,
null,
false,
false
).catch(()=>{});
}
function getAdminSelectedTargetBranchForTest(){
if(!isAdminRolePush())return '';
try{
const pmSel = typeof document !== 'undefined'?document.getElementById('pmModalAdminBranchSelect'):null;
if(pmSel && typeof pmSel.value === 'string'){
return normPushGrpRaw(pmSel.value);
}
}catch(e){}
const rawStored = String(rawGetPush('elec_app_current_group')|| '').trim();
if(/^(all|admin|__all__|__admin_all__)$/i.test(rawStored))return '';
const normStored = normPushGrpRaw(rawStored);
if(normStored)return normStored;
const fnGrp = typeof window.getCurrentUserGroup === 'function'?window.getCurrentUserGroup():'';
return normPushGrpRaw(fnGrp);
}
function getExplicitActiveBranch(){
if(isAdminAllBranchesMode())return '';
const rawStored = String(rawGetPush('elec_app_current_group')|| '').trim();
const normStored = normPushGrpRaw(rawStored);
if(normStored)return normStored;
if(/^(all|admin|__all__|__admin_all__)$/i.test(rawStored))return '';
if(isAdminRolePush())return '';
const fnGrp = typeof window.getCurrentUserGroup === 'function'?window.getCurrentUserGroup():'';
return normPushGrpRaw(fnGrp);
}
function getUserGroupForTokenBinding(){
const explicit = getExplicitActiveBranch();
if(explicit)return explicit;
const savedTokGrp = normPushGrpRaw(rawGetPush(PUSH_TOKEN_GRP_KEY)|| '');
if(savedTokGrp)return savedTokGrp;
const lastPmGrp = normPushGrpRaw(rawGetPush('elec_pm_last_group_v1')|| '');
if(lastPmGrp)return lastPmGrp;
const lastLoggedGrp = normPushGrpRaw(rawGetPush('elec_last_logged_group_name')|| '');
if(lastLoggedGrp)return lastLoggedGrp;
return 'กฟส.บึง';
}
function getPinOwnerGroup(pin){
const direct = normPushGrpRaw(pin?.ownerGroup || pin?.peaGroup || pin?.group || '');
if(direct)return direct;
if(pin?.ownerUser && typeof window.getUserGroupName === 'function'){
const g = window.getUserGroupName(pin.ownerUser);
if(normPushGrpRaw(g))return normPushGrpRaw(g);
}
return 'กฟส.บึง';
}
function getCloudUrlForGroup(groupName){
const Core = window.PeaCore;
const cleanGrp = normPushGrpRaw(groupName);
let candidate = '';
if(cleanGrp){
if(typeof window.getApiUrlForGroup === 'function'){
const u = String(window.getApiUrlForGroup(cleanGrp)|| '').trim();
if(u)candidate = u;
}
if(!candidate && typeof Core?.getWorkerUrlForGroupFromCache === 'function'){
const w = String(Core.getWorkerUrlForGroupFromCache(cleanGrp)|| '').trim();
if(w)candidate = w;
}
if(!candidate && typeof Core?.resolveGroupApiUrl === 'function'){
const r = String(Core.resolveGroupApiUrl(cleanGrp)|| '').trim();
if(r)candidate = r;
}
if(!candidate){
const boundGrp = normPushGrpRaw(rawGetPush(PUSH_TOKEN_GRP_KEY)|| '');
const boundUrl = String(rawGetPush(PUSH_TOKEN_API_KEY)|| '').trim();
if(boundUrl && cleanGrp === boundGrp)candidate = boundUrl;
}
}
if(!candidate){
candidate = String(
(typeof window.getActiveCloudApiUrl === 'function'?window.getActiveCloudApiUrl(false):'')||
rawGetPush('elec_pm_last_api_url_v1')||
rawGetPush('elec_cloud_user_api_url')||
rawGetPush('elec_cloud_api_url')||
window.CLOUD_API_URL ||
window.PEA_FALLBACK_CLOUD_API_URL ||
window.PEA_SMART_GRID_CONFIG?.fallbackCloudApiUrl ||
''
).trim();
}
if(cleanGrp && candidate){
const redirected = learnedWrongNodeRedirects.get(`${cleanGrp}|${candidate}`);
if(redirected)return redirected;
}
return candidate;
}
function getPushAuthPayloadFields(authOverride = null){
if(authOverride &&(authOverride.authUser || authOverride.authToken)){
return{
authUser:authOverride.authUser || '',
authToken:authOverride.authToken || '',
sessionToken:authOverride.sessionToken || authOverride.authToken || '',
_pmDirectShardSync:true
};
}
const authUser = String(rawGetPush('elec_app_current_user')|| '').trim();
const tokenVal = String(
rawGetPush('elec_app_session_token')||
rawGetPush('elec_app_auth_token')||
rawGetPush('elec_tech_session_token')||
''
).trim();
return{
authUser,
authToken:tokenVal,
sessionToken:tokenVal,
_pmDirectShardSync:true
};
}
function readSavedExtraWorkerUrls(){
try{
const arr = JSON.parse(rawGetPush(PUSH_TOKEN_EXTRA_URLS_KEY)|| '[]');
if(!Array.isArray(arr))return[];
return arr.map((u)=> String(u || '').trim()).filter((u)=> Boolean(u && isTrustedPushBackendUrl(u)));
}catch(e){
return[];
}
}
function collectAdminGlobalWorkerTargets(primaryApiUrl){
const targets = new Map();
const addWorkerCandidate =(grpRaw,urlRaw)=>{
const g = normPushGrpRaw(grpRaw);
const u = String(urlRaw || '').trim();
if(!g || !u || !isTrustedPushBackendUrl(u))return;
if(primaryApiUrl &&(u === primaryApiUrl || !areDifferentGasDeployments(u,primaryApiUrl)))return;
const depKey = extractGasDeploymentId(u)|| u;
if(!targets.has(depKey))targets.set(depKey,{group:g,apiUrl:u});
};
const ingestRouteMapObj =(routeMap)=>{
if(!routeMap || typeof routeMap !== 'object')return;
Object.entries(routeMap).forEach(([grpKey,info])=>{
const wUrl = typeof info === 'string'
?info
:(info?.customWebAppUrl || info?.workerUrl || info?.apiUrl || info?.url || '');
addWorkerCandidate(grpKey,wUrl);
});
};
const Core = window.PeaCore;
try{
if(typeof Core?.readCachedGroupNodesMap === 'function'){
ingestRouteMapObj(Core.readCachedGroupNodesMap());
}
}catch(e){}
try{
if(typeof Core?.getGroupNodesMap === 'function'){
ingestRouteMapObj(Core.getGroupNodesMap());
}
}catch(e){}
for(const routeStorageKey of['elec_group_nodes_route_map','elec_group_nodes_map','elec_group_nodes_routing_cache_v1']){
try{
const rawMap = rawGetPush(routeStorageKey);
if(rawMap)ingestRouteMapObj(JSON.parse(rawMap));
}catch(e){}
}
try{
const rawPlans = JSON.parse(rawGetPush(PM_STORAGE_KEY)|| '[]');
if(Array.isArray(rawPlans)){
rawPlans.forEach((p)=>{
const pg = extractItemOwnerGroup(p);
if(pg)addWorkerCandidate(pg,getCloudUrlForGroup(pg));
});
}
}catch(e){}
try{
const shardInfo = inspectTechLocationsPmShards(rawGetPush(TECH_LOCATIONS_KEY));
if(shardInfo && shardInfo.shardGroups){
shardInfo.shardGroups.forEach((pg)=>{
if(pg)addWorkerCandidate(pg,getCloudUrlForGroup(pg));
});
}
}catch(e){}
return Array.from(targets.values());
}
async function syncAdminExtraWorkerRegistrations(token,primaryApiUrl,pageFile){
const workerTargets = collectAdminGlobalWorkerTargets(primaryApiUrl);
const prevExtraUrls = readSavedExtraWorkerUrls();
const activeExtraUrls =[];
for(const wt of workerTargets){
try{
const{data,apiUrl}= await postToGas(
{
action:'pmPushRegister',
token,
group:wt.group,
allBranches:true,
localNodeOnly:true,
pageUrl:pageFile
},
wt.group,
wt.apiUrl,
null,
false,
false
);
if(isBackendResponseOk(data)){
activeExtraUrls.push(apiUrl || wt.apiUrl);
}
}catch(e){}
}
const staleExtra = prevExtraUrls.filter((oldU)=>
oldU !== primaryApiUrl && !activeExtraUrls.some((curU)=> curU === oldU || !areDifferentGasDeployments(curU,oldU))
);
for(const staleUrl of staleExtra){
await postToGas(
{action:'pmPushUnregister',token,unregAllBranches:true,localNodeOnly:true},
'',
staleUrl,
null,
false,
false
).catch(()=>{});
}
if(activeExtraUrls.length > 0){
safeLocalSet(PUSH_TOKEN_EXTRA_URLS_KEY,JSON.stringify(activeExtraUrls));
}else{
safeLocalRemove(PUSH_TOKEN_EXTRA_URLS_KEY);
}
return activeExtraUrls;
}
async function unregisterExtraWorkerUrlsQuietly(token,extraUrls,authOverride = null,useUnloadBeacon = false){
if(!token || !Array.isArray(extraUrls)|| extraUrls.length === 0)return;
for(const u of extraUrls){
if(!u)continue;
await postToGas(
{action:'pmPushUnregister',token,unregAllBranches:true,localNodeOnly:true},
'',
u,
authOverride,
useUnloadBeacon,
false
).catch(()=>{});
}
}
function refreshCachedSnapshots(){
if(rawGetPush('elec_app_logged_in')=== 'true' && !isViewerOnly()){
const snap = getPushAuthPayloadFields();
if(snap.authUser || snap.authToken){
lastActiveAuthSnapshot = snap;
}
}
const tok = String(rawGetPush(PUSH_TOKEN_KEY)|| '').trim();
if(tok){
const grp = normPushGrpRaw(rawGetPush(PUSH_TOKEN_GRP_KEY)|| '')|| getUserGroupForTokenBinding();
const apiUrl = String(rawGetPush(PUSH_TOKEN_API_KEY)|| getCloudUrlForGroup(grp)|| '').trim();
const allBranches = rawGetPush(PUSH_TOKEN_ALL_BRANCHES_KEY)=== 'true';
const extraUrls = readSavedExtraWorkerUrls();
lastBoundTokenSnapshot ={token:tok,group:grp,apiUrl,allBranches,extraUrls};
}
}
async function postToGas(payload,targetGroupOverride = '',explicitUrlOverride = '',authOverride = null,useUnloadBeacon = false,allowWrongNodeRetry = true){
const targetGrp = normPushGrpRaw(targetGroupOverride || payload?.group || '');
const apiUrl = String(explicitUrlOverride || getCloudUrlForGroup(targetGrp)).trim();
if(!apiUrl)throw new Error('ไม่พบลิงก์เซิร์ฟเวอร์หลังบ้านของสาขา');
window.PeaCore?.unlockCloudWrite?.(15000);
const bodyStr = JSON.stringify({
...getPushAuthPayloadFields(authOverride),
...payload
});
if(useUnloadBeacon && typeof navigator.sendBeacon === 'function' && bodyStr.length < 60000){
try{
const queued = navigator.sendBeacon(apiUrl,new Blob([bodyStr],{type:'text/plain;charset=utf-8'}));
if(queued)return{data:{ok:true,status:'ok',beaconQueued:true},apiUrl};
}catch(e){}
}
const controller =(typeof AbortController !== 'undefined' && !useUnloadBeacon)?new AbortController():null;
const abortTimer = controller?setTimeout(()=> controller.abort(),POST_GAS_TIMEOUT_MS):null;
let data = null;
try{
const fetchOpts ={
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:bodyStr
};
if(controller)fetchOpts.signal = controller.signal;
const isDelayedClosedTest = payload?.action === 'pmPushTest' && Number(payload?.delaySec)> 0;
if((useUnloadBeacon || payload?.action === 'pmPushSyncSchedule' || isDelayedClosedTest)&& utf8ByteLength(bodyStr)< 60000){
fetchOpts.keepalive = true;
}
const res = await fetch(apiUrl,fetchOpts);
data = await res.json().catch(()=> null);
if(!data)throw new Error(`เซิร์ฟเวอร์ตอบกลับผิดรูปแบบ (HTTP ${res.status})`);
}catch(err){
if(err?.name === 'AbortError'){
throw new Error('เซิร์ฟเวอร์ตอบสนองช้าเกินกำหนด กรุณาลองใหม่อีกครั้ง');
}
throw err;
}finally{
if(abortTimer)clearTimeout(abortTimer);
}
if(allowWrongNodeRetry && !useUnloadBeacon && data?.wrongNode && data.targetApiUrl){
const nextNodeUrl = String(data.targetApiUrl).trim();
if(nextNodeUrl && nextNodeUrl !== apiUrl && isTrustedPushBackendUrl(nextNodeUrl)){
if(targetGrp){
learnedWrongNodeRedirects.set(`${targetGrp}|${apiUrl}`,nextNodeUrl);
if(learnedWrongNodeRedirects.size > 60){
const firstKey = learnedWrongNodeRedirects.keys().next().value;
if(firstKey)learnedWrongNodeRedirects.delete(firstKey);
}
}
return postToGas(payload,targetGrp,nextNodeUrl,authOverride,false,false);
}
}
if(!useUnloadBeacon && payload?.action !== 'pmPushUnregister'){
ingestBackendPushHealth(data,apiUrl);
}
return{data,apiUrl};
}
async function postPushWithMasterRelayFallback(payload,targetGroupOverride = '',explicitUrlOverride = '',allowWrongNodeRetry = true){
const first = await postToGas(payload,targetGroupOverride,explicitUrlOverride,null,false,allowWrongNodeRetry);
if(!isBackendResponseOk(first.data)&& first.data?.serviceAccountValid === false && !payload?.localNodeOnly){
const masterRelayUrl = getDistinctMasterMirrorApiUrl(first.apiUrl || explicitUrlOverride);
if(masterRelayUrl){
return postToGas(payload,targetGroupOverride,masterRelayUrl,null,false,false);
}
}
return first;
}
function parseExplicitTzIsoMs(str){
const s = String(str || '').trim();
const m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})[T\s](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?\s*(Z|([+-])(\d{2}):?(\d{2}))$/i);
if(!m)return null;
let yr = parseInt(m[1],10);
if(yr > 2400)yr -= 543;
const mo = parseInt(m[2],10),da = parseInt(m[3],10);
if(!formatValidYmdOrEmpty(yr,mo,da))return null;
const hh = parseInt(m[4],10),mm = parseInt(m[5],10),ss = parseInt(m[6]|| '0',10);
if(hh > 23 || mm > 59 || ss > 59)return null;
const msSub = m[7]?(parseInt((m[7]+ '00').slice(0,3),10)|| 0):0;
let utcMs = Date.UTC(yr,mo - 1,da,hh,mm,ss,msSub);
if(m[8].toUpperCase()!== 'Z'){
const sign = m[9]=== '-'?-1:1;
const offsetMin = parseInt(m[10],10)* 60 + parseInt(m[11],10);
utcMs -= sign * offsetMin * 60000;
}
return isNaN(utcMs)?null:utcMs;
}
function parsePushDateMs(rawVal){
if(!rawVal || rawVal === true)return 0;
if(typeof rawVal === 'number')return isNaN(rawVal)?0:rawVal;
const s = String(rawVal).trim();
if(!s || s === '-')return 0;
if(/^\d{10,15}$/.test(s)){
const n = s.length === 10?Number(s)* 1000:Number(s);
return(!isNaN(n)&& n > 0)?n:0;
}
const tzMs = parseExplicitTzIsoMs(s);
if(tzMs !== null)return tzMs > 0?tzMs:0;
const th = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4}|\d{2})(?!\d)(?:[,\s|\-]+(?:เวลา\s*)?(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2})(?:\.(\d{1,6}))?)?)?/);
if(th){
let d = parseInt(th[1],10)|| 1,m = parseInt(th[2],10)|| 1,yr = parseInt(th[3],10)|| 2569;
if(m > 12 && d <= 12){const tmp = d;d = m;m = tmp;}
if(yr < 100)yr +=(yr >= 45?1957:2000);
else if(yr > 2400)yr -= 543;
const msSub = th[7]?(parseInt((th[7]+ '00').slice(0,3),10)|| 0):0;
const ms = Date.UTC(yr,m - 1,d,parseInt(th[4]|| '0',10),parseInt(th[5]|| '0',10),parseInt(th[6]|| '0',10),msSub)-(7 * 3600 * 1000);
if(!isNaN(ms)&& ms > 0)return ms;
}
const isoNoTz = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2})(?:\.(\d{1,6}))?)?)?$/);
if(isoNoTz){
let yr2 = parseInt(isoNoTz[1],10);
if(yr2 > 2400)yr2 -= 543;
const msSub2 = isoNoTz[7]?(parseInt((isoNoTz[7]+ '00').slice(0,3),10)|| 0):0;
const ms2 = Date.UTC(yr2,(parseInt(isoNoTz[2],10)|| 1)- 1,parseInt(isoNoTz[3],10)|| 1,parseInt(isoNoTz[4]|| '0',10),parseInt(isoNoTz[5]|| '0',10),parseInt(isoNoTz[6]|| '0',10),msSub2)-(7 * 3600 * 1000);
if(!isNaN(ms2)&& ms2 > 0)return ms2;
}
const t = new Date(s).getTime();
return isNaN(t)?0:t;
}
function formatValidYmdOrEmpty(yr,mo,da){
if(!yr || mo < 1 || mo > 12 || da < 1 || da > 31)return '';
const chk = new Date(Date.UTC(yr,mo - 1,da));
if(chk.getUTCFullYear()!== yr ||(chk.getUTCMonth()+ 1)!== mo || chk.getUTCDate()!== da){
return '';
}
return `${String(yr).padStart(4,'0')}-${String(mo).padStart(2,'0')}-${String(da).padStart(2,'0')}`;
}
function normalizeToIsoYmd(rawDate){
const s = String(rawDate || '').trim();
if(!s)return '';
const tzMs = parseExplicitTzIsoMs(s);
if(tzMs !== null){
const bkk = new Date(tzMs + 7 * 3600 * 1000);
return formatValidYmdOrEmpty(bkk.getUTCFullYear(),bkk.getUTCMonth()+ 1,bkk.getUTCDate());
}
const isoM = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
if(isoM){
let yr = parseInt(isoM[1],10);
const mo = parseInt(isoM[2],10);
const da = parseInt(isoM[3],10);
if(yr > 2400)yr -= 543;
return formatValidYmdOrEmpty(yr,mo,da);
}
const thM = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4}|\d{2})(?!\d)/);
if(thM){
let da = parseInt(thM[1],10);
let mo = parseInt(thM[2],10);
let yr = parseInt(thM[3],10);
if(mo > 12 && da <= 12){const tmp = da;da = mo;mo = tmp;}
if(yr < 100)yr +=(yr >= 45?1957:2000);
else if(yr > 2400)yr -= 543;
return formatValidYmdOrEmpty(yr,mo,da);
}
return '';
}
function normalizeCustomAlertTimeStr(rawCt){
const s = String(rawCt || '').trim();
if(!s)return '';
const timeOnly = s.match(/^(\d{1,2})[:.](\d{2})(?::\d{2}(?:\.\d+)?)?$/);
if(timeOnly){
const hh = parseInt(timeOnly[1],10);
const mm = parseInt(timeOnly[2],10);
if(hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59){
return `${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}`;
}
return '';
}
const tzMs = parseExplicitTzIsoMs(s);
if(tzMs !== null){
const bkk = new Date(tzMs + 7 * 3600 * 1000);
const ymd = formatValidYmdOrEmpty(bkk.getUTCFullYear(),bkk.getUTCMonth()+ 1,bkk.getUTCDate());
if(!ymd)return '';
const hh = String(bkk.getUTCHours()).padStart(2,'0');
const mm = String(bkk.getUTCMinutes()).padStart(2,'0');
return `${ymd}T${hh}:${mm}`;
}
const isoFull = s.match(/^(\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2})(?:[T,\s|\-]+(?:เวลา\s*)?(\d{1,2})[:.](\d{2})(?::\d{2}(?:\.\d+)?)?)?$/);
if(isoFull){
const ymd = normalizeToIsoYmd(isoFull[1]);
if(!ymd)return '';
if(isoFull[2]!== undefined && isoFull[3]!== undefined){
const hh = parseInt(isoFull[2],10);
const mm = parseInt(isoFull[3],10);
if(hh < 0 || hh > 23 || mm < 0 || mm > 59)return '';
return `${ymd}T${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}`;
}
return ymd;
}
const thFull = s.match(/^(\d{1,2}[\/\-]\d{1,2}[\/\-](?:\d{4}|\d{2}))(?:[T,\s|\-]+(?:เวลา\s*)?(\d{1,2})[:.](\d{2})(?::\d{2}(?:\.\d+)?)?)?$/);
if(thFull){
const ymd = normalizeToIsoYmd(thFull[1]);
if(!ymd)return '';
if(thFull[2]!== undefined && thFull[3]!== undefined){
const hh = parseInt(thFull[2],10);
const mm = parseInt(thFull[3],10);
if(hh < 0 || hh > 23 || mm < 0 || mm > 59)return '';
return `${ymd}T${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}`;
}
return ymd;
}
return '';
}
function getTodayBangkokEpochDays(){
const bkk = new Date(Date.now()+ 7 * 3600 * 1000);
return Math.floor(Date.UTC(bkk.getUTCFullYear(),bkk.getUTCMonth(),bkk.getUTCDate())/ 86400000);
}
function ymdToEpochDays(ymdStr){
const m = String(ymdStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
if(!m)return null;
return Math.floor(Date.UTC(Number(m[1]),Number(m[2])- 1,Number(m[3]))/ 86400000);
}
function utf8ByteLength(str){
const s = String(str??'');
if(typeof TextEncoder !== 'undefined')return new TextEncoder().encode(s).length;
try{return unescape(encodeURIComponent(s)).length;}catch(e){return s.length * 3;}
}
async function ensureAppServiceWorkerRegistration(){
const expectedSwUrl = new URL('./sw.js',location.href);
const expectedScope = new URL('./',location.href).href;
let reg = await navigator.serviceWorker.getRegistration(expectedScope).catch(()=> null);
const currentScript = reg?.active?.scriptURL || reg?.waiting?.scriptURL || reg?.installing?.scriptURL || '';
let scriptMatches = false;
if(currentScript){
try{scriptMatches = new URL(currentScript).pathname === expectedSwUrl.pathname;}catch(e){}
}
if(!reg || reg.scope !== expectedScope || !scriptMatches){
reg = await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
}
if(reg.active && reg.active.state === 'activated')return reg;
const waitActivation = new Promise((resolve,reject)=>{
const worker = reg.installing || reg.waiting;
if(!worker){
navigator.serviceWorker.ready.then(resolve).catch(reject);
return;
}
const onState =()=>{
if(worker.state === 'activated'){
worker.removeEventListener('statechange',onState);
resolve(reg);
}else if(worker.state === 'redundant'){
worker.removeEventListener('statechange',onState);
navigator.serviceWorker.ready.then(resolve).catch(reject);
}
};
worker.addEventListener('statechange',onState);
});
return withTimeout(waitActivation,SW_READY_TIMEOUT_MS,'Service Worker ยังไม่พร้อมทำงาน กรุณารีเฟรชหน้าเว็บ');
}
async function unsubscribeBrowserPushEndpoint(){
if(!('serviceWorker' in navigator))return;
try{
const expectedScope = new URL('./',location.href).href;
const reg = await navigator.serviceWorker.getRegistration(expectedScope).catch(()=> null)||
await navigator.serviceWorker.getRegistration().catch(()=> null);
const sub = await reg?.pushManager?.getSubscription().catch(()=> null);
if(sub)await sub.unsubscribe().catch(()=>{});
}catch(e){}
}
function loadScriptOnce(src,isReadyFn){
if(typeof isReadyFn === 'function' && isReadyFn())return Promise.resolve(true);
if(scriptPromises.has(src))return scriptPromises.get(src);
const p = new Promise((resolve,reject)=>{
let settled = false;
const finishOk =()=>{
if(settled)return;
settled = true;
clearTimeout(timer);
resolve(true);
};
const finishErr =(msg)=>{
if(settled)return;
settled = true;
clearTimeout(timer);
scriptPromises.delete(src);
reject(new Error(msg));
};
const timer = setTimeout(()=>{
finishErr('หมดเวลาโหลดไลบรารี Firebase กรุณาเช็กสัญญาณอินเทอร์เน็ต');
},SCRIPT_LOAD_TIMEOUT_MS);
const existing = document.querySelector(`script[src="${src}"]`);
if(existing){
if(typeof isReadyFn === 'function'?isReadyFn():Boolean(window.firebase)){
return finishOk();
}
existing.addEventListener('load',finishOk,{once:true});
existing.addEventListener('error',()=>{
existing.remove();
finishErr('โหลดไลบรารี Firebase ไม่สำเร็จ กรุณาเช็กอินเทอร์เน็ต');
},{once:true});
return;
}
const s = document.createElement('script');
s.src = src;
s.async = true;
s.onload = finishOk;
s.onerror =()=>{
s.remove();
finishErr('โหลดไลบรารี Firebase ไม่สำเร็จ กรุณาเช็กอินเทอร์เน็ต');
};
document.head.appendChild(s);
});
scriptPromises.set(src,p);
return p;
}
function showDedupedForegroundToast(title,body,dedupTag){
const cleanTitle = String(title || '📅 แจ้งเตือนแผนงาน PM').trim();
const cleanBody = String(body || '').trim();
const cleanTag = String(dedupTag ||('pea-pm-' + getTodayBangkokEpochDays())).trim();
const nowMs = Date.now();
const sigKey = `${cleanTag}|${cleanTitle}|${cleanBody}`;
const prevShownMs = recentFgNotifMap.get(sigKey)|| 0;
if(nowMs - prevShownMs < FG_DEDUP_WINDOW_MS)return false;
recentFgNotifMap.set(sigKey,nowMs);
if(recentFgNotifMap.size > 40){
recentFgNotifMap.forEach((ts,k)=>{if(nowMs - ts > 60000)recentFgNotifMap.delete(k);});
}
notifyMsg(`🔔 ${cleanTitle}${cleanBody?' — ' + cleanBody:''}`);
return true;
}
function attachForegroundPushHandler(messaging){
if(!messaging || foregroundListenerAttached || typeof messaging.onMessage !== 'function')return;
foregroundListenerAttached = true;
messaging.onMessage((payload)=>{
const title = payload?.notification?.title || payload?.data?.title || '📅 แจ้งเตือนแผนงาน PM';
const body = payload?.notification?.body || payload?.data?.body || '';
const dedupTag = String(
payload?.data?.tag ||
payload?.notification?.tag ||
('pea-pm-' +(payload?.data?.id || payload?.data?.planId || getTodayBangkokEpochDays()))
).trim();
if(!showDedupedForegroundToast(title,body,dedupTag))return;
if('Notification' in window && Notification.permission === 'granted' && 'serviceWorker' in navigator){
const targetUrl = payload?.data?.url || getCurrentPmPageTargetUrl();
ensureAppServiceWorkerRegistration().then(async(reg)=>{
if(typeof reg.getNotifications === 'function'){
const shown = await reg.getNotifications({tag:dedupTag}).catch(()=>[]);
const justShownBySw = Array.isArray(shown)&& shown.some((n)=>
String(n.body || '')=== body && Math.abs(Date.now()-(Number(n.timestamp)|| 0))< FG_DEDUP_WINDOW_MS
);
if(justShownBySw)return;
}
await reg.showNotification(title,{
body,
icon:'./icon-main-192.png',
badge:'./icon-main-192.png',
tag:dedupTag,
renotify:true,
data:{...(payload?.data ||{}),url:targetUrl}
});
}).catch(()=>{});
}
});
}
async function ensureFirebaseMessaging(){
if(fcmMessagingInstance)return fcmMessagingInstance;
await loadScriptOnce(
'https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js',
()=> Boolean(window.firebase && typeof window.firebase.initializeApp === 'function')
);
await loadScriptOnce(
'https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js',
()=> Boolean(window.firebase && typeof window.firebase.messaging === 'function')
);
if(typeof window.firebase.messaging.isSupported === 'function' && !window.firebase.messaging.isSupported()){
throw new Error('เบราว์เซอร์นี้ไม่รองรับ Web Push (กรุณาเปิดผ่าน Chrome / Safari หรือเพิ่มลงหน้าจอโฮม)');
}
if(!(window.firebase?.apps ||[]).some((a)=> a && a.name === '[DEFAULT]')){
window.firebase.initializeApp(FIREBASE_WEB_CONFIG);
}
fcmMessagingInstance = window.firebase.messaging();
attachForegroundPushHandler(fcmMessagingInstance);
return fcmMessagingInstance;
}
function writeSyncLease(){
safeLocalSet(SYNC_LEASE_KEY,JSON.stringify({holder:clientTabId,until:Date.now()+ SYNC_LEASE_TTL_MS}));
}
function acquireSyncLease(forceClaim = false){
const now = Date.now();
if(!forceClaim){
try{
const cur = JSON.parse(rawGetPush(SYNC_LEASE_KEY)|| 'null');
if(cur && cur.holder && cur.holder !== clientTabId && Number(cur.until)> now){
return false;
}
}catch(e){}
}
writeSyncLease();
return true;
}
function releaseSyncLease(){
try{
const cur = JSON.parse(rawGetPush(SYNC_LEASE_KEY)|| 'null');
if(!cur || cur.holder === clientTabId)safeLocalRemove(SYNC_LEASE_KEY);
}catch(e){
safeLocalRemove(SYNC_LEASE_KEY);
}
}
function loadSyncedSigMap(){
let map ={};
try{
map = JSON.parse(rawGetPush(SAVED_SCHED_SIG_MAP_KEY)|| '{}')||{};
if(typeof map !== 'object' || Array.isArray(map))map ={};
}catch(e){
map ={};
}
return map;
}
function saveSyncedSigForGroup(grp,sig){
const map = loadSyncedSigMap();
map[grp]= sig;
safeLocalSet(SAVED_SCHED_SIG_MAP_KEY,JSON.stringify(map));
safeLocalRemove(SAVED_SCHED_SIG_LEGACY_KEY);
}
function loadPmTombstoneMap(){
const out = new Map();
try{
const parsed = JSON.parse(rawGetPush(PM_TOMBSTONES_KEY)|| '{}');
if(Array.isArray(parsed)){
parsed.forEach((it)=>{
if(!it)return;
if(typeof it === 'string')out.set(it,0);
else if(it.id)out.set(String(it.id),parsePushDateMs(it.deletedAt || it.updatedAt || it.ts));
});
}else if(parsed && typeof parsed === 'object'){
Object.entries(parsed).forEach(([id,val])=>{
if(!id)return;
const ms =(val && typeof val === 'object')
?parsePushDateMs(val.deletedAt || val.updatedAt || val.ts)
:parsePushDateMs(val);
out.set(id,ms);
});
}
}catch(e){}
return out;
}
function extractFastTechLocPmFingerprint(rawTechLocStr){
if(typeof rawTechLocStr !== 'string' || !rawTechLocStr)return 'NONE';
const marker = '"' + PM_LOC_PREFIX;
let idx = rawTechLocStr.indexOf(marker);
if(idx === -1)return 'NONE';
const len = rawTechLocStr.length;
const parts =[];
while(idx !== -1 && idx < len){
let p = idx + 1;
let esc = false;
while(p < len){
const ch = rawTechLocStr.charCodeAt(p);
if(esc){esc = false;}
else if(ch === 92){esc = true;}
else if(ch === 34){break;}
p++;
}
if(p >= len)return null;
const keyRaw = rawTechLocStr.slice(idx + 1,p);
p++;
while(p < len && rawTechLocStr.charCodeAt(p)<= 32)p++;
if(p >= len || rawTechLocStr.charCodeAt(p)!== 58){
idx = rawTechLocStr.indexOf(marker,p);
continue;
}
p++;
while(p < len && rawTechLocStr.charCodeAt(p)<= 32)p++;
if(p >= len || rawTechLocStr.charCodeAt(p)!== 123){
idx = rawTechLocStr.indexOf(marker,p);
continue;
}
const valStart = p;
let depth = 0,inStr = false,vEsc = false;
while(p < len){
const ch = rawTechLocStr.charCodeAt(p);
if(inStr){
if(vEsc)vEsc = false;
else if(ch === 92)vEsc = true;
else if(ch === 34)inStr = false;
}else{
if(ch === 34)inStr = true;
else if(ch === 123)depth++;
else if(ch === 125){
depth--;
if(depth === 0){p++;break;}
}
}
p++;
}
if(depth !== 0)return null;
const valSlice = rawTechLocStr.slice(valStart,p);
parts.push(`${keyRaw}:${valSlice.length}:${cyrb53Hash(valSlice,0)}:${cyrb53Hash(valSlice,11)}`);
idx = rawTechLocStr.indexOf(marker,p);
}
if(!parts.length)return 'NONE';
parts.sort();
return parts.join('|');
}
function computeTechLocationsPmFingerprint(rawTechLocationsVal){
if(!rawTechLocationsVal)return 'NONE';
if(typeof rawTechLocationsVal === 'string'){
const fastFp = extractFastTechLocPmFingerprint(rawTechLocationsVal);
if(fastFp !== null)return fastFp;
try{rawTechLocationsVal = JSON.parse(rawTechLocationsVal);}catch(e){return 'NONE';}
}
if(!rawTechLocationsVal || typeof rawTechLocationsVal !== 'object')return 'NONE';
const parts =[];
Object.keys(rawTechLocationsVal).forEach((k)=>{
if(!k.startsWith(PM_LOC_PREFIX))return;
const v = rawTechLocationsVal[k];
if(!v || typeof v !== 'object')return;
const jsonSlice = JSON.stringify(v);
parts.push(`${k}:${jsonSlice.length}:${cyrb53Hash(jsonSlice,0)}:${cyrb53Hash(jsonSlice,11)}`);
});
if(!parts.length)return 'NONE';
parts.sort();
return parts.join('|');
}
function didTechLocationsPmShardsChange(rawOverride = undefined){
const rawVal = rawOverride !== undefined?rawOverride:rawGetPush(TECH_LOCATIONS_KEY);
const nextFp = computeTechLocationsPmFingerprint(rawVal);
if(lastSeenTechLocPmFingerprint === null){
lastSeenTechLocPmFingerprint = nextFp;
return nextFp !== 'NONE';
}
if(nextFp === lastSeenTechLocPmFingerprint)return false;
lastSeenTechLocPmFingerprint = nextFp;
return true;
}
function inspectTechLocationsPmShards(rawTechLocationsVal){
const shardGroups = new Set();
const shardPlans =[];
let locMap = null;
if(rawTechLocationsVal && typeof rawTechLocationsVal === 'object'){
locMap = rawTechLocationsVal;
}else if(typeof rawTechLocationsVal === 'string'){
const trimmed = rawTechLocationsVal.trim();
if(!trimmed || !trimmed.includes(PM_LOC_PREFIX)){
return{shardGroups,shardPlans};
}
try{locMap = JSON.parse(trimmed);}catch(e){locMap = null;}
}
if(locMap && typeof locMap === 'object'){
Object.keys(locMap).forEach((k)=>{
if(!k.startsWith(PM_LOC_PREFIX))return;
const shard = locMap[k];
if(!shard || typeof shard !== 'object')return;
const shardGrp = normPushGrpRaw(shard.group || k.slice(PM_LOC_PREFIX.length));
if(shardGrp)shardGroups.add(shardGrp);
const plansMap = shard.pmPlansMap;
if(!plansMap || typeof plansMap !== 'object')return;
Object.values(plansMap).forEach((it)=>{
if(!it || typeof it !== 'object' || !it.id)return;
if(!it.ownerGroup && shardGrp){
shardPlans.push(Object.assign({},it,{ownerGroup:shardGrp}));
}else{
shardPlans.push(it);
}
});
});
}
return{shardGroups,shardPlans};
}
function mergePlansWithTechLocationsShards(localPlans,rawTechLocationsVal,preInspectedOpt = null){
const byId = new Map();
const ingestPlan =(item)=>{
if(!item || typeof item !== 'object' || !item.id)return;
const strId = String(item.id);
const incMs = parsePushDateMs(item.updatedAt || item.createdAt);
const prev = byId.get(strId);
if(!prev){
byId.set(strId,{item,ms:incMs});
return;
}
const incDeleted = Boolean(item.pmDeleted || item.deleted);
const prevDeleted = Boolean(prev.item.pmDeleted || prev.item.deleted);
if(incMs > prev.ms ||(incMs === prev.ms &&(incDeleted || !prevDeleted))){
byId.set(strId,{item,ms:incMs});
}
};
if(Array.isArray(localPlans)){
localPlans.forEach(ingestPlan);
}
const inspected = preInspectedOpt || inspectTechLocationsPmShards(rawTechLocationsVal);
inspected.shardPlans.forEach(ingestPlan);
return Array.from(byId.values()).map((x)=> x.item);
}
function normalizeAdvanceAlertModePush(rawVal,hasAdvTimes = false){
const v = String(rawVal || '').trim();
if(v === 'same' || v === 'standard' || v === 'both' || v === 'custom_only')return v;
return hasAdvTimes?'custom_only':'same';
}
function calcAlertPriorityScore(item,todayDays){
if(!item || item.alertMode === 'off')return null;
const evDays = ymdToEpochDays(item.date);
if(evDays === null)return null;
const daysUntilEvent = evDays - todayDays;
const notifyBefore = Math.max(0,Math.min(60,Number(item.notifyDaysBefore??3)|| 0));
let hasCustomToday = false;
let minCustomFutureOffset = null;
let hasTimeOnlyCustom = false;
if(Array.isArray(item.customAlertTimes)){
item.customAlertTimes.forEach((ct)=>{
const s = String(ct || '').trim();
if(!s)return;
if(/^\d{2}:\d{2}$/.test(s)){
hasTimeOnlyCustom = true;
return;
}
const ymd = normalizeToIsoYmd(s);
if(!ymd)return;
const cDays = ymdToEpochDays(ymd);
if(cDays === null)return;
const diff = cDays - todayDays;
if(diff === 0){
hasCustomToday = true;
}else if(diff > 0 &&(minCustomFutureOffset === null || diff < minCustomFutureOffset)){
minCustomFutureOffset = diff;
}
});
}
const advTimes = Array.isArray(item.advanceAlertTimes)
?item.advanceAlertTimes.map((x)=> String(x || '').trim()).filter((s)=> /^\d{2}:\d{2}$/.test(s))
:[];
const advMode = normalizeAdvanceAlertModePush(item.advanceAlertMode,advTimes.length > 0);
const hasSeparateAdvConfig = notifyBefore > 0 && advMode !== 'same';
const hasAdvWindowSlots = hasSeparateAdvConfig &&(advMode === 'standard' || advMode === 'both' ||(advMode === 'custom_only' && advTimes.length > 0));
if(daysUntilEvent < 0){
if(daysUntilEvent >= -MAX_OVERDUE_PUSH_DAYS){
return 1 + Math.min(0.6,Math.abs(daysUntilEvent)* 0.01);
}
if(hasCustomToday)return 0;
if(minCustomFutureOffset !== null)return 10 + minCustomFutureOffset;
return null;
}
if(daysUntilEvent === 0){
return 0;
}
if(item.alertMode === 'custom_only' && !hasTimeOnlyCustom && !hasAdvWindowSlots){
if(!hasCustomToday && minCustomFutureOffset === null)return null;
}
const hasDueDaySlots =(item.alertMode !== 'custom_only' && item.alertMode !== 'off')|| hasTimeOnlyCustom;
const usesEventWindow = hasSeparateAdvConfig?(hasAdvWindowSlots || hasDueDaySlots):hasDueDaySlots;
const windowStartOffset = hasSeparateAdvConfig
?(hasAdvWindowSlots?(daysUntilEvent - notifyBefore):(hasDueDaySlots?daysUntilEvent:null))
:(usesEventWindow?(daysUntilEvent - notifyBefore):null);
const isActiveToday =
hasCustomToday ||
(windowStartOffset !== null && windowStartOffset <= 0 && daysUntilEvent >= 0);
if(isActiveToday){
return Math.max(0,daysUntilEvent)* 0.01;
}
const futureOffsets =[windowStartOffset,minCustomFutureOffset].filter((v)=> v !== null && v > 0);
if(futureOffsets.length > 0){
return 10 + Math.min(...futureOffsets);
}
if(usesEventWindow && daysUntilEvent >= 0){
return 10 + daysUntilEvent;
}
return null;
}
function collectClosedOrDeletedIdsForGroup(targetGrp,rawPlans,pmTombstones,scadaPins = null,delPinsMap = null){
const entries =[];
const seen = new Set();
if(Array.isArray(rawPlans)){
rawPlans.forEach((p)=>{
if(!p || !p.id)return;
if(!p.pmDeleted && !p.deleted && p.status !== 'done')return;
if(extractItemOwnerGroup(p)!== targetGrp)return;
const id = String(p.id).trim();
if(!id || seen.has(id))return;
seen.add(id);
entries.push({id,ms:parsePushDateMs(p.updatedAt || p.completedAt || p.createdAt)});
});
}
if(Array.isArray(scadaPins)){
const Core = window.PeaCore;
const cleanDelMap =(delPinsMap && typeof delPinsMap === 'object')?delPinsMap:{};
scadaPins.forEach((p)=>{
if(!p || !p.id)return;
const delIso = cleanDelMap[p.id]|| Core?.ramIndex?.delPinsObj?.[p.id];
const isPinClosedOrDeleted = Boolean(delIso || p.deleted || p.pmDeleted || p.status === 'done' || p.dueDone || p.dueCompleted);
if(!isPinClosedOrDeleted)return;
if(getPinOwnerGroup(p)!== targetGrp)return;
const dueId = 'scada_due_' + String(p.id).trim();
if(seen.has(dueId))return;
seen.add(dueId);
entries.push({id:dueId,ms:parsePushDateMs(delIso || p.updatedAt)});
});
}
if(pmTombstones instanceof Map){
pmTombstones.forEach((ms,rawId)=>{
const id = String(rawId || '').trim();
if(!id || seen.has(id))return;
seen.add(id);
entries.push({id,ms:Number(ms)|| 0});
});
}
entries.sort((a,b)=>(b.ms - a.ms)|| a.id.localeCompare(b.id));
return entries.slice(0,MAX_DONE_IDS_SYNC).map((e)=> e.id).sort();
}
function buildStrippedScheduleForGroup(targetGrp,rawPlans,scadaPins,delPinsMap,pmTombstones,includeScadaDue,todayDays){
const byId = new Map();
const putCandidate =(entry,score,recencyMs)=>{
const prev = byId.get(entry.id);
if(!prev || recencyMs > prev.recencyMs ||(recencyMs === prev.recencyMs && score < prev.score)){
byId.set(entry.id,{entry,score,recencyMs});
}
};
rawPlans.forEach((p)=>{
if(!p || !p.id || p.pmDeleted || p.deleted || p.status === 'done')return;
if(extractItemOwnerGroup(p)!== targetGrp)return;
const strId = String(p.id);
const pMs = parsePushDateMs(p.updatedAt || p.createdAt);
if(pmTombstones.has(strId)){
const tMs = pmTombstones.get(strId)|| 0;
if(tMs <= 0 || pMs <= tMs)return;
}
const isoDate = normalizeToIsoYmd(p.date);
if(!isoDate)return;
const cTimes = Array.isArray(p.customAlertTimes)
?Array.from(new Set(p.customAlertTimes.map(normalizeCustomAlertTimeStr).filter(Boolean))).slice(0,10)
:[];
const notifyBeforeVal = Math.max(0,Math.min(60,Number(p.notifyDaysBefore??3)|| 0));
const advTimes = Array.isArray(p.advanceAlertTimes)
?Array.from(new Set(p.advanceAlertTimes.map(normalizeCustomAlertTimeStr).filter((s)=> /^\d{2}:\d{2}$/.test(s)))).slice(0,10)
:[];
const advMode = normalizeAdvanceAlertModePush(p.advanceAlertMode,advTimes.length > 0);
const hasAdvActiveConfig = notifyBeforeVal > 0 && advMode !== 'same' &&(advMode !== 'custom_only' || advTimes.length > 0);
const mode = p.alertMode ||(cTimes.length > 0?'both':'standard');
const evDays = ymdToEpochDays(isoDate);
const daysUntilEv = evDays !== null?(evDays - todayDays):99999;
if(mode === 'off' ||(mode === 'custom_only' && cTimes.length === 0 && !hasAdvActiveConfig &&(daysUntilEv > 0 || daysUntilEv < -MAX_OVERDUE_PUSH_DAYS)))return;
const baseMs = parsePushDateMs(p.alertBaselineAt || p.createdAt);
const cleanTitle = String(p.title || '').replace(/[\r\n\t]+/g,' ').trim().slice(0,72);
const entry ={
id:strId,
date:isoDate,
notifyDaysBefore:notifyBeforeVal,
alertMode:mode,
customAlertTimes:cTimes,
status:p.status || 'pending',
pmDeleted:false
};
if(advMode !== 'same')entry.advanceAlertMode = advMode;
if(advTimes.length > 0)entry.advanceAlertTimes = advTimes;
if(cleanTitle)entry.title = cleanTitle;
if(baseMs > 0)entry.baseMs = baseMs;
if(pMs > 0)entry.updMs = pMs;
const score = calcAlertPriorityScore(entry,todayDays);
if(score !== null)putCandidate(entry,score,pMs);
});
if(includeScadaDue){
const Core = window.PeaCore;
scadaPins.forEach((p)=>{
if(!p?.id || !p.dueDate || p.deleted || p.pmDeleted || p.status === 'done' || p.dueDone || p.dueCompleted)return;
const pinMs = parsePushDateMs(p.updatedAt || p.createdAt);
const delIso = delPinsMap[p.id]|| Core?.ramIndex?.delPinsObj?.[p.id];
if(delIso){
const delMs = parsePushDateMs(delIso);
if(delMs <= 0 || pinMs <= delMs)return;
}
const dueEntryId = 'scada_due_' + p.id;
if(pmTombstones.has(dueEntryId)){
const tMs = pmTombstones.get(dueEntryId)|| 0;
if(tMs <= 0 || pinMs <= tMs)return;
}
if(getPinOwnerGroup(p)!== targetGrp)return;
const isoDue = normalizeToIsoYmd(p.dueDate);
if(!isoDue)return;
const pinLabel = String(p.name || p.equipCode || 'อุปกรณ์ไฟฟ้า').replace(/[\r\n\t]+/g,' ').trim();
const dueTitle =('ครบกำหนดหมุด: ' +(pinLabel || 'อุปกรณ์ไฟฟ้า')).slice(0,72);
const entry ={
id:dueEntryId,
title:dueTitle,
date:isoDue,
notifyDaysBefore:3,
alertMode:'standard',
customAlertTimes:[],
status:'pending',
pmDeleted:false
};
if(pinMs > 0)entry.updMs = pinMs;
const score = calcAlertPriorityScore(entry,todayDays);
if(score !== null)putCandidate(entry,score,pinMs);
});
}
const candidates = Array.from(byId.values());
candidates.sort((a,b)=>(a.score - b.score)|| String(a.entry.id).localeCompare(String(b.entry.id)));
const selected =[];
for(let i = 0;i < candidates.length && selected.length < MAX_PUSH_SCHEDULE_ITEMS;i++){
selected.push(candidates[i].entry);
if(utf8ByteLength(JSON.stringify(selected))> MAX_PUSH_JSON_BYTES){
selected.pop();
break;
}
}
selected.sort((a,b)=> String(a.id).localeCompare(String(b.id)));
return selected;
}
function scheduleSyncBackoffRetry(){
if(isEmbeddedFrame || syncRetryCount >= MAX_SYNC_BACKOFF_RETRIES)return;
if(syncRetryTimer)clearTimeout(syncRetryTimer);
const baseDelay = Math.min(60000,3500 * Math.pow(2,syncRetryCount));
const jitter = Math.floor(Math.random()* 1200);
syncRetryCount++;
syncRetryTimer = setTimeout(()=>{
syncRetryTimer = null;
if(navigator.onLine !== false && rawGetPush('elec_app_logged_in')=== 'true' && !isViewerOnly()){
syncStrippedScheduleToBackend(false,false);
}
},baseDelay + jitter);
}
async function syncStrippedScheduleToBackend(force = false,allowEmbedded = false,explicitGroupsOpt = null){
if(explicitGroupsOpt){
const gList = Array.isArray(explicitGroupsOpt)?explicitGroupsOpt:Array.from(explicitGroupsOpt);
gList.forEach((g)=>{
const cg = normPushGrpRaw(g);
if(cg)pendingExplicitGroupsSet.add(cg);
});
}
if((isEmbeddedFrame && !allowEmbedded)|| navigator.onLine === false)return;
if(rawGetPush('elec_app_logged_in')!== 'true' || isViewerOnly())return;
if(window.PeaCore?.simSandbox?.active){
deferredSyncDuringSim = true;
return;
}
if(isSyncInFlight){
pendingSyncAfterFlight = true;
if(force)pendingSyncForce = true;
if(allowEmbedded)pendingSyncAllowEmbedded = true;
if(force){
if(!pendingFollowUpDeferred){
let resolveFn = null;
const promise = new Promise((res)=>{resolveFn = res;});
pendingFollowUpDeferred ={promise,resolve:resolveFn};
}
return pendingFollowUpDeferred.promise;
}
return;
}
if(!acquireSyncLease(Boolean(force))){
if(!isEmbeddedFrame || allowEmbedded){
scheduleDebouncedPushSync(false,2500 + Math.floor(Math.random()* 600),false,allowEmbedded);
}
return;
}
if(syncDebounceTimer){
clearTimeout(syncDebounceTimer);
syncDebounceTimer = null;
}
if(pendingSyncForce){
force = true;
pendingSyncForce = false;
}
if(pendingSyncAllowEmbedded){
allowEmbedded = true;
pendingSyncAllowEmbedded = false;
}
if(syncRetryTimer){
clearTimeout(syncRetryTimer);
syncRetryTimer = null;
}
isSyncInFlight = true;
const explicitTouchedGroups = new Set(pendingExplicitGroupsSet);
pendingExplicitGroupsSet.clear();
let anyShardFailed = false;
try{
if(window.PeaIdbStore?.ready){
try{await window.PeaIdbStore.ready;}catch(e){}
}
if(window.PeaIdbStore?.isHydrating?.()|| window.PeaCore?.simSandbox?.active){
explicitTouchedGroups.forEach((g)=> pendingExplicitGroupsSet.add(g));
if(window.PeaCore?.simSandbox?.active)deferredSyncDuringSim = true;
else pendingSyncAfterFlight = true;
return;
}
refreshCachedSnapshots();
let rawLocalPlans =[],scadaPins =[],delPinsMap ={};
const rawPlansStr = rawGetPush(PM_STORAGE_KEY);
const rawTechLocStr = rawGetPush(TECH_LOCATIONS_KEY);
lastSeenTechLocPmFingerprint = computeTechLocationsPmFingerprint(rawTechLocStr);
try{rawLocalPlans = JSON.parse(rawPlansStr || '[]');}catch(e){}
if(!Array.isArray(rawLocalPlans))rawLocalPlans =[];
const localGroupsWithRecords = new Set();
rawLocalPlans.forEach((p)=>{
if(p && typeof p === 'object' && p.id){
localGroupsWithRecords.add(extractItemOwnerGroup(p));
}
});
const inspectedShards = inspectTechLocationsPmShards(rawTechLocStr);
const rawPlans = mergePlansWithTechLocationsShards(rawLocalPlans,rawTechLocStr,inspectedShards);
const includeScadaDue = rawGetPush('elec_pm_show_scada_due_pins')!== 'false';
if(includeScadaDue){
try{scadaPins = JSON.parse(rawGetPush('elec_labeled_places_list')|| '[]');}catch(e){}
try{delPinsMap = JSON.parse(rawGetPush('elec_deleted_labeled_places_map')|| '{}');}catch(e){}
if(!Array.isArray(scadaPins))scadaPins =[];
if(!delPinsMap || typeof delPinsMap !== 'object')delPinsMap ={};
}
const pmTombstones = loadPmTombstoneMap();
const todayDays = getTodayBangkokEpochDays();
lastKnownBangkokDay = todayDays;
const initialSigMap = loadSyncedSigMap();
const targetGroups = new Set();
const adminGlobal = isAdminAllBranchesMode();
const boundGrp = getUserGroupForTokenBinding();
if(adminGlobal){
targetGroups.add(boundGrp);
explicitTouchedGroups.forEach((g)=>{if(g)targetGroups.add(g);});
rawPlans.forEach((p)=>{
if(p && p.id){
const pg = extractItemOwnerGroup(p);
if(pg)targetGroups.add(pg);
}
});
localGroupsWithRecords.forEach((g)=>{
const cg = normPushGrpRaw(g);
if(cg)targetGroups.add(cg);
});
if(includeScadaDue){
scadaPins.forEach((p)=>{
if(p?.id &&(p.dueDate || delPinsMap[p.id]|| p.deleted || p.pmDeleted || p.status === 'done' || p.dueDone || p.dueCompleted)){
const pg = getPinOwnerGroup(p);
if(pg)targetGroups.add(pg);
}
});
}
Object.keys(initialSigMap).forEach((g)=>{
const cg = normPushGrpRaw(g);
if(cg)targetGroups.add(cg);
});
}else{
targetGroups.add(boundGrp);
if(isAdminRolePush()){
explicitTouchedGroups.forEach((g)=>{
const cg = normPushGrpRaw(g);
if(cg)targetGroups.add(cg);
});
}
}
const activeBoundTok = String(rawGetPush(PUSH_TOKEN_KEY)|| '').trim();
const notifGrantedNow =('Notification' in window)&& Notification.permission === 'granted';
const hasExplicitScope = explicitTouchedGroups.size > 0;
for(const grp of targetGroups){
if(navigator.onLine === false || window.PeaCore?.simSandbox?.active)break;
const grpApiUrl = getCloudUrlForGroup(grp);
if(!grpApiUrl)continue;
const isExplicitlyTouched = explicitTouchedGroups.has(grp);
const stripped = buildStrippedScheduleForGroup(grp,rawPlans,scadaPins,delPinsMap,pmTombstones,includeScadaDue,todayDays);
const doneIds = collectClosedOrDeletedIdsForGroup(grp,rawPlans,pmTombstones,includeScadaDue?scadaPins:null,includeScadaDue?delPinsMap:null);
const sig = buildCompactScheduleSig(grp,todayDays,grpApiUrl,stripped,doneIds);
const latestSigMap = loadSyncedSigMap();
const hasHydratedGroupPlanSource = isExplicitlyTouched || inspectedShards.shardGroups.has(grp)|| localGroupsWithRecords.has(grp);
const forceThisGroup = force &&(!hasExplicitScope || isExplicitlyTouched);
if(!forceThisGroup && latestSigMap[grp]=== sig)continue;
if(stripped.length === 0 && doneIds.length === 0 && !hasHydratedGroupPlanSource && !latestSigMap[grp]){
continue;
}
if(adminGlobal && !isExplicitlyTouched && stripped.length === 0 && doneIds.length === 0 && !latestSigMap[grp]&& grp !== boundGrp){
continue;
}
writeSyncLease();
let usedApiUrl = grpApiUrl;
const pageTargetUrl = getCurrentPmPageTargetUrl();
const canBindCallerTokenToThisGroup = Boolean(activeBoundTok && notifGrantedNow &&(adminGlobal || grp === boundGrp));
try{
const syncPayload ={action:'pmPushSyncSchedule',group:grp,schedule:stripped};
if(doneIds.length > 0)syncPayload.doneIds = doneIds;
if(canBindCallerTokenToThisGroup){
syncPayload.token = activeBoundTok;
syncPayload.pageUrl = pageTargetUrl;
if(adminGlobal)syncPayload.allBranches = true;
}
const resObj = await postToGas(
syncPayload,
grp,
grpApiUrl
);
const data = resObj?.data;
if(resObj?.apiUrl)usedApiUrl = resObj.apiUrl;
if(isBackendResponseOk(data)){
const finalSig =(usedApiUrl && usedApiUrl !== grpApiUrl)
?buildCompactScheduleSig(grp,todayDays,usedApiUrl,stripped,doneIds)
:sig;
saveSyncedSigForGroup(grp,finalSig);
if(data && data.tokenRegistered === false && canBindCallerTokenToThisGroup){
const rebindTargetGrp = adminGlobal?boundGrp:grp;
rebindTokenToNewBranch(activeBoundTok,rebindTargetGrp,rebindTargetGrp,true,adminGlobal).catch(()=>{});
}
}else{
anyShardFailed = true;
}
}catch(e){
anyShardFailed = true;
}
const masterMirrorUrl = getDistinctMasterMirrorApiUrl(usedApiUrl || grpApiUrl);
if(masterMirrorUrl){
const mirrorPayload ={
action:'pmPushSyncSchedule',
group:grp,
schedule:stripped,
localNodeOnly:true
};
if(doneIds.length > 0)mirrorPayload.doneIds = doneIds;
if(canBindCallerTokenToThisGroup){
mirrorPayload.token = activeBoundTok;
mirrorPayload.pageUrl = pageTargetUrl;
if(adminGlobal)mirrorPayload.allBranches = true;
else mirrorPayload.mirrorBackupOnly = true;
}
await postToGas(mirrorPayload,grp,masterMirrorUrl,null,false,false).catch(()=>{});
}
}
if(adminGlobal && activeBoundTok && notifGrantedNow && rawGetPush(PUSH_TOKEN_ALL_BRANCHES_KEY)=== 'true' && !isTokenMaintInFlight){
const masterApi = String(rawGetPush(PUSH_TOKEN_API_KEY)|| getCloudUrlForGroup('')|| '').trim();
const discoveredWorkers = collectAdminGlobalWorkerTargets(masterApi);
if(discoveredWorkers.length > 0){
const knownDeps = new Set(readSavedExtraWorkerUrls().map((u)=> extractGasDeploymentId(u)|| u));
const hasMissingWorker = discoveredWorkers.some((wt)=> !knownDeps.has(extractGasDeploymentId(wt.apiUrl)|| wt.apiUrl));
if(hasMissingWorker){
await syncAdminExtraWorkerRegistrations(activeBoundTok,masterApi,getCurrentPmPageTargetUrl()).catch(()=>{});
}
}
}
if(!anyShardFailed){
syncRetryCount = 0;
}
}finally{
isSyncInFlight = false;
releaseSyncLease();
if(pendingSyncAfterFlight){
const nextForce = pendingSyncForce;
const nextAllowEmb = pendingSyncAllowEmbedded;
const followUpDef = pendingFollowUpDeferred;
pendingSyncAfterFlight = false;
pendingSyncForce = false;
pendingSyncAllowEmbedded = false;
pendingFollowUpDeferred = null;
if(nextForce){
if(syncDebounceTimer){
clearTimeout(syncDebounceTimer);
syncDebounceTimer = null;
}
Promise.resolve(syncStrippedScheduleToBackend(true,nextAllowEmb))
.catch(()=>{})
.finally(()=>{
if(followUpDef)followUpDef.resolve();
});
}else{
if(followUpDef)followUpDef.resolve();
scheduleDebouncedPushSync(false,650,false,nextAllowEmb);
}
}else{
if(pendingFollowUpDeferred){
const followUpDef = pendingFollowUpDeferred;
pendingFollowUpDeferred = null;
followUpDef.resolve();
}
if(anyShardFailed && navigator.onLine !== false){
scheduleSyncBackoffRetry();
}
}
}
}
function scheduleDebouncedPushSync(force = false,delayMs = 0,resetBackoff = true,allowEmbedded = false){
if(isEmbeddedFrame && !allowEmbedded)return;
if(resetBackoff)syncRetryCount = 0;
if(window.PeaCore?.simSandbox?.active){
deferredSyncDuringSim = true;
return;
}
if(force)pendingSyncForce = true;
if(allowEmbedded)pendingSyncAllowEmbedded = true;
if(syncDebounceTimer)clearTimeout(syncDebounceTimer);
const waitMs = delayMs > 0?delayMs:(1400 + Math.floor(Math.random()* 850));
syncDebounceTimer = setTimeout(()=>{
const useForce = pendingSyncForce || force;
const useAllowEmb = pendingSyncAllowEmbedded || allowEmbedded;
pendingSyncForce = false;
pendingSyncAllowEmbedded = false;
syncStrippedScheduleToBackend(useForce,useAllowEmb);
},waitMs);
}
function queuePendingUnregisterRecord(token,group,apiUrl,prevAttempts = 0,createdAt = 0,busyAttempts = 0){
if(!token)return;
safeLocalSet(PENDING_UNREG_KEY,JSON.stringify({
token,
group:group || '',
apiUrl:apiUrl || '',
attempts:prevAttempts,
busyAttempts:busyAttempts,
createdAt:createdAt || Date.now()
}));
}
async function flushPendingUnregisterIfAny(){
if(isEmbeddedFrame || navigator.onLine === false || isUnregisteringToken)return;
let pending = null;
try{pending = JSON.parse(rawGetPush(PENDING_UNREG_KEY)|| 'null');}catch(e){}
if(!pending || !pending.token){
if(pending)safeLocalRemove(PENDING_UNREG_KEY);
return;
}
const ageMs = Date.now()-(Number(pending.createdAt)|| 0);
const attempts = Number(pending.attempts)|| 0;
const busyAttempts = Number(pending.busyAttempts)|| 0;
if((pending.createdAt && ageMs > MAX_UNREG_AGE_MS)|| attempts >= MAX_UNREG_ATTEMPTS || busyAttempts >= 18 || !pending.apiUrl){
safeLocalRemove(PENDING_UNREG_KEY);
return;
}
const isLoggedNonViewer = rawGetPush('elec_app_logged_in')=== 'true' && !isViewerOnly();
const activeBoundNow = String(rawGetPush(PUSH_TOKEN_KEY)|| '').trim();
if(isLoggedNonViewer && activeBoundNow && String(pending.token).trim()=== activeBoundNow){
safeLocalRemove(PENDING_UNREG_KEY);
return;
}
isUnregisteringToken = true;
try{
const{data,apiUrl:usedUrl}= await postToGas(
{action:'pmPushUnregister',token:pending.token,group:pending.group || ''},
pending.group || '',
pending.apiUrl || ''
);
const errTxt = extractBackendError(data,'');
const isUnauth = Boolean(data?.unauthorized)|| /unauthorized|forbidden|สิทธิ์|เข้าสู่ระบบ/i.test(errTxt);
const isServerBusy = Boolean(data?.busy || data?.code === 'SERVER_BUSY');
if(isBackendResponseOk(data)|| /not\s*found|invalid\s*token/i.test(errTxt)){
safeLocalRemove(PENDING_UNREG_KEY);
}else if(isUnauth && !isLoggedNonViewer){
queuePendingUnregisterRecord(pending.token,pending.group,usedUrl || pending.apiUrl,attempts,pending.createdAt,busyAttempts);
}else if(isServerBusy){
queuePendingUnregisterRecord(pending.token,pending.group,usedUrl || pending.apiUrl,attempts,pending.createdAt,busyAttempts + 1);
}else{
queuePendingUnregisterRecord(pending.token,pending.group,usedUrl || pending.apiUrl,attempts + 1,pending.createdAt,busyAttempts);
}
}catch(e){
queuePendingUnregisterRecord(pending.token,pending.group,pending.apiUrl,attempts + 1,pending.createdAt || Date.now(),busyAttempts);
}finally{
isUnregisteringToken = false;
}
}
async function unregisterAndClearLocalToken(reasonAuthSnapshot = null,useUnloadBeacon = false,tokenSnapFallback = null){
if(syncDebounceTimer){
clearTimeout(syncDebounceTimer);
syncDebounceTimer = null;
}
if(syncRetryTimer){
clearTimeout(syncRetryTimer);
syncRetryTimer = null;
}
pendingSyncAfterFlight = false;
pendingSyncForce = false;
const snap = tokenSnapFallback || lastBoundTokenSnapshot;
const savedToken = String(rawGetPush(PUSH_TOKEN_KEY)|| snap?.token || '').trim();
const savedGrp = normPushGrpRaw(rawGetPush(PUSH_TOKEN_GRP_KEY)|| snap?.group || '');
const wasAllBranches = rawGetPush(PUSH_TOKEN_ALL_BRANCHES_KEY)=== 'true' || Boolean(snap?.allBranches);
const savedExtraUrls = readSavedExtraWorkerUrls().length > 0?readSavedExtraWorkerUrls():(Array.isArray(snap?.extraUrls)?snap.extraUrls:[]);
const savedApiUrl = String(
rawGetPush(PUSH_TOKEN_API_KEY)||
snap?.apiUrl ||
(savedGrp?getCloudUrlForGroup(savedGrp):'')
).trim();
lastBoundTokenSnapshot = null;
safeLocalRemove(PUSH_TOKEN_KEY);
safeLocalRemove(PUSH_TOKEN_GRP_KEY);
safeLocalRemove(PUSH_TOKEN_API_KEY);
safeLocalRemove(PUSH_TOKEN_ALL_BRANCHES_KEY);
safeLocalRemove(PUSH_TOKEN_EXTRA_URLS_KEY);
clearBackendPushHealth();
bgSessionInitStarted = false;
hasVerifiedTokenThisBoot = false;
resetMaintCooldowns();
updatePushBtnUI();
unsubscribeBrowserPushEndpoint();
if(fcmMessagingInstance && typeof fcmMessagingInstance.deleteToken === 'function'){
fcmMessagingInstance.deleteToken().catch(()=>{});
}
const authToUse = reasonAuthSnapshot || lastActiveAuthSnapshot;
if(rawGetPush('elec_app_logged_in')!== 'true'){
lastActiveAuthSnapshot = null;
}
if(!savedToken || isEmbeddedFrame)return;
queuePendingUnregisterRecord(savedToken,savedGrp,savedApiUrl,0,Date.now(),0);
if(navigator.onLine === false || !savedApiUrl)return;
isUnregisteringToken = true;
try{
if(savedExtraUrls.length > 0){
await unregisterExtraWorkerUrlsQuietly(savedToken,savedExtraUrls,authToUse,useUnloadBeacon);
}
const unregPayload ={action:'pmPushUnregister',token:savedToken,group:savedGrp};
if(wasAllBranches)unregPayload.unregAllBranches = true;
const{data}= await postToGas(
unregPayload,
savedGrp,
savedApiUrl,
authToUse,
useUnloadBeacon
);
if(isBackendResponseOk(data)&& !data.beaconQueued){
safeLocalRemove(PENDING_UNREG_KEY);
}
}catch(e){
}finally{
isUnregisteringToken = false;
}
}
function parseManualLogoutSignal(rawVal = undefined){
const s = String(rawVal !== undefined?(rawVal??''):(rawGetPush(PUSH_MANUAL_LOGOUT_KEY)|| '')).trim();
if(!s)return null;
if(/^\d+$/.test(s))return{ts:Number(s),by:''};
try{
const obj = JSON.parse(s);
if(obj && typeof obj === 'object' && Number(obj.ts)> 0){
return{ts:Number(obj.ts),by:String(obj.by || '')};
}
}catch(e){}
return null;
}
function isRecentExplicitManualLogout(windowMs = 15000){
const sig = parseManualLogoutSignal();
return Boolean(sig && sig.ts > 0 && Math.abs(Date.now()- sig.ts)< windowMs);
}
function isManualLogoutOwnedByAnotherTab(windowMs = 15000,rawVal = undefined){
const sig = parseManualLogoutSignal(rawVal);
return Boolean(sig && sig.ts > 0 && Math.abs(Date.now()- sig.ts)< windowMs && sig.by && sig.by !== clientTabId);
}
function clearLocalPushMemoryStateOnly(){
lastBoundTokenSnapshot = null;
if(rawGetPush('elec_app_logged_in')!== 'true'){
lastActiveAuthSnapshot = null;
}
clearBackendPushHealth();
wasLoggedInSession = false;
bgSessionInitStarted = false;
hasVerifiedTokenThisBoot = false;
resetMaintCooldowns();
updatePushBtnUI();
}
function revokeBackgroundPushOnManualLogout(){
if(isEmbeddedFrame && window.top && window.top !== window.self){
try{
if(typeof window.top.revokePeaBackgroundPushOnManualLogout === 'function'){
return window.top.revokePeaBackgroundPushOnManualLogout();
}
}catch(e){}
}
refreshCachedSnapshots();
const authSnap = lastActiveAuthSnapshot || getPushAuthPayloadFields();
const tokSnap = lastBoundTokenSnapshot;
safeLocalSet(PUSH_MANUAL_LOGOUT_KEY,JSON.stringify({ts:Date.now(),by:clientTabId}));
wasLoggedInSession = false;
if((rawGetPush(PUSH_TOKEN_KEY)|| tokSnap?.token)&& !isUnregisteringToken){
return unregisterAndClearLocalToken(authSnap,false,tokSnap);
}
return Promise.resolve();
}
async function rebindTokenToNewBranch(savedToken,oldGrp,newGrp,forceUrlRefresh = false,wantAllBranches = false){
if(!savedToken || !newGrp)return;
const prevAllBranches = rawGetPush(PUSH_TOKEN_ALL_BRANCHES_KEY)=== 'true';
if(!forceUrlRefresh && oldGrp === newGrp && prevAllBranches === Boolean(wantAllBranches))return;
if(isEnablingPush || isTokenMaintInFlight || isRebindingBranch || isUnregisteringToken)return;
if(!('Notification' in window)|| Notification.permission !== 'granted' || navigator.onLine === false)return;
const targetShardUrl = wantAllBranches?(getCloudUrlForGroup('')|| getCloudUrlForGroup(newGrp)):getCloudUrlForGroup(newGrp);
if(!targetShardUrl)return;
const targetKey = `${newGrp}|${targetShardUrl}|${wantAllBranches?'ALL':'SINGLE'}`;
if(targetKey !== lastRebindTargetKey){
lastRebindTargetKey = targetKey;
rebindFailCount = 0;
rebindCooldownUntil = 0;
}
if(Date.now()< rebindCooldownUntil)return;
isRebindingBranch = true;
isTokenMaintInFlight = true;
const prevShardUrl = rawGetPush(PUSH_TOKEN_API_KEY)||(oldGrp?getCloudUrlForGroup(oldGrp):'');
const prevExtraUrls = readSavedExtraWorkerUrls();
const pageFile = getCurrentPmPageTargetUrl();
try{
const regPayload ={
action:'pmPushRegister',
token:savedToken,
group:newGrp,
prevGroup:(!wantAllBranches && oldGrp && oldGrp !== newGrp)?oldGrp:'',
pageUrl:pageFile
};
if(wantAllBranches){
regPayload.allBranches = true;
regPayload.localNodeOnly = true;
}
const{data,apiUrl}= await postToGas(
regPayload,
wantAllBranches?'':newGrp,
targetShardUrl,
null,
false,
!wantAllBranches
);
if(isBackendResponseOk(data)){
rebindFailCount = 0;
rebindCooldownUntil = 0;
safeLocalSet(PUSH_TOKEN_GRP_KEY,newGrp);
safeLocalSet(PUSH_TOKEN_API_KEY,apiUrl);
if(wantAllBranches){
safeLocalSet(PUSH_TOKEN_ALL_BRANCHES_KEY,'true');
await syncAdminExtraWorkerRegistrations(savedToken,apiUrl,pageFile);
}else{
safeLocalRemove(PUSH_TOKEN_ALL_BRANCHES_KEY);
if(prevExtraUrls.length > 0){
const toClean = prevExtraUrls.filter((u)=> u !== apiUrl && areDifferentGasDeployments(u,apiUrl));
await unregisterExtraWorkerUrlsQuietly(savedToken,toClean);
safeLocalRemove(PUSH_TOKEN_EXTRA_URLS_KEY);
}
await mirrorBranchTokenOnMasterQuietly(savedToken,newGrp,apiUrl,pageFile);
}
refreshCachedSnapshots();
const shouldUnregPrevShard = Boolean(
!wantAllBranches &&
oldGrp &&
prevShardUrl &&
prevShardUrl !== apiUrl &&
(oldGrp !== newGrp || prevAllBranches || areDifferentGasDeployments(prevShardUrl,apiUrl))
);
if(shouldUnregPrevShard){
await postToGas(
{action:'pmPushUnregister',token:savedToken,group:oldGrp,unregAllBranches:prevAllBranches,localNodeOnly:true},
oldGrp,
prevShardUrl,
null,
false,
false
).catch(()=>{});
}
updatePushBtnUI();
scheduleDebouncedPushSync(false,650,true,false);
}else{
rebindFailCount = Math.min(6,rebindFailCount + 1);
rebindCooldownUntil = Date.now()+ calcMaintCooldownMs(rebindFailCount);
}
}catch(e){
rebindFailCount = Math.min(6,rebindFailCount + 1);
rebindCooldownUntil = Date.now()+ calcMaintCooldownMs(rebindFailCount);
}finally{
isRebindingBranch = false;
isTokenMaintInFlight = false;
}
}
async function acquireOrHealFcmToken(messaging,swReg,timeoutMs = FCM_TOKEN_TIMEOUT_MS,forceRotate = false){
if(!messaging || typeof messaging.getToken !== 'function'){
return{token:'',error:new Error('ไม่พบโมดูล Firebase Messaging'),healed:false};
}
if(forceRotate &&('Notification' in window)&& Notification.permission === 'granted'){
try{
const oldSub = await swReg?.pushManager?.getSubscription?.().catch(()=> null);
if(oldSub && typeof oldSub.unsubscribe === 'function'){
await oldSub.unsubscribe().catch(()=>{});
}
}catch(e){}
if(typeof messaging.deleteToken === 'function'){
await messaging.deleteToken().catch(()=>{});
}
}
try{
const tok = await withTimeout(
messaging.getToken({
vapidKey:FIREBASE_VAPID_PUBLIC_KEY,
serviceWorkerRegistration:swReg
}),
timeoutMs,
'หมดเวลาขอรหัส FCM Token กรุณาลองอีกครั้ง'
);
if(tok)return{token:String(tok).trim(),error:null,healed:Boolean(forceRotate)};
}catch(firstErr){
const canSelfHeal =('Notification' in window)&& Notification.permission === 'granted' && !isNetworkTimeoutOrOfflineError(firstErr);
if(!canSelfHeal){
return{token:'',error:firstErr,healed:false};
}
try{
const oldSub = await swReg?.pushManager?.getSubscription?.().catch(()=> null);
if(oldSub && typeof oldSub.unsubscribe === 'function'){
await oldSub.unsubscribe().catch(()=>{});
}
}catch(e){}
if(typeof messaging.deleteToken === 'function'){
await messaging.deleteToken().catch(()=>{});
}
try{
const healedTok = await withTimeout(
messaging.getToken({
vapidKey:FIREBASE_VAPID_PUBLIC_KEY,
serviceWorkerRegistration:swReg
}),
timeoutMs,
'หมดเวลาซ่อมแซมรหัส FCM Token อัตโนมัติ'
);
if(healedTok)return{token:String(healedTok).trim(),error:null,healed:true};
}catch(retryErr){
return{token:'',error:retryErr,healed:false};
}
}
return{token:'',error:new Error('ไม่ได้รับรหัส FCM Token จากระบบ'),healed:false};
}
async function initExistingBoundPushSession(forceRotate = false){
if(isEmbeddedFrame ||(bgSessionInitStarted && !forceRotate)|| isEnablingPush || isTokenMaintInFlight || isUnregisteringToken)return;
if(!forceRotate && Date.now()< bgInitCooldownUntil)return;
if(rawGetPush('elec_app_logged_in')!== 'true' || isViewerOnly()|| navigator.onLine === false)return;
if(window.PeaCore?.simSandbox?.active)return;
const savedToken = rawGetPush(PUSH_TOKEN_KEY)|| '';
const hadInitialSavedToken = Boolean(savedToken);
if(!('Notification' in window)|| !('serviceWorker' in navigator)|| !('PushManager' in window))return;
if(Notification.permission === 'denied'){
if(hadInitialSavedToken)await unregisterAndClearLocalToken(lastActiveAuthSnapshot,false);
return;
}
if(Notification.permission !== 'granted')return;
bgSessionInitStarted = true;
isTokenMaintInFlight = true;
try{
const swReg = await ensureAppServiceWorkerRegistration();
const messaging = await ensureFirebaseMessaging();
const{token:freshToken}= await acquireOrHealFcmToken(messaging,swReg,FCM_TOKEN_TIMEOUT_MS,Boolean(forceRotate));
if(!freshToken){
if(hadInitialSavedToken &&('Notification' in window)&& Notification.permission === 'denied'){
await unregisterAndClearLocalToken(lastActiveAuthSnapshot,false);
return;
}
bgSessionInitStarted = false;
bgInitFailCount = Math.min(6,bgInitFailCount + 1);
bgInitCooldownUntil = Date.now()+ calcMaintCooldownMs(bgInitFailCount);
return;
}
if(isEnablingPush || isUnregisteringToken || rawGetPush('elec_app_logged_in')!== 'true' || isViewerOnly()||(hadInitialSavedToken && !rawGetPush(PUSH_TOKEN_KEY))){
bgSessionInitStarted = false;
return;
}
const wantAllBranches = isAdminAllBranchesMode();
const prevAllBranches = rawGetPush(PUSH_TOKEN_ALL_BRANCHES_KEY)=== 'true';
const prevExtraUrls = readSavedExtraWorkerUrls();
const explicitCurGrp = getExplicitActiveBranch();
const savedGrp = normPushGrpRaw(rawGetPush(PUSH_TOKEN_GRP_KEY)|| '');
const targetGrp = explicitCurGrp || savedGrp || getUserGroupForTokenBinding();
const curApiUrl = wantAllBranches?(getCloudUrlForGroup('')|| getCloudUrlForGroup(targetGrp)):getCloudUrlForGroup(targetGrp);
const savedApiUrl = rawGetPush(PUSH_TOKEN_API_KEY)|| '';
const pageFile = getCurrentPmPageTargetUrl();
const isFirstAutoBind = !hadInitialSavedToken;
const tokenRotated = hadInitialSavedToken && freshToken !== savedToken;
const branchChanged = Boolean((explicitCurGrp && savedGrp !== explicitCurGrp)||(wantAllBranches !== prevAllBranches));
const urlChanged = Boolean(curApiUrl && savedApiUrl !== curApiUrl);
const lastHbTs = Number(safeSessionGet(PUSH_SESSION_HEARTBEAT_KEY)|| 0);
const needsBootVerify = !hasVerifiedTokenThisBoot;
const needsSessionHeartbeat = Boolean(
needsBootVerify ||
(hadInitialSavedToken &&(!lastHbTs ||(Date.now()- lastHbTs)> SESSION_HEARTBEAT_TTL_MS || Boolean(getBackendPushHealthIssue())))
);
if(isFirstAutoBind || tokenRotated || branchChanged || urlChanged || needsSessionHeartbeat){
const regPayload ={
action:'pmPushRegister',
token:freshToken,
group:targetGrp,
prevGroup:(!wantAllBranches && savedGrp && savedGrp !== targetGrp)?savedGrp:'',
pageUrl:pageFile
};
if(wantAllBranches){
regPayload.allBranches = true;
regPayload.localNodeOnly = true;
}
const{data,apiUrl}= await postToGas(
regPayload,
wantAllBranches?'':targetGrp,
curApiUrl,
null,
false,
!wantAllBranches
);
if(isBackendResponseOk(data)){
hasVerifiedTokenThisBoot = true;
bgInitFailCount = 0;
bgInitCooldownUntil = 0;
safeSessionSet(PUSH_SESSION_HEARTBEAT_KEY,String(Date.now()));
safeLocalRemove(PENDING_UNREG_KEY);
safeLocalRemove(PUSH_MANUAL_LOGOUT_KEY);
safeLocalSet(PUSH_TOKEN_KEY,freshToken);
safeLocalSet(PUSH_TOKEN_GRP_KEY,targetGrp);
safeLocalSet(PUSH_TOKEN_API_KEY,apiUrl);
if(wantAllBranches){
safeLocalSet(PUSH_TOKEN_ALL_BRANCHES_KEY,'true');
await syncAdminExtraWorkerRegistrations(freshToken,apiUrl,pageFile);
}else{
safeLocalRemove(PUSH_TOKEN_ALL_BRANCHES_KEY);
if(prevExtraUrls.length > 0){
const toClean = prevExtraUrls.filter((u)=> u !== apiUrl && areDifferentGasDeployments(u,apiUrl));
await unregisterExtraWorkerUrlsQuietly(tokenRotated?savedToken:freshToken,toClean);
safeLocalRemove(PUSH_TOKEN_EXTRA_URLS_KEY);
}
await mirrorBranchTokenOnMasterQuietly(freshToken,targetGrp,apiUrl,pageFile);
}
refreshCachedSnapshots();
if(tokenRotated){
if(prevExtraUrls.length > 0){
await unregisterExtraWorkerUrlsQuietly(savedToken,prevExtraUrls);
}
const unregOldNodeOnly = Boolean(savedApiUrl && savedApiUrl !== apiUrl);
await postToGas(
{action:'pmPushUnregister',token:savedToken,group:savedGrp || targetGrp,unregAllBranches:prevAllBranches,localNodeOnly:unregOldNodeOnly},
savedGrp || targetGrp,
savedApiUrl || apiUrl,
null,
false,
!unregOldNodeOnly
).catch(()=>{});
}else if(!wantAllBranches && savedApiUrl && savedApiUrl !== apiUrl &&((branchChanged && savedGrp)|| prevAllBranches || areDifferentGasDeployments(savedApiUrl,apiUrl))){
await postToGas(
{action:'pmPushUnregister',token:freshToken,group:savedGrp || targetGrp,unregAllBranches:prevAllBranches,localNodeOnly:true},
savedGrp || targetGrp,
savedApiUrl,
null,
false,
false
).catch(()=>{});
}
updatePushBtnUI();
scheduleDebouncedPushSync(Boolean(isFirstAutoBind || urlChanged || needsSessionHeartbeat),650,true,false);
}else{
bgSessionInitStarted = false;
bgInitFailCount = Math.min(6,bgInitFailCount + 1);
bgInitCooldownUntil = Date.now()+ calcMaintCooldownMs(bgInitFailCount);
}
}else{
if(wantAllBranches){
await syncAdminExtraWorkerRegistrations(freshToken,savedApiUrl || curApiUrl,pageFile);
}
bgInitFailCount = 0;
bgInitCooldownUntil = 0;
refreshCachedSnapshots();
}
}catch(e){
bgSessionInitStarted = false;
bgInitFailCount = Math.min(6,bgInitFailCount + 1);
bgInitCooldownUntil = Date.now()+ calcMaintCooldownMs(bgInitFailCount);
}finally{
isTokenMaintInFlight = false;
}
}
function detectIosNonStandaloneSafariPush(envOpt){
if(window.PeaFieldSuite?.detectIosNonStandalonePushState){
return window.PeaFieldSuite.detectIosNonStandalonePushState(envOpt ||{});
}
const ua = String(envOpt?.userAgent ?? navigator?.userAgent ?? '');
const platform = String(envOpt?.platform ?? navigator?.platform ?? '');
const maxTouch = Number(envOpt?.maxTouchPoints ?? navigator?.maxTouchPoints ?? 0);
const isIos = /iPhone|iPad|iPod/i.test(ua)||(platform === 'MacIntel' && maxTouch > 1);
if(!isIos)return{isIos:false,isStandalone:false,needsHomeScreenInstall:false};
const navStandalone = Boolean(envOpt?.standalone ?? navigator?.standalone);
const mqlStandalone = envOpt?.displayModeStandalone !== undefined
?Boolean(envOpt.displayModeStandalone)
:Boolean(window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
const isStandalone = navStandalone || mqlStandalone;
return{isIos:true,isStandalone,needsHomeScreenInstall:!isStandalone};
}
function openIosAddToHomePushGuideModal(){
if(window.PeaFieldSuite?.openIosPwaPushGuideModal){
return window.PeaFieldSuite.openIosPwaPushGuideModal();
}
if(typeof document === 'undefined' || !document.body)return false;
const existing = document.getElementById('peaIosPwaPushGuideModal');
if(existing)existing.remove();
const overlay = document.createElement('div');
overlay.id = 'peaIosPwaPushGuideModal';
overlay.style.cssText = 'position:fixed;inset:0;z-index:99996;background:rgba(15,23,42,0.65);display:flex;align-items:center;justify-content:center;padding:16px;font-family:"Sarabun",sans-serif;';
overlay.innerHTML =
'<div style="max-width:420px;width:100%;background:#ffffff;border-radius:18px;padding:20px;box-shadow:0 20px 50px rgba(15,23,42,0.35);border:1px solid #ddd6fe;">' +
'<div style="font-size:16px;font-weight:700;color:#4c1d95;margin-bottom:8px;">📲 วิธีเปิดรับแจ้งเตือนแผน PM บน iPhone / iPad</div>' +
'<div style="font-size:13.5px;color:#334155;line-height:1.6;margin-bottom:14px;">ระบบ iOS กำหนดให้ต้องติดตั้งเว็บแอปไว้บนหน้าจอโฮมก่อน จึงจะส่งเสียงแจ้งเตือนตอนปิดหน้าจอได้ ทำตาม 3 ขั้นตอนสั้นๆ นี้ครับ:</div>' +
'<ol style="margin:0 0 16px 18px;padding:0;font-size:13.5px;color:#0f172a;line-height:1.7;">' +
'<li>แตะปุ่ม <b>แชร์ (Share ⬆️)</b> ที่แถบด้านล่างของ Safari</li>' +
'<li>เลื่อนลงแล้วแตะ <b>"เพิ่มไปยังหน้าจอโฮม" (Add to Home Screen ➕)</b></li>' +
'<li>เปิดแอปจากไอคอนบนหน้าจอโฮม แล้วกดปุ่ม <b>เปิดแจ้งเตือน</b> อีกครั้ง</li>' +
'</ol>' +
'<button type="button" data-ios-guide-close="1" style="width:100%;padding:10px;border:none;border-radius:10px;background:#6d28d9;color:#ffffff;font-weight:700;font-size:14px;cursor:pointer;">เข้าใจแล้ว</button>' +
'</div>';
overlay.addEventListener('click',(ev)=>{
if(ev.target === overlay ||(ev.target?.closest && ev.target.closest('[data-ios-guide-close]')))overlay.remove();
});
document.body.appendChild(overlay);
return true;
}
async function enableBackgroundPushAlerts(){
if(isEnablingPush)return;
if(isEmbeddedFrame && window.top && window.top !== window.self){
try{
if(typeof window.top.enableBackgroundPushAlerts === 'function'){
return window.top.enableBackgroundPushAlerts();
}
}catch(e){}
}
const iosPushState = detectIosNonStandaloneSafariPush();
if(iosPushState.needsHomeScreenInstall){
openIosAddToHomePushGuideModal();
notifyMsg('📲 บน iPhone/iPad กรุณากดปุ่มแชร์ -> "เพิ่มไปยังหน้าจอโฮม" ก่อนเปิดรับแจ้งเตือน');
return;
}
if(rawGetPush('elec_app_logged_in')!== 'true'){
const existingTok = rawGetPush(PUSH_TOKEN_KEY);
const alreadyGranted =('Notification' in window)&& Notification.permission === 'granted';
if(existingTok && alreadyGranted){
notifyMsg('✅ แจ้งเตือนตอนปิดแอปเปิดทำงานอยู่แล้ว (รับแจ้งเตือนได้ต่อเนื่องแม้อยู่หน้าล็อกอิน)');
}else{
notifyMsg('🔐 กรุณาเข้าสู่ระบบก่อนกดเปิดผูกเครื่องรับแจ้งเตือน');
(document.getElementById('loginUsername')|| document.getElementById('techUsername'))?.focus?.();
}
return;
}
if(isViewerOnly()){
notifyMsg('🔒 บัญชีผู้สำรวจไม่สามารถผูกระบบแจ้งเตือนขณะปิดแอปหลังบ้านได้');
return;
}
if(window.PeaCore?.simSandbox?.active){
notifyMsg('🧪 กรุณาออกจากโหมดซ้อมสับ-ปลดก่อนตั้งค่าผูกเครื่องรับแจ้งเตือน');
return;
}
if(!('Notification' in window)|| !('serviceWorker' in navigator)|| !('PushManager' in window)){
if(iosPushState.isIos)openIosAddToHomePushGuideModal();
notifyMsg('⚠️ บน iPhone กรุณากดปุ่มแชร์ -> "เพิ่มไปยังหน้าจอโฮม" ก่อนเปิดแจ้งเตือนครับ');
return;
}
if(Notification.permission === 'denied'){
notifyMsg('🚫 เบราว์เซอร์บล็อกแจ้งเตือนไว้ กรุณากดรูปแม่กุญแจบนแถบ URL แล้วเปลี่ยน "การแจ้งเตือน" เป็น "อนุญาต"');
return;
}
isEnablingPush = true;
resetMaintCooldowns();
if(rawGetPush(PUSH_MANUAL_LOGOUT_KEY))safeLocalRemove(PUSH_MANUAL_LOGOUT_KEY);
safeLocalSet(PUSH_CONNECTING_KEY,String(Date.now()));
updatePushBtnUI();
try{
notifyMsg('⏳ กำลังเปิดระบบแจ้งเตือนขณะปิดแอป...');
const perm = await Notification.requestPermission();
if(perm !== 'granted'){
notifyMsg(perm === 'denied'
?'🚫 การแจ้งเตือนถูกบล็อก กรุณาปลดบล็อกที่ไอคอนแม่กุญแจบนแถบ URL'
:'⚠️ กรุณากดอนุญาตการแจ้งเตือนในเบราว์เซอร์');
return;
}
const swReg = await ensureAppServiceWorkerRegistration();
const messaging = await ensureFirebaseMessaging();
const healedRes = await acquireOrHealFcmToken(messaging,swReg,FCM_TOKEN_TIMEOUT_MS);
if(!healedRes.token)throw(healedRes.error || new Error('ไม่ได้รับรหัส FCM Token จากระบบ'));
const token = healedRes.token;
const wantAllBranches = isAdminAllBranchesMode();
const prevAllBranches = rawGetPush(PUSH_TOKEN_ALL_BRANCHES_KEY)=== 'true';
const prevExtraUrls = readSavedExtraWorkerUrls();
const grp = getUserGroupForTokenBinding();
const prevTok = rawGetPush(PUSH_TOKEN_KEY)|| '';
const prevGrp = normPushGrpRaw(rawGetPush(PUSH_TOKEN_GRP_KEY)|| '');
const prevShardUrl = rawGetPush(PUSH_TOKEN_API_KEY)|| '';
const pageFile = getCurrentPmPageTargetUrl();
const primaryUrl = wantAllBranches?(getCloudUrlForGroup('')|| getCloudUrlForGroup(grp)):getCloudUrlForGroup(grp);
const regPayload ={
action:'pmPushRegister',
token,
group:grp,
prevGroup:(!wantAllBranches && prevGrp && prevGrp !== grp)?prevGrp:'',
pageUrl:pageFile
};
if(wantAllBranches){
regPayload.allBranches = true;
regPayload.localNodeOnly = true;
}
const{data:regRes,apiUrl:boundApiUrl}= await postToGas(
regPayload,
wantAllBranches?'':grp,
primaryUrl,
null,
false,
!wantAllBranches
);
if(!isBackendResponseOk(regRes)){
throw new Error(extractBackendError(regRes,'บันทึก Token หลังบ้านไม่สำเร็จ'));
}
if(prevTok && prevTok !== token){
if(prevExtraUrls.length > 0){
await unregisterExtraWorkerUrlsQuietly(prevTok,prevExtraUrls);
}
const unregOldOnly = Boolean(prevShardUrl && prevShardUrl !== boundApiUrl);
await postToGas(
{action:'pmPushUnregister',token:prevTok,group:prevGrp || grp,unregAllBranches:prevAllBranches,localNodeOnly:unregOldOnly},
prevGrp || grp,
prevShardUrl || boundApiUrl,
null,
false,
!unregOldOnly
).catch(()=>{});
}else if(!wantAllBranches && prevShardUrl && prevShardUrl !== boundApiUrl &&((prevGrp && prevGrp !== grp)|| prevAllBranches || areDifferentGasDeployments(prevShardUrl,boundApiUrl))){
await postToGas(
{action:'pmPushUnregister',token,group:prevGrp || grp,unregAllBranches:prevAllBranches,localNodeOnly:true},
prevGrp || grp,
prevShardUrl,
null,
false,
false
).catch(()=>{});
}
safeLocalRemove(PENDING_UNREG_KEY);
safeLocalRemove(PUSH_MANUAL_LOGOUT_KEY);
safeLocalSet(PUSH_TOKEN_KEY,token);
safeLocalSet(PUSH_TOKEN_GRP_KEY,grp);
safeLocalSet(PUSH_TOKEN_API_KEY,boundApiUrl);
if(wantAllBranches){
safeLocalSet(PUSH_TOKEN_ALL_BRANCHES_KEY,'true');
await syncAdminExtraWorkerRegistrations(token,boundApiUrl,pageFile);
}else{
safeLocalRemove(PUSH_TOKEN_ALL_BRANCHES_KEY);
if(prevExtraUrls.length > 0){
const toClean = prevExtraUrls.filter((u)=> u !== boundApiUrl && areDifferentGasDeployments(u,boundApiUrl));
await unregisterExtraWorkerUrlsQuietly(token,toClean);
safeLocalRemove(PUSH_TOKEN_EXTRA_URLS_KEY);
}
await mirrorBranchTokenOnMasterQuietly(token,grp,boundApiUrl,pageFile);
}
bgSessionInitStarted = true;
hasVerifiedTokenThisBoot = true;
safeSessionSet(PUSH_SESSION_HEARTBEAT_KEY,String(Date.now()));
refreshCachedSnapshots();
await syncStrippedScheduleToBackend(true,true);
const testPayload ={action:'pmPushTest',token,group:grp,pageUrl:pageFile};
if(wantAllBranches){
testPayload.allBranches = true;
testPayload.localNodeOnly = true;
}
const{data:testRes}= await postPushWithMasterRelayFallback(testPayload,wantAllBranches?'':grp,boundApiUrl,!wantAllBranches);
if(isBackendResponseOk(testRes)){
const cronHealthy = Boolean(
testRes?.cronActiveOrRelayed === true ||
testRes?.cronTriggerReady === true ||
regRes?.cronActiveOrRelayed === true ||
regRes?.cronTriggerReady === true
);
const cronMissing = !cronHealthy &&(testRes?.cronTriggerReady === false || regRes?.cronTriggerReady === false);
if(cronMissing){
notifyMsg('⚠️ ผูกเครื่องสำเร็จ (ใบงานรับแจ้งเตือนได้แล้ว) แต่ยังไม่ได้เปิดนาฬิกาปลุกแผน PM บน Apps Script — กรุณากด Run ฟังก์ชัน setupPmPushTrigger ใน Apps Script 1 ครั้ง');
}else{
notifyMsg(wantAllBranches
?'✅ เปิดแจ้งเตือนแม้ปิดแอปครบทุกสาขาสำเร็จ! (ส่งแจ้งเตือนทดสอบเข้าเครื่องแล้ว)'
:'✅ เปิดแจ้งเตือนแม้ปิดแอปสำเร็จ! (ส่งแจ้งเตือนทดสอบเข้าเครื่องแล้ว)');
}
}else{
notifyMsg('⚠️ ผูกเครื่องแล้ว แต่ส่งทดสอบไม่ผ่าน: ' + extractBackendError(testRes,'ตรวจสอบ FIREBASE_SERVICE_ACCOUNT_JSON ใน Apps Script'));
}
}catch(err){
console.error('FCM Push Setup Error:',err);
notifyMsg('❌ เปิดแจ้งเตือนไม่สำเร็จ: ' +(err?.message || err));
}finally{
isEnablingPush = false;
safeLocalRemove(PUSH_CONNECTING_KEY);
updatePushBtnUI();
}
}
async function runDelayedClosedAppPushTest(delaySec = 10){
if(isTestingDelayedPush || isEnablingPush)return null;
if(isEmbeddedFrame && window.top && window.top !== window.self){
try{
if(typeof window.top.runDelayedClosedAppPushTest === 'function'){
return window.top.runDelayedClosedAppPushTest(delaySec);
}
}catch(e){}
}
if(rawGetPush('elec_app_logged_in')!== 'true'){
notifyMsg('🔐 กรุณาเข้าสู่ระบบก่อนกดทดสอบแจ้งเตือนขณะปิดแอป');
return null;
}
if(isViewerOnly()){
notifyMsg('🔒 บัญชีผู้สำรวจไม่สามารถทดสอบส่งแจ้งเตือนหลังบ้านได้');
return null;
}
const savedToken = String(rawGetPush(PUSH_TOKEN_KEY)|| '').trim();
const permState =('Notification' in window)?Notification.permission:'default';
if(!savedToken || permState !== 'granted'){
await enableBackgroundPushAlerts();
return null;
}
const cleanDelay = Math.max(0,Math.min(12,Math.round(Number(delaySec)|| 10)));
const wantAllBranches = isAdminAllBranchesMode();
const adminTargetBranch = getAdminSelectedTargetBranchForTest();
const isAdminSpecificBranchTest = Boolean(wantAllBranches && adminTargetBranch);
const grp = isAdminSpecificBranchTest?adminTargetBranch:getUserGroupForTokenBinding();
const liveMasterOrBoundUrl = String((getCloudUrlForGroup('')|| rawGetPush(PUSH_TOKEN_API_KEY)|| getCloudUrlForGroup(grp))|| '').trim();
const liveBranchUrl = String((getCloudUrlForGroup(grp)|| rawGetPush(PUSH_TOKEN_API_KEY))|| '').trim();
const masterOrBoundUrl = liveMasterOrBoundUrl;
const boundApiUrl = isAdminSpecificBranchTest
?String(getCloudUrlForGroup(adminTargetBranch)|| masterOrBoundUrl).trim()
:(wantAllBranches?liveMasterOrBoundUrl:liveBranchUrl);
const pageFile = getCurrentPmPageTargetUrl();
isTestingDelayedPush = true;
updatePushBtnUI();
try{
let activeTestToken = savedToken;
if(wantAllBranches){
safeLocalSet(PUSH_TOKEN_ALL_BRANCHES_KEY,'true');
await syncAdminExtraWorkerRegistrations(activeTestToken,masterOrBoundUrl || boundApiUrl,pageFile).catch(()=>{});
if(isAdminSpecificBranchTest && boundApiUrl){
const isDistinctWorker = Boolean(masterOrBoundUrl && areDifferentGasDeployments(boundApiUrl,masterOrBoundUrl));
const ensureBranchRegPayload ={
action:'pmPushRegister',
token:activeTestToken,
group:adminTargetBranch,
allBranches:true,
pageUrl:pageFile
};
if(isDistinctWorker)ensureBranchRegPayload.localNodeOnly = true;
await postToGas(
ensureBranchRegPayload,
adminTargetBranch,
boundApiUrl,
null,
false,
!isDistinctWorker
).catch(()=>{});
}
}else{
const prevSavedApi = String(rawGetPush(PUSH_TOKEN_API_KEY)|| '').trim();
const prevSavedGrp = normPushGrpRaw(rawGetPush(PUSH_TOKEN_GRP_KEY)|| '');
if(boundApiUrl &&(boundApiUrl !== prevSavedApi || grp !== prevSavedGrp)){
const{data:rebRes,apiUrl:rebUrl}= await postToGas(
{action:'pmPushRegister',token:activeTestToken,group:grp,prevGroup:(prevSavedGrp && prevSavedGrp !== grp)?prevSavedGrp:'',pageUrl:pageFile},
grp,
boundApiUrl,
null,
false,
true
).catch(()=>({data:null,apiUrl:boundApiUrl}));
if(isBackendResponseOk(rebRes)){
safeLocalSet(PUSH_TOKEN_GRP_KEY,grp);
safeLocalSet(PUSH_TOKEN_API_KEY,rebUrl || boundApiUrl);
refreshCachedSnapshots();
}
}
await mirrorBranchTokenOnMasterQuietly(activeTestToken,grp,boundApiUrl,pageFile);
}
await syncStrippedScheduleToBackend(true,true).catch(()=>{});
if(cleanDelay > 0){
const isMobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(String(navigator?.userAgent || ''));
const scopeHint = isAdminSpecificBranchTest?` (สาขา ${adminTargetBranch})`:'';
notifyMsg(isMobileUa
?`⏳ ระบบจะยิงแจ้งเตือนจริง${scopeHint}ในอีก ${cleanDelay} วินาที — กดปุ่มโฮมหรือปัดปิดแอปตอนนี้เลยครับ!`
:`⏳ ระบบจะยิงแจ้งเตือนจริง${scopeHint}ในอีก ${cleanDelay} วินาที — ปิดเฉพาะแท็บเว็บแอปหรือพับจอลงได้เลย (บนคอมอย่าปิดโปรแกรมเบราว์เซอร์ทั้งหมด เว้นแต่เปิดโหมดรันเบื้องหลังของ Chrome ไว้)`);
}
const useGlobalLocalTest = Boolean(wantAllBranches && !isAdminSpecificBranchTest);
const buildTestReqPayload =(tokVal)=>{
const p ={
action:'pmPushTest',
token:tokVal,
group:grp,
pageUrl:pageFile,
delaySec:cleanDelay
};
if(useGlobalLocalTest){
p.allBranches = true;
p.localNodeOnly = true;
}
return p;
};
let{data:testRes}= await postPushWithMasterRelayFallback(
buildTestReqPayload(activeTestToken),
useGlobalLocalTest?'':grp,
boundApiUrl,
!useGlobalLocalTest
);
if(!isBackendResponseOk(testRes)&& testRes?.tokenNotRegistered === true){
if(wantAllBranches){
await postToGas({action:'pmPushRegister',token:activeTestToken,group:grp,allBranches:true,localNodeOnly:true,pageUrl:pageFile},'',masterOrBoundUrl || boundApiUrl,null,false,false).catch(()=>{});
await syncAdminExtraWorkerRegistrations(activeTestToken,masterOrBoundUrl || boundApiUrl,pageFile).catch(()=>{});
}else{
await postToGas({action:'pmPushRegister',token:activeTestToken,group:grp,pageUrl:pageFile},grp,boundApiUrl,null,false,true).catch(()=>{});
await mirrorBranchTokenOnMasterQuietly(activeTestToken,grp,boundApiUrl,pageFile);
}
const retriedAfterReg = await postPushWithMasterRelayFallback(
buildTestReqPayload(activeTestToken),
useGlobalLocalTest?'':grp,
boundApiUrl,
!useGlobalLocalTest
);
testRes = retriedAfterReg.data;
}
if(!isBackendResponseOk(testRes)&& testRes?.tokenUnregisteredByFcm === true &&('Notification' in window)&& Notification.permission === 'granted'){
try{
const swReg = await ensureAppServiceWorkerRegistration();
const messaging = await ensureFirebaseMessaging();
const rotated = await acquireOrHealFcmToken(messaging,swReg,FCM_TOKEN_TIMEOUT_MS,true);
if(rotated.token && rotated.token !== activeTestToken){
activeTestToken = rotated.token;
safeLocalSet(PUSH_TOKEN_KEY,activeTestToken);
refreshCachedSnapshots();
if(wantAllBranches){
await postToGas({action:'pmPushRegister',token:activeTestToken,group:grp,allBranches:true,localNodeOnly:true,pageUrl:pageFile},'',masterOrBoundUrl || boundApiUrl,null,false,false).catch(()=>{});
await syncAdminExtraWorkerRegistrations(activeTestToken,masterOrBoundUrl || boundApiUrl,pageFile).catch(()=>{});
}else{
await postToGas({action:'pmPushRegister',token:activeTestToken,group:grp,pageUrl:pageFile},grp,boundApiUrl,null,false,true).catch(()=>{});
await mirrorBranchTokenOnMasterQuietly(activeTestToken,grp,boundApiUrl,pageFile);
}
const retryPayload = buildTestReqPayload(activeTestToken);
retryPayload.delaySec = 0;
const retried = await postPushWithMasterRelayFallback(
retryPayload,
useGlobalLocalTest?'':grp,
boundApiUrl,
!useGlobalLocalTest
);
testRes = retried.data;
}
}catch(eRot){}
}
if(isBackendResponseOk(testRes)){
const cronHealthy = Boolean(testRes?.cronActiveOrRelayed === true || testRes?.cronTriggerReady === true);
if(testRes?.cronTriggerReady === false && !cronHealthy){
notifyMsg('⚠️ ยิงแจ้งเตือนทดสอบสำเร็จ แต่โหนดยังไม่ได้ตั้งเวลาปลุกแผน PM ทุก 1 นาที — กรุณากด Run ฟังก์ชัน setupPmPushTrigger ใน Apps Script 1 ครั้ง');
}else{
notifyMsg(isAdminSpecificBranchTest
?`✅ ยิงแจ้งเตือนทดสอบหลังบ้านสาขา ${adminTargetBranch} เข้าเครื่องเรียบร้อยแล้ว!`
:'✅ ยิงแจ้งเตือนทดสอบหลังบ้านเข้าเครื่องเรียบร้อยแล้ว!');
}
}else{
notifyMsg('❌ ทดสอบส่งแจ้งเตือนไม่สำเร็จ: ' + extractBackendError(testRes,'ตรวจสอบ PushAlerts.gs และ FIREBASE_SERVICE_ACCOUNT_JSON ใน Apps Script'));
}
return testRes;
}catch(err){
notifyMsg('❌ ทดสอบส่งแจ้งเตือนไม่สำเร็จ: ' +(err?.message || err));
return null;
}finally{
isTestingDelayedPush = false;
updatePushBtnUI();
}
}
function isConnectingAcrossFrames(){
if(isEnablingPush)return true;
const ts = Number(rawGetPush(PUSH_CONNECTING_KEY)|| 0);
return ts > 0 &&(Date.now()- ts)< 25000;
}
function hookOpenPmModalButtonSync(){
if(typeof window.openPmCalendarModal === 'function' && !window.openPmCalendarModal.__pushUiHooked){
const origOpen = window.openPmCalendarModal;
window.openPmCalendarModal = Object.assign(function(){
const res = origOpen.apply(this,arguments);
updatePushBtnUI();
return res;
},{__pushUiHooked:true});
}
}
function attachPermBtnObserver(permBtn){
if(!permBtn || typeof MutationObserver === 'undefined')return;
if(observedPermBtnEl === permBtn)return;
if(permBtnObserver){
try{permBtnObserver.disconnect();}catch(e){}
permBtnObserver = null;
}
observedPermBtnEl = permBtn;
permBtnObserver = new MutationObserver(()=>{
if(isUpdatingBtnDom || isEnablingPush)return;
updatePushBtnUI();
});
permBtnObserver.observe(permBtn,{childList:true,characterData:true,subtree:true});
}
function updatePushBtnUI(){
window.requestPmBrowserNotificationPermission = enableBackgroundPushAlerts;
window.requestPmPushPermission = enableBackgroundPushAlerts;
window.enablePeaBackgroundPushAlerts = enableBackgroundPushAlerts;
window.runDelayedClosedAppPushTest = runDelayedClosedAppPushTest;
hookOpenPmModalButtonSync();
if(isUpdatingBtnDom)return;
const btnEntries =[
{el:document.getElementById('pmNotifPermBtn'),isHeader:false},
{el:document.getElementById('techHeaderPushPermBtn'),isHeader:true},
{el:document.getElementById('mainHeaderPushPermBtn'),isHeader:true}
].filter(x => Boolean(x.el));
const testClosedBtn = document.getElementById('pmTestClosedPushBtn');
if(!btnEntries.length && !testClosedBtn)return;
const pmModalBtn = document.getElementById('pmNotifPermBtn');
if(pmModalBtn)attachPermBtnObserver(pmModalBtn);
const viewer = isViewerOnly();
const connectingNow = isConnectingAcrossFrames();
const savedToken = rawGetPush(PUSH_TOKEN_KEY);
const permState =('Notification' in window)?Notification.permission:'default';
const granted = permState === 'granted';
const healthIssue =(savedToken && granted)?getBackendPushHealthIssue():'';
isUpdatingBtnDom = true;
try{
if(testClosedBtn){
const showTestBtn = Boolean(!viewer && savedToken && granted);
testClosedBtn.classList.toggle('hidden',!showTestBtn);
if(showTestBtn){
testClosedBtn.onclick =()=> runDelayedClosedAppPushTest(10);
testClosedBtn.disabled = Boolean(connectingNow || isTestingDelayedPush);
const testTxt = isTestingDelayedPush?'⏳ นับถอยหลัง 10 วิ...':'🧪 ทดสอบปิดแอป (10 วิ)';
const testCls = isTestingDelayedPush
?'bg-cyan-200 text-slate-900 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow-sm opacity-85'
:'bg-cyan-300 hover:bg-cyan-200 text-slate-950 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow-sm';
if(testClosedBtn.textContent !== testTxt)testClosedBtn.textContent = testTxt;
if(testClosedBtn.className !== testCls)testClosedBtn.className = testCls;
}
}
btnEntries.forEach(({el,isHeader})=>{
el.classList.toggle('hidden',viewer);
if(viewer)return;
el.onclick =()=> enableBackgroundPushAlerts();
el.disabled = connectingNow;
const padCls = isHeader
?'px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 whitespace-nowrap cursor-pointer'
:'px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow-sm';
if(connectingNow){
const busyText = '⏳ กำลังเชื่อมต่อ...';
const busyCls = `bg-amber-400/80 text-slate-950 ${padCls} opacity-80`;
if(el.textContent !== busyText)el.textContent = busyText;
if(el.className !== busyCls)el.className = busyCls;
return;
}
const iosUiState = detectIosNonStandaloneSafariPush();
let targetText = iosUiState.needsHomeScreenInstall
?(isHeader?'📲 แจ้งเตือน iOS (เพิ่มลงโฮม)':'📲 ติดตั้งลงหน้าโฮมเพื่อรับแจ้งเตือน (iOS)')
:(isHeader?'📲 แจ้งเตือนปิดแอป':'📲 เปิดแจ้งเตือน (แม้ปิดแอป)');
let targetCls = `bg-amber-400 hover:bg-amber-300 text-slate-950 ${padCls}`;
if(savedToken && granted){
if(healthIssue === 'missing_module'){
targetText = isHeader?'⚠️ แจ้งเตือน: ขาด PushAlerts.gs':'⚠️ แจ้งเตือนปิดแอป: ขาดไฟล์ PushAlerts.gs';
targetCls = `bg-amber-500 hover:bg-amber-400 text-slate-950 border border-amber-200 ${padCls}`;
}else if(healthIssue === 'missing_sa'){
targetText = isHeader?'⚠️ แจ้งเตือน: รอคีย์ Firebase':'⚠️ แจ้งเตือนปิดแอป: รอคีย์ Firebase หลังบ้าน';
targetCls = `bg-amber-500 hover:bg-amber-400 text-slate-950 border border-amber-200 ${padCls}`;
}else if(healthIssue === 'missing_cron'){
targetText = isHeader?'⚠️ แจ้งเตือน: รอเปิด Trigger':'⚠️ แจ้งเตือนปิดแอป: รอเปิด Trigger หลังบ้าน';
targetCls = `bg-amber-500 hover:bg-amber-400 text-slate-950 border border-amber-200 ${padCls}`;
}else{
const boundAll = isAdminAllBranchesMode()&& rawGetPush(PUSH_TOKEN_ALL_BRANCHES_KEY)=== 'true';
targetText = isHeader
?(boundAll?'📲 แจ้งเตือน: เปิด (ทุกสาขา)':'📲 แจ้งเตือน: เปิด')
:(boundAll?'📲 แจ้งเตือนปิดแอป: เปิดครบทุกสาขา':'📲 แจ้งเตือนปิดแอป: เปิดแล้ว');
targetCls = `bg-emerald-500/95 hover:bg-emerald-600 text-white border border-emerald-200/60 ${padCls}`;
}
}else if(permState === 'denied'){
targetText = isHeader?'🚫 แจ้งเตือนถูกบล็อก':'🚫 แจ้งเตือนถูกบล็อก (แตะดูวิธีแก้)';
targetCls = `bg-rose-600/90 hover:bg-rose-500 text-white border border-rose-300/60 ${padCls}`;
}
if(el.textContent !== targetText)el.textContent = targetText;
if(el.className !== targetCls)el.className = targetCls;
});
}finally{
isUpdatingBtnDom = false;
}
}
function cleanOpenPmQueryParam(){
if(!location.search.includes('openPm='))return;
try{
const cleanUrl = new URL(location.href);
cleanUrl.searchParams.delete('openPm');
history.replaceState(null,'',cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
}catch(e){}
}
function hasPendingOpenPmAfterLogin(){
if(pendingOpenPmOnLogin)return true;
const savedTs = Number(safeSessionGet(PENDING_OPEN_PM_SESSION_KEY)|| 0);
if(savedTs > 0 &&(Date.now()- savedTs)< 15 * 60 * 1000)return true;
if(savedTs > 0)safeSessionRemove(PENDING_OPEN_PM_SESSION_KEY);
return false;
}
function clearPendingOpenPmAfterLogin(){
pendingOpenPmOnLogin = false;
safeSessionRemove(PENDING_OPEN_PM_SESSION_KEY);
}
async function triggerOpenPmFromNotification(){
if(window.PeaIdbStore?.ready){
try{await Promise.race([window.PeaIdbStore.ready,new Promise((r)=> setTimeout(r,2500))]);}catch(e){}
}
if(rawGetPush('elec_app_logged_in')!== 'true'){
pendingOpenPmOnLogin = true;
safeSessionSet(PENDING_OPEN_PM_SESSION_KEY,String(Date.now()));
cleanOpenPmQueryParam();
notifyMsg('🔐 กรุณาเข้าสู่ระบบเพื่อเปิดปฏิทินแผนงาน PM');
return;
}
clearPendingOpenPmAfterLogin();
if(openPmPollTimer){
clearInterval(openPmPollTimer);
openPmPollTimer = null;
}
if(typeof window.openPmCalendarModal === 'function'){
cleanOpenPmQueryParam();
window.openPmCalendarModal();
return;
}
const startedAt = Date.now();
openPmPollTimer = setInterval(()=>{
if(typeof window.openPmCalendarModal === 'function'){
clearInterval(openPmPollTimer);
openPmPollTimer = null;
cleanOpenPmQueryParam();
window.openPmCalendarModal();
}else if(Date.now()- startedAt > 12000){
clearInterval(openPmPollTimer);
openPmPollTimer = null;
cleanOpenPmQueryParam();
}
},200);
}
const DIRECT_WATCHED_SCHED_KEYS = new Set([
PM_STORAGE_KEY,
PM_TOMBSTONES_KEY,
'elec_labeled_places_list',
'elec_deleted_labeled_places_map',
'elec_pm_show_scada_due_pins'
]);
const ROUTE_MAP_WATCH_KEYS = new Set([
'elec_group_nodes_map',
'elec_group_nodes_route_map',
'elec_group_nodes_routing_cache_v1',
'elec_cloud_user_api_url',
'elec_cloud_api_url'
]);
function isHeartbeatRenewalDueNow(){
const lastHbTs = Number(safeSessionGet(PUSH_SESSION_HEARTBEAT_KEY)|| 0);
return Boolean(!hasVerifiedTokenThisBoot || !lastHbTs ||(Date.now()- lastHbTs)> SESSION_HEARTBEAT_TTL_MS || Boolean(getBackendPushHealthIssue()));
}
window.PeaCore?.onRealtimeChange?.((keys)=>{
if(!Array.isArray(keys))return;
if(keys.some((k)=> DIRECT_WATCHED_SCHED_KEYS.has(k))){
scheduleDebouncedPushSync();
}else if(keys.includes(TECH_LOCATIONS_KEY)&& didTechLocationsPmShardsChange()){
scheduleDebouncedPushSync();
}
if(keys.some((k)=> ROUTE_MAP_WATCH_KEYS.has(k))){
scheduleDebouncedPushSync(false,850,true,false);
}
if(keys.includes('elec_app_logged_in')&& rawGetPush('elec_app_logged_in')=== 'true' && !isViewerOnly()){
if(rawGetPush(PUSH_MANUAL_LOGOUT_KEY))safeLocalRemove(PUSH_MANUAL_LOGOUT_KEY);
if(('Notification' in window)&& Notification.permission === 'granted'){
resetMaintCooldowns();
bgSessionInitStarted = false;
hasVerifiedTokenThisBoot = false;
initExistingBoundPushSession();
}
}
if(keys.includes('elec_app_logged_in')|| keys.includes('elec_app_current_role')|| keys.includes('elec_app_current_group')|| keys.includes(PUSH_TOKEN_KEY)){
refreshCachedSnapshots();
updatePushBtnUI();
}
});
window.addEventListener('storage',(e)=>{
if(e?.key){
if(DIRECT_WATCHED_SCHED_KEYS.has(e.key)){
scheduleDebouncedPushSync();
}else if(e.key === TECH_LOCATIONS_KEY && didTechLocationsPmShardsChange(e.newValue)){
scheduleDebouncedPushSync();
}
if(ROUTE_MAP_WATCH_KEYS.has(e.key)){
scheduleDebouncedPushSync(false,850,true,false);
}
}
if(e?.key === 'elec_app_logged_in' && e.newValue === 'true' && !isViewerOnly()){
if(rawGetPush(PUSH_MANUAL_LOGOUT_KEY))safeLocalRemove(PUSH_MANUAL_LOGOUT_KEY);
if(('Notification' in window)&& Notification.permission === 'granted'){
resetMaintCooldowns();
bgSessionInitStarted = false;
hasVerifiedTokenThisBoot = false;
initExistingBoundPushSession();
}
}
if(e?.key === PUSH_TOKEN_KEY){
if(!e.newValue){
lastBoundTokenSnapshot = null;
bgSessionInitStarted = false;
hasVerifiedTokenThisBoot = false;
}else{
refreshCachedSnapshots();
}
}
if(!e?.key ||[PUSH_TOKEN_KEY,PUSH_CONNECTING_KEY,PUSH_MANUAL_LOGOUT_KEY,PUSH_BACKEND_HEALTH_KEY,'elec_app_logged_in','elec_app_current_role','elec_app_current_group'].includes(e.key)){
updatePushBtnUI();
}
const clearedWhileLogged = e?.key === null && wasLoggedInSession && rawGetPush('elec_app_logged_in')!== 'true';
const explicitManualLogoutSignal = e?.key === PUSH_MANUAL_LOGOUT_KEY && Boolean(e.newValue);
const explicitLogoutKey = e?.key === 'elec_app_logged_in' && e.oldValue === 'true' && e.newValue !== 'true' && isRecentExplicitManualLogout();
if(!isEmbeddedFrame &&(clearedWhileLogged || explicitManualLogoutSignal || explicitLogoutKey)){
const ownedBySiblingTab = explicitManualLogoutSignal
?isManualLogoutOwnedByAnotherTab(15000,e.newValue)
:isManualLogoutOwnedByAnotherTab();
if(ownedBySiblingTab){
clearLocalPushMemoryStateOnly();
return;
}
const snapBeforeClear = lastBoundTokenSnapshot;
wasLoggedInSession = false;
if((rawGetPush(PUSH_TOKEN_KEY)|| snapBeforeClear?.token)&& !isEnablingPush && !isUnregisteringToken){
unregisterAndClearLocalToken(lastActiveAuthSnapshot,false,snapBeforeClear);
}
}
});
window.addEventListener('message',(e)=>{
if(!e || e.data?.type !== 'PM_PLANS_SYNC')return;
const myOrigin = String(window.location?.origin || '');
if(myOrigin && myOrigin !== 'null' && e.origin !== myOrigin)return;
const leftIframeWin = document.getElementById('leftBrowserIframe')?.contentWindow || null;
const isTrustedSource =(e.source === window)||
(window.parent && window.parent !== window && e.source === window.parent)||
Boolean(leftIframeWin && e.source === leftIframeWin);
if(!isTrustedSource)return;
if(e.data.pushCloudFromIframe)syncStrippedScheduleToBackend(true,false);
else scheduleDebouncedPushSync();
});
window.addEventListener('online',async()=>{
if(isEmbeddedFrame)return;
resetMaintCooldowns();
await flushPendingUnregisterIfAny();
if(rawGetPush('elec_app_logged_in')=== 'true' && !isViewerOnly()){
if(('Notification' in window)&& Notification.permission === 'granted' && isHeartbeatRenewalDueNow()&& !isTokenMaintInFlight){
bgSessionInitStarted = false;
}
initExistingBoundPushSession();
scheduleDebouncedPushSync(false,900,true,false);
}
});
document.addEventListener('visibilitychange',()=>{
if(isEmbeddedFrame || document.visibilityState !== 'visible')return;
updatePushBtnUI();
if(navigator.onLine !== false && rawGetPush('elec_app_logged_in')=== 'true' && !isViewerOnly()){
if(('Notification' in window)&& Notification.permission === 'granted' && isHeartbeatRenewalDueNow()&& !isTokenMaintInFlight && Date.now()>= bgInitCooldownUntil){
bgSessionInitStarted = false;
initExistingBoundPushSession();
}else{
scheduleDebouncedPushSync(false,950,false,false);
}
}
});
window.addEventListener('pagehide',()=>{
if(isEnablingPush)safeLocalRemove(PUSH_CONNECTING_KEY);
if(isEmbeddedFrame)return;
const stillLogged = rawGetPush('elec_app_logged_in')=== 'true';
const hasTokenToRevoke = Boolean(rawGetPush(PUSH_TOKEN_KEY)|| lastBoundTokenSnapshot?.token);
if(wasLoggedInSession && !stillLogged && isRecentExplicitManualLogout()&& !isManualLogoutOwnedByAnotherTab()&& hasTokenToRevoke && !isUnregisteringToken){
wasLoggedInSession = false;
unregisterAndClearLocalToken(lastActiveAuthSnapshot,true,lastBoundTokenSnapshot);
}
});
try{
if('BroadcastChannel' in window && !isEmbeddedFrame){
pmBc = new BroadcastChannel(PM_SYNC_CHANNEL);
pmBc.onmessage =(e)=>{
if(e?.data?.type === 'PM_PLANS_SYNC'){
if(e.data.pushCloudFromIframe)syncStrippedScheduleToBackend(true,false);
else scheduleDebouncedPushSync();
}
};
}
}catch(e){}
try{
if(window.self === window.top && 'serviceWorker' in navigator && navigator.serviceWorker && !isEmbeddedFrame){
navigator.serviceWorker.addEventListener('message',(ev)=>{
if(ev.data?.type === 'OPEN_PM_FROM_PUSH'){
triggerOpenPmFromNotification();
}else if(ev.data?.type === 'PM_PUSH_FOREGROUND_TOAST'){
showDedupedForegroundToast(ev.data.title,ev.data.body,ev.data.tag);
}else if(ev.data?.type === 'PEA_PUSH_SUBSCRIPTION_CHANGED'){
if(('Notification' in window)&& Notification.permission === 'granted' && rawGetPush('elec_app_logged_in')=== 'true' && !isViewerOnly()){
resetMaintCooldowns();
bgSessionInitStarted = false;
hasVerifiedTokenThisBoot = false;
safeSessionRemove(PUSH_SESSION_HEARTBEAT_KEY);
initExistingBoundPushSession(true);
}
}
});
}
}catch(e){}
function bootPmPushClient(){
window.requestPmBrowserNotificationPermission = enableBackgroundPushAlerts;
lastSeenTechLocPmFingerprint = computeTechLocationsPmFingerprint(rawGetPush(TECH_LOCATIONS_KEY));
updatePushBtnUI();
if(isEmbeddedFrame){
setInterval(updatePushBtnUI,2500);
return;
}
const hasOpenPmParam = new URLSearchParams(location.search).get('openPm')=== '1';
wasLoggedInSession = rawGetPush('elec_app_logged_in')=== 'true';
let wasViewer = isViewerOnly();
lastKnownBangkokDay = getTodayBangkokEpochDays();
refreshCachedSnapshots();
if(hasOpenPmParam ||(wasLoggedInSession && hasPendingOpenPmAfterLogin())){
setTimeout(()=> triggerOpenPmFromNotification(),350);
}else{
setTimeout(updatePushBtnUI,1000);
}
setTimeout(async()=>{
await flushPendingUnregisterIfAny();
if(rawGetPush('elec_app_logged_in')=== 'true' && !isViewerOnly()){
initExistingBoundPushSession();
syncStrippedScheduleToBackend(false,false);
}
},1800);
setInterval(()=>{
updatePushBtnUI();
const nowLogged = rawGetPush('elec_app_logged_in')=== 'true';
const nowViewer = isViewerOnly();
if(nowLogged && !nowViewer){
if(rawGetPush(PUSH_MANUAL_LOGOUT_KEY))safeLocalRemove(PUSH_MANUAL_LOGOUT_KEY);
refreshCachedSnapshots();
}
const activeOrCachedTok = rawGetPush(PUSH_TOKEN_KEY)|| lastBoundTokenSnapshot?.token || '';
if(activeOrCachedTok && !isEnablingPush && !isUnregisteringToken){
const manualLogoutRequested = !nowLogged && isRecentExplicitManualLogout();
const downgradedToViewer = nowLogged && nowViewer;
const browserRevoked =('Notification' in window)&& Notification.permission === 'denied';
if(manualLogoutRequested && isManualLogoutOwnedByAnotherTab()){
clearLocalPushMemoryStateOnly();
}else if(manualLogoutRequested || downgradedToViewer || browserRevoked){
unregisterAndClearLocalToken(lastActiveAuthSnapshot,false,lastBoundTokenSnapshot);
}
}
if(nowLogged && hasPendingOpenPmAfterLogin()){
clearPendingOpenPmAfterLogin();
setTimeout(()=> triggerOpenPmFromNotification(),250);
}
if(deferredSyncDuringSim && !window.PeaCore?.simSandbox?.active && nowLogged && !nowViewer){
deferredSyncDuringSim = false;
scheduleDebouncedPushSync(false,600,true,false);
}
if(nowLogged && !nowViewer){
if(!wasLoggedInSession || wasViewer){
resetMaintCooldowns();
bgSessionInitStarted = false;
hasVerifiedTokenThisBoot = false;
initExistingBoundPushSession();
scheduleDebouncedPushSync(false,800,true,false);
}
const curBkkDay = getTodayBangkokEpochDays();
if(lastKnownBangkokDay > 0 && curBkkDay !== lastKnownBangkokDay){
lastKnownBangkokDay = curBkkDay;
scheduleDebouncedPushSync(false,1200,true,false);
}
const activeTok = rawGetPush(PUSH_TOKEN_KEY);
const savedGrp = normPushGrpRaw(rawGetPush(PUSH_TOKEN_GRP_KEY)|| '');
const savedApiUrl = rawGetPush(PUSH_TOKEN_API_KEY)|| '';
const savedAllBranches = rawGetPush(PUSH_TOKEN_ALL_BRANCHES_KEY)=== 'true';
const wantAllBranches = isAdminAllBranchesMode();
const explicitCurGrp = getExplicitActiveBranch();
const notifGranted =('Notification' in window)&& Notification.permission === 'granted';
if(notifGranted && navigator.onLine !== false){
if(!bgSessionInitStarted){
initExistingBoundPushSession();
}else if(!isTokenMaintInFlight && Date.now()>= bgInitCooldownUntil && isHeartbeatRenewalDueNow()){
bgSessionInitStarted = false;
initExistingBoundPushSession();
}else if(activeTok && wantAllBranches !== savedAllBranches){
const nextTargetGrp = explicitCurGrp || savedGrp || getUserGroupForTokenBinding();
rebindTokenToNewBranch(activeTok,savedGrp,nextTargetGrp,true,wantAllBranches);
}else if(activeTok && !wantAllBranches && explicitCurGrp && savedGrp !== explicitCurGrp){
rebindTokenToNewBranch(activeTok,savedGrp,explicitCurGrp,false,false);
}else if(activeTok){
const targetGrp = explicitCurGrp || savedGrp || getUserGroupForTokenBinding();
const curShardUrl = wantAllBranches?(getCloudUrlForGroup('')|| getCloudUrlForGroup(targetGrp)):(targetGrp?getCloudUrlForGroup(targetGrp):'');
if(targetGrp && curShardUrl && savedApiUrl && savedApiUrl !== curShardUrl){
rebindTokenToNewBranch(activeTok,targetGrp,targetGrp,true,wantAllBranches);
}
}
}
}
wasLoggedInSession = nowLogged;
wasViewer = nowViewer;
},3000);
}
if(document.readyState === 'loading')window.addEventListener('DOMContentLoaded',bootPmPushClient);
else bootPmPushClient();
Object.assign(window,{
enableBackgroundPushAlerts,
runDelayedClosedAppPushTest,
detectIosNonStandaloneSafariPush,
openIosAddToHomePushGuideModal,
revokePeaBackgroundPushOnManualLogout:revokeBackgroundPushOnManualLogout,
requestPmBrowserNotificationPermission:enableBackgroundPushAlerts,
requestPmPushPermission:enableBackgroundPushAlerts,
syncPmPushScheduleNow:(touchedGroupsOpt = null)=>{
if(isEmbeddedFrame && window.top && window.top !== window.self){
try{
if(typeof window.top.syncPmPushScheduleNow === 'function'){
return window.top.syncPmPushScheduleNow(touchedGroupsOpt);
}
}catch(e){}
}
return syncStrippedScheduleToBackend(true,true,touchedGroupsOpt);
},
updatePmPushButtonUI:updatePushBtnUI,
__peaPmPushTestHooks:{
mergePlansWithTechLocationsShards,
inspectTechLocationsPmShards,
computeTechLocationsPmFingerprint,
didTechLocationsPmShardsChange,
calcAlertPriorityScore,
collectClosedOrDeletedIdsForGroup,
buildStrippedScheduleForGroup,
syncStrippedScheduleToBackend,
collectAdminGlobalWorkerTargets,
ingestBackendPushHealth,
readBackendPushHealth,
clearBackendPushHealth,
acquireOrHealFcmToken,
initExistingBoundPushSession,
runDelayedClosedAppPushTest,
isRecentExplicitManualLogout,
isManualLogoutOwnedByAnotherTab,
detectIosNonStandaloneSafariPush,
openIosAddToHomePushGuideModal,
getClientTabId:()=> clientTabId
}
});
})();
