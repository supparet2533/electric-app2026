(function(window){
'use strict';
const FAULT_BRIDGE_CH = 'pea_scada_fault_locator_v1';
const FAULT_PKT_KEY = 'elec_scada_fault_locator_pkt';
const HANDLED_PKT_SESSION_KEY = 'elec_scada_handled_fault_pkt_ts';
const FAULT_PREF_KEY = 'elec_scada_22kv_fault_calc_prefs_v3';
const FEEDER_CALIB_KEY = 'elec_scada_22kv_feeder_calib_v1';
const CLOUD_CALIB_PREFIX = '__FAULT_CALIB__';
const STORAGE_KEY_LABELS = 'elec_labeled_places_list';
const STORAGE_KEY_DELETED = 'elec_deleted_labeled_places_map';
const STORAGE_KEY_TECH_LOC = 'elec_tech_locations_map';
const SHORT_LINK_CACHE_KEY = 'elec_resolved_shortlinks_cache_v2';
const SHORT_URL_REGEX = /(?:https?:\/\/)?(?:maps\.app\.goo\.gl|goo\.gl\/maps)\/[A-Za-z0-9_-]+(?:\?[^\s"'<>]*)?/i;
const SWITCHABLE_TYPES = new Set(['RC','CB','VB','VS','VSC','S','DF','GEN']);
const MAIN_TRUNK_ANCHOR_TYPES = new Set(['RC','CB','VB','VS','VSC','S','GEN']);
const DEFAULT_BUS_KV = 22.6;
const DEFAULT_STATION_UG_METERS = 150;
const OVERHEAD_SAG_FACTOR = 1.035;
const UG_SLACK_FACTOR = 1.025;
const PEA_22KV_CABLES ={
SAC185:{key:'SAC185',label:'สายเมนหุ้มฉนวน 185 ตร.มม.',short:'SAC 185',r1:0.164,x1:0.345,r0:0.312,x0:1.560,isUg:false},
AAC185:{key:'AAC185',label:'สายเมนเปลือย 185 ตร.มม.',short:'AAC 185',r1:0.159,x1:0.378,r0:0.307,x0:1.620,isUg:false},
SAC120:{key:'SAC120',label:'สายขนาด 120 ตร.มม.',short:'SAC 120',r1:0.253,x1:0.362,r0:0.401,x0:1.595,isUg:false},
SAC95:{key:'SAC95',label:'สายกิ่งหลักหุ้มฉนวน 95 ตร.มม.',short:'SAC 95',r1:0.320,x1:0.372,r0:0.468,x0:1.615,isUg:false},
AAC95:{key:'AAC95',label:'สายกิ่งหลักเปลือย 95 ตร.มม.',short:'AAC 95',r1:0.312,x1:0.398,r0:0.460,x0:1.648,isUg:false},
SAC50:{key:'SAC50',label:'สายกิ่งย่อยหุ้มฉนวน 50 ตร.มม.',short:'SAC 50',r1:0.603,x1:0.398,r0:0.751,x0:1.665,isUg:false},
AAC50:{key:'AAC50',label:'สายกิ่งย่อยเปลือย 50 ตร.มม.',short:'AAC 50',r1:0.592,x1:0.422,r0:0.740,x0:1.695,isUg:false},
SAC35:{key:'SAC35',label:'สายซอยย่อย 35 ตร.มม.',short:'SAC 35',r1:0.868,x1:0.415,r0:1.016,x0:1.710,isUg:false},
UG240:{key:'UG240',label:'สายเคเบิลใต้ดิน 22kV 240 ตร.มม.',short:'UG 240',r1:0.125,x1:0.118,r0:0.395,x0:0.360,isUg:true},
AAC400:{key:'AAC400',label:'สายส่ง 115kV เปลือย 400 ตร.มม. (795 MCM AAC)',short:'AAC 400 (115kV)',r1:0.077,x1:0.372,r0:0.225,x0:1.520,isUg:false,is115Kv:true},
ACSR380:{key:'ACSR380',label:'สายส่ง 115kV แกนเหล็ก 380 ตร.มม. (795 MCM ACSR)',short:'ACSR 380 (115kV)',r1:0.076,x1:0.378,r0:0.228,x0:1.535,isUg:false,is115Kv:true},
ACSR240:{key:'ACSR240',label:'สายส่ง 115kV แกนเหล็ก 240 ตร.มม. (477 MCM ACSR)',short:'ACSR 240 (115kV)',r1:0.120,x1:0.392,r0:0.272,x0:1.565,isUg:false,is115Kv:true},
UG400_115:{key:'UG400_115',label:'สายเคเบิลใต้ดิน 115kV 400 ตร.มม. (XLPE)',short:'UG 400 (115kV)',r1:0.063,x1:0.135,r0:0.245,x0:0.395,isUg:true,is115Kv:true}
};
const PEA_SOURCE_BUS_PRESETS ={
SUB_50MVA:{label:'หม้อแปลงสถานี 50 MVA',rs1:0.05,xs1:1.48,rs0:0.06,xs0:1.42},
SUB_25MVA:{label:'หม้อแปลงสถานี 25 MVA',rs1:0.10,xs1:2.52,rs0:0.12,xs0:2.45},
SUB_STRONG:{label:'สถานีขนานหม้อแปลงใหญ่',rs1:0.03,xs1:0.96,rs0:0.04,xs0:0.95},
IDEAL_ZERO:{label:'ไม่คิดอิมพีแดนซ์สถานี',rs1:0.01,xs1:0.15,rs0:0.02,xs0:0.25}
};
const DEFAULT_AMP_HINT_TEXT = '💡 กรอกกระแส (A) หรือระยะรีเลย์ (กม.) • คิดรวมสาย UG ในสถานี 150 ม. ให้ทุกวงจรจ่ายไฟอัตโนมัติ';
const safeSessionGet =(k)=>{try{return window.sessionStorage.getItem(k);}catch(e){return null;}};
const safeSessionSet =(k,v)=>{try{window.sessionStorage.setItem(k,v);}catch(e){}};
const readFaultJsonCached =(k,fb,readonly = false)=>{
try{
if(window.PeaCore && typeof window.PeaCore.readJsonCached === 'function'){
return window.PeaCore.readJsonCached(k,fb,readonly?{readonly:true}:null);
}
const raw = localStorage.getItem(k);
return raw?JSON.parse(raw):fb;
}catch(e){
return fb;
}
};
const escapeRe =(s)=> String(s??'').replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const escHtml =(s)=> String(s??'')
.replace(/&/g,'&amp;')
.replace(/</g,'&lt;')
.replace(/>/g,'&gt;')
.replace(/"/g,'&quot;')
.replace(/'/g,'&#39;');
const escJsAttr =(s)=> escHtml(
String(s??'')
.replace(/\\/g,'\\\\')
.replace(/'/g,"\\'")
.replace(/\r/g,'\\r')
.replace(/\n/g,'\\n')
.replace(/\u2028/g,'\\u2028')
.replace(/\u2029/g,'\\u2029')
);
const getSafePostOrigin =()=>(window.location.origin && window.location.origin !== 'null')?window.location.origin:'*';
function parseFaultDateMs(rawVal){
if(!rawVal || rawVal === true)return 0;
if(typeof rawVal === 'number')return isNaN(rawVal)?0:rawVal;
const s = String(rawVal).trim();
if(!s || s === '-')return 0;
const th = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4}|\d{2})(?!\d)(?:[,\s|\-]+(?:เวลา\s*)?(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?)?/);
if(th){
let d = parseInt(th[1],10)|| 1,m = parseInt(th[2],10)|| 1,yr = parseInt(th[3],10)||(new Date().getFullYear()+ 543);
if(m > 12 && d <= 12){const tmp = d;d = m;m = tmp;}
if(yr < 100)yr +=(yr >= 45?1957:2000);
else if(yr > 2400)yr -= 543;
const ms = Date.UTC(yr,m - 1,d,parseInt(th[4]|| '0',10),parseInt(th[5]|| '0',10),parseInt(th[6]|| '0',10))-(7 * 3600 * 1000);
if(!isNaN(ms)&& ms > 0)return ms;
}
const t = new Date(s).getTime();
return isNaN(t)?0:t;
}
let faultBc = null;
try{if(typeof window !== 'undefined' && typeof document !== 'undefined' && 'BroadcastChannel' in window)faultBc = new BroadcastChannel(FAULT_BRIDGE_CH);}catch(e){}
let capturedMap = null;
let faultLayerGroup = null;
let panelOpen = false;
let calibDrawerOpen = false;
let isPickingCalibWireOnMap = false;
let calibWirePickCleanupFn = null;
let selectedCalibVirtualPoint = null;
let lastFaultResult = null;
let selectedFaultCandidateIdx = 0;
let lastEditedMetric = 'auto';
let incomingReporterCoords = null;
const excludedNotPassIds = new Set();
let lastActiveScopeKey = '';
let lastKnownLoggedState = false;
let activePacketApplySeq = 0;
let active115KvMode = false;
let lastHandledPktTs = parseInt(safeSessionGet(HANDLED_PKT_SESSION_KEY)|| '0',10)|| 0;
let lastClearedPktTs = 0;
function rawGetFault(key){
const Core = window.PeaCore;
if(Core && typeof Core.rawStorageGet === 'function')return Core.rawStorageGet(key);
return typeof localStorage !== 'undefined'?localStorage.getItem(key):null;
}
function normGrpRaw(raw){
if(typeof window.normalizePeaGroupName === 'function')return window.normalizePeaGroupName(raw)|| '';
let g = String(raw || '').replace(/[\r\n\t]+/g,' ').trim().replace(/\s+/g,' ');
if(!g || g.toLowerCase()=== 'admin' || g.toUpperCase()=== 'ALL' || g === '__ADMIN_ALL__')return '';
if(/[()[\]{}<>\\\/]/.test(g)|| /^\d+$/.test(g))return '';
g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/,'$1.')
.replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/,'$1.')
.replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/,'$1.');
return g.trim();
}
function normGrp(raw){
return normGrpRaw(raw)|| 'กฟส.บึง';
}
function getPinOwnerGroup(pin){
if(pin?.ownerGroup && String(pin.ownerGroup).trim())return normGrp(pin.ownerGroup);
if(pin?.ownerUser && typeof window.getUserGroupName === 'function'){
const g = window.getUserGroupName(pin.ownerUser);
if(g)return normGrp(g);
}
return 'กฟส.บึง';
}
function getCurrentBranchForCalib(){
let curGrp = '';
try{
curGrp =(typeof window.getCurrentUserGroup === 'function'?window.getCurrentUserGroup():'')||
rawGetFault('elec_app_current_group')|| '';
}catch(e){}
return normGrp(curGrp);
}
function getFaultApiUrlForGroup(groupName){
const Core = window.PeaCore;
const cleanGrp = normGrpRaw(groupName);
if(cleanGrp){
if(typeof window.getApiUrlForGroup === 'function'){
const u = String(window.getApiUrlForGroup(cleanGrp)|| '').trim();
if(u)return u;
}
if(typeof Core?.getWorkerUrlForGroupFromCache === 'function'){
const w = String(Core.getWorkerUrlForGroupFromCache(cleanGrp)|| '').trim();
if(w)return w;
}
}
return(
(typeof window.getActiveCloudApiUrl === 'function'?window.getActiveCloudApiUrl(false):'')||
rawGetFault('elec_cloud_user_api_url')||
rawGetFault('elec_cloud_api_url')||
window.CLOUD_API_URL ||
''
).trim();
}
function getFaultAuthPayloadFields(){
const authUser = String(rawGetFault('elec_app_current_user')|| '').trim();
const tokenVal = String(
rawGetFault('elec_app_session_token')||
rawGetFault('elec_app_auth_token')||
rawGetFault('elec_tech_session_token')||
''
).trim();
return{authUser,authToken:tokenVal,sessionToken:tokenVal};
}
function loadCalcPrefs(){
const defaults ={
faultType:'LG',
cableKey:'SAC185',
sourceKey:'SUB_50MVA',
busKv:DEFAULT_BUS_KV,
rfOhm:0,
autoLateral:true,
stationUg:true
};
try{
const legacy = readFaultJsonCached('elec_scada_22kv_fault_calc_prefs_v1',{},true)||{};
const cur = readFaultJsonCached(FAULT_PREF_KEY,{},true)||{};
const merged = Object.assign(defaults,legacy,cur);
if(!PEA_22KV_CABLES[merged.cableKey]|| PEA_22KV_CABLES[merged.cableKey].is115Kv){
merged.cableKey = 'SAC185';
}
merged.faultType = 'LG';
merged.rfOhm = 0;
return merged;
}catch(e){
return defaults;
}
}
function saveCalcPrefs(patch){
try{
const next = Object.assign(loadCalcPrefs(),patch ||{});
delete next.rfOhm;
localStorage.setItem(FAULT_PREF_KEY,JSON.stringify(next));
}catch(e){}
}
function getStationExitUgVector(ugMeters = DEFAULT_STATION_UG_METERS){
const km = Math.max(0,(Number(ugMeters)|| 0)/ 1000);
const ug = PEA_22KV_CABLES.UG240;
return{
km,
meters:Math.round(km * 1000),
r1:ug.r1 * km,
x1:ug.x1 * km,
r0:ug.r0 * km,
x0:ug.x0 * km
};
}
function computeEffectiveStationUgVector(rootPinId,adjGraph,stationUgEnabled = true){
if(!stationUgEnabled)return getStationExitUgVector(0);
const nbs =(adjGraph && rootPinId && adjGraph.get(rootPinId))?adjGraph.get(rootPinId):[];
let explicitUgMeters = 0;
const ugNbs = nbs.filter((nb)=> nb.isExplicitUg);
if(ugNbs.length > 0){
const minGroundKm = Math.min(...ugNbs.map((nb)=> nb.groundKm??nb.lenKm??0));
explicitUgMeters = Math.round(minGroundKm * 1000);
}
const remainMeters = Math.max(0,DEFAULT_STATION_UG_METERS - explicitUgMeters);
return getStationExitUgVector(remainMeters);
}
function loadLocalCalibMap(){
const obj = readFaultJsonCached(FEEDER_CALIB_KEY,{},false);
return(obj && typeof obj === 'object')?obj:{};
}
function mergeCalibMaps(mapA,mapB){
const merged = Object.assign({},mapA ||{});
Object.entries(mapB ||{}).forEach(([k,inc])=>{
if(!k || !inc || typeof inc !== 'object')return;
const ex = merged[k];
const incMs = parseFaultDateMs(inc.updatedAt);
const exMs = ex?parseFaultDateMs(ex.updatedAt):-1;
if(!ex || incMs > exMs ||(incMs === exMs && inc.deleted && !ex.deleted)){
merged[k]= inc;
}
});
return merged;
}
function pullCloudCalibIntoLocal(){
try{
const locMap = JSON.parse(rawGetFault(STORAGE_KEY_TECH_LOC)|| '{}')||{};
const myScope = getCurrentScopeKey();
const myBranch = getCurrentBranchForCalib();
let localMap = loadLocalCalibMap();
let changed = false;
Object.entries(locMap).forEach(([k,v])=>{
if(!k.startsWith(CLOUD_CALIB_PREFIX)|| !v?.calibMap || typeof v.calibMap !== 'object')return;
const shardGrp = normGrpRaw(k.slice(CLOUD_CALIB_PREFIX.length))|| normGrpRaw(v.group)|| 'กฟส.บึง';
if(myScope !== '__ADMIN_ALL__' && shardGrp !== myBranch)return;
const next = mergeCalibMaps(localMap,v.calibMap);
if(JSON.stringify(next)!== JSON.stringify(localMap)){
localMap = next;
changed = true;
}
});
if(changed){
localStorage.setItem(FEEDER_CALIB_KEY,JSON.stringify(localMap));
const srcId = document.getElementById('scadaFaultSourceSelect')?.value || '';
if(srcId && typeof updateCalibBadgeUI === 'function')updateCalibBadgeUI(srcId);
}
return localMap;
}catch(e){
return loadLocalCalibMap();
}
}
const PENDING_CALIB_SYNC_KEY = 'elec_pending_sync_fault_calib_v1';
function readPendingCalibBranches(){
try{
const arr = JSON.parse(rawGetFault(PENDING_CALIB_SYNC_KEY)|| '[]');
return Array.isArray(arr)?arr.filter(Boolean):[];
}catch(e){
return[];
}
}
function markCalibBranchPending(grp){
if(!grp)return;
const set = new Set(readPendingCalibBranches());
set.add(grp);
try{localStorage.setItem(PENDING_CALIB_SYNC_KEY,JSON.stringify(Array.from(set)));}catch(e){}
}
function clearCalibBranchPending(grp){
const next = readPendingCalibBranches().filter((g)=> g !== grp);
try{
if(next.length > 0)localStorage.setItem(PENDING_CALIB_SYNC_KEY,JSON.stringify(next));
else localStorage.removeItem(PENDING_CALIB_SYNC_KEY);
}catch(e){}
}
function isConfirmedCalibGasSuccess(res,json){
if(!res || !res.ok || !json || typeof json !== 'object')return false;
if(json.status === 'error' || json.ok === false || json.busy === true || json.unauthorized === true)return false;
if(json.wrongNode === true || json.skippedBusyRam === true || json.skippedQuota === true || json.patched === false)return false;
return true;
}
async function pushCalibMapToCloud(branchGrp,updatedCalibMap){
const Core = window.PeaCore;
if((typeof window.isViewerRole === 'function' && window.isViewerRole())|| Core?.simSandbox?.active)return false;
const targetGrp = normGrp(branchGrp || getCurrentBranchForCalib());
const regKey = CLOUD_CALIB_PREFIX + targetGrp;
const nowIso = new Date().toISOString();
const sourceMap =(updatedCalibMap && typeof updatedCalibMap === 'object')?updatedCalibMap:loadLocalCalibMap();
const compactCalib ={};
const nowMs = Date.now();
Object.entries(sourceMap ||{}).forEach(([k,rec])=>{
if(!k || !rec || typeof rec !== 'object')return;
const rMs = parseFaultDateMs(rec.updatedAt);
if(rec.deleted && rMs > 0 &&(nowMs - rMs > 35 * 86400000))return;
if(normGrp(rec.ownerGroup || targetGrp)!== targetGrp)return;
compactCalib[k]= rec;
});
const regEntry ={
isSystemRegistry:true,
isSystemShard:true,
username:'',
group:targetGrp,
isOnline:false,
gpsDisabled:true,
lat:null,
lon:null,
calibMap:compactCalib,
updatedAt:nowIso,
lastSeenAt:nowIso
};
try{
const locMap = JSON.parse(rawGetFault(STORAGE_KEY_TECH_LOC)|| '{}')||{};
locMap[regKey]= regEntry;
Core?.unlockCloudWrite?.(20000);
localStorage.setItem(STORAGE_KEY_TECH_LOC,JSON.stringify(locMap));
}catch(e){}
markCalibBranchPending(targetGrp);
const apiUrl = getFaultApiUrlForGroup(targetGrp);
if(!apiUrl || rawGetFault('elec_app_logged_in')!== 'true' || navigator.onLine === false)return false;
try{
Core?.unlockCloudWrite?.(20000);
const bodyStr = JSON.stringify({
...getFaultAuthPayloadFields(),
action:'patchDelta',
group:targetGrp,
_pmDirectShardSync:true,
forceSheetWrite:true,
upsertedJobs:[],
removedJobKeys:[],
techLocDelta:{
id:'TECH_LOC_REGISTRY',
jobType:'tech_loc',
dateTimeSaved:'TECH_LOC_REGISTRY',
techLocations:{[regKey]:regEntry},
_keepBackups:true,
_keepPins:true,
_keepDelPins:true,
_keepAuditLogs:true,
updatedAt:nowIso
}
});
let res = await fetch(apiUrl,{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:bodyStr
});
let json = await res.json().catch(()=> null);
if(json && json.wrongNode && json.targetApiUrl){
res = await fetch(String(json.targetApiUrl).trim(),{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:bodyStr
});
json = await res.json().catch(()=> null);
}
if(isConfirmedCalibGasSuccess(res,json)){
clearCalibBranchPending(targetGrp);
return true;
}
}catch(e){}
return false;
}
async function flushPendingCalibShards(){
if(navigator.onLine === false ||(typeof window.isViewerRole === 'function' && window.isViewerRole())|| window.PeaCore?.simSandbox?.active)return;
const pending = readPendingCalibBranches();
if(!pending.length)return;
const map = loadLocalCalibMap();
for(const grp of pending){
await pushCalibMapToCloud(grp,map);
}
}
if(typeof document !== 'undefined' && typeof window.addEventListener === 'function'){
window.addEventListener('online',()=>{flushPendingCalibShards().catch(()=>{});});
setTimeout(()=>{flushPendingCalibShards().catch(()=>{});},5000);
}
function getSourceCalibRecord(sourcePinId){
if(!sourcePinId)return null;
const map = pullCloudCalibIntoLocal();
const pins = getVisibleScadaPins();
const sp = pins.find((p)=> p.id === sourcePinId);
const ownerGrp = sp?getPinOwnerGroup(sp):getCurrentBranchForCalib();
const makeNameKey =(pinObj)=> pinObj?.name?('NAME::' + ownerGrp + '::' + String(pinObj.name).trim().toUpperCase()):'';
let rec = map[sourcePinId];
let matchedPin = sp || null;
if(!rec){
const nameKey = makeNameKey(sp);
if(nameKey && map[nameKey])rec = map[nameKey];
}
if(!rec && sp){
const sFd = extractPinFeederCode(sp);
if(sFd){
const parentBrk = pins.find((p)=>{
if(!p || p.id === sp.id || !isSubstationBreakerOrSourceNode(p))return false;
if(getPinOwnerGroup(p)!== ownerGrp || extractPinFeederCode(p)!== sFd)return false;
const pRec = map[p.id]|| map[makeNameKey(p)];
return Boolean(pRec && !pRec.deleted && typeof pRec.factor === 'number' && !isNaN(pRec.factor));
});
if(parentBrk){
rec = map[parentBrk.id]|| map[makeNameKey(parentBrk)];
matchedPin = parentBrk;
}
}
}
if(!rec || rec.deleted || typeof rec.factor !== 'number' || isNaN(rec.factor))return null;
return{
factor:Math.max(0.65,Math.min(1.45,rec.factor)),
refName:rec.refName || '',
refAmp:rec.refAmp || 0,
syncedBy:rec.syncedBy || '',
updatedAt:rec.updatedAt || '',
calibPinId:matchedPin?.id || sourcePinId,
inheritedFromName:(matchedPin && sp && matchedPin.id !== sp.id)?(matchedPin.name || ''):''
};
}
function saveSourceCalibRecord(sourcePinId,sourcePinObj,recObjOrNull){
if(!sourcePinId || window.PeaCore?.simSandbox?.active)return;
const ownerGrp = sourcePinObj?getPinOwnerGroup(sourcePinObj):getCurrentBranchForCalib();
const nowIso = new Date().toISOString();
const map = pullCloudCalibIntoLocal();
const nameKey = sourcePinObj?.name?('NAME::' + ownerGrp + '::' + String(sourcePinObj.name).trim().toUpperCase()):'';
const entry = recObjOrNull
?Object.assign({},recObjOrNull,{ownerGroup:ownerGrp,deleted:false,updatedAt:nowIso})
:{ownerGroup:ownerGrp,deleted:true,updatedAt:nowIso};
map[sourcePinId]= entry;
if(nameKey)map[nameKey]= entry;
try{localStorage.setItem(FEEDER_CALIB_KEY,JSON.stringify(map));}catch(e){}
pushCalibMapToCloud(ownerGrp,map);
}
function cMul(ar,ai,br,bi){
return{r:ar * br - ai * bi,i:ar * bi + ai * br};
}
function cDiv(ar,ai,br,bi){
const den = br * br + bi * bi;
if(den < 1e-12)return{r:0,i:0};
return{r:(ar * br + ai * bi)/ den,i:(ai * br - ar * bi)/ den};
}
function normalizeFaultTypeCode(rawPhaseOrType){
const s = String(rawPhaseOrType || '').toUpperCase().trim();
if(!s)return 'LL';
if(s === '3P' || s === 'LL' || s === 'LLG' || s === 'LG')return s;
if(/3\s*เฟส|3\s*P|3\s*Φ|A\s*[-/,]?\s*B\s*[-/,]?\s*C/.test(s))return '3P';
if(/(?:ABG|BCG|CAG|ACG)|(?:A\s*[-/,]\s*B|B\s*[-/,]\s*C|C\s*[-/,]\s*A|A\s*[-/,]\s*C)\s*[-/,]\s*[GN]/.test(s))return 'LLG';
if(/ช็อต\s*2|2\s*เฟส|ระหว่างเฟส|\b(?:AB|BC|CA)\b|(?:^|[^A-Z])(?:A\s*[-/,]\s*B|B\s*[-/,]\s*C|C\s*[-/,]\s*A)(?![A-Z])/.test(s))return 'LL';
if(/ลงดิน|1\s*เฟส|เฟสเดียว|\b(?:EF|AG|BG|CG|AN|BN|CN|EARTH|GROUND)\b|(?:^|[^A-Z])[ABC]\s*[-/,]\s*[GN](?![A-Z])|เฟส\s*[ABC]|(?:^|\s)[ABC](?:\s|$)/.test(s))return 'LG';
return 'LL';
}
function getFaultTypeLabelThai(ft){
if(ft === '3P')return 'ช็อต 3 เฟส (3P)';
if(ft === 'LLG')return '2 เฟสลงดิน (LLG)';
if(ft === 'LG')return 'ลงดิน 1 เฟส (LG)';
return 'ช็อต 2 เฟส (LL)';
}
function calcFaultCurrentAtVector(accVec,faultType,srcBus,rfOhm,busKv = DEFAULT_BUS_KV,calFactor = 1.0){
const vLL =(Number(busKv)>= 18 && Number(busKv)<= 26?Number(busKv):DEFAULT_BUS_KV)* 1000;
const vLN = vLL / Math.sqrt(3);
const scale =(Number(calFactor)>= 0.65 && Number(calFactor)<= 1.45)?Number(calFactor):1.0;
const rf = Math.max(0,Number(rfOhm)|| 0);
const r1 = srcBus.rs1 + accVec.r1;
const x1 = srcBus.xs1 + accVec.x1;
const r0 = srcBus.rs0 + accVec.r0;
const x0 = srcBus.xs0 + accVec.x0;
let rawAmp = 99999;
if(faultType === '3P'){
const z = Math.hypot(r1 + rf,x1);
rawAmp = z > 1e-6?(vLN / z):99999;
}else if(faultType === 'LL'){
const zLoop = Math.hypot(2 * r1 + rf,2 * x1);
rawAmp = zLoop > 1e-6?(vLL / zLoop):99999;
}else if(faultType === 'LLG'){
const r0g = r0 + 3 * rf;
const zSumR = r1 + r0g,zSumI = x1 + x0;
if(zSumR * zSumR + zSumI * zSumI > 1e-10){
const numP = cMul(r1,x1,r0g,x0);
const zp = cDiv(numP.r,numP.i,zSumR,zSumI);
const i1 = cDiv(vLN,0,r1 + zp.r,x1 + zp.i);
const k2 = cDiv(r0g,x0,zSumR,zSumI);
const k0 = cDiv(r1,x1,zSumR,zSumI);
const m2 = cMul(i1.r,i1.i,k2.r,k2.i);
const m0 = cMul(i1.r,i1.i,k0.r,k0.i);
const i2 ={r:-m2.r,i:-m2.i};
const i0 ={r:-m0.r,i:-m0.i};
const SQ3_2 = Math.sqrt(3)/ 2;
const a1 = cMul(-0.5,SQ3_2,i1.r,i1.i);
const a2_1 = cMul(-0.5,-SQ3_2,i1.r,i1.i);
const a_2 = cMul(-0.5,SQ3_2,i2.r,i2.i);
const a2_2 = cMul(-0.5,-SQ3_2,i2.r,i2.i);
const ibR = a2_1.r + a_2.r + i0.r,ibI = a2_1.i + a_2.i + i0.i;
const icR = a1.r + a2_2.r + i0.r,icI = a1.i + a2_2.i + i0.i;
rawAmp = Math.max(Math.hypot(ibR,ibI),Math.hypot(icR,icI));
}
}else{
const zLg = Math.hypot(2 * r1 + r0 + 3 * rf,2 * x1 + x0);
rawAmp = zLg > 1e-6?((3 * vLN)/ zLg):99999;
}
return rawAmp * scale;
}
function solveUniformDistanceKmFromAmp(ampVal,faultType,cableKey,sourceKey,rfOhm,baseLineVec = null,busKv = DEFAULT_BUS_KV,calFactor = 1.0){
const I = parseFloat(ampVal);
if(isNaN(I)|| I <= 0)return{error:'กรุณาระบุกระแสฟอลต์ (แอมป์) ให้มากกว่า 0'};
const cab = PEA_22KV_CABLES[cableKey]|| PEA_22KV_CABLES.SAC185;
const src = PEA_SOURCE_BUS_PRESETS[sourceKey]|| PEA_SOURCE_BUS_PRESETS.SUB_50MVA;
const bv = baseLineVec ||{r1:0,x1:0,r0:0,x0:0};
const iAtZero = calcFaultCurrentAtVector(bv,faultType,src,rfOhm,busKv,calFactor);
const maxPossibleAmp = Math.round(iAtZero);
if(I >= iAtZero)return{km:0.03,clampedNearBus:true,maxPossibleAmp};
let lo = 0,hi = 150;
for(let iter = 0;iter < 32;iter++){
const mid =(lo + hi)/ 2;
const vec ={
r1:bv.r1 + cab.r1 * mid,x1:bv.x1 + cab.x1 * mid,
r0:bv.r0 + cab.r0 * mid,x0:bv.x0 + cab.x0 * mid
};
if(calcFaultCurrentAtVector(vec,faultType,src,rfOhm,busKv,calFactor)> I)lo = mid;
else hi = mid;
}
return{km:Number(Math.max(0.03,(lo + hi)/ 2).toFixed(2)),clampedNearBus:false,maxPossibleAmp};
}
function estimateImpliedRfOhm(accVecAtPoint,measuredAmp,faultType,srcBus,busKv,calFactor){
if(!measuredAmp || measuredAmp <= 0 || !accVecAtPoint)return null;
const iZeroRf = calcFaultCurrentAtVector(accVecAtPoint,faultType,srcBus,0,busKv,calFactor);
if(measuredAmp >= iZeroRf * 0.96)return 0;
let lo = 0,hi = 80;
for(let i = 0;i < 26;i++){
const mid =(lo + hi)/ 2;
if(calcFaultCurrentAtVector(accVecAtPoint,faultType,srcBus,mid,busKv,calFactor)> measuredAmp)lo = mid;
else hi = mid;
}
return Number(((lo + hi)/ 2).toFixed(1));
}
function injectFaultLocatorStyles(){
if(document.getElementById('peaScadaFaultLocatorCss')|| !document.head)return;
const st = document.createElement('style');
st.id = 'peaScadaFaultLocatorCss';
st.textContent = `
            @keyframes peaFaultTargetPulse { 0% { transform: scale(0.85); opacity: 0.95; } 70%, 100% { transform: scale(1.6); opacity: 0; } }
            #labeledInteractiveMap.scada-draw-cursor .leaflet-scadaFaultLocatorPane-pane *,
            #labeledInteractiveMap.scada-move-wire-active .leaflet-scadaFaultLocatorPane-pane *,
            #labeledInteractiveMap.scada-move-pin-active .leaflet-scadaFaultLocatorPane-pane * { pointer-events: none !important; }
            #labeledInteractiveMap.pea-calib-pick-cursor,
            #labeledInteractiveMap.pea-calib-pick-cursor * { cursor: crosshair !important; }
            #labeledInteractiveMap.pea-calib-pick-cursor .leaflet-scadaUnifiedLinesPane-pane *,
            #labeledInteractiveMap.pea-calib-pick-cursor .leaflet-marker-pane *,
            #labeledInteractiveMap.pea-calib-pick-cursor .leaflet-scadaFaultLocatorPane-pane * { pointer-events: none !important; }
            body.role-viewer-readonly .fault-calib-write-only,
            body.scada-sim-active .fault-calib-write-only { display: none !important; }
        `;
document.head.appendChild(st);
}
function attachMapInstance(mapObj){
const container = mapObj?.getContainer?.();
if(!mapObj || container?.id !== 'labeledInteractiveMap')return false;
if(capturedMap === mapObj && faultLayerGroup && capturedMap.hasLayer?.(faultLayerGroup))return true;
capturedMap = mapObj;
if(!capturedMap.getPane('scadaFaultLocatorPane')){
const p = capturedMap.createPane('scadaFaultLocatorPane');
p.style.zIndex = '635';
}
faultLayerGroup = L.layerGroup().addTo(capturedMap);
if(typeof checkPendingFaultPacket === 'function')checkPendingFaultPacket();
return true;
}
function tryDiscoverExistingMap(){
if(capturedMap && capturedMap.getContainer?.()?.isConnected)return true;
for(const m of[window.labeledMap,window.scadaMap,window.equipMap,window.__labeledLeafletMap]){
if(attachMapInstance(m))return true;
}
const el = document.getElementById('labeledInteractiveMap');
if(el){
for(const k of Object.keys(el)){
const v = el[k];
if(v && typeof v.createPane === 'function' && typeof v.getContainer === 'function' && attachMapInstance(v))return true;
}
}
return false;
}
function hookLeafletInstance(){
if(typeof window.L === 'undefined' || !L.Map)return;
if(!L.Map.__peaFaultHooked){
L.Map.__peaFaultHooked = true;
L.Map.addInitHook(function(){setTimeout(()=> attachMapInstance(this),0);});
['invalidateSize','setView','fitBounds'].forEach((fn)=>{
const orig = L.Map.prototype[fn];
if(typeof orig !== 'function' || orig.__peaFaultWrapped)return;
const wrapped = function(){attachMapInstance(this);return orig.apply(this,arguments);};
wrapped.__peaFaultWrapped = true;
L.Map.prototype[fn]= wrapped;
});
}
tryDiscoverExistingMap();
}
hookLeafletInstance();
function haversineKm(lat1,lon1,lat2,lon2){
if(typeof window.calcHaversineKm === 'function')return window.calcHaversineKm(lat1,lon1,lat2,lon2);
const R = 6371.0088,toRad = Math.PI / 180;
const dLat =(lat2 - lat1)* toRad,dLon =(lon2 - lon1)* toRad;
const a = Math.sin(dLat / 2)** 2 + Math.cos(lat1 * toRad)* Math.cos(lat2 * toRad)* Math.sin(dLon / 2)** 2;
return 2 * R * Math.asin(Math.min(1,Math.sqrt(a)));
}
function copyTextReliableWithFeedback(text,toastMsg,btnEl = null){
const showDone =()=>{
window.showToast?.(toastMsg);
if(btnEl && btnEl.tagName === 'BUTTON'){
if(!btnEl.dataset.origLabel)btnEl.dataset.origLabel = btnEl.innerHTML;
btnEl.innerHTML = '✅ คัดลอกแล้ว!';
clearTimeout(btnEl.__copyFeedbackTimer);
btnEl.__copyFeedbackTimer = setTimeout(()=>{
if(btnEl.dataset.origLabel)btnEl.innerHTML = btnEl.dataset.origLabel;
},1700);
}
};
const legacyExecCopy =()=>{
const ta = document.createElement('textarea');
ta.value = text;
ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
document.body.appendChild(ta);
ta.focus();
ta.select();
try{
document.execCommand('copy');
showDone();
}catch(e){
window.showToast?.('⚠️ คัดลอกอัตโนมัติไม่สำเร็จ กรุณาลองอีกครั้ง');
}
document.body.removeChild(ta);
};
if(navigator.clipboard && window.isSecureContext){
navigator.clipboard.writeText(text).then(showDone).catch(legacyExecCopy);
}else{
legacyExecCopy();
}
}
function openFaultLineShareSafe(text){
if(typeof window.openPeaLineShareSmart === 'function' && window.openPeaLineShareSmart(text))return;
const lineUrl = 'https://line.me/R/share?text=' + encodeURIComponent(text);
const win = window.open(lineUrl,'_blank');
if(win){try{win.opener = null;}catch(e){}}
if(!win && !window.PeaCore?.isEmbeddedIframe)window.location.href = lineUrl;
}
function openFaultStreetView(lat,lon){
const la = Number(lat),lo = Number(lon);
if(isNaN(la)|| isNaN(lo))return;
const svUrl = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${la.toFixed(6)},${lo.toFixed(6)}`;
window.open(svUrl,'_blank','noopener,noreferrer');
}
function getCurrentScopeKey(){
let curGrp = '';
try{
curGrp =(typeof window.getCurrentUserGroup === 'function'?window.getCurrentUserGroup():'')||
rawGetFault('elec_app_current_group')|| '';
}catch(e){}
const cleanGrp = normGrpRaw(curGrp);
const isAdminAll = typeof window.isCurrentUserAdmin === 'function' && window.isCurrentUserAdmin()&& !cleanGrp;
return isAdminAll?'__ADMIN_ALL__':(cleanGrp || 'กฟส.บึง');
}
function getVisibleScadaPins(){
const Core = window.PeaCore;
let rawPins =[],delMap ={};
try{rawPins = JSON.parse(rawGetFault(STORAGE_KEY_LABELS)|| '[]');}catch(e){}
try{
const delRaw = rawGetFault(STORAGE_KEY_DELETED);
delMap = JSON.parse(delRaw || '{}');
}catch(e){}
const scopeKey = getCurrentScopeKey();
const filterScoped =(list)=>(Array.isArray(list)?list:[]).filter((p)=>{
if(!p?.id || isNaN(parseFloat(p.lat))|| isNaN(parseFloat(p.lon)))return false;
const delIso = delMap[p.id]|| Core?.ramIndex?.delPinsObj?.[p.id];
if(delIso){
const delMs = parseFaultDateMs(delIso);
const pinMs = parseFaultDateMs(p.updatedAt);
if(delMs <= 0 || pinMs <= delMs)return false;
}
if(scopeKey === '__ADMIN_ALL__')return true;
return getPinOwnerGroup(p)=== scopeKey;
});
if(Core?.simSandbox?.active && Core.simSandbox.workingJson){
try{
const simScoped = filterScoped(JSON.parse(Core.simSandbox.workingJson || '[]'));
if(simScoped.length > 0)return simScoped;
}catch(e){}
}
const realScoped = filterScoped(rawPins);
if(realScoped.length > 0)return realScoped;
return[];
}
function isNodeTTap(pin,allPins){
if(!pin)return false;
const explicitType = pin.scadaNode?.t;
if(explicitType && explicitType !== 'TAP' && explicitType !== 'PIN')return false;
if(explicitType === 'TAP' || pin.isTTap === true)return true;
if(/^(?:•\s*)?t-tap\b|จุดแทป|แทปสาย|แทปกลางสาย|หมุดแทป/i.test(`${pin.name || ''} ${pin.note || ''}`))return true;
if(Array.isArray(pin.scadaLines)&& pin.scadaLines.some((l)=> l &&(l._ttapTrunk || l._ttapFromId)))return true;
return Array.isArray(allPins)&& allPins.some((p)=> p && p.id !== pin.id && Array.isArray(p.scadaLines)&& p.scadaLines.some((l)=> l && l.to === pin.id && l._ttapId));
}
function extractPinFeederCode(pin){
if(!pin)return '';
const explicitFd = String(pin.scadaNode?.fd || '').trim().replace(/\s+/g,'').toUpperCase();
if(explicitFd && !/^[-–—]+$/.test(explicitFd)&& explicitFd !== 'N/A' && explicitFd !== 'NA' && explicitFd !== 'NONE' && explicitFd !== 'NULL' && explicitFd !== 'ALL'){
const mExp = explicitFd.match(/\b([A-Z]{2,4}\d{1,2})\b/);
return mExp?mExp[1]:explicitFd;
}
const m = String(pin.name || '').trim().match(/\b([A-Z]{2,4}\d{1,2})(?:S|VS|VSC|RC|CB|VB|DF|F|-)/i);
return m?m[1].toUpperCase():'';
}
function isSubstationBreakerOrSourceNode(pin){
if(!pin)return false;
const eqT = String(pin.scadaNode?.t || 'PIN').toUpperCase();
if(eqT === 'CB' || eqT === 'RC' || eqT === 'GEN')return true;
const nm = String(pin.name || '').trim();
if(/\(\s*(?:CB|RC)\b/i.test(nm))return true;
return false;
}
function detectSubstationBusbarHubIds(pins,pinMap,fullPhysAdj){
const hubIds = new Set();
pins.forEach((p)=>{
if(!p)return;
const eqT = String(p.scadaNode?.t || 'PIN').toUpperCase();
if(eqT === 'GEN' || /^(?:สฟฟ\.?|สถานีไฟฟ้า)|busbar|\bbus\b/i.test(String(p.name || '').trim())){
hubIds.add(p.id);
return;
}
if(isSubstationBreakerOrSourceNode(p))return;
const nbs = fullPhysAdj.get(p.id)||[];
if(nbs.length < 2)return;
const connectedBreakerFeeders = new Set();
let breakerCount = 0;
nbs.forEach((nb)=>{
if((nb.groundKm??nb.lenKm)> 0.65)return;
const nbP = pinMap.get(nb.toId);
if(nbP && isSubstationBreakerOrSourceNode(nbP)){
breakerCount++;
connectedBreakerFeeders.add(`${getPinOwnerGroup(nbP)}::${extractPinFeederCode(nbP)|| nbP.id}`);
}
});
if(breakerCount >= 2 && connectedBreakerFeeders.size >= 2){
hubIds.add(p.id);
}
});
return hubIds;
}
function detectTrueFeederRootIds(pins,pinMap,fullPhysAdj,busbarHubIds){
const trueRoots = new Set();
const hubs = busbarHubIds || new Set();
const byBranchFeeder = new Map();
const allBreakers = pins.filter((p)=> p && isSubstationBreakerOrSourceNode(p)&& String(p.scadaNode?.t || '').toUpperCase()!== 'GEN');
const isClearlyMidLinePoleRecloser =(p)=>{
if(!p || hubs.has(p.id))return false;
const eqT = String(p.scadaNode?.t || 'PIN').toUpperCase();
if(eqT === 'GEN')return false;
const nm = String(p.name || '').trim();
if(/^(?:สฟฟ\.?|สถานีไฟฟ้า)|substation/i.test(nm))return false;
const isExplicitCb =(eqT === 'CB' && !/VS-|RC-/i.test(nm))||
/\(\s*CB\b|\b[A-Z]{2,4}\d{0,2}(?:CB|F)-?0*\d+\b/i.test(nm);
if(isExplicitCb)return false;
const nbs = fullPhysAdj.get(p.id)||[];
if(nbs.length < 2)return false;
if(nbs.some((nb)=> hubs.has(nb.toId)&&(nb.groundKm??nb.lenKm??0)<= 0.85))return false;
const pGrp = getPinOwnerGroup(p);
const pFd = extractPinFeederCode(p);
const nearStationCluster = allBreakers.some((other)=>{
if(other.id === p.id || getPinOwnerGroup(other)!== pGrp)return false;
if(pFd && extractPinFeederCode(other)=== pFd)return false;
return haversineKm(Number(p.lat),Number(p.lon),Number(other.lat),Number(other.lon))<= 0.65;
});
return !nearStationCluster;
};
pins.forEach((p)=>{
if(!p)return;
if(hubs.has(p.id)){
trueRoots.add(p.id);
return;
}
if(!isSubstationBreakerOrSourceNode(p))return;
const eqT = String(p.scadaNode?.t || 'PIN').toUpperCase();
if(eqT === 'GEN'){
trueRoots.add(p.id);
return;
}
const fd = extractPinFeederCode(p);
if(!fd){
if(!isClearlyMidLinePoleRecloser(p))trueRoots.add(p.id);
return;
}
const bfKey = `${getPinOwnerGroup(p)}::${fd}`;
if(!byBranchFeeder.has(bfKey))byBranchFeeder.set(bfKey,[]);
byBranchFeeder.get(bfKey).push(p);
});
byBranchFeeder.forEach((groupPins)=>{
if(groupPins.length === 1){
if(!isClearlyMidLinePoleRecloser(groupPins[0]))trueRoots.add(groupPins[0].id);
return;
}
const groupPinIdSet = new Set(groupPins.map((p)=> p.id));
const assigned = new Set();
const components =[];
groupPins.forEach((startPin)=>{
if(assigned.has(startPin.id))return;
const startNbs = fullPhysAdj.get(startPin.id)||[];
if(startNbs.length === 0){
assigned.add(startPin.id);
components.push([startPin]);
return;
}
const compMembers =[];
const vis = new Set([startPin.id]);
const q =[startPin.id];
const srcFd = extractPinFeederCode(startPin);
const srcGrp = getPinOwnerGroup(startPin);
while(q.length > 0){
const cur = q.shift();
if(groupPinIdSet.has(cur)&& !assigned.has(cur)){
assigned.add(cur);
const memberPin = pinMap.get(cur);
if(memberPin)compMembers.push(memberPin);
}
(fullPhysAdj.get(cur)||[]).forEach((nb)=>{
if(vis.has(nb.toId)|| hubs.has(nb.toId))return;
const nbP = pinMap.get(nb.toId);
if(!nbP || getPinOwnerGroup(nbP)!== srcGrp)return;
if(isSubstationBreakerOrSourceNode(nbP)){
const nbFd = extractPinFeederCode(nbP);
if(nbFd && srcFd && nbFd !== srcFd)return;
}
vis.add(nb.toId);
q.push(nb.toId);
});
}
if(compMembers.length > 0)components.push(compMembers);
});
const wiredComps = components.filter((c)=> c.some((p)=>(fullPhysAdj.get(p.id)||[]).length > 0));
const targetComps = wiredComps.length > 0?wiredComps:[groupPins];
targetComps.forEach((compPins)=>{
if(compPins.length === 1){
if(!isClearlyMidLinePoleRecloser(compPins[0]))trueRoots.add(compPins[0].id);
return;
}
const scored = compPins.map((p)=>{
const pGrp = getPinOwnerGroup(p);
const pFd = extractPinFeederCode(p);
const nbs = fullPhysAdj.get(p.id)||[];
const deg = nbs.length;
if(deg === 0)return{p,score:-100,minClusterDist:999,deg:99};
const nearHub = nbs.some((nb)=> hubs.has(nb.toId)&&(nb.groundKm??nb.lenKm??0)<= 0.85);
let minClusterDist = 999;
allBreakers.forEach((other)=>{
if(other.id === p.id || getPinOwnerGroup(other)!== pGrp)return;
if(extractPinFeederCode(other)=== pFd)return;
const d = haversineKm(Number(p.lat),Number(p.lon),Number(other.lat),Number(other.lon));
if(d < minClusterDist)minClusterDist = d;
});
const nearStationCluster = minClusterDist <= 0.65;
const isTrueEndTerminal = deg === 1;
const isOpenSw = String(p.scadaNode?.st || 'C').toUpperCase()=== 'O';
const nm = String(p.name || '');
const isExplicitCb =(String(p.scadaNode?.t || '').toUpperCase()=== 'CB' && !/VS-|RC-/i.test(nm))||
/\(\s*CB\b|\b[A-Z]{2,4}\d{0,2}(?:CB|F)-?0*\d+\b/i.test(nm);
const score =
(nearHub?40:0)+
(isTrueEndTerminal?25:0)+
(nearStationCluster?15:0)+
(isExplicitCb?8:0)-
(isOpenSw?12:0);
return{p,score,minClusterDist,deg};
});
scored.sort((a,b)=>
(b.score - a.score)||
(a.minClusterDist - b.minClusterDist)||
(a.deg - b.deg)||
String(a.p.name || '').localeCompare(String(b.p.name || ''),'th')
);
trueRoots.add(scored[0].p.id);
});
});
return trueRoots;
}
function resolveBranchFeederCode(hubId,firstNextId,edgeFd,pinMap,adj){
const explicit = String(edgeFd || '').trim().replace(/\s+/g,'').toUpperCase();
const mExp = explicit.match(/\b([A-Z]{2,4}\d{1,2})\b/);
if(mExp)return mExp[1];
const vis = new Set([hubId,firstNextId]);
const q =[{id:firstNextId,depth:0}];
while(q.length > 0){
const{id,depth}= q.shift();
const p = pinMap.get(id);
const pFd = extractPinFeederCode(p);
if(pFd)return pFd;
if(depth >= 8)continue;
for(const nb of(adj.get(id)||[])){
if(vis.has(nb.toId))continue;
vis.add(nb.toId);
const nbEdgeFd = String(nb.fd || '').trim().replace(/\s+/g,'').toUpperCase();
const mNb = nbEdgeFd.match(/\b([A-Z]{2,4}\d{1,2})\b/);
if(mNb)return mNb[1];
q.push({id:nb.toId,depth:depth + 1});
}
}
return '';
}
function buildTransitHubsAndFeederGate(sourcePinId,pinMap,adj,busbarHubIds){
const transitHubIds = new Set();
const blockedHubExitPairs = new Set();
const srcPin = pinMap.get(sourcePinId);
if(!srcPin || !adj.has(sourcePinId))return{transitHubIds,blockedHubExitPairs};
const hubs = busbarHubIds || new Set();
if(hubs.has(sourcePinId))transitHubIds.add(sourcePinId);
const isHubOrSource =(id)=>{
const p = pinMap.get(id);
return hubs.has(id)|| isSubstationBreakerOrSourceNode(p);
};
const startNbs = adj.get(sourcePinId)||[];
const hasDirectNonHubExit = startNbs.some((nb)=> !isHubOrSource(nb.toId));
const srcFd = extractPinFeederCode(srcPin);
if(!hasDirectNonHubExit){
const q =[{id:sourcePinId,distKm:0}];
const vis = new Set([sourcePinId]);
while(q.length > 0){
const cur = q.shift();
(adj.get(cur.id)||[]).forEach((nb)=>{
if(vis.has(nb.toId))return;
const nextDist = cur.distKm +(nb.groundKm??nb.lenKm??0);
const nbPin = pinMap.get(nb.toId);
const nbFd = extractPinFeederCode(nbPin);
const sameOrNeutralFd = !nbFd || !srcFd || nbFd === srcFd;
if(nextDist <= 0.85 &&(hubs.has(nb.toId)||(isSubstationBreakerOrSourceNode(nbPin)&& sameOrNeutralFd))){
vis.add(nb.toId);
transitHubIds.add(nb.toId);
q.push({id:nb.toId,distKm:nextDist});
}
});
}
if(transitHubIds.size === 0){
startNbs.forEach((nb)=>{
if((nb.groundKm??nb.lenKm??0)<= 0.5 && isHubOrSource(nb.toId)){
transitHubIds.add(nb.toId);
}
});
}
}
if(srcFd && transitHubIds.size > 0){
transitHubIds.forEach((hubId)=>{
const outEdges =(adj.get(hubId)||[]).filter((nb)=>{
if(nb.toId === sourcePinId || transitHubIds.has(nb.toId))return false;
return !isSubstationBreakerOrSourceNode(pinMap.get(nb.toId));
});
const tagged = outEdges.map((nb)=>({
toId:nb.toId,
fd:resolveBranchFeederCode(hubId,nb.toId,nb.fd,pinMap,adj)
}));
const hasOwnFeederExit = tagged.some((x)=> x.fd === srcFd);
if(hasOwnFeederExit){
tagged.forEach((x)=>{
if(x.fd && x.fd !== srcFd){
blockedHubExitPairs.add(`${hubId}__${x.toId}`);
}
});
}
});
}
return{transitHubIds,blockedHubExitPairs};
}
function parseExplicitEdgeCable(edgeObj){
if(!edgeObj)return null;
if(edgeObj.cb){
const cbKey = String(edgeObj.cb).trim().toUpperCase();
if(PEA_22KV_CABLES[cbKey])return PEA_22KV_CABLES[cbKey];
}
if(window.PeaGridOpsCore?.resolveEdgeConductorCode){
const coreCode = window.PeaGridOpsCore.resolveEdgeConductorCode(edgeObj);
return(coreCode && PEA_22KV_CABLES[coreCode])?PEA_22KV_CABLES[coreCode]:null;
}
if(edgeObj.st === 'ug')return PEA_22KV_CABLES.UG240;
const rawLb = String(edgeObj.lb || '').trim();
if(!rawLb)return null;
const hasCableHint = /^(?:35|50|95|120|185|240|380|400)$/i.test(rawLb)
|| /(?:SAC|AAC|AAAC|ACSR|MCM|XLPE|PIC|UG|ตร\.?\s*มม|SQ\.?\s*MM|MM2|แกนเหล็ก|สายส่ง|สายไฟ|สายเมน|สายกิ่ง|สายซอย|สายเปลือย|สายหุ้ม|เคเบิล|ใต้ดิน|มุดดิน|RISER)/i.test(rawLb);
if(!hasCableHint)return null;
const lb = rawLb.toUpperCase();
const isAcsr = /ACSR|แกนเหล็ก/.test(lb);
const isBare = /AAC|AAAC|เปลือย/.test(lb);
const isUgWord = /UG|XLPE|เคเบิล|ใต้ดิน|มุดดิน|RISER/.test(lb);
const hasExplicitConductorContext =(numStr)=>{
if(lb === numStr)return true;
const blockedAfterRe = new RegExp(`(?:^|[^0-9])${numStr}\\s*(?:KVA|KV|MVA|KW|MW|VOLT|V(?![A-Z])|AMP|A(?![A-Z])|OHM|Ω|\\\/\\s*220|\\\/\\s*230|เมตร|กม\\.|KM|ม\\.(?!ม)|M(?![A-Z0-9]))`,'i');
if(blockedAfterRe.test(lb))return false;
const blockedBeforeRe = new RegExp(`(?:หม้อแปลง|TR|เสา|ซอย|หมู่|บ้าน|เลขที่|ทางหลวง|ถนน|กม\\.?|KM|เบรกเกอร์|ฟิวส์|FUSE|CT|PT)\\s*[-#:/.]?\\s*${numStr}(?![0-9])`,'i');
if(blockedBeforeRe.test(lb))return false;
return /(?:AAC|AAAC|ACSR|SAC|XLPE|UG|115\s*KV|ตร\.?\s*มม|SQ\.?\s*MM|MM2|แกนเหล็ก|สายส่ง|สายเปลือย|สายหุ้ม|เคเบิล|ใต้ดิน)/.test(lb);
};
if(/(?:^|[^0-9])380(?![0-9])/.test(lb)&& hasExplicitConductorContext('380'))return PEA_22KV_CABLES.ACSR380;
if((/(?:^|[^0-9])400(?![0-9])/.test(lb)&& hasExplicitConductorContext('400'))||(/(?:^|[^0-9])795(?![0-9])/.test(lb)&& /MCM/.test(lb))){
return isUgWord?PEA_22KV_CABLES.UG400_115:(isAcsr?PEA_22KV_CABLES.ACSR380:PEA_22KV_CABLES.AAC400);
}
if((/(?:^|[^0-9])240(?![0-9])/.test(lb)&& isAcsr)||(/(?:^|[^0-9])477(?![0-9])/.test(lb)&& /MCM/.test(lb))){
return PEA_22KV_CABLES.ACSR240;
}
if(isUgWord || /(?:^|[^0-9])240(?![0-9])/.test(lb))return PEA_22KV_CABLES.UG240;
if(/(?:^|[^0-9])35(?![0-9])/.test(lb))return PEA_22KV_CABLES.SAC35;
if(/(?:^|[^0-9])50(?![0-9])/.test(lb))return isBare?PEA_22KV_CABLES.AAC50:PEA_22KV_CABLES.SAC50;
if(/(?:^|[^0-9])95(?![0-9])/.test(lb))return isBare?PEA_22KV_CABLES.AAC95:PEA_22KV_CABLES.SAC95;
if(/(?:^|[^0-9])120(?![0-9])/.test(lb))return PEA_22KV_CABLES.SAC120;
if(/(?:^|[^0-9])185(?![0-9])/.test(lb))return isBare?PEA_22KV_CABLES.AAC185:PEA_22KV_CABLES.SAC185;
return null;
}
function buildCanonicalGeomSig(pts,idA,idB,fdStr){
const orderedPts = idA <= idB?pts:[...pts].reverse();
const geom = orderedPts.map((pt)=> `${pt[0].toFixed(5)},${pt[1].toFixed(5)}`).join(';');
return `${idA <= idB?`${idA}__${idB}`:`${idB}__${idA}`}|${String(fdStr || '').toUpperCase()}|${geom}`;
}
function countPhaseMaskBitsLocal(mask){
const m = Number(mask??7)& 7;
return((m >> 2)& 1)+((m >> 1)& 1)+(m & 1);
}
function computeRelayLoopReactanceRatio(cab,refCab,relayFaultType = 'LL'){
const c = cab || PEA_22KV_CABLES.SAC185;
const r = refCab || PEA_22KV_CABLES.SAC185;
if(String(relayFaultType || '').toUpperCase()=== 'LG'){
const cLoop = 2 *(c.x1 || 0.345)+(c.x0 || 1.560);
const rLoop = 2 *(r.x1 || 0.345)+(r.x0 || 1.560);
return cLoop / Math.max(0.05,rLoop);
}
return(c.x1 || 0.345)/ Math.max(0.05,r.x1 || 0.345);
}
function inferAutomaticLateralProfiles(pins,pinMap,rawEdges,defaultCableKey,autoLateralEnabled,relayFaultType = 'LL'){
const fallbackCab = PEA_22KV_CABLES[defaultCableKey]|| PEA_22KV_CABLES.SAC185;
if(!autoLateralEnabled){
rawEdges.forEach((re)=>{
re.cabProf = re.explicitCab || fallbackCab;
re.isAutoLateral = false;
re.behindDf = Boolean(pinMap.get(re.uId)?.scadaNode?.t === 'DF' || pinMap.get(re.vId)?.scadaNode?.t === 'DF');
re.slackFactor = re.cabProf.isUg?UG_SLACK_FACTOR:OVERHEAD_SAG_FACTOR;
re.elecLenKm = re.groundLenKm * re.slackFactor;
re.x1Ratio = computeRelayLoopReactanceRatio(re.cabProf,fallbackCab,relayFaultType);
re.relayLenKm = re.elecLenKm * re.x1Ratio;
});
return;
}
const deg = new Map(),inc = new Map();
pins.forEach((p)=>{deg.set(p.id,0);inc.set(p.id,[]);});
rawEdges.forEach((re,idx)=>{
deg.set(re.uId,(deg.get(re.uId)|| 0)+ 1);
deg.set(re.vId,(deg.get(re.vId)|| 0)+ 1);
inc.get(re.uId).push({idx,nb:re.vId});
inc.get(re.vId).push({idx,nb:re.uId});
});
const peeledNode = new Set(),peeledEdge = new Set(),leafQ =[];
pins.forEach((p)=>{
const t = p.scadaNode?.t || 'PIN';
if((deg.get(p.id)|| 0)<= 1 && !MAIN_TRUNK_ANCHOR_TYPES.has(t))leafQ.push(p.id);
});
const curDeg = new Map(deg);
while(leafQ.length > 0){
const lid = leafQ.shift();
if(peeledNode.has(lid))continue;
const lPin = pinMap.get(lid);
if(MAIN_TRUNK_ANCHOR_TYPES.has(lPin?.scadaNode?.t || 'PIN'))continue;
peeledNode.add(lid);
(inc.get(lid)||[]).forEach(({idx,nb})=>{
if(peeledEdge.has(idx))return;
peeledEdge.add(idx);
const nd =(curDeg.get(nb)|| 1)- 1;
curDeg.set(nb,nd);
const nbPin = pinMap.get(nb);
if(nd <= 1 && !MAIN_TRUNK_ANCHOR_TYPES.has(nbPin?.scadaNode?.t || 'PIN'))leafQ.push(nb);
});
}
const rootSeeds = pins.filter((p)=> !peeledNode.has(p.id)|| isSubstationBreakerOrSourceNode(p)).map((p)=> p.id);
const vis = new Set(rootSeeds),q =[...rootSeeds];
const treeChildren = new Map(),behindDfNode = new Set();
pins.forEach((p)=>{
treeChildren.set(p.id,[]);
if(p.scadaNode?.t === 'DF')behindDfNode.add(p.id);
});
const bfsOrder =[];
while(q.length > 0){
const u = q.shift();
bfsOrder.push(u);
(inc.get(u)||[]).forEach(({idx,nb})=>{
if(!peeledEdge.has(idx)|| vis.has(nb))return;
vis.add(nb);
if(behindDfNode.has(u)|| pinMap.get(nb)?.scadaNode?.t === 'DF')behindDfNode.add(nb);
treeChildren.get(u).push({idx,child:nb});
q.push(nb);
});
}
const maxSubtreeKm = new Map();
for(let i = bfsOrder.length - 1;i >= 0;i--){
const u = bfsOrder[i];
let best = 0;
(treeChildren.get(u)||[]).forEach(({idx,child})=>{
const d = rawEdges[idx].groundLenKm +(maxSubtreeKm.get(child)|| 0);
if(d > best)best = d;
});
maxSubtreeKm.set(u,best);
}
const busHubPreview = new Set();
pins.forEach((p)=>{
if((deg.get(p.id)|| 0)>= 3){
let brkCnt = 0;
(inc.get(p.id)||[]).forEach(({nb})=>{if(isSubstationBreakerOrSourceNode(pinMap.get(nb)))brkCnt++;});
if(brkCnt >= 2)busHubPreview.add(p.id);
}
});
const lateralEdgeAuto = new Map();
bfsOrder.forEach((u)=>{
const children = treeChildren.get(u)||[];
if(!children.length)return;
const uPin = pinMap.get(u);
const uIsStationOrRc = isSubstationBreakerOrSourceNode(uPin)|| busHubPreview.has(u);
const uIsJunction = !uIsStationOrRc &&((deg.get(u)|| 0)>= 3 || isNodeTTap(uPin,pins));
let longestChildIdx = -1,longestReach = -1;
children.forEach(({idx,child})=>{
const r = rawEdges[idx].groundLenKm +(maxSubtreeKm.get(child)|| 0);
if(r > longestReach){longestReach = r;longestChildIdx = idx;}
});
children.forEach(({idx,child})=>{
const re = rawEdges[idx];
const childPin = pinMap.get(child);
const spurTotalKm = re.groundLenKm +(maxSubtreeKm.get(child)|| 0);
const isDfBranch = behindDfNode.has(u)|| uPin?.scadaNode?.t === 'DF' || childPin?.scadaNode?.t === 'DF';
const uHasTrunkOut = Array.isArray(uPin?.scadaLines)&& uPin.scadaLines.some((l)=> l && l._ttapTrunk);
const isExplicitTap = Boolean((re.edge?._ttapTap ||(isNodeTTap(uPin,pins)&& uHasTrunkOut && !re.edge?._ttapId))&& !re.edge?._ttapTrunk);
const isShortSideSpur = uIsJunction &&(idx !== longestChildIdx || isExplicitTap)&& !re.edge?._ttapTrunk && spurTotalKm <= 2.3;
const phBits = countPhaseMaskBitsLocal(re.phaseMask);
const isSubPhaseTap = !re.edge?._ttapTrunk &&(phBits === 1 || phBits === 2);
if(re.explicitCab && !re.edge?._ttapTrunk &&(isDfBranch || uIsJunction || isExplicitTap || isSubPhaseTap)){
const subQ =[{node:child,inheritedProf:re.explicitCab}];
while(subQ.length > 0){
const{node:cur,inheritedProf}= subQ.shift();
(treeChildren.get(cur)||[]).forEach((sc)=>{
const childEdgeRec = rawEdges[sc.idx];
const nextProf = childEdgeRec?.explicitCab || inheritedProf;
if(!childEdgeRec?.explicitCab)lateralEdgeAuto.set(sc.idx,inheritedProf);
subQ.push({node:sc.child,inheritedProf:nextProf});
});
}
}else if(isDfBranch || isShortSideSpur || isSubPhaseTap){
const autoProf =(phBits === 1)
?(spurTotalKm <= 2.5?PEA_22KV_CABLES.SAC50:PEA_22KV_CABLES.SAC95)
:(spurTotalKm <= 1.35?PEA_22KV_CABLES.SAC50:PEA_22KV_CABLES.SAC95);
lateralEdgeAuto.set(idx,autoProf);
const subQ =[child];
while(subQ.length > 0){
const cur = subQ.shift();
(treeChildren.get(cur)||[]).forEach((sc)=>{
if(!lateralEdgeAuto.has(sc.idx)){
const scBits = countPhaseMaskBitsLocal(rawEdges[sc.idx]?.phaseMask);
lateralEdgeAuto.set(sc.idx,scBits === 2 && spurTotalKm > 1.35?PEA_22KV_CABLES.SAC95:PEA_22KV_CABLES.SAC50);
}
subQ.push(sc.child);
});
}
}
});
});
rawEdges.forEach((re,idx)=>{
if(!re.explicitCab && !lateralEdgeAuto.has(idx)&& !re.edge?._ttapTrunk){
const phBits = countPhaseMaskBitsLocal(re.phaseMask);
if(phBits === 1){
lateralEdgeAuto.set(idx,re.groundLenKm <= 2.5?PEA_22KV_CABLES.SAC50:PEA_22KV_CABLES.SAC95);
}else if(phBits === 2){
lateralEdgeAuto.set(idx,re.groundLenKm <= 1.35?PEA_22KV_CABLES.SAC50:PEA_22KV_CABLES.SAC95);
}
}
const chosen = re.explicitCab || lateralEdgeAuto.get(idx)|| fallbackCab;
re.cabProf = chosen;
re.isAutoLateral = Boolean(!re.explicitCab && lateralEdgeAuto.has(idx));
re.behindDf = Boolean(behindDfNode.has(re.uId)|| behindDfNode.has(re.vId)|| pinMap.get(re.uId)?.scadaNode?.t === 'DF' || pinMap.get(re.vId)?.scadaNode?.t === 'DF');
re.slackFactor = chosen.isUg?UG_SLACK_FACTOR:OVERHEAD_SAG_FACTOR;
re.elecLenKm = re.groundLenKm * re.slackFactor;
re.x1Ratio = computeRelayLoopReactanceRatio(chosen,fallbackCab,relayFaultType);
re.relayLenKm = re.elecLenKm * re.x1Ratio;
});
}
function buildScadaGraphs(pins,pinMap,stopAtOpenSwitch,cableKey,autoLateralEnabled = true,bypassOpenSet = null,relayFaultType = 'LL'){
const adj = new Map(),fullPhysAdj = new Map(),rawActiveEdges =[],rawPhysEdges =[];
const seenPhysGeom = new Set(),seenActiveGeom = new Set();
const physGeomEdgeMap = new Map(),activeGeomEdgeMap = new Map();
const PhaseMod = window.PeaScadaPhase ||(typeof globalThis !== 'undefined'?globalThis.PeaScadaPhase:null)|| null;
pins.forEach((p)=>{adj.set(p.id,[]);fullPhysAdj.set(p.id,[]);});
pins.forEach((p)=>{
const pGrp = getPinOwnerGroup(p);
(p.scadaLines ||[]).forEach((e,idx)=>{
const dst = pinMap.get(e?.to);
if(!dst || dst.id === p.id || getPinOwnerGroup(dst)!== pGrp)return;
const fwdPts =[[Number(p.lat),Number(p.lon)],...(e.w ||[]).map((w)=>[Number(w[0]),Number(w[1])]),[Number(dst.lat),Number(dst.lon)]];
let groundLenKm = 0;
for(let i = 0;i < fwdPts.length - 1;i++)groundLenKm += haversineKm(fwdPts[i][0],fwdPts[i][1],fwdPts[i + 1][0],fwdPts[i + 1][1]);
if(groundLenKm <= 0)return;
const explicitCab = parseExplicitEdgeCable(e);
const ePhaseMask = PhaseMod?PhaseMod.getEdgePhaseMask(e):7;
const ePhaseCode = PhaseMod?PhaseMod.maskToPhaseCode(ePhaseMask):'ABC';
const geomSig = buildCanonicalGeomSig(fwdPts,p.id,dst.id,e.fd);
if(!seenPhysGeom.has(geomSig)){
seenPhysGeom.add(geomSig);
const physRec ={geomSig,uId:p.id,vId:dst.id,groundLenKm,explicitCab,edge:e,phaseMask:ePhaseMask,phaseCode:ePhaseCode};
physGeomEdgeMap.set(geomSig,physRec);
rawPhysEdges.push(physRec);
}else if(ePhaseMask !== 7){
const prevPhys = physGeomEdgeMap.get(geomSig);
if(prevPhys){
const mergedPhysMask =(prevPhys.phaseMask & ePhaseMask)|| ePhaseMask;
prevPhys.phaseMask = mergedPhysMask;
prevPhys.phaseCode = PhaseMod?PhaseMod.maskToPhaseCode(mergedPhysMask):prevPhys.phaseCode;
}
}
const isBypassedWire = Boolean(bypassOpenSet &&(bypassOpenSet.has(p.id)|| bypassOpenSet.has(dst.id)));
const eSt = String(e.st || '').toUpperCase();
if(stopAtOpenSwitch && !isBypassedWire &&(Boolean(e.off)|| e.manualNO === true || eSt === 'O'))return;
if(seenActiveGeom.has(geomSig)){
const prevRec = activeGeomEdgeMap.get(geomSig);
if(prevRec && ePhaseMask !== 7){
const mergedMask =(prevRec.phaseMask & ePhaseMask)|| ePhaseMask;
prevRec.phaseMask = mergedMask;
prevRec.phaseCode = PhaseMod?PhaseMod.maskToPhaseCode(mergedMask):prevRec.phaseCode;
}
return;
}
seenActiveGeom.add(geomSig);
const activeRec ={
geomSig,edgeId:`${p.id}__${idx}`,uId:p.id,vId:dst.id,
fwdPts,revPts:[...fwdPts].reverse(),
groundLenKm,explicitCab,edge:e,
phaseMask:ePhaseMask,phaseCode:ePhaseCode
};
activeGeomEdgeMap.set(geomSig,activeRec);
rawActiveEdges.push(activeRec);
});
});
inferAutomaticLateralProfiles(pins,pinMap,rawPhysEdges,cableKey || 'SAC185',autoLateralEnabled,relayFaultType);
rawActiveEdges.forEach((ae)=>{
const physMatch = physGeomEdgeMap.get(ae.geomSig);
if(physMatch){
ae.cabProf = physMatch.cabProf;
ae.isAutoLateral = physMatch.isAutoLateral;
ae.behindDf = physMatch.behindDf;
ae.slackFactor = physMatch.slackFactor;
ae.elecLenKm = physMatch.elecLenKm;
ae.x1Ratio = physMatch.x1Ratio;
ae.relayLenKm = physMatch.relayLenKm;
}
});
rawPhysEdges.forEach((pe)=>{
const eFd = pe.edge?.fd || '';
const isExplicitUg = Boolean(pe.explicitCab?.isUg);
fullPhysAdj.get(pe.uId).push({toId:pe.vId,lenKm:pe.elecLenKm,relayKm:pe.relayLenKm,groundKm:pe.groundLenKm,cabProf:pe.cabProf,fd:eFd,isExplicitUg,phaseMask:pe.phaseMask,phaseCode:pe.phaseCode});
fullPhysAdj.get(pe.vId).push({toId:pe.uId,lenKm:pe.elecLenKm,relayKm:pe.relayLenKm,groundKm:pe.groundLenKm,cabProf:pe.cabProf,fd:eFd,isExplicitUg,phaseMask:pe.phaseMask,phaseCode:pe.phaseCode});
});
rawActiveEdges.forEach((ae)=>{
const eFd = ae.edge?.fd || '';
const isExplicitUg = Boolean(ae.explicitCab?.isUg);
adj.get(ae.uId).push({edgeId:ae.edgeId,toId:ae.vId,lenKm:ae.elecLenKm,relayKm:ae.relayLenKm,groundKm:ae.groundLenKm,cabProf:ae.cabProf,pts:ae.fwdPts,fd:eFd,isExplicitUg,phaseMask:ae.phaseMask,phaseCode:ae.phaseCode});
adj.get(ae.vId).push({edgeId:ae.edgeId,toId:ae.uId,lenKm:ae.elecLenKm,relayKm:ae.relayLenKm,groundKm:ae.groundLenKm,cabProf:ae.cabProf,pts:ae.revPts,fd:eFd,isExplicitUg,phaseMask:ae.phaseMask,phaseCode:ae.phaseCode});
});
const busbarHubIds = detectSubstationBusbarHubIds(pins,pinMap,fullPhysAdj);
const trueRootIds = detectTrueFeederRootIds(pins,pinMap,fullPhysAdj,busbarHubIds);
return{adj,fullPhysAdj,physicalEdges:rawActiveEdges,busbarHubIds,trueRootIds};
}
function resolveRealDestinationName(startToId,fromId,pinMap,adj,allPins){
const firstPin = pinMap.get(startToId);
if(!firstPin)return '-';
if(!isNodeTTap(firstPin,allPins))return firstPin.name || '-';
const foundNames =[],vis = new Set([fromId,startToId]),q =[{id:startToId,depth:0}];
while(q.length > 0 && foundNames.length < 2){
const{id,depth}= q.shift();
if(depth >= 12)continue;
const cur = pinMap.get(id);
const trunkTargets =(cur?.scadaLines ||[]).filter((l)=> l?._ttapTrunk && l.to && !vis.has(l.to)).map((l)=> l.to);
const nextIds = trunkTargets.length > 0?trunkTargets:(adj.get(id)||[]).map((n)=> n.toId).filter((nid)=> !vis.has(nid));
for(const nid of nextIds){
vis.add(nid);
const np = pinMap.get(nid);
if(!np)continue;
if(!isNodeTTap(np,allPins)){foundNames.push(np.name);if(foundNames.length >= 2)break;}
else q.push({id:nid,depth:depth + 1});
}
}
return foundNames.length > 0?foundNames.join(' / '):(firstPin.name || '-');
}
function slicePolylineUpToGroundKm(pts,targetGroundKm){
if(!pts?.length)return{path:[],point:[0,0]};
if(pts.length === 1 || targetGroundKm <= 0)return{path:[pts[0]],point:pts[0]};
const out =[pts[0]];
let acc = 0;
for(let i = 0;i < pts.length - 1;i++){
const seg = haversineKm(pts[i][0],pts[i][1],pts[i + 1][0],pts[i + 1][1]);
if(acc + seg >= targetGroundKm){
const t = seg > 1e-9?Math.max(0,Math.min(1,(targetGroundKm - acc)/ seg)):0;
const pt =[pts[i][0]+ t *(pts[i + 1][0]- pts[i][0]),pts[i][1]+ t *(pts[i + 1][1]- pts[i][1])];
out.push(pt);
return{path:out,point:pt};
}
out.push(pts[i + 1]);
acc += seg;
}
return{path:out,point:pts[pts.length - 1]};
}
function slicePolylineBetweenGroundKm(pts,startGroundKm,endGroundKm){
if(!pts || pts.length < 2 || endGroundKm <= startGroundKm)return[];
const pStart = slicePolylineUpToGroundKm(pts,startGroundKm).point;
const pEnd = slicePolylineUpToGroundKm(pts,endGroundKm).point;
const out =[pStart];
let acc = 0;
for(let i = 0;i < pts.length - 1;i++){
acc += haversineKm(pts[i][0],pts[i][1],pts[i + 1][0],pts[i + 1][1]);
if(acc > startGroundKm + 1e-5 && acc < endGroundKm - 1e-5)out.push(pts[i + 1]);
}
out.push(pEnd);
return out;
}
function isPassableSameFeederSubBreaker(pin,sourcePin,trueRootIds,requireStrictSameFeeder = false){
if(!pin || !sourcePin || pin.id === sourcePin.id)return false;
if(!isSubstationBreakerOrSourceNode(pin))return false;
if(String(pin.scadaNode?.t || '').toUpperCase()=== 'GEN')return false;
if(trueRootIds && trueRootIds.has(pin.id))return false;
if(getPinOwnerGroup(pin)!== getPinOwnerGroup(sourcePin))return false;
if(!requireStrictSameFeeder && trueRootIds)return true;
const pFd = extractPinFeederCode(pin);
const sFd = extractPinFeederCode(sourcePin);
return Boolean(pFd && sFd && pFd === sFd);
}
function isEnergizedSpanToOpenForeignRootBreaker(dstPin,sourcePin,stopAtOpenSwitch){
if(!stopAtOpenSwitch || !dstPin || !sourcePin)return false;
if(getPinOwnerGroup(dstPin)!== getPinOwnerGroup(sourcePin))return false;
const eqT = String(dstPin.scadaNode?.t || 'PIN').toUpperCase();
if(eqT === 'GEN')return false;
return String(dstPin.scadaNode?.st || 'C').toUpperCase()=== 'O';
}
function isBarrierTerminalNode(pin,sourcePin,stopAtOpenSwitch,bypassOpenSet = null,busbarHubIds = null,transitHubIds = null,trueRootIds = null){
if(!pin || !sourcePin || pin.id === sourcePin.id)return false;
if(transitHubIds && transitHubIds.has(pin.id))return false;
if(busbarHubIds && busbarHubIds.has(pin.id))return true;
const isBypassed = Boolean(bypassOpenSet && bypassOpenSet.has(pin.id));
const eqT = String(pin.scadaNode?.t || 'PIN').toUpperCase();
const st = String(pin.scadaNode?.st || 'C').toUpperCase();
if(isSubstationBreakerOrSourceNode(pin)){
if(isPassableSameFeederSubBreaker(pin,sourcePin,trueRootIds)){
return Boolean(stopAtOpenSwitch && !isBypassed && st === 'O');
}
return true;
}
if(eqT === 'DDE')return !isBypassed;
if(isBypassed)return false;
return Boolean(stopAtOpenSwitch && SWITCHABLE_TYPES.has(eqT)&& st === 'O');
}
function isNodeOnAncestorChain(nodeId,targetAncestorId,parentMap){
if(!nodeId || !targetAncestorId)return false;
if(nodeId === targetAncestorId)return true;
let cur = nodeId;
const seen = new Set();
while(parentMap.has(cur)&& !seen.has(cur)){
seen.add(cur);
cur = parentMap.get(cur).prevId;
if(cur === targetAncestorId)return true;
}
return false;
}
function hasAnyAncestorInSet(nodeId,targetSet,parentMap){
if(!nodeId || !targetSet || targetSet.size === 0)return false;
if(targetSet.has(nodeId))return true;
let cur = nodeId;
const seen = new Set();
while(parentMap.has(cur)&& !seen.has(cur)){
seen.add(cur);
cur = parentMap.get(cur).prevId;
if(targetSet.has(cur))return true;
}
return false;
}
function collectDownstreamSamplePoints(startNodeId,blockBackNodeId,adj,parentMap,maxNodes = 80){
const pts =[];
const vis = new Set([blockBackNodeId,startNodeId]);
const q =[startNodeId];
while(q.length > 0 && vis.size < maxNodes){
const u = q.shift();
(adj.get(u)||[]).forEach((nb)=>{
if(vis.has(nb.toId))return;
if(parentMap.get(nb.toId)?.prevId !== u)return;
vis.add(nb.toId);
if(Array.isArray(nb.pts))nb.pts.forEach((pt)=> pts.push(pt));
q.push(nb.toId);
});
}
return pts;
}
function findNearbyLandmarkPin(lat,lon,pins,excludeRefName){
let best = null,bestScore = -Infinity;
pins.forEach((p)=>{
if(!p || isNodeTTap(p,pins))return;
const dKm = haversineKm(lat,lon,Number(p.lat),Number(p.lon));
if(dKm > 0.18)return;
const dMeters = Math.round(dKm * 1000);
if(p.name === excludeRefName && dMeters > 25)return;
const fullTxt = `${p.name || ''} ${p.note || ''}`;
const isTx = /\b\d{2}-\d{5,7}\b|\bkva\b|หม้อแปลง|TR\b/i.test(fullTxt);
const score =(isTx?60:0)- dMeters * 0.5;
if(score > bestScore){
bestScore = score;
best ={name:p.name,note:p.note || '',distMeters:dMeters,isTx};
}
});
return best;
}
function getRecentActiveOutageReports(){
const out =[];
if(incomingReporterCoords && !isNaN(incomingReporterCoords.lat)&& !isNaN(incomingReporterCoords.lon)){
out.push({lat:incomingReporterCoords.lat,lon:incomingReporterCoords.lon,label:'พิกัดแจ้งเหตุในฟอร์ม TR/TL',isPrimary:true});
}
let jobs =[],closedReg ={},delReg ={},shortCache ={};
try{jobs = JSON.parse(rawGetFault('elecReportsComplete_all')|| '[]');}catch(e){}
try{closedReg = JSON.parse(rawGetFault('elec_closed_jobs_registry')|| '{}');}catch(e){}
try{delReg = JSON.parse(rawGetFault('elec_deleted_jobs_registry')|| '{}');}catch(e){}
try{shortCache = JSON.parse(rawGetFault(SHORT_LINK_CACHE_KEY)|| '{}');}catch(e){}
if(!Array.isArray(jobs))return out;
const nowMs = Date.now();
const MAX_AGE_MS = 14 * 60 * 60 * 1000;
const parseCoordsFn = window.deepParseCoords ||(()=> null);
jobs.forEach((j)=>{
if(!j ||(j.dateTimeSaved && delReg[j.dateTimeSaved]))return;
if(typeof window.canCurrentUserSeeJob === 'function' && !window.canCurrentUserSeeJob(j))return;
const rep = j.techReport ||(j.dateTimeSaved?closedReg[j.dateTimeSaved]:null);
const isClosed = Boolean(rep && String(rep.status || '').includes('เสร็จสิ้น')&&(!j.reopenedAt || parseFaultDateMs(rep.updatedAt)>= parseFaultDateMs(j.reopenedAt)));
if(isClosed)return;
const jobMs = Number(j.createdAtMs || 0)|| parseFaultDateMs(j.dateTimeSaved);
if(jobMs > 0 && Math.abs(nowMs - jobMs)> MAX_AGE_MS)return;
const rawGps = String(j.gps || '').trim();
let c = parseCoordsFn(rawGps)|| parseCoordsFn(j.address || '');
if(!c && rawGps){
const cleanUrl = rawGps.split('?')[0].replace(/^(?!https?:\/\/)/i,'https://');
if(shortCache[cleanUrl]?.lat)c = shortCache[cleanUrl];
}
if(c && !isNaN(c.lat)&& !isNaN(c.lon)){
const desc =[j.issueType,j.area].filter((x)=> x && x !== '-').join(' • ')|| 'รับแจ้งไฟดับ';
out.push({lat:Number(c.lat),lon:Number(c.lon),label:desc,isPrimary:false});
}
});
return out.slice(0,40);
}
function getHistoricalFaultHotspots(){
const hotspots =[];
let outJobs =[],fltJobs =[],closedReg ={},delReg ={},shortCache ={};
try{outJobs = JSON.parse(rawGetFault('elecReportsComplete_all')|| '[]');}catch(e){}
try{fltJobs = JSON.parse(rawGetFault('fault_reports_all')|| '[]');}catch(e){}
try{closedReg = JSON.parse(rawGetFault('elec_closed_jobs_registry')|| '{}');}catch(e){}
try{delReg = JSON.parse(rawGetFault('elec_deleted_jobs_registry')|| '{}');}catch(e){}
try{shortCache = JSON.parse(rawGetFault(SHORT_LINK_CACHE_KEY)|| '{}');}catch(e){}
const parseCoordsFn = window.deepParseCoords ||(()=> null);
const mvCauseRe = /ฟิวส์แรงสูง|Drop\s*Out|กิ่งไม้|ต้นไม้|สัตว์|งู|กระรอก|นก|อีกา|ลูกถ้วย|สายขาด|สายแรงสูง|เสาหัก|ฟ้าผ่า/i;
const nowMs = Date.now();
[...(Array.isArray(fltJobs)?fltJobs:[]),...(Array.isArray(outJobs)?outJobs:[])].forEach((j)=>{
if(!j)return;
const rk = j.timestamp || j.dateTimeSaved;
if(rk && delReg[rk])return;
if(typeof window.canCurrentUserSeeJob === 'function' && !window.canCurrentUserSeeJob(j))return;
const jMs = Number(j.createdAtMs || 0)|| parseFaultDateMs(rk);
if(jMs > 0 && Math.abs(nowMs - jMs)< 2 * 3600000)return;
const rep = j.techReport ||(rk?closedReg[rk]:null);
const causeStr =[rep?.realCause,j.reporter,j.issueType,j.cause].filter((x)=> x && x !== '-').join(' ');
if(!j.circuit && !mvCauseRe.test(causeStr))return;
const rawGps = String(rep?.fieldGps || j.gps || '').trim();
let c = parseCoordsFn(rawGps);
if(!c && rawGps){
const cleanUrl = rawGps.split('?')[0].replace(/^(?!https?:\/\/)/i,'https://');
if(shortCache[cleanUrl]?.lat)c = shortCache[cleanUrl];
}
if(c && !isNaN(c.lat)&& !isNaN(c.lon)){
const shortCause =(rep?.realCause && rep.realCause !== '-')?rep.realCause:(j.reporter || j.issueType || 'เหตุแรงสูง');
hotspots.push({lat:Number(c.lat),lon:Number(c.lon),cause:String(shortCause).slice(0,38)});
}
});
return hotspots.slice(0,80);
}
function computeUpstreamFilterAndVector(sourcePinId,pins,pinMap,activeAdj,fullPhysAdj,busbarHubIds = null,transitHubIds = null,stationUgEnabled = true,trueRootIds = null,bypassOpenIds = null){
const zeroVec ={r1:0,x1:0,r0:0,x0:0};
const srcPin = pinMap.get(sourcePinId);
const hubs = busbarHubIds || new Set();
const transits = transitHubIds || new Set();
const openBypass = bypassOpenIds || new Set();
const roots = trueRootIds || detectTrueFeederRootIds(pins,pinMap,fullPhysAdj,hubs);
if(!srcPin){
return{blockedNodes:new Set(),blockedStartNeighbors:new Set(),upstreamVec:zeroVec,upstreamKm:0,stationUgKm:0,parentBrkId:'',parentBrkName:''};
}
const isTrueRootSource = hubs.has(sourcePinId)||(isSubstationBreakerOrSourceNode(srcPin)&& roots.has(sourcePinId));
if(isTrueRootSource){
const stUg = computeEffectiveStationUgVector(sourcePinId,fullPhysAdj,stationUgEnabled);
const blockedNodes = new Set(),blockedStartNeighbors = new Set();
if(!hubs.has(sourcePinId)){
(fullPhysAdj.get(sourcePinId)||[]).forEach((nb)=>{
if(transits.has(nb.toId))return;
const nbP = pinMap.get(nb.toId);
if(!nbP)return;
if(hubs.has(nb.toId)||(isSubstationBreakerOrSourceNode(nbP)&& !isPassableSameFeederSubBreaker(nbP,srcPin,roots,true))){
blockedNodes.add(nb.toId);
blockedStartNeighbors.add(nb.toId);
}
});
}
const hasActiveExit =(activeAdj.get(sourcePinId)||[]).some((nb)=> !blockedStartNeighbors.has(nb.toId));
if(!hasActiveExit){
blockedNodes.clear();
blockedStartNeighbors.clear();
}
return{
blockedNodes,
blockedStartNeighbors,
upstreamVec:{r1:stUg.r1,x1:stUg.x1,r0:stUg.r0,x0:stUg.x0},
upstreamKm:0,
stationUgKm:stUg.km,
parentBrkId:'',
parentBrkName:''
};
}
const isRootStopNode =(uId,uPin)=> hubs.has(uId)||(isSubstationBreakerOrSourceNode(uPin)&& roots.has(uId));
const runDijkstra =(adjGraph,startId,ignoreOpenSw,skipNodeId = null)=>{
const dMap = new Map([[startId,0]]),vMap = new Map([[startId,{...zeroVec}]]),vis = new Set(),pq =[{id:startId,d:0}];
while(pq.length > 0){
pq.sort((a,b)=> a.d - b.d);
const{id:u,d:du}= pq.shift();
if(vis.has(u))continue;
vis.add(u);
if(u !== startId){
const uP = pinMap.get(u),eqT = String(uP?.scadaNode?.t || 'PIN').toUpperCase(),st = String(uP?.scadaNode?.st || 'C').toUpperCase();
if(isRootStopNode(u,uP))continue;
if(eqT === 'DDE' ||(!ignoreOpenSw && !openBypass.has(u)&& !transits.has(u)&& SWITCHABLE_TYPES.has(eqT)&& st === 'O'))continue;
}
const uVec = vMap.get(u)|| zeroVec;
(adjGraph.get(u)||[]).forEach((nb)=>{
if(nb.toId === skipNodeId)return;
const nbP = pinMap.get(nb.toId),nbT = String(nbP?.scadaNode?.t || 'PIN').toUpperCase(),nbSt = String(nbP?.scadaNode?.st || 'C').toUpperCase();
const isOpenRootStop = !ignoreOpenSw && isRootStopNode(nb.toId,nbP)&& SWITCHABLE_TYPES.has(nbT)&& nbSt === 'O';
if(nbT === 'DDE' || isOpenRootStop ||(!ignoreOpenSw && !hubs.has(nb.toId)&& !openBypass.has(nb.toId)&& !transits.has(nb.toId)&& nbT !== 'GEN' && SWITCHABLE_TYPES.has(nbT)&& nbSt === 'O'))return;
const nd = du + nb.lenKm;
if(nd <(dMap.get(nb.toId)??Infinity)){
dMap.set(nb.toId,nd);
const cp = nb.cabProf || PEA_22KV_CABLES.SAC185;
vMap.set(nb.toId,{
r1:uVec.r1 + cp.r1 * nb.lenKm,x1:uVec.x1 + cp.x1 * nb.lenKm,
r0:uVec.r0 + cp.r0 * nb.lenKm,x0:uVec.x0 + cp.x0 * nb.lenKm
});
pq.push({id:nb.toId,d:nd});
}
});
}
return{dMap,vMap};
};
const srcFd = extractPinFeederCode(srcPin);
const srcGrp = getPinOwnerGroup(srcPin);
const allPowerSources = pins.filter((p)=> p.id !== sourcePinId && getPinOwnerGroup(p)=== srcGrp && isRootStopNode(p.id,p));
const isCompatibleRoot =(b,strictSameFeeder)=>{
const bFd = extractPinFeederCode(b);
if(strictSameFeeder)return Boolean(srcFd && bFd && bFd === srcFd);
if(srcFd && bFd && bFd !== srcFd)return false;
return true;
};
let useGraph = activeAdj,ignoreOpen = false;
let resFromSrc = runDijkstra(useGraph,sourcePinId,false,null);
let rootPool = allPowerSources.filter((b)=> resFromSrc.dMap.has(b.id)&& isCompatibleRoot(b,false));
if(!rootPool.length){
rootPool = allPowerSources.filter((b)=> resFromSrc.dMap.has(b.id));
}
if(!rootPool.length){
const sameFdRoots = srcFd?allPowerSources.filter((b)=> isCompatibleRoot(b,true)):[];
useGraph = fullPhysAdj;
ignoreOpen = true;
resFromSrc = runDijkstra(useGraph,sourcePinId,true,null);
rootPool =(sameFdRoots.length > 0?sameFdRoots:allPowerSources).filter((b)=> resFromSrc.dMap.has(b.id));
if(!rootPool.length && sameFdRoots.length > 0){
rootPool = allPowerSources.filter((b)=> resFromSrc.dMap.has(b.id));
}
}
if(!rootPool.length){
const stUgFallback = computeEffectiveStationUgVector(sourcePinId,fullPhysAdj,stationUgEnabled);
return{
blockedNodes:new Set(),
blockedStartNeighbors:new Set(),
upstreamVec:{r1:stUgFallback.r1,x1:stUgFallback.x1,r0:stUgFallback.r0,x0:stUgFallback.x0},
upstreamKm:0,
stationUgKm:stUgFallback.km,
parentBrkId:'',
parentBrkName:''
};
}
rootPool.sort((a,b)=>{
const aClosed = String(a.scadaNode?.st || 'C').toUpperCase()!== 'O'?1:0;
const bClosed = String(b.scadaNode?.st || 'C').toUpperCase()!== 'O'?1:0;
const aFd =(srcFd && extractPinFeederCode(a)=== srcFd)?1:0;
const bFd =(srcFd && extractPinFeederCode(b)=== srcFd)?1:0;
if(!ignoreOpen && aClosed !== bClosed)return bClosed - aClosed;
return(bFd - aFd)||(bClosed - aClosed)||((resFromSrc.dMap.get(a.id)??Infinity)-(resFromSrc.dMap.get(b.id)??Infinity));
});
const parentBrk = rootPool[0];
const stUgRoot = computeEffectiveStationUgVector(parentBrk.id,fullPhysAdj,stationUgEnabled);
const withSrc = runDijkstra(useGraph,parentBrk.id,ignoreOpen,null);
const withoutSrc = runDijkstra(useGraph,parentBrk.id,ignoreOpen,sourcePinId);
const srcDistFromBrk = withSrc.dMap.get(sourcePinId)??0;
const lineUpVec = withSrc.vMap.get(sourcePinId)|| zeroVec;
const upstreamVec ={
r1:stUgRoot.r1 + lineUpVec.r1,
x1:stUgRoot.x1 + lineUpVec.x1,
r0:stUgRoot.r0 + lineUpVec.r0,
x0:stUgRoot.x0 + lineUpVec.x0
};
const blockedNodes = new Set([parentBrk.id]),blockedStartNeighbors = new Set();
(useGraph.get(sourcePinId)||[]).forEach((nb)=>{
if(transits.has(nb.toId))return;
const nbDist = withoutSrc.dMap.get(nb.toId);
if(nbDist !== undefined && nbDist + nb.lenKm <= srcDistFromBrk + 0.02){
blockedStartNeighbors.add(nb.toId);
blockedNodes.add(nb.toId);
}
});
const hasDownstreamLeft =(activeAdj.get(sourcePinId)||[]).some((nb)=> !blockedStartNeighbors.has(nb.toId));
return hasDownstreamLeft
?{blockedNodes,blockedStartNeighbors,upstreamVec,upstreamKm:srcDistFromBrk,stationUgKm:stUgRoot.km,parentBrkId:parentBrk.id,parentBrkName:parentBrk.name || ''}
:{blockedNodes:new Set(),blockedStartNeighbors:new Set(),upstreamVec,upstreamKm:srcDistFromBrk,stationUgKm:stUgRoot.km,parentBrkId:parentBrk.id,parentBrkName:parentBrk.name || ''};
}
function findAmpHitDistanceOnSpan(vecStart,cabProfile,spanElecLimitKm,targetAmp,faultType,srcBus,rfOhm,busKv,calFactor,allowClampOrigin){
const addSpanVec =(elecKm)=>({
r1:vecStart.r1 + cabProfile.r1 * elecKm,x1:vecStart.x1 + cabProfile.x1 * elecKm,
r0:vecStart.r0 + cabProfile.r0 * elecKm,x0:vecStart.x0 + cabProfile.x0 * elecKm
});
const iStart = calcFaultCurrentAtVector(vecStart,faultType,srcBus,rfOhm,busKv,calFactor);
const iEnd = calcFaultCurrentAtVector(addSpanVec(spanElecLimitKm),faultType,srcBus,rfOhm,busKv,calFactor);
if(targetAmp > iStart){
return allowClampOrigin?{hit:true,deltaElecKm:Math.min(0.02,spanElecLimitKm * 0.5)}:{hit:false,exceedsOriginAmp:iStart};
}
if(targetAmp < iEnd)return{hit:false,minAmpAtEnd:iEnd};
let lo = 0,hi = spanElecLimitKm;
for(let iter = 0;iter < 26;iter++){
const mid =(lo + hi)/ 2;
if(calcFaultCurrentAtVector(addSpanVec(mid),faultType,srcBus,rfOhm,busKv,calFactor)> targetAmp)lo = mid;
else hi = mid;
}
return{hit:true,deltaElecKm:(lo + hi)/ 2};
}
function collectValidWiredPinIds(pins){
const pinById = new Map(pins.map((p)=>[p.id,p]));
const wiredIds = new Set();
pins.forEach((p)=>{
const pGrp = getPinOwnerGroup(p);
(p.scadaLines ||[]).forEach((l)=>{
const dst = l?.to?pinById.get(l.to):null;
if(dst && dst.id !== p.id && getPinOwnerGroup(dst)=== pGrp){
wiredIds.add(p.id);
wiredIds.add(dst.id);
}
});
});
return wiredIds;
}
function resolveWiredTwinSourcePin(sourcePinId,pins,wiredIds){
const rawPin = pins.find((p)=> p.id === sourcePinId);
if(!rawPin || wiredIds.has(sourcePinId))return rawPin || null;
const rawGrp = getPinOwnerGroup(rawPin);
const cleanName = String(rawPin.name || '').trim().toLowerCase();
const codeMatch = cleanName.match(/\b([a-z]{2,4}\d{1,2}(?:s|cb|rc|vb|vs|vsc|f)-\d+)\b/i);
const coreCode = codeMatch?codeMatch[1].toLowerCase():cleanName;
const rawFd = extractPinFeederCode(rawPin);
const wiredCandidates = pins.filter((p)=> p.id !== sourcePinId && getPinOwnerGroup(p)=== rawGrp && wiredIds.has(p.id)&& !isNodeTTap(p,pins));
const exactTwin = wiredCandidates.find((p)=>{
const pName = String(p.name || '').trim().toLowerCase();
return pName === cleanName ||(coreCode.length >= 4 && pName.includes(coreCode));
});
if(exactTwin)return exactTwin;
if(rawFd){
const fdBreakerTwin = wiredCandidates.find((p)=> isSubstationBreakerOrSourceNode(p)&& extractPinFeederCode(p)=== rawFd);
if(fdBreakerTwin)return fdBreakerTwin;
}
return rawPin;
}
function detectIs115KvSource(srcPin,pins,filterOpts,ampCalcCfg){
if(filterOpts?.is115Kv === true)return true;
if(filterOpts?.is115Kv === false)return false;
if(ampCalcCfg?.cableKey && PEA_22KV_CABLES[ampCalcCfg.cableKey]?.is115Kv)return true;
if(!srcPin)return false;
const metaTxt = `${srcPin.name || ''} ${srcPin.scadaNode?.fd || ''}`;
if(/\b115\s*KV\b/i.test(metaTxt))return true;
const touchingExplicitCabs =[];
const collectTouch =(e)=>{
if(!e || e.off)return;
const cab = parseExplicitEdgeCable(e);
if(cab)touchingExplicitCabs.push(cab);
};
(srcPin.scadaLines ||[]).forEach(collectTouch);
(pins ||[]).forEach((p)=>{
if(!p || p.id === srcPin.id)return;
(p.scadaLines ||[]).forEach((e)=>{if(e && e.to === srcPin.id)collectTouch(e);});
});
return touchingExplicitCabs.length > 0 && touchingExplicitCabs.every((c)=> Boolean(c.is115Kv));
}
function traceFaultLocations(sourcePinId,targetKm,tolKm,stopAtOpenSwitch,downstreamOnly,ampCalcCfg = null,filterOpts ={}){
const pins = Array.isArray(filterOpts?._overridePins)?filterOpts._overridePins:getVisibleScadaPins();
const wiredIds = collectValidWiredPinIds(pins);
const resolvedSrcPin = resolveWiredTwinSourcePin(sourcePinId,pins,wiredIds);
if(!resolvedSrcPin)return{error:'ไม่พบหมุดต้นทางที่เลือกในผัง'};
const effectiveSourceId = resolvedSrcPin.id;
const pinMap = new Map(pins.map((p)=>[p.id,p]));
const srcPin = pinMap.get(effectiveSourceId);
const is115Kv = detectIs115KvSource(srcPin,pins,filterOpts,ampCalcCfg);
const autoLateral = is115Kv?false:(filterOpts.autoLateral !== false);
const stationUg = is115Kv?false:(filterOpts.stationUg !== false);
const rawReqCabKey = ampCalcCfg?.cableKey ||(typeof document !== 'undefined'?document.getElementById('scadaFaultCableSelect')?.value:'')|| '';
const defaultCabKey = is115Kv
?(PEA_22KV_CABLES[rawReqCabKey]?.is115Kv?rawReqCabKey:'ACSR380')
:(rawReqCabKey || 'SAC185');
const mustPassId =(filterOpts.mustPassId && filterOpts.mustPassId !== effectiveSourceId && pinMap.has(filterOpts.mustPassId))?filterOpts.mustPassId:'';
const bypassIsolateId =(filterOpts.bypassIsolateId && filterOpts.bypassIsolateId !== effectiveSourceId && pinMap.has(filterOpts.bypassIsolateId))?filterOpts.bypassIsolateId:'';
const notPassSet = new Set(Array.from(filterOpts.notPassIds ||[]).filter((id)=> id && id !== effectiveSourceId && id !== mustPassId && pinMap.has(id)));
const bypassOpenSet = new Set([effectiveSourceId,mustPassId,bypassIsolateId].filter(Boolean));
const tripStatus = filterOpts.tripStatus || 'AUTO';
const effectiveFaultTypeForPhase = ampCalcCfg?.faultType || filterOpts.faultType || 'LL';
const{adj,fullPhysAdj,physicalEdges,busbarHubIds,trueRootIds}= buildScadaGraphs(pins,pinMap,stopAtOpenSwitch,defaultCabKey,autoLateral,bypassOpenSet,effectiveFaultTypeForPhase);
const{transitHubIds,blockedHubExitPairs}= buildTransitHubsAndFeederGate(effectiveSourceId,pinMap,adj,busbarHubIds);
const stationTransitHubIds = new Set(transitHubIds);
if(mustPassId && !busbarHubIds.has(mustPassId))transitHubIds.add(mustPassId);
if(bypassIsolateId && !busbarHubIds.has(bypassIsolateId))transitHubIds.add(bypassIsolateId);
const isTraceBarrier =(pinObj)=>{
if(!pinObj || pinObj.id === effectiveSourceId)return false;
return isBarrierTerminalNode(pinObj,srcPin,stopAtOpenSwitch,bypassOpenSet,busbarHubIds,transitHubIds,trueRootIds);
};
const isMidTrippedPin =(p)=>{
if(!p || p.id === effectiveSourceId)return false;
const eqT = String(p.scadaNode?.t || 'PIN').toUpperCase();
const st = String(p.scadaNode?.st || 'C').toUpperCase();
return SWITCHABLE_TYPES.has(eqT)&& st === 'F';
};
const lockedFd = filterOpts._lockedFeederCode || '';
if(lockedFd && !extractPinFeederCode(srcPin)){
[effectiveSourceId,...Array.from(transitHubIds)].forEach((hubId)=>{
const outEdges =(adj.get(hubId)||[]).filter((nb)=> nb.toId !== effectiveSourceId && !transitHubIds.has(nb.toId));
const tagged = outEdges.map((nb)=>({
toId:nb.toId,
fd:resolveBranchFeederCode(hubId,nb.toId,nb.fd,pinMap,adj)
}));
if(tagged.some((x)=> x.fd === lockedFd)){
tagged.forEach((x)=>{
if(x.fd && x.fd !== lockedFd)blockedHubExitPairs.add(`${hubId}__${x.toId}`);
});
}
});
}
const startEdges = adj.get(effectiveSourceId)||[];
if(startEdges.length > 0 && startEdges.every((nb)=> isTraceBarrier(pinMap.get(nb.toId)))){
const srcFd = extractPinFeederCode(srcPin)|| lockedFd;
startEdges.forEach((nb)=>{
transitHubIds.add(nb.toId);
stationTransitHubIds.add(nb.toId);
if(srcFd){
const outFromNb =(adj.get(nb.toId)||[]).filter((x)=> x.toId !== effectiveSourceId);
const tagged = outFromNb.map((x)=>({toId:x.toId,fd:resolveBranchFeederCode(nb.toId,x.toId,x.fd,pinMap,adj)}));
if(tagged.some((t)=> t.fd === srcFd)){
tagged.forEach((t)=>{if(t.fd && t.fd !== srcFd)blockedHubExitPairs.add(`${nb.toId}__${t.toId}`);});
}
}
});
}
const upInfo = computeUpstreamFilterAndVector(effectiveSourceId,pins,pinMap,adj,fullPhysAdj,busbarHubIds,stationTransitHubIds,stationUg,trueRootIds,bypassOpenSet);
const upFilter = downstreamOnly?upInfo:{blockedNodes:new Set(),blockedStartNeighbors:new Set()};
const useUpstreamZ = !ampCalcCfg || ampCalcCfg.sourceKey !== 'IDEAL_ZERO';
const stUgOnlyVec = stationUg?getStationExitUgVector((upInfo.stationUgKm || 0)* 1000):{r1:0,x1:0,r0:0,x0:0};
const initVec = useUpstreamZ?upInfo.upstreamVec:stUgOnlyVec;
const stationUgMeters = Math.round((upInfo.stationUgKm || 0)* 1000);
const useMultiCableAmp = Boolean(ampCalcCfg && ampCalcCfg.ampVal > 0 && ampCalcCfg.useAmpSolver !== false);
const srcBus = ampCalcCfg?(PEA_SOURCE_BUS_PRESETS[ampCalcCfg.sourceKey]|| PEA_SOURCE_BUS_PRESETS.SUB_50MVA):PEA_SOURCE_BUS_PRESETS.SUB_50MVA;
const busKv =(is115Kv &&(!ampCalcCfg?.busKv || ampCalcCfg.busKv < 50))?115.0:(ampCalcCfg?.busKv || DEFAULT_BUS_KV);
let resolvedCalRec = ampCalcCfg?.calRec || null;
let calFactor = typeof ampCalcCfg?.calFactor === 'number'?ampCalcCfg.calFactor:1.0;
if(ampCalcCfg && typeof ampCalcCfg.calFactor !== 'number' && !Array.isArray(filterOpts?._overridePins)){
const directCal = getSourceCalibRecord(effectiveSourceId);
if(directCal){resolvedCalRec = directCal;calFactor = directCal.factor;}
}
if(ampCalcCfg && upInfo.parentBrkId && upInfo.parentBrkId !== effectiveSourceId && !Array.isArray(filterOpts?._overridePins)){
const hasCustomTestFactor = !resolvedCalRec && typeof ampCalcCfg.calFactor === 'number' && Math.abs(ampCalcCfg.calFactor - 1.0)> 1e-6;
const inheritedWrongNominalRoot = Boolean(resolvedCalRec?.inheritedFromName && resolvedCalRec.calibPinId !== upInfo.parentBrkId);
if(!hasCustomTestFactor &&(!resolvedCalRec || inheritedWrongNominalRoot)){
const liveParentCal = getSourceCalibRecord(upInfo.parentBrkId);
if(liveParentCal){
resolvedCalRec = liveParentCal;
calFactor = liveParentCal.factor;
}else if(inheritedWrongNominalRoot){
resolvedCalRec = null;
calFactor = 1.0;
}
}
}
const maxOriginAmp = ampCalcCfg?Math.round(calcFaultCurrentAtVector(initVec,ampCalcCfg.faultType,srcBus,ampCalcCfg.rfOhm,busKv,calFactor)):0;
const allowClampAtRoot = !useUpstreamZ || upInfo.upstreamKm <= 0.05;
if(useMultiCableAmp && !allowClampAtRoot && ampCalcCfg.ampVal > maxOriginAmp && upInfo.parentBrkId && upInfo.parentBrkId !== effectiveSourceId && !filterOpts._autoSteppedBack){
const parentBrkPin = pinMap.get(upInfo.parentBrkId);
const origFd = extractPinFeederCode(parentBrkPin)|| extractPinFeederCode(srcPin);
const parentCalRec = !Array.isArray(filterOpts?._overridePins)?getSourceCalibRecord(upInfo.parentBrkId):null;
const steppedAmpCfg = parentCalRec
?Object.assign({},ampCalcCfg,{calFactor:parentCalRec.factor,calRec:parentCalRec})
:(resolvedCalRec?ampCalcCfg:Object.assign({},ampCalcCfg,{calFactor}));
const steppedOpts = Object.assign({},filterOpts,{
mustPassId:'',
_autoSteppedBack:true,
_stepBackTargetId:effectiveSourceId,
_lockedFeederCode:origFd
});
let steppedRes = traceFaultLocations(upInfo.parentBrkId,targetKm,tolKm,stopAtOpenSwitch,true,steppedAmpCfg,steppedOpts);
if((!steppedRes || !steppedRes.candidates?.length)&& stopAtOpenSwitch){
steppedRes = traceFaultLocations(upInfo.parentBrkId,targetKm,tolKm,false,true,steppedAmpCfg,steppedOpts);
}
if(steppedRes && !steppedRes.error && steppedRes.candidates?.length > 0){
steppedRes.autoSteppedBackInfo ={
fromPinId:effectiveSourceId,
fromPinName:srcPin.name,
fromMaxAmp:maxOriginAmp,
toBrkName:steppedRes.srcPin?.name || upInfo.parentBrkName
};
return steppedRes;
}
}
const refCabForRelay = PEA_22KV_CABLES[defaultCabKey]||(is115Kv?PEA_22KV_CABLES.ACSR380:PEA_22KV_CABLES.SAC185);
const isRootForRelayUg = busbarHubIds.has(effectiveSourceId)||(isSubstationBreakerOrSourceNode(srcPin)&& trueRootIds.has(effectiveSourceId));
const ugRelayEqKm =(!useMultiCableAmp && stationUg && upInfo.stationUgKm > 0 && isRootForRelayUg)
?(upInfo.stationUgKm * computeRelayLoopReactanceRatio(PEA_22KV_CABLES.UG240,refCabForRelay,effectiveFaultTypeForPhase))
:0;
const initRelayKm =(ugRelayEqKm > 0 && targetKm > ugRelayEqKm + 0.02)?ugRelayEqKm:0;
const PhaseMod = window.PeaScadaPhase ||(typeof globalThis !== 'undefined'?globalThis.PeaScadaPhase:null)|| null;
const targetFaultPhases = filterOpts.faultPhases || ampCalcCfg?.faultPhases || 'ALL';
const phasePruning = PhaseMod?PhaseMod.evaluateGraphPhasePruning({
sourceId:effectiveSourceId,
pinMap,
physicalEdges,
faultType:effectiveFaultTypeForPhase,
faultPhases:targetFaultPhases,
blockedNodes:upFilter.blockedNodes,
blockedStartNeighbors:upFilter.blockedStartNeighbors,
blockedHubExitPairs,
notPassSet,
isBarrierFn:isTraceBarrier
}):null;
const prunedEdgeIds = phasePruning?.prunedEdgeIds || null;
const elecDist = new Map([[effectiveSourceId,0]]);
const relayDist = new Map([[effectiveSourceId,initRelayKm]]);
const groundDist = new Map([[effectiveSourceId,0]]);
const vecMap = new Map([[effectiveSourceId,{...initVec}]]);
const parentMap = new Map();
const behindDfMap = new Map([[effectiveSourceId,srcPin.scadaNode?.t === 'DF']]);
const trippedAncestorMap = new Map([[effectiveSourceId,null]]);
const visited = new Set(),pq =[{id:effectiveSourceId,cost:0}];
while(pq.length > 0){
pq.sort((a,b)=> a.cost - b.cost);
const{id:u}= pq.shift();
if(visited.has(u))continue;
visited.add(u);
if(u !== effectiveSourceId && notPassSet.has(u))continue;
const uPin = pinMap.get(u);
if(isTraceBarrier(uPin))continue;
const uElec = elecDist.get(u)|| 0;
const uRelay = relayDist.get(u)|| 0;
const uGround = groundDist.get(u)|| 0;
const uVec = vecMap.get(u)|| initVec;
const uBehindDf = Boolean(behindDfMap.get(u));
const uTrippedPin = isMidTrippedPin(uPin)?uPin:(trippedAncestorMap.get(u)|| null);
(adj.get(u)||[]).forEach((nb)=>{
if(prunedEdgeIds && nb.edgeId && prunedEdgeIds.has(nb.edgeId))return;
if((u === effectiveSourceId && upFilter.blockedStartNeighbors.has(nb.toId))|| upFilter.blockedNodes.has(nb.toId))return;
if(blockedHubExitPairs.has(`${u}__${nb.toId}`))return;
if(isTraceBarrier(pinMap.get(nb.toId)))return;
const nextElec = uElec + nb.lenKm;
const nextRelay = uRelay + nb.relayKm;
const nextCost = useMultiCableAmp?nextElec:nextRelay;
const curBest = useMultiCableAmp?(elecDist.get(nb.toId)??Infinity):(relayDist.get(nb.toId)??Infinity);
if(nextCost < curBest){
elecDist.set(nb.toId,nextElec);
relayDist.set(nb.toId,nextRelay);
groundDist.set(nb.toId,uGround + nb.groundKm);
vecMap.set(nb.toId,{
r1:uVec.r1 + nb.cabProf.r1 * nb.lenKm,x1:uVec.x1 + nb.cabProf.x1 * nb.lenKm,
r0:uVec.r0 + nb.cabProf.r0 * nb.lenKm,x0:uVec.x0 + nb.cabProf.x0 * nb.lenKm
});
behindDfMap.set(nb.toId,uBehindDf || pinMap.get(nb.toId)?.scadaNode?.t === 'DF');
trippedAncestorMap.set(nb.toId,uTrippedPin);
parentMap.set(nb.toId,{prevId:u,segElecKm:nb.lenKm,segRelayKm:nb.relayKm,segGroundKm:nb.groundKm,pts:nb.pts});
pq.push({id:nb.toId,cost:nextCost});
}
});
}
const tracedSegments =[],rfArcZones =[],rawCandidates =[];
let maxReachKm = 0,furthestPin = srcPin,minEndFaultAmp = Infinity,exceededMidSwitchAmp = false;
elecDist.forEach((dVal,pid)=>{if(dVal > maxReachKm){maxReachKm = dVal;furthestPin = pinMap.get(pid)|| srcPin;}});
const evaluateDirectedSpan =(fromId,toId,pts,fullGroundKm,fullElecKm,spanElecLimitKm,edgeRecord)=>{
if(spanElecLimitKm <= 1e-6 ||(fromId === effectiveSourceId && upFilter.blockedStartNeighbors.has(toId)))return;
if(blockedHubExitPairs.has(`${fromId}__${toId}`))return;
const dstPin = pinMap.get(toId);
if(toId !== effectiveSourceId && !transitHubIds.has(toId)){
if(busbarHubIds.has(toId))return;
if(isSubstationBreakerOrSourceNode(dstPin)&& !isPassableSameFeederSubBreaker(dstPin,srcPin,trueRootIds)&& !isEnergizedSpanToOpenForeignRootBreaker(dstPin,srcPin,stopAtOpenSwitch))return;
}
const duElec = elecDist.get(fromId);
const duRelay = relayDist.get(fromId);
if(duElec === undefined || duRelay === undefined)return;
if(notPassSet.size > 0 && hasAnyAncestorInSet(fromId,notPassSet,parentMap))return;
const passedMustNode = !mustPassId || isNodeOnAncestorChain(fromId,mustPassId,parentMap);
const slack = fullGroundKm > 1e-6?(fullElecKm / fullGroundKm):OVERHEAD_SAG_FACTOR;
const x1Ratio = edgeRecord.x1Ratio || 1.0;
const spanGroundLimitKm = spanElecLimitKm / slack;
const spanRelayLimitKm = spanElecLimitKm * x1Ratio;
const endElecKm = duElec + spanElecLimitKm;
const endRelayKm = duRelay + spanRelayLimitKm;
if(endElecKm > maxReachKm){maxReachKm = endElecKm;furthestPin = dstPin || furthestPin;}
const spanPts = spanGroundLimitKm < fullGroundKm - 1e-5?slicePolylineUpToGroundKm(pts,spanGroundLimitKm).path:pts;
let hitDeltaElecKm = null;
if(useMultiCableAmp){
const uVec = vecMap.get(fromId)|| initVec;
const ampCheck = findAmpHitDistanceOnSpan(
uVec,edgeRecord.cabProf,spanElecLimitKm,
ampCalcCfg.ampVal,ampCalcCfg.faultType,srcBus,ampCalcCfg.rfOhm,busKv,calFactor,
fromId === effectiveSourceId && allowClampAtRoot
);
if(!ampCheck.hit){
if(ampCheck.exceedsOriginAmp && fromId === effectiveSourceId)exceededMidSwitchAmp = true;
if(ampCheck.minAmpAtEnd !== undefined){
if(ampCheck.minAmpAtEnd < minEndFaultAmp)minEndFaultAmp = ampCheck.minAmpAtEnd;
if(passedMustNode && spanPts.length >= 2)tracedSegments.push(spanPts);
}
return;
}
hitDeltaElecKm = ampCheck.deltaElecKm;
if(passedMustNode && ampCalcCfg.faultType === 'LG' &&(ampCalcCfg.rfOhm || 0)=== 0){
const rf2Check = findAmpHitDistanceOnSpan(uVec,edgeRecord.cabProf,spanElecLimitKm,ampCalcCfg.ampVal,'LG',srcBus,2.5,busKv,calFactor,false);
const startArcG = rf2Check.hit?(rf2Check.deltaElecKm / slack):0;
const endArcG = hitDeltaElecKm / slack;
if(endArcG - startArcG > 0.04){
const arcPath = slicePolylineBetweenGroundKm(pts,startArcG,endArcG);
if(arcPath.length >= 2)rfArcZones.push(arcPath);
}
}
}else{
if(endRelayKm < targetKm){
if(passedMustNode && spanPts.length >= 2)tracedSegments.push(spanPts);
return;
}
if(!(duRelay < targetKm && targetKm <= endRelayKm))return;
const hitDeltaRelayKm = targetKm - duRelay;
hitDeltaElecKm = hitDeltaRelayKm / Math.max(0.15,x1Ratio);
}
if(!passedMustNode)return;
const hitDeltaGroundKm = Math.min(fullGroundKm,hitDeltaElecKm / slack);
const sliced = slicePolylineUpToGroundKm(pts,hitDeltaGroundKm);
if(sliced.path.length >= 2)tracedSegments.push(sliced.path);
const candLat = Number(sliced.point[0].toFixed(6)),candLon = Number(sliced.point[1].toFixed(6));
if(rawCandidates.some((ex)=> haversineKm(ex.lat,ex.lon,candLat,candLon)< 0.001))return;
const uVec = vecMap.get(fromId)|| initVec;
const vecAtHit ={
r1:uVec.r1 + edgeRecord.cabProf.r1 * hitDeltaElecKm,
x1:uVec.x1 + edgeRecord.cabProf.x1 * hitDeltaElecKm,
r0:uVec.r0 + edgeRecord.cabProf.r0 * hitDeltaElecKm,
x0:uVec.x0 + edgeRecord.cabProf.x0 * hitDeltaElecKm
};
const fromPinObj = pinMap.get(fromId);
const activeTrippedPin =(isMidTrippedPin(fromPinObj)&& parentMap.get(fromId)?.prevId !== toId)
?fromPinObj
:(trippedAncestorMap.get(fromId)|| null);
let refPin = fromPinObj,refOffsetGroundKm = hitDeltaGroundKm,walkId = fromId,guard = 0;
while(isNodeTTap(refPin,pins)&& parentMap.has(walkId)&& guard++ < 40){
const pInfo = parentMap.get(walkId);
refOffsetGroundKm += pInfo.segGroundKm;
walkId = pInfo.prevId;
refPin = pinMap.get(walkId)|| refPin;
}
const effEdgeMask =(phasePruning?.edgeAvailMask?.get(edgeRecord.edgeId))|| edgeRecord.phaseMask || 7;
const effPhaseCode = PhaseMod?PhaseMod.maskToPhaseCode(effEdgeMask):'ABC';
const edgePhaseTag =(effPhaseCode !== 'ABC' && PhaseMod)?` • ${PhaseMod.getPhaseMeta(effPhaseCode).shortTh}`:'';
const specTxt =(edgeRecord.edge.lb ||(edgeRecord.isAutoLateral?`${edgeRecord.cabProf.short} (ประเมินสายกิ่ง)`:edgeRecord.cabProf.short))+ edgePhaseTag;
const isBehindDf = Boolean(behindDfMap.get(fromId)|| edgeRecord.behindDf);
const tolGround = tolKm / slack;
const refNameStr = refPin?refPin.name:'-';
const nearbyLandmark = findNearbyLandmarkPin(candLat,candLon,pins,refNameStr);
rawCandidates.push({
lat:candLat,lon:candLon,
fromId,toId,
totalActualKm:Number((duElec + hitDeltaElecKm).toFixed(2)),
totalGroundKm:Number(((groundDist.get(fromId)|| 0)+ hitDeltaGroundKm).toFixed(2)),
totalRelayEqKm:Number((duRelay + hitDeltaElecKm * x1Ratio).toFixed(2)),
refPinName:refNameStr,
refOffsetMeters:Math.round(refOffsetGroundKm * 1000),
towardName:resolveRealDestinationName(toId,fromId,pinMap,adj,pins),
spec:specTxt,
phaseCode:effPhaseCode,
isAutoLateral:Boolean(edgeRecord.isAutoLateral),
isBehindDf,
trippedPinName:activeTrippedPin?(activeTrippedPin.name || ''):'',
vecAtHit,
nearbyLandmark,
tolZonePath:tolGround > 0?slicePolylineBetweenGroundKm(pts,Math.max(0,hitDeltaGroundKm - tolGround),Math.min(fullGroundKm,hitDeltaGroundKm + tolGround)):[]
});
};
physicalEdges.forEach((er)=>{
if(prunedEdgeIds && prunedEdgeIds.has(er.edgeId))return;
if(upFilter.blockedNodes.has(er.uId)|| upFilter.blockedNodes.has(er.vId))return;
const hasU = elecDist.has(er.uId)&& !notPassSet.has(er.uId)&& !isTraceBarrier(pinMap.get(er.uId));
const hasV = elecDist.has(er.vId)&& !notPassSet.has(er.vId)&& !isTraceBarrier(pinMap.get(er.vId));
const L = er.elecLenKm;
if(hasU && hasV){
const du = elecDist.get(er.uId),dv = elecDist.get(er.vId);
const splitFromU = Math.max(0,Math.min(L,(dv - du + L)/ 2)),splitFromV = L - splitFromU;
if(splitFromU > 1e-5)evaluateDirectedSpan(er.uId,er.vId,er.fwdPts,er.groundLenKm,L,splitFromU,er);
if(splitFromV > 1e-5)evaluateDirectedSpan(er.vId,er.uId,er.revPts,er.groundLenKm,L,splitFromV,er);
}else if(hasU && !hasV)evaluateDirectedSpan(er.uId,er.vId,er.fwdPts,er.groundLenKm,L,L,er);
else if(!hasU && hasV)evaluateDirectedSpan(er.vId,er.uId,er.revPts,er.groundLenKm,L,L,er);
});
let clampedToMustPass = false;
if(rawCandidates.length === 0 && mustPassId && elecDist.has(mustPassId)&& !notPassSet.has(mustPassId)){
const mpPin = pinMap.get(mustPassId);
const mpElec = elecDist.get(mustPassId)??0;
const mpParentId = parentMap.get(mustPassId)?.prevId || '';
const mpOut =(adj.get(mustPassId)||[]).filter((nb)=>{
if(prunedEdgeIds && nb.edgeId && prunedEdgeIds.has(nb.edgeId))return false;
if(nb.toId === effectiveSourceId || nb.toId === mpParentId)return false;
if(upFilter.blockedNodes.has(nb.toId)|| blockedHubExitPairs.has(`${mustPassId}__${nb.toId}`))return false;
if(isNodeOnAncestorChain(mustPassId,nb.toId,parentMap))return false;
const nbPin = pinMap.get(nb.toId);
if(!transitHubIds.has(nb.toId)){
if(busbarHubIds.has(nb.toId))return false;
if(isSubstationBreakerOrSourceNode(nbPin)&& !isPassableSameFeederSubBreaker(nbPin,srcPin,trueRootIds)&& !isEnergizedSpanToOpenForeignRootBreaker(nbPin,srcPin,stopAtOpenSwitch))return false;
}
const nbElec = elecDist.get(nb.toId);
if(nbElec !== undefined && nbElec < mpElec - 1e-4)return false;
return true;
});
if(mpOut.length > 0 && mpPin){
clampedToMustPass = true;
let walkCur = mustPassId,walkGuard = 0;
while(parentMap.has(walkCur)&& walkGuard++ < 200){
const pStep = parentMap.get(walkCur);
if(pStep.pts?.length >= 2)tracedSegments.push(pStep.pts);
walkCur = pStep.prevId;
}
const mpTrippedPin = isMidTrippedPin(mpPin)?mpPin:(trippedAncestorMap.get(mustPassId)|| null);
const mpVec = vecMap.get(mustPassId)|| initVec;
mpOut.slice(0,2).forEach((nb)=>{
const isBracketedByNotPass = notPassSet.has(nb.toId);
const stepG = isBracketedByNotPass?(nb.groundKm * 0.5):Math.min(0.15,nb.groundKm * 0.5);
const segSlack = nb.groundKm > 1e-6?(nb.lenKm / nb.groundKm):OVERHEAD_SAG_FACTOR;
const segX1Ratio = nb.lenKm > 1e-6?(nb.relayKm / nb.lenKm):1.0;
const stepElec = stepG * segSlack;
const sl = slicePolylineUpToGroundKm(nb.pts,stepG);
if(sl.path.length >= 2)tracedSegments.push(sl.path);
const candLat = Number(sl.point[0].toFixed(6)),candLon = Number(sl.point[1].toFixed(6));
const clampVec ={
r1:mpVec.r1 + nb.cabProf.r1 * stepElec,
x1:mpVec.x1 + nb.cabProf.x1 * stepElec,
r0:mpVec.r0 + nb.cabProf.r0 * stepElec,
x0:mpVec.x0 + nb.cabProf.x0 * stepElec
};
const clampEdgeMask =(phasePruning?.edgeAvailMask?.get(nb.edgeId))|| nb.phaseMask || 7;
const clampPhaseCode = PhaseMod?PhaseMod.maskToPhaseCode(clampEdgeMask):(nb.phaseCode || 'ABC');
const clampPhaseTag =(clampPhaseCode !== 'ABC' && PhaseMod)?` • ${PhaseMod.getPhaseMeta(clampPhaseCode).shortTh}`:'';
rawCandidates.push({
lat:candLat,lon:candLon,
fromId:mustPassId,toId:nb.toId,
totalActualKm:Number((mpElec + stepElec).toFixed(2)),
totalGroundKm:Number(((groundDist.get(mustPassId)|| 0)+ stepG).toFixed(2)),
totalRelayEqKm:Number(((relayDist.get(mustPassId)|| 0)+ stepElec * segX1Ratio).toFixed(2)),
refPinName:mpPin.name,
refOffsetMeters:Math.round(stepG * 1000),
towardName:resolveRealDestinationName(nb.toId,mustPassId,pinMap,adj,pins),
spec:nb.cabProf.short + clampPhaseTag,
phaseCode:clampPhaseCode,
isAutoLateral:false,
isBehindDf:Boolean(behindDfMap.get(mustPassId)),
trippedPinName:mpTrippedPin?(mpTrippedPin.name || ''):'',
vecAtHit:clampVec,
nearbyLandmark:findNearbyLandmarkPin(candLat,candLon,pins,mpPin.name),
tolZonePath:slicePolylineBetweenGroundKm(nb.pts,0,isBracketedByNotPass?nb.groundKm:Math.min(nb.groundKm,0.35)),
clampedByFi:true,
bracketedPinName:isBracketedByNotPass?(pinMap.get(nb.toId)?.name || ''):''
});
});
}
}
const outageReports = getRecentActiveOutageReports();
const historyHotspots = getHistoricalFaultHotspots();
const stepBackTargetId = filterOpts._stepBackTargetId || '';
rawCandidates.forEach((c)=>{
let score = rawCandidates.length === 1?88:64;
const reasons =[];
if(stepBackTargetId && pinMap.has(stepBackTargetId)){
if(isNodeOnAncestorChain(stepBackTargetId,c.toId,parentMap)|| isNodeOnAncestorChain(stepBackTargetId,c.fromId,parentMap)){
score += 18;
reasons.push(`🎯 อยู่บนแนวสายเมนก่อนถึง ${pinMap.get(stepBackTargetId)?.name || ''}`);
}
}
if(!useMultiCableAmp && ampCalcCfg?.ampVal > 0 && c.vecAtHit){
const boltedMaxA = calcFaultCurrentAtVector(c.vecAtHit,ampCalcCfg.faultType,srcBus,0,busKv,calFactor);
c.boltedMaxAmp = Math.round(boltedMaxA);
c.candImpliedRf = estimateImpliedRfOhm(c.vecAtHit,ampCalcCfg.ampVal,ampCalcCfg.faultType,srcBus,busKv,calFactor);
const ampRatio = ampCalcCfg.ampVal / Math.max(1,boltedMaxA);
if(ampRatio > 1.12){
score -= 26;
reasons.push(`⚠️ กระแสจริงสูงกว่าพิกัดลัดวงจรสูงสุดของกิ่งนี้ (~${c.boltedMaxAmp.toLocaleString()} A)`);
}else if(ampRatio > 1.04){
score -= 8;
reasons.push(`⚠️ กระแสจริงปริ่มเกินพิกัดช็อตตรงของกิ่งนี้เล็กน้อย (~${c.boltedMaxAmp.toLocaleString()} A)`);
}else if(ampRatio >= 0.92){
score += 18;
reasons.push(`⚡ กระแสตรงพิกัดลัดวงจรช็อตตรงของสายกิ่งนี้แม่นยำ (~${c.boltedMaxAmp.toLocaleString()} A)`);
}else if((c.candImpliedRf??99)<= 5.0){
score += 12;
reasons.push(`⚡ สอดคล้องพิกัดลัดวงจรของสาย (ช็อตตรงสูงสุด ~${c.boltedMaxAmp.toLocaleString()} A • Rf ~${c.candImpliedRf} Ω)`);
}else{
score += 6;
reasons.push(`⚡ เป็นไปได้กรณีมีความต้านทานดิน/กิ่งไม้แฝง (~${c.candImpliedRf} Ω • ช็อตตรงสูงสุด ~${c.boltedMaxAmp.toLocaleString()} A)`);
}
}
if(c.trippedPinName){
score += 15;
reasons.push(`💥 อยู่ท้ายอุปกรณ์สถานะทริป/ฟิวส์ขาด (${c.trippedPinName})`);
}
if(phasePruning?.requirement?.isFiltering && c.phaseCode && c.phaseCode !== 'ABC' && PhaseMod){
score += 8;
reasons.push(`⚡ กิ่งสายแยกตรงเฟสที่เกิดเหตุ (${PhaseMod.getPhaseMeta(c.phaseCode).shortTh})`);
}
if(mustPassId){
score += 14;
reasons.push(`📟 ผ่านจุดเห็นฟอลต์ (${pinMap.get(mustPassId)?.name || 'FI'})`);
}
if(c.bracketedPinName){
score += 12;
reasons.push(`📌 บีบโซนก่อนถึงจุดไฟไม่ผ่าน (${c.bracketedPinName})`);
}else if(c.clampedByFi){
reasons.push('📌 ปรับตำแหน่งเริ่มหลังจุดเห็นฟอลต์จริง');
}
if(bypassIsolateId && isNodeOnAncestorChain(c.fromId,bypassIsolateId,parentMap)){
score += 12;
reasons.push(`🔓 อยู่ในโซนหลังสวิตช์ที่สั่งปลด (${pinMap.get(bypassIsolateId)?.name || ''})`);
}
if(tripStatus === 'TL'){
if(!c.isBehindDf && !c.isAutoLateral){
score += 14;
reasons.push('⚡ สายเมนหลักสอดคล้องเหตุ T/L');
}else if(c.isBehindDf && !c.trippedPinName){
score -= 12;
}
}
if(outageReports.length > 0){
const dsPts = collectDownstreamSamplePoints(c.toId,c.fromId,adj,parentMap,60);
let directHits = 0,downstreamHits = 0,bestReportLabel = '';
outageReports.forEach((rep)=>{
const dDirect = haversineKm(c.lat,c.lon,rep.lat,rep.lon);
if(dDirect <= 0.70){
directHits += rep.isPrimary?2:1;
if(!bestReportLabel)bestReportLabel = rep.label;
return;
}
for(let i = 0;i < dsPts.length;i += 2){
if(haversineKm(dsPts[i][0],dsPts[i][1],rep.lat,rep.lon)<= 0.55){
downstreamHits++;
if(!bestReportLabel)bestReportLabel = rep.label;
break;
}
}
});
if(directHits > 0){
score += Math.min(30,20 +(directHits - 1)* 6);
reasons.push(`📞 ใกล้จุดรับแจ้งไฟดับ (${bestReportLabel})`);
}else if(downstreamHits > 0){
score += Math.min(22,14 +(downstreamHits - 1)* 4);
reasons.push(`📞 มีผู้แจ้งไฟดับปลายสายกิ่งนี้ (${downstreamHits} จุด)`);
}
}
if(historyHotspots.length > 0){
const pastHit = historyHotspots.find((h)=> haversineKm(c.lat,c.lon,h.lat,h.lon)<= 0.35);
if(pastHit){
score += 6;
reasons.push(`🕘 เคยเกิดเหตุซ้ำบริเวณนี้ (${pastHit.cause})`);
}
}
c.confidencePct = Math.max(18,Math.min(98,Math.round(score)));
c.reasons = reasons;
});
rawCandidates.sort((a,b)=>(b.confidencePct - a.confidencePct)||(a.totalActualKm - b.totalActualKm));
let impliedRfOhm = null;
if(!useMultiCableAmp && ampCalcCfg?.ampVal > 0 && rawCandidates.length > 0){
impliedRfOhm = rawCandidates[0].candImpliedRf??estimateImpliedRfOhm(rawCandidates[0].vecAtHit,ampCalcCfg.ampVal,ampCalcCfg.faultType,srcBus,busKv,calFactor);
}
return{
srcPin,redirectedFromUnwired:effectiveSourceId !== sourcePinId,
is115Kv,
targetKm,tolKm,tracedSegments,rfArcZones,
candidates:rawCandidates,maxReachKm,furthestPin,
ampCalcCfg,minEndFaultAmp,
upstreamKm:useUpstreamZ?upInfo.upstreamKm:0,
stationUgMeters,
exceededMidSwitchAmp,maxOriginAmp,
mustPassPin:mustPassId?pinMap.get(mustPassId):null,
bypassIsolatePin:bypassIsolateId?pinMap.get(bypassIsolateId):null,
excludedPinsList:Array.from(notPassSet).map((id)=> pinMap.get(id)).filter(Boolean),
clampedToMustPass,impliedRfOhm,distMap:elecDist,vecMap,
phasePruning
};
}
function clearFaultLocatorOverlay(){
faultLayerGroup?.clearLayers();
lastFaultResult = null;
selectedFaultCandidateIdx = 0;
const resBox = document.getElementById('scadaFaultResultBox');
if(resBox){resBox.innerHTML = '';resBox.classList.add('hidden');}
}
function renderExcludedNotPassChips(){
const bar = document.getElementById('scadaFaultExcludedChipsBar');
if(!bar)return;
if(excludedNotPassIds.size === 0){
bar.innerHTML = '';
bar.classList.add('hidden');
return;
}
const pins = getVisibleScadaPins();
const pinMap = new Map(pins.map((p)=>[p.id,p]));
const chipsHtml = Array.from(excludedNotPassIds).map((id)=>{
const p = pinMap.get(id);
if(!p)return '';
const safeId = escJsAttr(id);
return `<span class="inline-flex items-center gap-1 bg-rose-950/90 text-rose-200 border border-rose-400/50 px-2 py-0.5 rounded-full text-[10px] font-bold">🚫 ${escHtml(p.name)} <button type="button" onclick="removeFaultExcludedNotPassPin('${safeId}')" class="text-amber-300 hover:text-white font-extrabold ml-0.5">✕</button></span>`;
}).filter(Boolean);
if(!chipsHtml.length){
excludedNotPassIds.clear();
bar.innerHTML = '';
bar.classList.add('hidden');
return;
}
chipsHtml.push(`<button type="button" onclick="clearAllFaultExcludedPins()" class="text-[10px] text-slate-300 hover:text-white underline px-1">ล้างจุดตัดทั้งหมด</button>`);
bar.innerHTML = chipsHtml.join('');
bar.classList.remove('hidden');
}
function addFaultExcludedNotPassPin(pinId){
const sel = document.getElementById('scadaFaultNotPassSelect');
const id = String(pinId || sel?.value || '').trim();
if(sel)sel.value = '';
if(!id)return;
const mpId = document.getElementById('scadaFaultMustPassSelect')?.value || '';
if(id === mpId){
return window.showToast?.('⚠️ หมุดนี้ถูกเลือกเป็นจุดเห็นฟอลต์อยู่แล้ว ไม่สามารถตั้งเป็นจุดไฟไม่ผ่านซ้ำกันได้');
}
excludedNotPassIds.add(id);
renderExcludedNotPassChips();
if(lastFaultResult)executeFaultDistanceSearch(0,'auto');
}
function removeFaultExcludedNotPassPin(pinId){
excludedNotPassIds.delete(String(pinId || ''));
renderExcludedNotPassChips();
if(lastFaultResult)executeFaultDistanceSearch(0,'auto');
}
function clearAllFaultExcludedPins(){
excludedNotPassIds.clear();
renderExcludedNotPassChips();
if(lastFaultResult)executeFaultDistanceSearch(0,'auto');
}
function onFaultConstraintChanged(){
onFaultAmpParamsChanged(false);
if(lastFaultResult)executeFaultDistanceSearch(0,'auto');
}
function updateFaultNonLgWarningUI(){
const typeSel = document.getElementById('scadaFaultPhaseSelect');
const badge = document.getElementById('scadaFaultNonLgWarnBadge');
if(!badge)return;
const curType = String(typeSel?.value || 'LG').trim().toUpperCase();
const isNonLg = curType !== 'LG';
badge.classList.toggle('hidden',!isNonLg);
}
function onFaultTargetPhaseChanged(){
const PhaseMod = window.PeaScadaPhase;
const targetSel = document.getElementById('scadaFaultTargetPhaseSelect');
const typeSel = document.getElementById('scadaFaultPhaseSelect');
if(PhaseMod && targetSel && typeSel){
const normTarget = PhaseMod.normalizeFaultTargetPhases(targetSel.value);
const synced = PhaseMod.syncFaultTypeWithTargetPhases(typeSel.value,normTarget);
if(synced?.faultType && typeSel.value !== synced.faultType)typeSel.value = synced.faultType;
}
updateFaultNonLgWarningUI();
onFaultAmpParamsChanged(Boolean(lastFaultResult));
}
function onFaultPhaseTypeChanged(){
const PhaseMod = window.PeaScadaPhase;
const targetSel = document.getElementById('scadaFaultTargetPhaseSelect');
const typeSel = document.getElementById('scadaFaultPhaseSelect');
if(PhaseMod && targetSel && typeSel){
const synced = PhaseMod.syncTargetPhasesWithFaultType(typeSel.value,targetSel.value);
if(synced?.faultPhases && targetSel.value !== synced.faultPhases)targetSel.value = synced.faultPhases;
}
updateFaultNonLgWarningUI();
onFaultAmpParamsChanged(true);
}
function resetFaultLocatorInputs(silent = false){
activePacketApplySeq++;
active115KvMode = false;
lastEditedMetric = 'auto';
incomingReporterCoords = null;
stopFaultCalibWirePickMode();
clearSelectedCalibVirtualPoint();
excludedNotPassIds.clear();
renderExcludedNotPassChips();
try{localStorage.removeItem(FAULT_PKT_KEY);}catch(e){}
['scadaFaultKmInput','scadaFaultAmpInput','scadaFaultRfInput'].forEach((id)=>{
const el = document.getElementById(id);
if(el)el.value = '';
});
['scadaFaultMustPassSelect','scadaFaultNotPassSelect','scadaFaultBypassIsolateSelect'].forEach((id)=>{
const el = document.getElementById(id);
if(el)el.value = '';
});
const tripSel = document.getElementById('scadaFaultTripModeSelect');
if(tripSel)tripSel.value = 'AUTO';
const targetPhSel = document.getElementById('scadaFaultTargetPhaseSelect');
if(targetPhSel)targetPhSel.value = 'ALL';
const phSel = document.getElementById('scadaFaultPhaseSelect');
if(phSel)phSel.value = 'LG';
updateFaultNonLgWarningUI();
const tolSel = document.getElementById('scadaFaultTolSelect');
if(tolSel)tolSel.value = '0.15';
saveCalcPrefs({faultType:'LG'});
const hintEl = document.getElementById('scadaFaultAmpCalcBadge');
if(hintEl){
hintEl.textContent = DEFAULT_AMP_HINT_TEXT;
hintEl.className = 'text-[10.5px] text-slate-400';
}
clearFaultLocatorOverlay();
if(!silent)window.showToast?.('🧹 ล้างค่าคำนวณ ตัวกรอง FI และหมุดคาดการณ์เรียบร้อยแล้ว');
}
function clearQuickFaultLocatorFromMainForm(silent = false){
['tab1QuickFaultAmpInput','tab1QuickFaultKmInput'].forEach((id)=>{
const el = document.getElementById(id);
if(el)el.value = '';
});
const typeSel = document.getElementById('tab1QuickFaultTypeSelect');
if(typeSel)typeSel.value = 'AUTO';
syncMainFormFaultCurrentsToQuickBar();
try{localStorage.removeItem(FAULT_PKT_KEY);}catch(e){}
const clearPkt ={type:'SCADA_CLEAR_FAULT_LOCATOR',ts:Date.now()};
try{faultBc?.postMessage(clearPkt);}catch(e){}
try{document.getElementById('leftBrowserIframe')?.contentWindow?.postMessage(clearPkt,getSafePostOrigin());}catch(e){}
if(!silent)window.showToast?.('🧹 ล้างค่าระยะฟอลต์เรียบร้อยแล้ว');
}
function extractDeviceCodeTokensFromText(rawText){
const txt = String(rawText || '').replace(/(?:\(\s*ID[^)]*\)|\[\s*ID[^\]]*\])/gi,' ');
if(txt.length < 2)return[];
const re = /(?:^|[^a-z0-9])([a-z]{2,4}\d{0,2}\s*(?:cb|rc|vsc|vs|vb|df|s|tr|f)\s*-\s*[a-z0-9]+(?:-[a-z0-9]+)*|[a-z]{2,4}\d{1,2}\s*(?:cb|rc|vsc|vs|vb|df)\s*[0-9]+[a-z0-9-]*|(?:cb|rc|vsc|vs|vb|df)\s*-\s*[a-z0-9]+(?:-[a-z0-9]+)*)(?![a-z0-9])/gi;
const out =[],seen = new Set();
let m;
while((m = re.exec(txt))!== null){
const tok = String(m[1]|| '').trim().toLowerCase();
const compact = tok.replace(/[\s\-_]+/g,'');
if(compact.length >= 3 && !seen.has(compact)){
seen.add(compact);
out.push(tok);
}
}
return out;
}
function matchSingleDeviceHintChunk(rawChunk,candidatePins){
const clean = String(rawChunk || '').replace(/(?:\(\s*ID[^)]*\)|\[\s*ID[^\]]*\])/gi,'').trim().toLowerCase();
if(clean.length < 2 || !Array.isArray(candidatePins)|| !candidatePins.length)return null;
const exact = candidatePins.find((p)=> String(p.name || '').trim().toLowerCase()=== clean || String(p.scadaNode?.id || '').trim().toLowerCase()=== clean);
if(exact)return exact;
const strictDevRe = new RegExp(`(?:^|[^a-z0-9])${escapeRe(clean)}(?![0-9a-z])`,'i');
const strictHit = candidatePins.find((p)=> strictDevRe.test(String(p.name || '').trim()));
if(strictHit)return strictHit;
const devRe = new RegExp(`(?:^|[^a-z0-9])${escapeRe(clean)}(?![0-9])`,'i');
const bHit = candidatePins.find((p)=> devRe.test(String(p.name || '').trim()));
if(bHit)return bHit;
const revHit = candidatePins
.filter((p)=> String(p.name || '').trim().length >= 4)
.sort((a,b)=> String(b.name || '').length - String(a.name || '').length)
.find((p)=> new RegExp(`(?:^|[^a-z0-9])${escapeRe(String(p.name || '').trim())}(?![0-9a-z])`,'i').test(clean));
if(revHit)return revHit;
const codeTokens = extractDeviceCodeTokensFromText(clean);
for(const tok of codeTokens){
const tokCompact = tok.replace(/[\s\-_]+/g,'');
const tokRe = new RegExp(`(?:^|[^a-z0-9])${escapeRe(tok)}(?![0-9a-z])`,'i');
const byRe = candidatePins.find((p)=> tokRe.test(String(p.name || '').trim())|| tokRe.test(String(p.scadaNode?.id || '').trim()));
if(byRe)return byRe;
const byCompact = candidatePins.find((p)=>{
const pToks = extractDeviceCodeTokensFromText(`${p.name || ''} ${p.scadaNode?.id || ''}`);
return pToks.some((pt)=> pt.replace(/[\s\-_]+/g,'')=== tokCompact);
});
if(byCompact)return byCompact;
}
return null;
}
const NEG_DEVICE_CUE_PREFIX_RE = /(?:แต่\s*)?(?:fi\s*)?(?:ไม่\s*(?:ขึ้น|เห็น|ผ่าน|ทริป|โชว์|ทำงาน|ฟอลต์|ดับ)|ไฟ\s*ไม่\s*ผ่าน|fi\s*ปกติ)/i;
const NEG_DEVICE_CUE_SUFFIX_RE = /(?:fi\s*ปกติ|(?:^|[\s(])ปกติ\s*$)/i;
const NEG_DEVICE_TRANSITION_SPLIT_RE = /(?=(?:แต่\s*)?(?:fi\s*)?(?:ไม่\s*(?:ขึ้น|เห็น|ผ่าน|ทริป|โชว์|ทำงาน|ฟอลต์|ดับ)|ไฟ\s*ไม่\s*ผ่าน|fi\s*ปกติ))/i;
const POS_DEVICE_CUE_RESET_RE = /(?:^|\s)(?:fi\s*)?(?:ขึ้น|เห็น|ไฟผ่าน|ผ่าน|โชว์|ทริป)(?!\s*ปกติ)/i;
const DEVICE_HINT_LIST_SPLIT_RE = /\s*(?:,|\/|\||;|\+|&|->|→|➔|=>)\s*|\s+และ\s+/i;
function stripDeviceStatusCueWords(seg){
return String(seg || '')
.replace(/(?:แต่\s*)?(?:fi\s*)?(?:ไม่\s*(?:ขึ้น(?:ที่)?|เห็น(?:ฟอลต์)?|ผ่าน(?:ที่)?|ทริป|โชว์(?:ที่)?|ทำงาน|ฟอลต์|ดับ)|ไฟ\s*ไม่\s*ผ่าน|fi\s*ปกติ)/gi,' ')
.replace(/(?:^|\s)(?:fi\s*)?(?:ขึ้น(?:ที่)?|เห็น(?:ฟอลต์)?|ไฟผ่าน|ผ่าน(?:ที่)?|โชว์(?:ที่)?)(?=\s|$)/gi,' ')
.replace(/(?:^|\s)ปกติ\s*$/gi,' ')
.replace(/^[():\-\s]+|[():\-\s]+$/g,'')
.trim();
}
function parsePositiveAndNegativePinsFromDeviceHint(hintText,candidatePins){
const raw = String(hintText || '').replace(/(?:\(\s*ID[^)]*\)|\[\s*ID[^\]]*\])/gi,'').trim();
if(raw.length < 2 || !Array.isArray(candidatePins)|| !candidatePins.length){
return{positivePins:[],negativePins:[]};
}
const standaloneNegSegs =[];
const mainBody = raw.replace(/\(([^()]+)\)|\[([^\[\]]+)\]/g,(full,p1,p2)=>{
const inner = String(p1 ?? p2 ?? '').trim();
if(!inner)return ' ';
const hasNeg = NEG_DEVICE_CUE_PREFIX_RE.test(inner)|| NEG_DEVICE_CUE_SUFFIX_RE.test(inner);
const hasTok = extractDeviceCodeTokensFromText(inner).length > 0;
if(hasNeg){
standaloneNegSegs.push(inner);
return ' ';
}
if(hasTok)return `; ${inner} ;`;
return full;
});
const positivePins =[],negativePins =[];
const posIds = new Set(),negIds = new Set();
const collectFromSeg =(seg,isNeg)=>{
const targetArr = isNeg?negativePins:positivePins;
const targetSet = isNeg?negIds:posIds;
const pushHit =(p)=>{
if(!p || !p.id)return;
if(isNeg && posIds.has(p.id))return;
if(!targetSet.has(p.id)){
targetSet.add(p.id);
targetArr.push(p);
}
};
const segTokens = extractDeviceCodeTokensFromText(seg);
if(segTokens.length >= 2){
let matchedMulti = 0;
segTokens.forEach((tok)=>{
const hit = matchSingleDeviceHintChunk(tok,candidatePins);
if(hit){pushHit(hit);matchedMulti++;}
});
if(matchedMulti > 0)return;
}
const cleanedSeg = stripDeviceStatusCueWords(seg);
const hit =(cleanedSeg.length >= 2 && matchSingleDeviceHintChunk(cleanedSeg,candidatePins))
|| matchSingleDeviceHintChunk(seg,candidatePins);
pushHit(hit);
};
const rawClauses = mainBody
.split(DEVICE_HINT_LIST_SPLIT_RE)
.map((s)=> s.trim())
.filter((s)=> s.length >= 2);
let carryNegContext = false;
for(const clause of rawClauses){
const subSegs = clause.split(NEG_DEVICE_TRANSITION_SPLIT_RE).map((s)=> s.trim()).filter((s)=> s.length >= 2);
for(const sub of subSegs){
const hasNegPrefix = NEG_DEVICE_CUE_PREFIX_RE.test(sub);
const hasNegSuffix = NEG_DEVICE_CUE_SUFFIX_RE.test(sub);
if(hasNegPrefix){
carryNegContext = true;
}else if(!hasNegSuffix && POS_DEVICE_CUE_RESET_RE.test(sub)){
carryNegContext = false;
}
const isNeg = hasNegPrefix || hasNegSuffix || carryNegContext;
collectFromSeg(sub,isNeg);
}
}
standaloneNegSegs.forEach((negSeg)=>{
negSeg
.split(DEVICE_HINT_LIST_SPLIT_RE)
.map((s)=> s.trim())
.filter((s)=> s.length >= 2)
.forEach((s)=> collectFromSeg(s,true));
});
return{
positivePins,
negativePins:negativePins.filter((p)=> !posIds.has(p.id))
};
}
function findAllMatchingPinsByTextHint(hintText,candidatePins){
const raw = String(hintText || '').replace(/(?:\(\s*ID[^)]*\)|\[\s*ID[^\]]*\])/gi,'').trim();
if(raw.length < 2 || !Array.isArray(candidatePins)|| !candidatePins.length)return[];
const segments = raw.split(DEVICE_HINT_LIST_SPLIT_RE).map((s)=> s.trim()).filter((s)=> s.length >= 2);
const results =[],seenIds = new Set();
const pushPin =(p)=>{
if(p && p.id && !seenIds.has(p.id)){
seenIds.add(p.id);
results.push(p);
}
};
for(const seg of segments){
const segTokens = extractDeviceCodeTokensFromText(seg);
if(segTokens.length >= 2){
let matchedMulti = 0;
segTokens.forEach((tok)=>{
const hit = matchSingleDeviceHintChunk(tok,candidatePins);
if(hit){pushPin(hit);matchedMulti++;}
});
if(matchedMulti > 0)continue;
}
const cleanedSeg = stripDeviceStatusCueWords(seg);
pushPin((cleanedSeg.length >= 2 && matchSingleDeviceHintChunk(cleanedSeg,candidatePins))|| matchSingleDeviceHintChunk(seg,candidatePins));
}
return results;
}
function findMatchingPinByTextHint(hintText,candidatePins){
const hits = findAllMatchingPinsByTextHint(hintText,candidatePins);
return hits.length > 0?hits[0]:null;
}
function populateFilterAndCalibDropdowns(allCandidates,srcId){
const mpSel = document.getElementById('scadaFaultMustPassSelect');
const npSel = document.getElementById('scadaFaultNotPassSelect');
const isoSel = document.getElementById('scadaFaultBypassIsolateSelect');
const isGlobal = getCurrentScopeKey()=== '__ADMIN_ALL__';
const srcPinObj = allCandidates.find((p)=> p.id === srcId);
const srcGrp = srcPinObj?getPinOwnerGroup(srcPinObj):null;
const filteredPins = allCandidates.filter((p)=>{
if(p.id === srcId || String(p.scadaNode?.t || '').toUpperCase()=== 'GEN')return false;
if(srcGrp && getPinOwnerGroup(p)!== srcGrp)return false;
return true;
});
const switchOpts = filteredPins.map((p)=>{
const t = p.scadaNode?.t || 'หมุด';
const st = String(p.scadaNode?.st || 'C').toUpperCase();
const stTag = st === 'O'?' (ปลด O)':(st === 'F'?' (ทริป F)':'');
const grpPrefix =(isGlobal && !srcGrp)?`(${getPinOwnerGroup(p)}) `:'';
return `<option value="${escHtml(p.id)}">${escHtml(grpPrefix)}[${escHtml(t)}] ${escHtml(p.name)}${stTag}</option>`;
}).join('');
const openSwitchCandidates = filteredPins.filter((p)=> SWITCHABLE_TYPES.has(String(p.scadaNode?.t || '').toUpperCase()));
const isoOpts = openSwitchCandidates.map((p)=>{
const st = String(p.scadaNode?.st || 'C').toUpperCase();
const stTag = st === 'O'?'🔓 ปลดอยู่ • ':(st === 'F'?'💥 ทริปอยู่ • ':'');
return `<option value="${escHtml(p.id)}">${stTag}[${escHtml(p.scadaNode?.t)}] ${escHtml(p.name)}</option>`;
}).join('');
if(mpSel && document.activeElement !== mpSel){
const prev = mpSel.value;
const html = `<option value="">🟢 ผ่านจุด/เห็นฟอลต์: ไม่ระบุ</option>${switchOpts}`;
if(mpSel.__lastHtml !== html){
mpSel.innerHTML = html;
mpSel.__lastHtml = html;
if(prev && filteredPins.some((p)=> p.id === prev))mpSel.value = prev;
}
}
if(npSel && document.activeElement !== npSel){
const html = `<option value="">➕ ตัดจุด FI ปกติ/ไฟไม่ผ่าน (เลือกสะสมได้)...</option>${switchOpts}`;
if(npSel.__lastHtml !== html){
npSel.innerHTML = html;
npSel.__lastHtml = html;
}
}
if(isoSel && document.activeElement !== isoSel){
const prev = isoSel.value;
const html = `<option value="">🔓 ทะลุสวิตช์เพิ่งปลดแยกโซน: ไม่ระบุ</option>${isoOpts}`;
if(isoSel.__lastHtml !== html){
isoSel.innerHTML = html;
isoSel.__lastHtml = html;
if(prev && openSwitchCandidates.some((p)=> p.id === prev))isoSel.value = prev;
}
}
if(selectedCalibVirtualPoint && srcId && selectedCalibVirtualPoint.sourcePinId && selectedCalibVirtualPoint.sourcePinId !== srcId){
clearSelectedCalibVirtualPoint();
}
renderExcludedNotPassChips();
updateCalibBadgeUI(srcId);
}
function extractFeederHintTokens(rawFeeder){
const cleaned = String(rawFeeder || '').replace(/(?:\(\s*ID[^)]*\)|\[\s*ID[^\]]*\])/gi,'').trim();
if(!cleaned)return{cleanFd:'',feederCode:'',fNum:null};
const cleanFd = cleaned.toUpperCase().replace(/\s+/g,'');
const codeMatch = cleaned.match(/\b([A-Z]{2,4})\s*F?\s*0*(\d{1,2})(?=(?:[\s\-_]*(?:CB|RC|VS|VSC|VB|DF|S|TR|F)\b|[\s\-_]+\d|$))/i);
let feederCode = '';
let fNum = null;
if(codeMatch){
const numVal = parseInt(codeMatch[2],10);
if(!isNaN(numVal)){
fNum = numVal;
feederCode = `${codeMatch[1].toUpperCase()}${String(numVal).padStart(2,'0')}`;
}
}else{
const genericM = cleaned.match(/^(?:F|LINE|FEEDER|วงจร|สายส่ง|CB|RC)?\s*-?\s*0*(\d{1,2})\s*$/i);
if(genericM){
const numVal = parseInt(genericM[1],10);
if(!isNaN(numVal))fNum = numVal;
}
}
if(!feederCode){
const pinStyleFd = extractPinFeederCode({name:cleaned});
if(pinStyleFd){
feederCode = pinStyleFd;
const tailNum = pinStyleFd.match(/0*(\d{1,2})$/);
if(fNum === null && tailNum)fNum = parseInt(tailNum[1],10);
}
}
return{cleanFd,feederCode,fNum};
}
function findExactOrTwinPinForCircuit(rawCircuit,pins,wiredIds,sourceBreakers,allCandidates){
const raw = String(rawCircuit || '').trim();
if(!raw || raw === '-')return null;
const stripped = raw.replace(/(?:\(\s*ID[^)]*\)|\[\s*ID[^\]]*\])/gi,'').trim();
if(stripped.length < 2)return null;
const lower = stripped.toLowerCase();
const compact = lower.replace(/[\s\-_]+/g,'');
const candidateSet = new Set((allCandidates ||[]).map((p)=> p.id));
const resolveToCandidate =(pin)=>{
if(!pin)return null;
if(candidateSet.has(pin.id))return pin;
const twin = resolveWiredTwinSourcePin(pin.id,pins,wiredIds);
if(twin && candidateSet.has(twin.id))return twin;
return candidateSet.size === 0?pin:null;
};
const searchPools =[sourceBreakers ||[],allCandidates ||[],pins ||[]];
for(const pool of searchPools){
const exactHit = pool.find((p)=>{
if(!p)return false;
if(String(p.id || '').trim()=== raw || String(p.id || '').trim()=== stripped)return true;
const nm = String(p.name || '').trim().toLowerCase();
const scId = String(p.scadaNode?.id || '').trim().toLowerCase();
return nm === lower ||(scId && scId === lower);
});
const resolvedExact = resolveToCandidate(exactHit);
if(resolvedExact)return resolvedExact;
}
if(compact.length >= 4){
for(const pool of searchPools){
const compactHit = pool.find((p)=>{
const nmCompact = String(p?.name || '').trim().toLowerCase().replace(/[\s\-_]+/g,'');
return nmCompact === compact;
});
const resolvedCompact = resolveToCandidate(compactHit);
if(resolvedCompact)return resolvedCompact;
}
}
return null;
}
function findLiveBackfeedRootForOpenBreaker(openBreakerPin,probeSeedIds,bypassPinIds,pins,allCandidates){
if(!openBreakerPin || String(openBreakerPin.scadaNode?.st || 'C').toUpperCase()!== 'O')return null;
if(!Array.isArray(pins)|| pins.length === 0)return null;
const pinMap = new Map(pins.map((p)=>[p.id,p]));
if(!pinMap.has(openBreakerPin.id))return null;
const bypassSet = new Set((bypassPinIds ||[]).filter((id)=> id && id !== openBreakerPin.id));
const{adj,busbarHubIds,trueRootIds}= buildScadaGraphs(pins,pinMap,true,'SAC185',false,bypassSet);
if(!trueRootIds.has(openBreakerPin.id))return null;
const ownerGrp = getPinOwnerGroup(openBreakerPin);
const validHintSeeds =(probeSeedIds ||[]).filter((id)=>{
if(!id || id === openBreakerPin.id || busbarHubIds.has(id))return false;
const p = pinMap.get(id);
return Boolean(p && getPinOwnerGroup(p)=== ownerGrp);
});
const neighborSeeds =(adj.get(openBreakerPin.id)||[])
.map((nb)=> nb.toId)
.filter((id)=>{
if(!id || id === openBreakerPin.id || busbarHubIds.has(id)|| trueRootIds.has(id))return false;
const p = pinMap.get(id);
return Boolean(p && getPinOwnerGroup(p)=== ownerGrp);
});
const searchFromSeeds =(seedList)=>{
if(!seedList.length)return null;
const seedSet = new Set(seedList);
const dMap = new Map(),vis = new Set(),pq =[];
seedList.forEach((sid)=>{dMap.set(sid,0);pq.push({id:sid,d:0});});
const liveRoots =[];
while(pq.length > 0){
pq.sort((a,b)=> a.d - b.d);
const{id:u,d:du}= pq.shift();
if(vis.has(u))continue;
vis.add(u);
const uPin = pinMap.get(u);
if(!uPin || busbarHubIds.has(u))continue;
const uT = String(uPin.scadaNode?.t || 'PIN').toUpperCase();
const uSt = String(uPin.scadaNode?.st || 'C').toUpperCase();
if(uT === 'DDE')continue;
if(u !== openBreakerPin.id && trueRootIds.has(u)){
if(getPinOwnerGroup(uPin)=== ownerGrp && uSt !== 'O'){
liveRoots.push({pin:uPin,dist:du});
}
continue;
}
if(!seedSet.has(u)&& !bypassSet.has(u)&& SWITCHABLE_TYPES.has(uT)&& uSt === 'O')continue;
(adj.get(u)||[]).forEach((nb)=>{
if(nb.toId === openBreakerPin.id || busbarHubIds.has(nb.toId))return;
const nbPin = pinMap.get(nb.toId);
if(!nbPin || getPinOwnerGroup(nbPin)!== ownerGrp)return;
const nbT = String(nbPin.scadaNode?.t || 'PIN').toUpperCase();
const nbSt = String(nbPin.scadaNode?.st || 'C').toUpperCase();
if(nbT === 'DDE' || nbT === 'GEN')return;
if(!trueRootIds.has(nb.toId)&& !bypassSet.has(nb.toId)&& SWITCHABLE_TYPES.has(nbT)&& nbSt === 'O')return;
const nd = du +(nb.lenKm??0);
if(nd <(dMap.get(nb.toId)??Infinity)){
dMap.set(nb.toId,nd);
pq.push({id:nb.toId,d:nd});
}
});
}
if(!liveRoots.length)return null;
liveRoots.sort((a,b)=> a.dist - b.dist);
const bestPin = liveRoots[0].pin;
if(Array.isArray(allCandidates)&& allCandidates.length > 0){
return allCandidates.find((c)=> c.id === bestPin.id)|| bestPin;
}
return bestPin;
};
return searchFromSeeds(validHintSeeds)|| searchFromSeeds(neighborSeeds);
}
function rankPinsByActiveDistanceFromSource(sourcePinId,targetPins,extraBypassIds,pins){
if(!Array.isArray(targetPins)|| targetPins.length === 0)return[];
if(!sourcePinId || !Array.isArray(pins)|| pins.length === 0 || targetPins.length === 1){
return targetPins.map((pin,idx)=>({pin,distKm:null,idx}));
}
const pinMap = new Map(pins.map((p)=>[p.id,p]));
const srcPin = pinMap.get(sourcePinId);
if(!srcPin)return targetPins.map((pin,idx)=>({pin,distKm:null,idx}));
const bypassSet = new Set([sourcePinId,...(extraBypassIds ||[]),...targetPins.map((p)=> p.id)].filter(Boolean));
const{adj,busbarHubIds,trueRootIds}= buildScadaGraphs(pins,pinMap,true,'SAC185',false,bypassSet);
const{transitHubIds,blockedHubExitPairs}= buildTransitHubsAndFeederGate(sourcePinId,pinMap,adj,busbarHubIds);
targetPins.forEach((p)=>{if(p?.id && !busbarHubIds.has(p.id))transitHubIds.add(p.id);});
(extraBypassIds ||[]).forEach((id)=>{if(id && !busbarHubIds.has(id))transitHubIds.add(id);});
const distMap = new Map([[sourcePinId,0]]),vis = new Set(),pq =[{id:sourcePinId,d:0}];
while(pq.length > 0){
pq.sort((a,b)=> a.d - b.d);
const{id:u,d:du}= pq.shift();
if(vis.has(u))continue;
vis.add(u);
const uPin = pinMap.get(u);
if(u !== sourcePinId && isBarrierTerminalNode(uPin,srcPin,true,bypassSet,busbarHubIds,transitHubIds,trueRootIds))continue;
(adj.get(u)||[]).forEach((nb)=>{
if(blockedHubExitPairs.has(`${u}__${nb.toId}`))return;
const nbPin = pinMap.get(nb.toId);
if(nb.toId !== sourcePinId && isBarrierTerminalNode(nbPin,srcPin,true,bypassSet,busbarHubIds,transitHubIds,trueRootIds))return;
const nd = du +(nb.lenKm??0);
if(nd <(distMap.get(nb.toId)??Infinity)){
distMap.set(nb.toId,nd);
pq.push({id:nb.toId,d:nd});
}
});
}
return targetPins.map((pin,idx)=>({
pin,
distKm:distMap.has(pin.id)?distMap.get(pin.id):null,
idx
}));
}
function matchBestFaultSourceAndFilters({
preferFeeder = '',
preferFeederCodeHint = '',
preferDevice = '',
preferStation = '',
preferIsolate = '',
pins =[],
wiredIds = new Set(),
sourceBreakers =[],
allCandidates =[],
prevVal = ''
}={}){
let matchedFeederBreaker = null;
let isExactFeederPinMatch = false;
if(preferFeeder){
const directPin = findExactOrTwinPinForCircuit(preferFeeder,pins,wiredIds,sourceBreakers,allCandidates);
if(directPin){
matchedFeederBreaker = directPin;
isExactFeederPinMatch = true;
}
}
if(!matchedFeederBreaker &&(preferFeeder || preferFeederCodeHint || preferStation)){
let{cleanFd,feederCode,fNum}= extractFeederHintTokens(preferFeeder);
if(!feederCode && preferFeederCodeHint){
const hintTok = extractFeederHintTokens(preferFeederCodeHint);
if(hintTok.feederCode)feederCode = hintTok.feederCode;
if(fNum === null && hintTok.fNum !== null)fNum = hintTok.fNum;
if(!cleanFd && hintTok.cleanFd)cleanFd = hintTok.cleanFd;
}
const cleanSt = String(preferStation || '').trim().replace(/\s+/g,'');
const stPrefixes =[];
const engSt =(cleanSt.toUpperCase().match(/[A-Z]{2,4}/)||[''])[0];
if(engSt)stPrefixes.push(engSt);
if(/บ้านบึง/.test(cleanSt))stPrefixes.push('BBA','BBB','BB');
else if(/บึง1/.test(cleanSt))stPrefixes.push('BNF','BNG','BNA','BN1');
else if(/บึง2/.test(cleanSt))stPrefixes.push('BNB','BN2');
else if(/บึง3/.test(cleanSt))stPrefixes.push('BNC','BN3');
else if(/บึง4/.test(cleanSt))stPrefixes.push('BND','BN4');
else if(/^บึง/.test(cleanSt))stPrefixes.push('BN');
else if(/บ่อวิน1/.test(cleanSt))stPrefixes.push('BWA','BWF','BW1');
else if(/บ่อวิน2/.test(cleanSt))stPrefixes.push('BWB','BW2');
else if(/ปิ่นทอง1/.test(cleanSt))stPrefixes.push('PTA','PT1');
else if(/ปิ่นทอง2/.test(cleanSt))stPrefixes.push('PTB','PT2');
else if(/ปิ่นทอง3/.test(cleanSt))stPrefixes.push('PTC','PT3');
else if(/เหมราช1/.test(cleanSt))stPrefixes.push('HEA','HMA','HE1','HM1');
else if(/เหมราช2/.test(cleanSt))stPrefixes.push('HEB','HMB','HE2','HM2');
else if(/เขาไม้แก้ว/.test(cleanSt))stPrefixes.push('KMK','KMA','KM');
else if(/ปลวกแดง1/.test(cleanSt))stPrefixes.push('PDA','PD1');
else if(/ปลวกแดง2/.test(cleanSt))stPrefixes.push('PDB','PD2');
else if(/อีสเทิร์น/.test(cleanSt))stPrefixes.push('ESC','ESB','ESA','ES');
else if(/อมตะ/.test(cleanSt))stPrefixes.push('AMB','ACB','AMA','AC');
const pool = sourceBreakers.length > 0?sourceBreakers:allCandidates;
const explicitRcHint = /\bRC\b/i.test(String(preferFeeder || ''));
let scorerRootIds = null;
if(pins.length > 0){
const sPinMap = new Map(pins.map((p)=>[p.id,p]));
const sGraphs = buildScadaGraphs(pins,sPinMap,false,'SAC185',false,null);
scorerRootIds = sGraphs.trueRootIds;
}
const scored = pool.map((b)=>{
const bFd = String(b.scadaNode?.fd || '').toUpperCase().replace(/\s+/g,'');
const bExtractedFd = extractPinFeederCode(b);
const bEqType = String(b.scadaNode?.t || '').toUpperCase();
const bTxt = `${bFd} ${b.name || ''} ${b.note || ''}`.toUpperCase();
const bTxtNoSpace = `${b.name || ''}${b.note || ''}`.replace(/\s+/g,'');
let score =(isSubstationBreakerOrSourceNode(b)?25:0)+((bFd && cleanFd && bFd === cleanFd)?120:0);
if(!explicitRcHint){
if(scorerRootIds && scorerRootIds.has(b.id))score += 20;
if(bEqType === 'CB' || /\bCB\b/i.test(String(b.name || '')))score += 15;
}else if(bEqType === 'RC' || /\bRC\b/i.test(String(b.name || ''))){
score += 20;
}
if(feederCode &&(bFd === feederCode || bExtractedFd === feederCode))score += 110;
if(fNum !== null){
const fdM = Array.from(bTxt.matchAll(/(?:\b(?!KV)[A-Z]{2,4}\s*F?\s*0*(\d+)|\bF\s*0*(\d+)|วงจร\s*0*(\d+))(?![0-9]|KV)/gi));
if(fdM.some((m)=> parseInt(m[1]|| m[2]|| m[3],10)=== fNum))score += 65;
else if(Array.from(bTxt.matchAll(/\b(?:CB|RC)\s*-?\s*0*(\d+)(?![0-9])/gi)).some((m)=> parseInt(m[1],10)=== fNum))score += 45;
}
if(stPrefixes.some((px)=> bFd.startsWith(px)|| String(b.name || '').toUpperCase().startsWith(px)|| bTxt.includes(px)))score += 40;
if(cleanSt && bTxtNoSpace.includes(cleanSt))score += 30;
return{b,score};
}).filter((x)=> x.score >= 45).sort((a,b)=> b.score - a.score);
if(scored.length > 0)matchedFeederBreaker = scored[0].b;
}
let unmatchedDeviceHint = '';
let matchedMustPassPin = null;
let redirectedBackfeedInfo = null;
const scopedCandidatePool = matchedFeederBreaker
?allCandidates.filter((p)=> getPinOwnerGroup(p)=== getPinOwnerGroup(matchedFeederBreaker))
:allCandidates;
let parsedDev = parsePositiveAndNegativePinsFromDeviceHint(preferDevice,scopedCandidatePool);
if(!parsedDev.positivePins.length && !parsedDev.negativePins.length){
parsedDev = parsePositiveAndNegativePinsFromDeviceHint(preferDevice,allCandidates);
}
const matchedDevicePins = parsedDev.positivePins;
const rawNegativeDevicePins = parsedDev.negativePins;
const devPin = matchedDevicePins[0]|| null;
if(preferDevice && preferDevice.trim().length >= 2 && !devPin && !rawNegativeDevicePins.length){
unmatchedDeviceHint = preferDevice.trim();
}
let matchedIsolatePins = findAllMatchingPinsByTextHint(preferIsolate,scopedCandidatePool);
if(!matchedIsolatePins.length)matchedIsolatePins = findAllMatchingPinsByTextHint(preferIsolate,allCandidates);
let effectiveFeederSource = matchedFeederBreaker;
if(matchedFeederBreaker && String(matchedFeederBreaker.scadaNode?.st || 'C').toUpperCase()=== 'O' && pins.length > 0){
const probeSeedIds =[
...matchedDevicePins.map((p)=> p.id),
...matchedIsolatePins.map((p)=> p.id),
...rawNegativeDevicePins.map((p)=> p.id)
];
const bypassIds =[
...matchedIsolatePins.map((p)=> p.id),
...matchedDevicePins.map((p)=> p.id)
];
const liveBackfeedRoot = findLiveBackfeedRootForOpenBreaker(matchedFeederBreaker,probeSeedIds,bypassIds,pins,allCandidates);
if(liveBackfeedRoot && liveBackfeedRoot.id !== matchedFeederBreaker.id){
effectiveFeederSource = liveBackfeedRoot;
redirectedBackfeedInfo ={
fromId:matchedFeederBreaker.id,
fromName:matchedFeederBreaker.name || matchedFeederBreaker.id,
toId:liveBackfeedRoot.id,
toName:liveBackfeedRoot.name || liveBackfeedRoot.id
};
}
}
let selectedSourceId = '';
if(effectiveFeederSource){
selectedSourceId = effectiveFeederSource.id;
}else if(devPin){
selectedSourceId = devPin.id;
}else if(prevVal && allCandidates.some((p)=> p.id === prevVal)){
selectedSourceId = prevVal;
}else if(allCandidates.length > 0){
selectedSourceId = allCandidates[0].id;
}
const selectedSrcObj = allCandidates.find((p)=> p.id === selectedSourceId)
|| pins.find((p)=> p.id === selectedSourceId)
|| effectiveFeederSource
|| null;
const srcOwnerGrp = selectedSrcObj?getPinOwnerGroup(selectedSrcObj):'';
const validIsolateCandidates = matchedIsolatePins.filter((p)=> p.id !== selectedSourceId &&(!srcOwnerGrp || getPinOwnerGroup(p)=== srcOwnerGrp));
let matchedIsolatePin = validIsolateCandidates[0]|| null;
if(validIsolateCandidates.length > 1){
const rankedIso = rankPinsByActiveDistanceFromSource(
selectedSourceId,
validIsolateCandidates,
matchedDevicePins.map((p)=> p.id),
pins
);
const reachableIso = rankedIso.filter((r)=> r.distKm !== null);
if(reachableIso.length > 0){
reachableIso.sort((a,b)=>{
const aOpen = String(a.pin.scadaNode?.st || 'C').toUpperCase()=== 'O'?1:0;
const bOpen = String(b.pin.scadaNode?.st || 'C').toUpperCase()=== 'O'?1:0;
return(bOpen - aOpen)||(a.distKm - b.distKm)||(a.idx - b.idx);
});
matchedIsolatePin = reachableIso[0].pin;
}
}
const validMustPassCandidates = matchedDevicePins.filter((p)=> p.id !== selectedSourceId &&(!srcOwnerGrp || getPinOwnerGroup(p)=== srcOwnerGrp));
if(validMustPassCandidates.length === 1){
matchedMustPassPin = validMustPassCandidates[0];
}else if(validMustPassCandidates.length > 1){
const rankedMp = rankPinsByActiveDistanceFromSource(
selectedSourceId,
validMustPassCandidates,
matchedIsolatePin?[matchedIsolatePin.id]:[],
pins
);
const reachableMp = rankedMp.filter((r)=> r.distKm !== null);
if(reachableMp.length > 0){
reachableMp.sort((a,b)=>(b.distKm - a.distKm)||(b.idx - a.idx));
matchedMustPassPin = reachableMp[0].pin;
}else{
matchedMustPassPin = validMustPassCandidates[validMustPassCandidates.length - 1];
}
}
const matchedNotPassPins = rawNegativeDevicePins.filter((p)=>
p.id !== selectedSourceId &&
(!matchedMustPassPin || p.id !== matchedMustPassPin.id)&&
(!srcOwnerGrp || getPinOwnerGroup(p)=== srcOwnerGrp)
);
return{
selectedSourceId,
matchedFeederBreaker,
isExactFeederPinMatch,
unmatchedDeviceHint,
matchedMustPassPin,
matchedIsolatePin,
matchedNotPassPins,
redirectedBackfeedInfo
};
}
function populateFaultSourceDropdown(preferFeeder = '',preferDevice = '',preferStation = '',preferIsolate = '',preferFeederCodeHint = ''){
const sel = document.getElementById('scadaFaultSourceSelect');
if(!sel)return{unmatchedDeviceHint:'',matchedMustPassPin:null,matchedIsolatePin:null,matchedNotPassPins:[],redirectedBackfeedInfo:null};
const hasPrefer = Boolean(preferFeeder || preferFeederCodeHint || preferDevice || preferStation || preferIsolate);
if(!hasPrefer && document.activeElement === sel && sel.options.length > 0){
return{unmatchedDeviceHint:'',matchedMustPassPin:null,matchedIsolatePin:null,matchedNotPassPins:[],redirectedBackfeedInfo:null};
}
const pins = getVisibleScadaPins();
const isGlobal = getCurrentScopeKey()=== '__ADMIN_ALL__';
const prevVal = sel.value;
const wiredIds = collectValidWiredPinIds(pins);
const requireWired = wiredIds.size > 0;
const sourceBreakers =[],switches =[],wiredPlainPins =[];
pins.forEach((p)=>{
if(requireWired && !wiredIds.has(p.id))return;
const t = String(p.scadaNode?.t || 'PIN').toUpperCase();
if(t === 'CB' || t === 'RC' || /\(\s*(?:CB|RC)\b/i.test(String(p.name || ''))){
sourceBreakers.push(p);
}else if(['VB','VS','VSC','S','DF','GEN'].includes(t)){
switches.push(p);
}else if(wiredIds.has(p.id)&& !isNodeTTap(p,pins)){
wiredPlainPins.push(p);
}
});
const byName =(a,b)=> String(a.name || '').localeCompare(String(b.name || ''),'th',{numeric:true,sensitivity:'base'});
sourceBreakers.sort(byName);
switches.sort(byName);
wiredPlainPins.sort(byName);
const grpTag =(p)=> isGlobal?`(${escHtml(getPinOwnerGroup(p))}) `:'';
const allCandidates =[...sourceBreakers,...switches,...wiredPlainPins];
const opts =[
...sourceBreakers.map((b)=> `<option value="${escHtml(b.id)}">■ ${grpTag(b)}[${escHtml(b.scadaNode?.t || 'CB')}] ${escHtml(b.name)}${b.scadaNode?.fd?` (${escHtml(b.scadaNode.fd)})`:''}</option>`),
...switches.map((s)=> `<option value="${escHtml(s.id)}">${s.scadaNode?.t === 'VB'?'▣':'⚡'} ${grpTag(s)}[${escHtml(s.scadaNode?.t)}] ${escHtml(s.name)}</option>`),
...wiredPlainPins.map((wp)=> `<option value="${escHtml(wp.id)}">📍 ${grpTag(wp)}[หมุด] ${escHtml(wp.name)}</option>`)
];
const nextOptsHtml = opts.length?opts.join(''):'<option value="">-- ยังไม่มีหมุดที่เชื่อมสายไฟในผัง --</option>';
if(sel.__lastOptsHtml !== nextOptsHtml || sel.options.length === 0){
sel.innerHTML = nextOptsHtml;
sel.__lastOptsHtml = nextOptsHtml;
if(prevVal){
if(allCandidates.some((p)=> p.id === prevVal)){
sel.value = prevVal;
}else{
const twin = resolveWiredTwinSourcePin(prevVal,pins,wiredIds);
if(twin && allCandidates.some((p)=> p.id === twin.id))sel.value = twin.id;
}
}
}
const matchOut = matchBestFaultSourceAndFilters({
preferFeeder,
preferFeederCodeHint,
preferDevice,
preferStation,
preferIsolate,
pins,
wiredIds,
sourceBreakers,
allCandidates,
prevVal:sel.value || prevVal
});
if(matchOut.selectedSourceId && allCandidates.some((p)=> p.id === matchOut.selectedSourceId)){
sel.value = matchOut.selectedSourceId;
}
populateFilterAndCalibDropdowns(allCandidates,sel.value);
if(matchOut.matchedMustPassPin){
const mpSel = document.getElementById('scadaFaultMustPassSelect');
if(mpSel)mpSel.value = matchOut.matchedMustPassPin.id;
}
if(matchOut.matchedIsolatePin && matchOut.matchedIsolatePin.id !== sel.value){
const isoSel = document.getElementById('scadaFaultBypassIsolateSelect');
if(isoSel)isoSel.value = matchOut.matchedIsolatePin.id;
}
if(Array.isArray(matchOut.matchedNotPassPins)&& matchOut.matchedNotPassPins.length > 0){
matchOut.matchedNotPassPins.forEach((np)=>{
if(np?.id && np.id !== sel.value && np.id !== matchOut.matchedMustPassPin?.id){
excludedNotPassIds.add(np.id);
}
});
renderExcludedNotPassChips();
}
return{
unmatchedDeviceHint:matchOut.unmatchedDeviceHint,
matchedMustPassPin:matchOut.matchedMustPassPin,
matchedIsolatePin:matchOut.matchedIsolatePin,
matchedNotPassPins:matchOut.matchedNotPassPins,
redirectedBackfeedInfo:matchOut.redirectedBackfeedInfo
};
}
function getSelectedSourceUpstreamQuick(srcId,cableKey,stopOpen,autoLateral,stationUg = true,extraBypassIds = null){
if(!srcId)return{upstreamVec:{r1:0,x1:0,r0:0,x0:0},upstreamKm:0,stationUgKm:0,parentBrkId:'',parentBrkName:''};
const pins = getVisibleScadaPins();
const wiredIds = collectValidWiredPinIds(pins);
const resolved = resolveWiredTwinSourcePin(srcId,pins,wiredIds);
if(!resolved)return{upstreamVec:{r1:0,x1:0,r0:0,x0:0},upstreamKm:0,stationUgKm:0,parentBrkId:'',parentBrkName:''};
const pinMap = new Map(pins.map((p)=>[p.id,p]));
const uiMustPass = typeof document !== 'undefined'?(document.getElementById('scadaFaultMustPassSelect')?.value || ''):'';
const uiBypassIso = typeof document !== 'undefined'?(document.getElementById('scadaFaultBypassIsolateSelect')?.value || ''):'';
const bypassSet = new Set([resolved.id,uiMustPass,uiBypassIso,...(extraBypassIds ||[])].filter((id)=> id && pinMap.has(id)));
const{adj,fullPhysAdj,busbarHubIds,trueRootIds}= buildScadaGraphs(pins,pinMap,stopOpen,cableKey,autoLateral,bypassSet);
const{transitHubIds}= buildTransitHubsAndFeederGate(resolved.id,pinMap,adj,busbarHubIds);
return computeUpstreamFilterAndVector(resolved.id,pins,pinMap,adj,fullPhysAdj,busbarHubIds,transitHubIds,stationUg,trueRootIds,bypassSet);
}
function readPage2AmpCalcConfig(updateKmPreview = false){
const ampRaw = parseFloat(document.getElementById('scadaFaultAmpInput')?.value || '');
const faultType = document.getElementById('scadaFaultPhaseSelect')?.value || 'LG';
const rawTargetPh = document.getElementById('scadaFaultTargetPhaseSelect')?.value || 'ALL';
const faultPhases = window.PeaScadaPhase?window.PeaScadaPhase.normalizeFaultTargetPhases(rawTargetPh):'ALL';
const rawCableKey = document.getElementById('scadaFaultCableSelect')?.value || 'SAC185';
const sourceKey = document.getElementById('scadaFaultSubZSelect')?.value || 'SUB_50MVA';
const rawBusKv = parseFloat(document.getElementById('scadaFaultBusKvSelect')?.value || String(DEFAULT_BUS_KV))|| DEFAULT_BUS_KV;
const rfOhm = Math.max(0,parseFloat(document.getElementById('scadaFaultRfInput')?.value || '0')|| 0);
const rawAutoLateral = document.getElementById('scadaFaultAutoLateralChk')?.checked !== false;
const rawStationUg = document.getElementById('scadaFaultStationUgChk')?.checked !== false;
updateFaultNonLgWarningUI();
saveCalcPrefs({faultType:'LG',cableKey:rawCableKey,sourceKey,busKv:rawBusKv,autoLateral:rawAutoLateral,stationUg:rawStationUg});
const srcId = document.getElementById('scadaFaultSourceSelect')?.value || '';
const visPins = srcId?getVisibleScadaPins():[];
const srcPinObj = srcId?visPins.find((p)=> p.id === srcId):null;
const is115Kv = active115KvMode || detectIs115KvSource(srcPinObj,visPins,null,{cableKey:rawCableKey});
const cableKey = is115Kv?(PEA_22KV_CABLES[rawCableKey]?.is115Kv?rawCableKey:'ACSR380'):rawCableKey;
const busKv =(is115Kv && rawBusKv < 50)?115.0:rawBusKv;
const autoLateral = is115Kv?false:rawAutoLateral;
const stationUg = is115Kv?false:rawStationUg;
let calRec = getSourceCalibRecord(srcId);
if(isNaN(ampRaw)|| ampRaw <= 0)return null;
const stopOpen = document.getElementById('scadaFaultStopOpenChk')?.checked !== false;
const upQuick = getSelectedSourceUpstreamQuick(srcId,cableKey,stopOpen,autoLateral,stationUg);
if(upQuick.parentBrkId &&(!calRec ||(calRec.inheritedFromName && calRec.calibPinId !== upQuick.parentBrkId))){
const liveParentCal = getSourceCalibRecord(upQuick.parentBrkId);
if(liveParentCal)calRec = liveParentCal;
else if(calRec?.inheritedFromName)calRec = null;
}
const calFactor = calRec?calRec.factor:1.0;
const baseVec = sourceKey !== 'IDEAL_ZERO'
?upQuick.upstreamVec
:(stationUg?getStationExitUgVector((upQuick.stationUgKm || 0)* 1000):null);
const solved = solveUniformDistanceKmFromAmp(ampRaw,faultType,cableKey,sourceKey,rfOhm,baseVec,busKv,calFactor);
if(solved.error)return null;
const exceedsMidSwitch = Boolean(solved.clampedNearBus && upQuick.upstreamKm > 0.05 && sourceKey !== 'IDEAL_ZERO');
if(updateKmPreview){
const tolSel = document.getElementById('scadaFaultTolSelect');
if(tolSel && faultType === 'LG' && parseFloat(tolSel.value)< 0.3)tolSel.value = '0.30';
}
return{
ampVal:ampRaw,faultType,faultPhases,cableKey,sourceKey,busKv,rfOhm,calFactor,calRec,
approxUniformKm:solved.km,clampedNearBus:solved.clampedNearBus,
exceedsMidSwitch,maxPossibleAmp:solved.maxPossibleAmp,
upstreamKm:sourceKey !== 'IDEAL_ZERO'?upQuick.upstreamKm:0,
stationUgMeters:Math.round((upQuick.stationUgKm || 0)* 1000),
parentBrkId:upQuick.parentBrkId || '',parentBrkName:upQuick.parentBrkName || '',
useAmpSolver:true
};
}
function onFaultKmManualInput(){
const kmRaw =(document.getElementById('scadaFaultKmInput')?.value || '').trim();
lastEditedMetric = kmRaw !== ''?'km':'auto';
onFaultAmpParamsChanged(false);
}
function onFaultFilterPinsChanged(triggerSearch = true){
if(triggerSearch !== false)active115KvMode = false;
const srcId = document.getElementById('scadaFaultSourceSelect')?.value || '';
const pins = getVisibleScadaPins();
const wiredIds = collectValidWiredPinIds(pins);
const wiredList = wiredIds.size > 0?pins.filter((p)=> wiredIds.has(p.id)):pins;
populateFilterAndCalibDropdowns(wiredList,srcId);
onFaultAmpParamsChanged(Boolean(triggerSearch !== false && lastFaultResult));
}
function onFaultAmpParamsChanged(triggerSearch = false){
if(document.activeElement?.id === 'scadaFaultAmpInput')lastEditedMetric = 'amp';
const srcId = document.getElementById('scadaFaultSourceSelect')?.value || '';
updateCalibBadgeUI(srcId);
const kmTyped = parseFloat(document.getElementById('scadaFaultKmInput')?.value || '');
const hasKmTyped = !isNaN(kmTyped)&& kmTyped > 0;
const stationUgChk = document.getElementById('scadaFaultStationUgChk')?.checked !== false;
const uiTargetPhase = window.PeaScadaPhase?window.PeaScadaPhase.normalizeFaultTargetPhases(document.getElementById('scadaFaultTargetPhaseSelect')?.value || 'ALL'):'ALL';
const isExplicitPhaseFilter = uiTargetPhase !== 'ALL' && uiTargetPhase !== 'NONE';
const phaseFilterNote = isExplicitPhaseFilter
?` • ✂️ คัดเฉพาะกิ่งที่มีเฟส ${uiTargetPhase}`
:(uiTargetPhase === 'NONE'?' • 🔓 ค้นหาทุกซอย':'');
saveCalcPrefs({stationUg:stationUgChk});
const cfg = readPage2AmpCalcConfig(lastEditedMetric !== 'km' || !hasKmTyped);
const hintEl = document.getElementById('scadaFaultAmpCalcBadge');
if(hintEl){
if(!cfg && !hasKmTyped){
hintEl.textContent = isExplicitPhaseFilter
?`✂️ ตั้งตัวกรองเฟส ${uiTargetPhase} ไว้แล้ว — กรอกกระแสฟอลต์ (แอมป์) หรือระยะรีเลย์ (กม.) เพื่อชี้จุดและตัดกิ่งเฟสอื่นอัตโนมัติ`
:DEFAULT_AMP_HINT_TEXT;
hintEl.className = isExplicitPhaseFilter?'text-[10.5px] text-emerald-300 font-bold':'text-[10.5px] text-slate-400';
}else if(!cfg && hasKmTyped){
const visPins = srcId?getVisibleScadaPins():[];
const is115 = active115KvMode || detectIs115KvSource(visPins.find((p)=> p.id === srcId),visPins,null,null);
const ugKmNote =(!is115 && stationUgChk)?` • หักสาย UG ในสถานี ${DEFAULT_STATION_UG_METERS} ม. แล้ว`:'';
const sysKmTag = is115?' (สายส่ง 115kV)':'';
hintEl.textContent = `📏 คำนวณตามระยะรีเลย์ ${kmTyped.toFixed(2)} กม.${sysKmTag}${ugKmNote}${phaseFilterNote}`;
hintEl.className = 'text-[10.5px] text-sky-300 font-bold';
}else if(lastEditedMetric === 'km' && hasKmTyped){
const ugNote = cfg.stationUgMeters > 0?` + หัก UG สถานี ${cfg.stationUgMeters} ม.`:'';
hintEl.textContent = `📏 ใช้ระยะรีเลย์ ${kmTyped.toFixed(2)} กม. (ชดเชย X1${ugNote}) + คานผลกระแส ${cfg.ampVal.toLocaleString()} A${phaseFilterNote}`;
hintEl.className = 'text-[10.5px] text-sky-300 font-bold';
}else if(cfg.exceedsMidSwitch){
const autoBackTxt = cfg.parentBrkName
?`กด "คำนวณจุด" เพื่อถอยไปเริ่มวัดจากต้นสาย (${cfg.parentBrkName}) อัตโนมัติ`
:'แนะนำเลือก ■ CB/RC ต้นทางจ่ายไฟ';
hintEl.textContent = `🔄 กระแส ${cfg.ampVal.toLocaleString()} A เกิดฝั่งต้นสายก่อนถึงสวิตช์นี้ (สูงสุดณจุดนี้ ~${cfg.maxPossibleAmp.toLocaleString()} A) • ${autoBackTxt}`;
hintEl.className = 'text-[10.5px] text-cyan-300 font-bold';
}else if(cfg.clampedNearBus){
hintEl.textContent = `⚡ กระแส ${cfg.ampVal.toLocaleString()} A สูงระดับช่วงออกสถานี/Riser Pole (สูงสุด ~${cfg.maxPossibleAmp.toLocaleString()} A) ➔ เริ่มจากต้นสาย${phaseFilterNote}`;
hintEl.className = 'text-[10.5px] text-amber-300 font-bold';
}else{
const fLabel = getFaultTypeLabelThai(cfg.faultType);
const ugTag = cfg.stationUgMeters > 0?` • รวม UG สถานี ${cfg.stationUgMeters} ม.`:'';
const rfTag = cfg.rfOhm > 0?` • หักดิน ${cfg.rfOhm}Ω`:'';
const calTag = cfg.calRec?` • ☁️ สเกลวงจร x${cfg.calFactor.toFixed(2)}`:'';
const upTxt = cfg.upstreamKm > 0.05?` • รวมสายต้นน้ำ ${cfg.upstreamKm.toFixed(2)} กม.`:'';
hintEl.textContent = `⚡ ${cfg.ampVal.toLocaleString()} A (${fLabel} @ ${cfg.busKv}kV${ugTag}${rfTag}) ≈ ระยะสายอากาศ ${cfg.approxUniformKm.toFixed(2)} กม.${upTxt}${calTag}${phaseFilterNote}`;
hintEl.className = 'text-[10.5px] text-emerald-300 font-bold';
}
}
if(triggerSearch &&(cfg || hasKmTyped))executeFaultDistanceSearch(0,lastEditedMetric);
}
function projectPointOntoPolylineGround(clickLat,clickLon,pts){
if(!Array.isArray(pts)|| pts.length < 2)return null;
const cLat = Number(clickLat),cLon = Number(clickLon);
if(!Number.isFinite(cLat)|| !Number.isFinite(cLon))return null;
let totalGroundKm = 0;
const segLengths =[];
for(let i = 0;i < pts.length - 1;i++){
const sKm = haversineKm(Number(pts[i][0]),Number(pts[i][1]),Number(pts[i + 1][0]),Number(pts[i + 1][1]));
segLengths.push(sKm);
totalGroundKm += sKm;
}
if(totalGroundKm <= 0)return null;
let best = null,accBefore = 0;
for(let i = 0;i < pts.length - 1;i++){
const lat1 = Number(pts[i][0]),lon1 = Number(pts[i][1]);
const lat2 = Number(pts[i + 1][0]),lon2 = Number(pts[i + 1][1]);
const cosLat = Math.cos(((lat1 + lat2)* 0.5)* Math.PI / 180);
const dx =(lon2 - lon1)* cosLat,dy = lat2 - lat1;
const lenSq = dx * dx + dy * dy;
let t = 0;
if(lenSq > 1e-16){
t =(((cLon - lon1)* cosLat)* dx +(cLat - lat1)* dy)/ lenSq;
t = Math.max(0,Math.min(1,t));
}
const projLat = lat1 + t *(lat2 - lat1);
const projLon = lon1 + t *(lon2 - lon1);
const distKm = haversineKm(cLat,cLon,projLat,projLon);
const groundFromStartKm = accBefore + t * segLengths[i];
if(!best || distKm < best.distKm - 1e-9){
best ={
distKm,
lat:projLat,
lon:projLon,
groundFromStartKm,
totalGroundKm,
segIdx:i,
t
};
}
accBefore += segLengths[i];
}
return best;
}
function sanitizeCalibFeederPrefix(rawCode,fallbackName = ''){
const cleanCode = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8);
if(cleanCode)return cleanCode;
const fromName = String(fallbackName || '').toUpperCase().match(/[A-Z]{2,5}\d{1,3}/);
if(fromName?.[0])return fromName[0].slice(0,8);
const alnum = String(fallbackName || '').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);
return alnum || 'SCADA';
}
function generateCalibVirtualPinCode(feederCode,totalGroundKm,lat,lon,fallbackName = ''){
const prefix = sanitizeCalibFeederPrefix(feederCode,fallbackName);
const meters = Math.max(1,Math.round(Math.max(0,Number(totalGroundKm)|| 0)* 1000));
const latInt = Math.round(Math.abs(Number(lat)|| 0)* 10000);
const lonInt = Math.round(Math.abs(Number(lon)|| 0)* 10000);
const hashNum =((latInt * 31 + lonInt * 17)>>> 0)%(36 * 36);
const tag2 = hashNum.toString(36).toUpperCase().padStart(2,'0');
return `VP-${prefix}-${meters}M-${tag2}`;
}
function resolveCalibVirtualWirePoint(sourcePinId,clickLat,clickLon,calcOpts ={}){
const cLat = Number(clickLat),cLon = Number(clickLon);
if(!Number.isFinite(cLat)|| !Number.isFinite(cLon))return null;
const pins = Array.isArray(calcOpts?._overridePins)?calcOpts._overridePins:getVisibleScadaPins();
if(!Array.isArray(pins)|| pins.length === 0)return null;
const wiredIds = collectValidWiredPinIds(pins);
const pinMap = new Map(pins.map((p)=>[p.id,p]));
const maxSnapDistKm = Number(calcOpts.maxSnapDistKm)> 0?Number(calcOpts.maxSnapDistKm):0.35;
const faultType = calcOpts.faultType || 'LG';
const rawReqCabKey = calcOpts.cableKey || 'SAC185';
const preferEdgeId = String(calcOpts.preferEdgeId || '');
const preferUId = String(calcOpts.preferUId || '');
const preferVId = String(calcOpts.preferVId || '');
const mustPassId = String(calcOpts.mustPassId || '');
const bypassIsolateId = String(calcOpts.bypassIsolateId || '');
const solveForCandidateSource =(candSrcId,stopOpenFlag)=>{
const resolvedSrc = resolveWiredTwinSourcePin(candSrcId,pins,wiredIds);
if(!resolvedSrc || !pinMap.has(resolvedSrc.id))return null;
const effectiveSourceId = resolvedSrc.id;
const srcPin = pinMap.get(effectiveSourceId);
const is115Kv = detectIs115KvSource(srcPin,pins,calcOpts,{cableKey:rawReqCabKey});
const autoLateral = is115Kv?false:(calcOpts.autoLateral !== false);
const stationUg = is115Kv?false:(calcOpts.stationUg !== false);
const defaultCabKey = is115Kv
?(PEA_22KV_CABLES[rawReqCabKey]?.is115Kv?rawReqCabKey:'ACSR380')
:(rawReqCabKey || 'SAC185');
const effMust = mustPassId && mustPassId !== effectiveSourceId && pinMap.has(mustPassId)?mustPassId:'';
const effIso = bypassIsolateId && bypassIsolateId !== effectiveSourceId && pinMap.has(bypassIsolateId)?bypassIsolateId:'';
const bypassOpenSet = new Set([effectiveSourceId,effMust,effIso].filter(Boolean));
const{adj,fullPhysAdj,physicalEdges,busbarHubIds,trueRootIds}= buildScadaGraphs(pins,pinMap,stopOpenFlag,defaultCabKey,autoLateral,bypassOpenSet,faultType);
const{transitHubIds,blockedHubExitPairs}= buildTransitHubsAndFeederGate(effectiveSourceId,pinMap,adj,busbarHubIds);
const stationTransitHubIds = new Set(transitHubIds);
if(effMust && !busbarHubIds.has(effMust))transitHubIds.add(effMust);
if(effIso && !busbarHubIds.has(effIso))transitHubIds.add(effIso);
const isTraceBarrier =(pinObj)=>{
if(!pinObj || pinObj.id === effectiveSourceId)return false;
return isBarrierTerminalNode(pinObj,srcPin,stopOpenFlag,bypassOpenSet,busbarHubIds,transitHubIds,trueRootIds);
};
const startEdges = adj.get(effectiveSourceId)||[];
if(startEdges.length > 0 && startEdges.every((nb)=> isTraceBarrier(pinMap.get(nb.toId)))){
const srcFd = extractPinFeederCode(srcPin);
startEdges.forEach((nb)=>{
transitHubIds.add(nb.toId);
stationTransitHubIds.add(nb.toId);
if(srcFd){
const outFromNb =(adj.get(nb.toId)||[]).filter((x)=> x.toId !== effectiveSourceId);
const tagged = outFromNb.map((x)=>({toId:x.toId,fd:resolveBranchFeederCode(nb.toId,x.toId,x.fd,pinMap,adj)}));
if(tagged.some((t)=> t.fd === srcFd)){
tagged.forEach((t)=>{if(t.fd && t.fd !== srcFd)blockedHubExitPairs.add(`${nb.toId}__${t.toId}`);});
}
}
});
}
const upInfo = computeUpstreamFilterAndVector(effectiveSourceId,pins,pinMap,adj,fullPhysAdj,busbarHubIds,stationTransitHubIds,stationUg,trueRootIds,bypassOpenSet);
const upFilter ={blockedNodes:upInfo.blockedNodes,blockedStartNeighbors:upInfo.blockedStartNeighbors};
const useUpstreamZ = calcOpts.sourceKey !== 'IDEAL_ZERO';
const stUgOnlyVec = stationUg?getStationExitUgVector((upInfo.stationUgKm || 0)* 1000):{r1:0,x1:0,r0:0,x0:0};
const initVec = useUpstreamZ?upInfo.upstreamVec:stUgOnlyVec;
const elecDist = new Map([[effectiveSourceId,0]]);
const groundDist = new Map([[effectiveSourceId,0]]);
const vecMap = new Map([[effectiveSourceId,{...initVec}]]);
const parentMap = new Map();
const visited = new Set(),pq =[{id:effectiveSourceId,cost:0}];
while(pq.length > 0){
pq.sort((a,b)=> a.cost - b.cost);
const{id:u}= pq.shift();
if(visited.has(u))continue;
visited.add(u);
const uPin = pinMap.get(u);
if(isTraceBarrier(uPin))continue;
const uElec = elecDist.get(u)|| 0;
const uGround = groundDist.get(u)|| 0;
const uVec = vecMap.get(u)|| initVec;
(adj.get(u)||[]).forEach((nb)=>{
if((u === effectiveSourceId && upFilter.blockedStartNeighbors.has(nb.toId))|| upFilter.blockedNodes.has(nb.toId))return;
if(blockedHubExitPairs.has(`${u}__${nb.toId}`))return;
if(isTraceBarrier(pinMap.get(nb.toId)))return;
const nextElec = uElec + nb.lenKm;
if(nextElec <(elecDist.get(nb.toId)??Infinity)){
elecDist.set(nb.toId,nextElec);
groundDist.set(nb.toId,uGround + nb.groundKm);
vecMap.set(nb.toId,{
r1:uVec.r1 + nb.cabProf.r1 * nb.lenKm,
x1:uVec.x1 + nb.cabProf.x1 * nb.lenKm,
r0:uVec.r0 + nb.cabProf.r0 * nb.lenKm,
x0:uVec.x0 + nb.cabProf.x0 * nb.lenKm
});
parentMap.set(nb.toId,{prevId:u,segElecKm:nb.lenKm,segGroundKm:nb.groundKm});
pq.push({id:nb.toId,cost:nextElec});
}
});
}
let bestHit = null,bestScore = Infinity;
physicalEdges.forEach((er)=>{
if(upFilter.blockedNodes.has(er.uId)|| upFilter.blockedNodes.has(er.vId))return;
const hasU = elecDist.has(er.uId)&& !isTraceBarrier(pinMap.get(er.uId));
const hasV = elecDist.has(er.vId)&& !isTraceBarrier(pinMap.get(er.vId));
if(!hasU && !hasV)return;
const proj = projectPointOntoPolylineGround(cLat,cLon,er.fwdPts);
if(!proj || proj.distKm > maxSnapDistKm)return;
const slack = er.groundLenKm > 1e-6?(er.elecLenKm / er.groundLenKm):OVERHEAD_SAG_FACTOR;
const groundFromU = Math.max(0,Math.min(er.groundLenKm,proj.groundFromStartKm));
const groundFromV = Math.max(0,er.groundLenKm - groundFromU);
const elecFromU = groundFromU * slack;
const elecFromV = groundFromV * slack;
let fromId = er.uId,toId = er.vId,deltaGroundKm = groundFromU,deltaElecKm = elecFromU;
if(hasU && hasV){
const totU =(elecDist.get(er.uId)|| 0)+ elecFromU;
const totV =(elecDist.get(er.vId)|| 0)+ elecFromV;
if(totV < totU - 1e-9){
fromId = er.vId;toId = er.uId;deltaGroundKm = groundFromV;deltaElecKm = elecFromV;
}
}else if(!hasU && hasV){
fromId = er.vId;toId = er.uId;deltaGroundKm = groundFromV;deltaElecKm = elecFromV;
}
if((fromId === effectiveSourceId && upFilter.blockedStartNeighbors.has(toId))|| blockedHubExitPairs.has(`${fromId}__${toId}`))return;
const dstPin = pinMap.get(toId);
if(toId !== effectiveSourceId && !transitHubIds.has(toId)){
if(busbarHubIds.has(toId))return;
if(isSubstationBreakerOrSourceNode(dstPin)&& !isPassableSameFeederSubBreaker(dstPin,srcPin,trueRootIds)&& !isEnergizedSpanToOpenForeignRootBreaker(dstPin,srcPin,stopOpenFlag))return;
}
const isPreferredEdge = Boolean(
(preferEdgeId && er.edgeId === preferEdgeId)||
(preferUId && preferVId &&((er.uId === preferUId && er.vId === preferVId)||(er.uId === preferVId && er.vId === preferUId)))
);
const score = proj.distKm -(isPreferredEdge && proj.distKm <= 0.035?0.015:0);
if(score >= bestScore - 1e-9)return;
bestScore = score;
const uVec = vecMap.get(fromId)|| initVec;
const vecAtPoint ={
r1:uVec.r1 + er.cabProf.r1 * deltaElecKm,
x1:uVec.x1 + er.cabProf.x1 * deltaElecKm,
r0:uVec.r0 + er.cabProf.r0 * deltaElecKm,
x0:uVec.x0 + er.cabProf.x0 * deltaElecKm
};
const totalGroundKm =(groundDist.get(fromId)|| 0)+ deltaGroundKm;
const totalElecKm =(elecDist.get(fromId)|| 0)+ deltaElecKm;
let refPin = pinMap.get(fromId),refOffsetGroundKm = deltaGroundKm,walkId = fromId,guard = 0;
while(isNodeTTap(refPin,pins)&& parentMap.has(walkId)&& guard++ < 40){
const pInfo = parentMap.get(walkId);
refOffsetGroundKm += pInfo.segGroundKm;
walkId = pInfo.prevId;
refPin = pinMap.get(walkId)|| refPin;
}
const feederCode = extractPinFeederCode(pinMap.get(fromId))|| extractPinFeederCode(pinMap.get(toId))|| extractPinFeederCode(srcPin)|| er.edge?.fd || '';
const virtualPinCode = generateCalibVirtualPinCode(feederCode,totalGroundKm,proj.lat,proj.lon,srcPin?.name || '');
bestHit ={
virtualPinCode,
sourcePinId:effectiveSourceId,
sourcePinName:srcPin?.name || '',
lat:Number(proj.lat.toFixed(6)),
lon:Number(proj.lon.toFixed(6)),
snapDistKm:Number(proj.distKm.toFixed(4)),
edgeId:er.edgeId,
uId:er.uId,
vId:er.vId,
fromId,
toId,
feederCode:sanitizeCalibFeederPrefix(feederCode,srcPin?.name || ''),
cableShort:er.cabProf?.short || defaultCabKey,
totalGroundKm:Number(totalGroundKm.toFixed(3)),
elecKmFromSource:Number(totalElecKm.toFixed(3)),
refPinName:refPin?.name || srcPin?.name || '-',
refOffsetMeters:Math.round(refOffsetGroundKm * 1000),
towardName:resolveRealDestinationName(toId,fromId,pinMap,adj,pins),
vecAtPoint,
usedStopOpen:stopOpenFlag,
autoSwitchedSource:false
};
});
return bestHit;
};
const wantStopOpen = calcOpts.stopOpen !== false;
if(sourcePinId){
const primaryHit = solveForCandidateSource(sourcePinId,wantStopOpen);
if(primaryHit)return primaryHit;
}
let sourceBreakers =[];
let globalTrueRootIds = null;
if(calcOpts.allowAutoSwitchSource){
globalTrueRootIds = buildScadaGraphs(pins,pinMap,false,'SAC185',false,null).trueRootIds;
const isRootCb =(p)=> Boolean(p &&(globalTrueRootIds.has(p.id)|| String(p.scadaNode?.t || '').toUpperCase()=== 'CB'));
sourceBreakers = pins.filter((p)=>{
if(!p ||(wiredIds.size > 0 && !wiredIds.has(p.id)))return false;
if(p.id === sourcePinId)return false;
return isSubstationBreakerOrSourceNode(p)&& String(p.scadaNode?.t || '').toUpperCase()!== 'GEN';
});
sourceBreakers.sort((a,b)=>{
const aClosed = String(a.scadaNode?.st || 'C').toUpperCase()!== 'O'?1:0;
const bClosed = String(b.scadaNode?.st || 'C').toUpperCase()!== 'O'?1:0;
if(aClosed !== bClosed)return bClosed - aClosed;
const aRoot = isRootCb(a)?1:0;
const bRoot = isRootCb(b)?1:0;
return bRoot - aRoot;
});
let bestLiveAlt = null;
let bestLiveIsRoot = false;
for(const brk of sourceBreakers){
if(String(brk.scadaNode?.st || 'C').toUpperCase()=== 'O')continue;
const candIsRoot = isRootCb(brk);
const h = solveForCandidateSource(brk.id,true);
if(!h)continue;
const betterSnap = !bestLiveAlt || h.snapDistKm < bestLiveAlt.snapDistKm - 1e-4;
const sameSnap = bestLiveAlt && Math.abs(h.snapDistKm - bestLiveAlt.snapDistKm)<= 1e-4;
const betterTie = sameSnap &&((candIsRoot && !bestLiveIsRoot)||(candIsRoot === bestLiveIsRoot && h.elecKmFromSource < bestLiveAlt.elecKmFromSource));
if(betterSnap || betterTie){
bestLiveAlt = Object.assign({},h,{autoSwitchedSource:true});
bestLiveIsRoot = candIsRoot;
}
}
if(bestLiveAlt)return bestLiveAlt;
}
if(sourcePinId && wantStopOpen){
const fallbackHit = solveForCandidateSource(sourcePinId,false);
if(fallbackHit)return fallbackHit;
}
if(calcOpts.allowAutoSwitchSource && sourceBreakers.length > 0){
const isRootCb =(p)=> Boolean(p &&((globalTrueRootIds && globalTrueRootIds.has(p.id))|| String(p.scadaNode?.t || '').toUpperCase()=== 'CB'));
let bestAnyAlt = null;
let bestAnyIsRoot = false;
for(const brk of sourceBreakers){
const candIsRoot = isRootCb(brk);
const h = solveForCandidateSource(brk.id,false);
if(!h)continue;
const betterSnap = !bestAnyAlt || h.snapDistKm < bestAnyAlt.snapDistKm - 1e-4;
const sameSnap = bestAnyAlt && Math.abs(h.snapDistKm - bestAnyAlt.snapDistKm)<= 1e-4;
if(betterSnap ||(sameSnap && candIsRoot && !bestAnyIsRoot)){
bestAnyAlt = Object.assign({},h,{autoSwitchedSource:true});
bestAnyIsRoot = candIsRoot;
}
}
if(bestAnyAlt)return bestAnyAlt;
}
return null;
}
function renderSelectedCalibVirtualPointUI(){
const inp = document.getElementById('scadaCalibRefPinInput');
const metaEl = document.getElementById('scadaCalibPickedMetaText');
const pt = selectedCalibVirtualPoint;
if(inp){
inp.value = pt?.virtualPinCode || '';
inp.title = pt
?`${pt.virtualPinCode} • เลย ${pt.refPinName} ไป ${pt.refOffsetMeters} ม. ➔ ${pt.towardName} (ไม่แสดงหมุดในผัง SCADA)`
:'คลิกเพื่อจิ้มเลือกจุดเกิดเหตุจริงบนเส้นสายไฟในผัง SCADA';
}
if(metaEl){
if(pt){
const offTxt = pt.refOffsetMeters >= 1000?`${(pt.refOffsetMeters / 1000).toFixed(2)} กม.`:`${pt.refOffsetMeters} ม.`;
metaEl.textContent = `📍 จุดอ้างอิงบนสาย: เลย ${pt.refPinName} ไป ${offTxt} ➔ ${pt.towardName} · ระยะสายรวม ${pt.totalGroundKm.toFixed(2)} กม. · ไม่แสดงหมุดในผัง SCADA`;
metaEl.classList.remove('hidden');
}else{
metaEl.textContent = '';
metaEl.classList.add('hidden');
}
}
}
function clearSelectedCalibVirtualPoint(){
selectedCalibVirtualPoint = null;
renderSelectedCalibVirtualPointUI();
}
function suppressCalibNextMapClickOnce(mapEl){
if(!mapEl || typeof window.addEventListener !== 'function')return;
let cleanupTimer = null;
const blocker =(ev)=>{
if(cleanupTimer)clearTimeout(cleanupTimer);
window.removeEventListener('click',blocker,true);
if(!mapEl.contains(ev.target))return;
ev.stopPropagation();
if(typeof ev.stopImmediatePropagation === 'function')ev.stopImmediatePropagation();
ev.preventDefault();
};
window.addEventListener('click',blocker,true);
cleanupTimer = setTimeout(()=>{
window.removeEventListener('click',blocker,true);
},450);
}
function stopFaultCalibWirePickMode(){
isPickingCalibWireOnMap = false;
if(calibWirePickCleanupFn){calibWirePickCleanupFn();calibWirePickCleanupFn = null;}
if(typeof document === 'undefined')return;
document.getElementById('labeledInteractiveMap')?.classList.remove('pea-calib-pick-cursor');
const btn = document.getElementById('btnScadaCalibPickWire');
if(btn){
btn.textContent = '🎯 จิ้มบนสาย';
btn.className = 'shrink-0 bg-cyan-600 hover:bg-cyan-500 text-white border border-cyan-400/50 py-1.5 px-2.5 rounded-lg text-[10.5px] font-extrabold whitespace-nowrap transition';
}
const inp = document.getElementById('scadaCalibRefPinInput');
if(inp){
inp.placeholder = '👆 คลิกเลือกจุดเกิดเหตุจริงบนสายไฟในผัง...';
inp.classList.remove('border-amber-400','ring-1','ring-amber-400/60');
inp.classList.add('border-slate-600');
}
}
function startFaultCalibWirePickMode(){
if(typeof window.isViewerRole === 'function' && window.isViewerRole()){
return window.showToast?.('🔒 สิทธิ์ผู้สำรวจไม่สามารถเลือกจุดเทียบสเกลได้');
}
if(window.PeaCore?.simSandbox?.active){
return window.showToast?.('🧪 ไม่สามารถเทียบสเกลขณะอยู่ในโหมดจำลองสับ-ปลดได้');
}
if(isPickingCalibWireOnMap){
stopFaultCalibWirePickMode();
return;
}
tryDiscoverExistingMap();
const mapEl = document.getElementById('labeledInteractiveMap');
if(!capturedMap || !mapEl){
return window.showToast?.('⚠️ แผนที่ผัง SCADA ยังไม่พร้อมใช้งาน');
}
if(document.getElementById('btnToggleScadaLines')?.textContent?.includes('ซ่อน')){
window.toggleScadaLinesVisibility?.();
}
window.toggleScadaDrawMode?.(false);
window.toggleScadaWireMoveMode?.(false);
window.toggleScadaPinMoveMode?.(false);
window.cancelPmMapInteractiveModes?.();
capturedMap.closePopup?.();
isPickingCalibWireOnMap = true;
mapEl.classList.add('pea-calib-pick-cursor');
const btn = document.getElementById('btnScadaCalibPickWire');
if(btn){
btn.textContent = '🎯 แตะสายไฟ... (ยกเลิก)';
btn.className = 'shrink-0 bg-emerald-600 hover:bg-emerald-500 text-white border border-amber-300 py-1.5 px-2.5 rounded-lg text-[10.5px] font-extrabold whitespace-nowrap shadow transition';
}
const inp = document.getElementById('scadaCalibRefPinInput');
if(inp){
inp.placeholder = '🎯 คลิกจุดเกิดเหตุจริงบนเส้นสายไฟในผัง...';
inp.classList.remove('border-slate-600');
inp.classList.add('border-amber-400','ring-1','ring-amber-400/60');
}
mapEl.scrollIntoView?.({behavior:'smooth',block:'nearest'});
window.showToast?.('👆 คลิกเลือกจุดเกิดเหตุจริงบนเส้นสายไฟในผัง SCADA ได้เลยครับ (สร้างเฉพาะรหัสในช่อง ไม่แสดงหมุดบนผัง)');
let downPt = null;
const onDown =(ev)=>{downPt ={x:ev.clientX,y:ev.clientY};};
const onKey =(ev)=>{if(ev.key === 'Escape' && isPickingCalibWireOnMap)stopFaultCalibWirePickMode();};
const onUp =(ev)=>{
if(mapEl.classList.contains('scada-draw-cursor')||
mapEl.classList.contains('scada-move-wire-active')||
mapEl.classList.contains('scada-move-pin-active')||
mapEl.classList.contains('pm-pin-drop-active-map')){
stopFaultCalibWirePickMode();
return;
}
if(!downPt || Math.hypot(ev.clientX - downPt.x,ev.clientY - downPt.y)> 8)return;
if(ev.target?.closest?.('.leaflet-control-container, .leaflet-popup-pane'))return;
suppressCalibNextMapClickOnce(mapEl);
capturedMap.closePopup?.();
const ll = capturedMap.mouseEventToLatLng?.(ev);
if(!ll)return;
let maxSnapDistKm = 0.32;
try{
const cpt = capturedMap.mouseEventToContainerPoint?.(ev);
const llOff = cpt?capturedMap.containerPointToLatLng?.([cpt.x + 36,cpt.y]):null;
if(llOff){
const pxKm = haversineKm(ll.lat,ll.lng,llOff.lat,llOff.lng);
if(Number.isFinite(pxKm)&& pxKm > 0)maxSnapDistKm = Math.max(0.08,Math.min(1.2,pxKm));
}
}catch(e){}
const srcId = document.getElementById('scadaFaultSourceSelect')?.value || '';
const faultType = document.getElementById('scadaFaultPhaseSelect')?.value || 'LG';
const cableKey = document.getElementById('scadaFaultCableSelect')?.value || 'SAC185';
const sourceKey = document.getElementById('scadaFaultSubZSelect')?.value || 'SUB_50MVA';
const autoLateral = document.getElementById('scadaFaultAutoLateralChk')?.checked !== false;
const stationUg = document.getElementById('scadaFaultStationUgChk')?.checked !== false;
const stopOpen = document.getElementById('scadaFaultStopOpenChk')?.checked !== false;
const mustPassId = document.getElementById('scadaFaultMustPassSelect')?.value || '';
const bypassIsolateId = document.getElementById('scadaFaultBypassIsolateSelect')?.value || '';
const hit = resolveCalibVirtualWirePoint(srcId,ll.lat,ll.lng,{
faultType,cableKey,sourceKey,autoLateral,stationUg,stopOpen,mustPassId,bypassIsolateId,
maxSnapDistKm,allowAutoSwitchSource:true
});
if(!hit){
window.showToast?.('⚠️ คลิกห่างแนวสายไฟเกินไป กรุณาคลิกให้ชิดเส้นสายไฟบนผัง SCADA');
return;
}
stopFaultCalibWirePickMode();
const srcSel = document.getElementById('scadaFaultSourceSelect');
if(hit.autoSwitchedSource && hit.sourcePinId && srcSel && Array.from(srcSel.options).some((o)=> o.value === hit.sourcePinId)){
srcSel.value = hit.sourcePinId;
onFaultFilterPinsChanged(false);
}
selectedCalibVirtualPoint = hit;
renderSelectedCalibVirtualPointUI();
const ampEl = document.getElementById('scadaCalibRealAmpInput');
if(ampEl && !ampEl.value)ampEl.focus?.();
const switchMsg = hit.autoSwitchedSource && hit.sourcePinName?` (สลับต้นทางเป็น ${hit.sourcePinName})`:'';
window.showToast?.(`🎯 ได้รหัสจุดบนสาย ${hit.virtualPinCode}${switchMsg} แล้ว — กรอกกระแสจริงแล้วกดบันทึกสเกลได้เลย`);
};
mapEl.addEventListener('pointerdown',onDown,true);
mapEl.addEventListener('pointerup',onUp,true);
window.addEventListener('keydown',onKey);
calibWirePickCleanupFn =()=>{
mapEl.removeEventListener('pointerdown',onDown,true);
mapEl.removeEventListener('pointerup',onUp,true);
window.removeEventListener('keydown',onKey);
};
}
function updateCalibBadgeUI(srcId){
const btn = document.getElementById('btnFaultToggleCalib');
const statusEl = document.getElementById('scadaCalibStatusText');
let rec = getSourceCalibRecord(srcId);
let fallbackParentName = '';
if(srcId &&(!rec || rec.inheritedFromName)){
const cableKey = document.getElementById('scadaFaultCableSelect')?.value || 'SAC185';
const stopOpen = document.getElementById('scadaFaultStopOpenChk')?.checked !== false;
const autoLat = document.getElementById('scadaFaultAutoLateralChk')?.checked !== false;
const upQ = getSelectedSourceUpstreamQuick(srcId,cableKey,stopOpen,autoLat,true);
if(upQ.parentBrkId &&(!rec || rec.calibPinId !== upQ.parentBrkId)){
const liveRec = getSourceCalibRecord(upQ.parentBrkId);
if(liveRec){
rec = liveRec;
fallbackParentName = upQ.parentBrkName || '';
}else if(rec?.inheritedFromName){
rec = null;
}
}
}
if(btn){
btn.textContent = rec?`☁️ เทียบสเกลแล้ว (x${rec.factor.toFixed(2)})`:'🎯 เทียบสเกลวงจร';
btn.className = rec
?'bg-emerald-700 hover:bg-emerald-600 text-white border border-emerald-400 px-2 py-0.5 rounded-lg text-[10.5px] font-extrabold'
:'bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-400/40 px-2 py-0.5 rounded-lg text-[10.5px] font-bold';
}
if(statusEl){
const byTxt = rec?.syncedBy?` • โดย ${rec.syncedBy}`:'';
const inhName = rec?.inheritedFromName || fallbackParentName;
const inhTxt = inhName?` [สืบทอดจากต้นสาย ${inhName}]`:'';
statusEl.textContent = rec
?`✅ ซิงค์สเกลวงจรร่วมทั้งสาขาแล้ว${inhTxt}: ตัวคูณ x${rec.factor.toFixed(3)} (อ้างอิงจุด "${rec.refName}" ที่กระแส ${rec.refAmp} A${byTxt})`
:'ℹ️ คลิกเลือกจุดเกิดเหตุจริงบนเส้นสายไฟในผัง SCADA + กรอกกระแสที่อ่านได้ ระบบจะสร้างรหัสหมุดในช่อง (ไม่แสดงในผัง) เพื่อจำค่า Z จริงและซิงค์ให้ทุกเครื่องในสาขาอัตโนมัติ';
}
}
function openFaultCalibrateModal(forceState){
calibDrawerOpen = typeof forceState === 'boolean'?forceState:!calibDrawerOpen;
if(!calibDrawerOpen)stopFaultCalibWirePickMode();
document.getElementById('scadaFaultCalibDrawer')?.classList.toggle('hidden',!calibDrawerOpen);
const curAmp = document.getElementById('scadaFaultAmpInput')?.value || '';
const calAmpEl = document.getElementById('scadaCalibRealAmpInput');
if(calibDrawerOpen && curAmp && calAmpEl && !calAmpEl.value)calAmpEl.value = curAmp;
if(calibDrawerOpen)renderSelectedCalibVirtualPointUI();
}
function saveFaultFeederCalibration(){
if(typeof window.isViewerRole === 'function' && window.isViewerRole()){
return window.showToast?.('🔒 สิทธิ์ผู้สำรวจไม่สามารถบันทึกแก้ไขค่าเทียบสเกลได้');
}
if(window.PeaCore?.simSandbox?.active){
return window.showToast?.('🧪 ไม่สามารถบันทึกค่าเทียบสเกลขณะอยู่ในโหมดจำลองสับ-ปลดได้');
}
stopFaultCalibWirePickMode();
const srcId = document.getElementById('scadaFaultSourceSelect')?.value || '';
const pickedPt = selectedCalibVirtualPoint;
const refCodeVal =(document.getElementById('scadaCalibRefPinInput')?.value || pickedPt?.virtualPinCode || '').trim();
const realAmp = parseFloat(document.getElementById('scadaCalibRealAmpInput')?.value || '');
if(!srcId)return window.showToast?.('⚠️ กรุณาเลือกหมุดต้นทาง (CB/RC) ก่อนเทียบสเกล');
if(!pickedPt || !refCodeVal)return window.showToast?.('⚠️ กรุณาคลิกเลือกจุดเกิดเหตุจริงบนเส้นสายไฟในผัง SCADA ก่อนบันทึกสเกล');
if(isNaN(realAmp)|| realAmp <= 50)return window.showToast?.('⚠️ กรุณากรอกกระแสฟอลต์จริง (แอมป์) ให้ถูกต้อง');
const faultType = document.getElementById('scadaFaultPhaseSelect')?.value || 'LG';
const cableKey = document.getElementById('scadaFaultCableSelect')?.value || 'SAC185';
const sourceKey = document.getElementById('scadaFaultSubZSelect')?.value || 'SUB_50MVA';
const busKv = parseFloat(document.getElementById('scadaFaultBusKvSelect')?.value || String(DEFAULT_BUS_KV))|| DEFAULT_BUS_KV;
const autoLateral = document.getElementById('scadaFaultAutoLateralChk')?.checked !== false;
const stationUg = document.getElementById('scadaFaultStationUgChk')?.checked !== false;
const stopOpenUi = document.getElementById('scadaFaultStopOpenChk')?.checked !== false;
const mustPassId = document.getElementById('scadaFaultMustPassSelect')?.value || '';
const bypassIsolateId = document.getElementById('scadaFaultBypassIsolateSelect')?.value || '';
const resolvedPt = resolveCalibVirtualWirePoint(srcId,pickedPt.lat,pickedPt.lon,{
faultType,cableKey,sourceKey,autoLateral,stationUg,stopOpen:stopOpenUi,mustPassId,bypassIsolateId,
maxSnapDistKm:0.35,
preferEdgeId:pickedPt.edgeId,
preferUId:pickedPt.uId,
preferVId:pickedPt.vId
});
const vecAtRef = resolvedPt?.vecAtPoint;
if(!vecAtRef)return window.showToast?.('⚠️ จุดบนสายไฟที่เลือกไม่ได้เชื่อมต่อถึงต้นทางวงจรนี้ กรุณาจิ้มเลือกจุดบนสายใหม่');
const srcBus = PEA_SOURCE_BUS_PRESETS[sourceKey]|| PEA_SOURCE_BUS_PRESETS.SUB_50MVA;
const theoryAmp = calcFaultCurrentAtVector(vecAtRef,faultType,srcBus,0,busKv,1.0);
const rawFactor = realAmp / Math.max(1,theoryAmp);
if(rawFactor < 0.65 || rawFactor > 1.45){
return window.showToast?.(`⚠️ ค่ากระแสต่างจากสเปกสายเกินจริง (ทฤษฎี ~${Math.round(theoryAmp)} A) กรุณาเช็กชนิดฟอลต์หรือมีความต้านทานดินปนอยู่`);
}
const pins = getVisibleScadaPins();
const rawUser = rawGetFault('elec_app_current_user')|| '';
const cleanUser = typeof window.formatTechDisplayName === 'function'?window.formatTechDisplayName(rawUser):rawUser;
const extraBypassIds =[resolvedPt.fromId,resolvedPt.toId].filter(Boolean);
const upQ = getSelectedSourceUpstreamQuick(resolvedPt.sourcePinId,cableKey,resolvedPt.usedStopOpen,autoLateral,stationUg,extraBypassIds);
const saveTargetPin =(upQ.parentBrkId && pins.find((p)=> p.id === upQ.parentBrkId))|| pins.find((p)=> p.id === resolvedPt.sourcePinId)|| pins.find((p)=> p.id === srcId);
if(!saveTargetPin)return window.showToast?.('⚠️ ไม่พบหมุดต้นทางสำหรับบันทึกสเกล');
const finalRefCode = resolvedPt.virtualPinCode || refCodeVal;
selectedCalibVirtualPoint = Object.assign({},resolvedPt,{virtualPinCode:finalRefCode});
renderSelectedCalibVirtualPointUI();
saveSourceCalibRecord(saveTargetPin.id,saveTargetPin,{
factor:Number(rawFactor.toFixed(4)),
refName:finalRefCode,
refAmp:realAmp,
syncedBy:cleanUser
});
updateCalibBadgeUI(srcId);
onFaultAmpParamsChanged(true);
window.showToast?.(`☁️ บันทึกและซิงค์สเกลวงจร (${getPinOwnerGroup(saveTargetPin)}) อ้างอิง ${finalRefCode} สำเร็จ (x${rawFactor.toFixed(3)})!`);
}
function clearFaultFeederCalibration(){
if(typeof window.isViewerRole === 'function' && window.isViewerRole())return;
if(window.PeaCore?.simSandbox?.active){
return window.showToast?.('🧪 ไม่สามารถล้างค่าเทียบสเกลขณะอยู่ในโหมดจำลองสับ-ปลดได้');
}
stopFaultCalibWirePickMode();
const hadPicked = Boolean(selectedCalibVirtualPoint);
clearSelectedCalibVirtualPoint();
const srcId = document.getElementById('scadaFaultSourceSelect')?.value || '';
if(!srcId){
if(hadPicked)window.showToast?.('🧹 ล้างจุดอ้างอิงบนสายที่เลือกแล้ว');
return;
}
const pins = getVisibleScadaPins();
let curRec = getSourceCalibRecord(srcId);
if(!curRec){
const upQ = getSelectedSourceUpstreamQuick(srcId,'SAC185',false,true,true);
if(upQ.parentBrkId)curRec = getSourceCalibRecord(upQ.parentBrkId);
}
if(!curRec && hadPicked){
updateCalibBadgeUI(srcId);
window.showToast?.('🧹 ล้างรหัสหมุดจุดอ้างอิงบนสายที่เลือกแล้ว');
return;
}
const targetId = curRec?.calibPinId || srcId;
const targetPin = pins.find((p)=> p.id === targetId)|| pins.find((p)=> p.id === srcId);
saveSourceCalibRecord(targetId,targetPin,null);
if(targetId !== srcId){
const curPin = pins.find((p)=> p.id === srcId);
saveSourceCalibRecord(srcId,curPin,null);
}
updateCalibBadgeUI(srcId);
onFaultAmpParamsChanged(Boolean(lastFaultResult));
window.showToast?.('🧹 รีเซ็ตค่าเทียบสเกลของวงจรนี้กลับเป็นค่ามาตรฐานแล้ว');
}
function navigateToFaultCandidate(idx){
const c = lastFaultResult?.candidates?.[idx];
if(!c)return;
selectedFaultCandidateIdx = idx;
const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${c.lat},${c.lon}&travelmode=driving`;
if(typeof window.recordEquipmentNavStart === 'function' && !(typeof window.isViewerRole === 'function' && window.isViewerRole())){
const startCoord = window.lastKnownTechCoords;
const route =(startCoord && typeof window.calculateInstantRouteFallback === 'function')
?window.calculateInstantRouteFallback(startCoord,{lat:c.lat,lon:c.lon})
:{distanceKm:'3.0',durationMin:8,isArrived:false};
const offTxt = c.refOffsetMeters >= 1000?`${(c.refOffsetMeters / 1000).toFixed(2)} กม.`:`${c.refOffsetMeters} ม.`;
window.recordEquipmentNavStart({
id:`fault_cand_${idx + 1}`,
name:`🎯 จุดคาดการณ์ #${idx + 1} (${c.confidencePct}% • เลย ${c.refPinName} ${offTxt})`,
note:`ระยะสาย ${c.totalActualKm.toFixed(2)} กม. มุ่งหน้า ${c.towardName}`,
lat:c.lat,lon:c.lon,ownerGroup:lastFaultResult.srcPin?getPinOwnerGroup(lastFaultResult.srcPin):''
},route);
}
window.open(mapsUrl,'_blank','noopener');
}
async function executeFaultDistanceSearch(retryCount = 0,modeHint = 'auto'){
if(!document.getElementById('techMainApp'))return;
if(window.PeaIdbStore?.isHydrating?.())await window.PeaIdbStore.ready;
tryDiscoverExistingMap();
if(!capturedMap || !faultLayerGroup){
if(retryCount >= 12)return window.showToast?.('⚠️ แผนที่ยังไม่พร้อมใช้งาน กรุณาลองอีกครั้ง');
if(retryCount === 0 && typeof window.switchTechMainTab === 'function')window.switchTechMainTab('map');
setTimeout(()=> executeFaultDistanceSearch(retryCount + 1,modeHint),250);
return;
}
const sel = document.getElementById('scadaFaultSourceSelect');
if(sel &&(!sel.options.length || !sel.value))populateFaultSourceDropdown();
const srcId = sel?.value || '';
const kmVal = parseFloat(document.getElementById('scadaFaultKmInput')?.value || '');
const hasKm = !isNaN(kmVal)&& kmVal > 0;
const hasAmp = parseFloat(document.getElementById('scadaFaultAmpInput')?.value || '')> 0;
const preferKmSolver =(modeHint === 'km' && hasKm)||(modeHint === 'auto' && lastEditedMetric === 'km' && hasKm)||(!hasAmp && hasKm);
const ampCfg = hasAmp?readPage2AmpCalcConfig(!preferKmSolver):null;
if(ampCfg && preferKmSolver)ampCfg.useAmpSolver = false;
const tolVal = parseFloat(document.getElementById('scadaFaultTolSelect')?.value || '0.15')|| 0;
const stopOpen = document.getElementById('scadaFaultStopOpenChk')?.checked !== false;
const downstreamOnly = document.getElementById('scadaFaultDownstreamChk')?.checked !== false;
const autoLateral = document.getElementById('scadaFaultAutoLateralChk')?.checked !== false;
const stationUg = document.getElementById('scadaFaultStationUgChk')?.checked !== false;
const mustPassId = document.getElementById('scadaFaultMustPassSelect')?.value || '';
const bypassIsolateId = document.getElementById('scadaFaultBypassIsolateSelect')?.value || '';
const tripStatus = document.getElementById('scadaFaultTripModeSelect')?.value || 'AUTO';
const faultPhases = document.getElementById('scadaFaultTargetPhaseSelect')?.value || 'ALL';
const faultTypeUi = document.getElementById('scadaFaultPhaseSelect')?.value || 'LL';
const pendingSingleNotPass = document.getElementById('scadaFaultNotPassSelect')?.value || '';
if(pendingSingleNotPass && pendingSingleNotPass !== mustPassId){
excludedNotPassIds.add(pendingSingleNotPass);
const npEl = document.getElementById('scadaFaultNotPassSelect');
if(npEl)npEl.value = '';
renderExcludedNotPassChips();
}
if(!srcId)return window.showToast?.('⚠️ กรุณาตั้งค่าหมุด ■ CB/RC หรือลากสายเชื่อมหมุดต้นทางในผังก่อนครับ');
if(!hasKm && !ampCfg){
return window.showToast?.('⚠️ กรุณากรอก "ระยะรีเลย์ (กม.)" หรือ "กระแสฟอลต์ (แอมป์)" อย่างใดอย่างหนึ่งก่อนคำนวณครับ');
}
if(document.getElementById('btnToggleScadaLines')?.textContent?.includes('ซ่อน'))window.toggleScadaLinesVisibility?.();
const allColorBtn = document.getElementById('colorFilterBtn-all');
if(allColorBtn && !allColorBtn.className.includes('bg-slate-800'))window.selectEquipPinColorFilter?.('all');
faultLayerGroup.clearLayers();
const effectiveKm =(!preferKmSolver && ampCfg)?ampCfg.approxUniformKm:kmVal;
const res = traceFaultLocations(srcId,effectiveKm,tolVal,stopOpen,downstreamOnly,ampCfg,{
autoLateral,stationUg,mustPassId,bypassIsolateId,notPassIds:excludedNotPassIds,tripStatus,
faultPhases,faultType:faultTypeUi,is115Kv:active115KvMode?true:undefined
});
if(res.error)return window.showToast?.('⚠️ ' + res.error);
lastFaultResult = res;
selectedFaultCandidateIdx = 0;
const activeAmpCfg = res.ampCalcCfg || ampCfg;
if((res.redirectedFromUnwired || res.autoSteppedBackInfo)&& sel && Array.from(sel.options).some((o)=> o.value === res.srcPin.id)){
sel.value = res.srcPin.id;
onFaultFilterPinsChanged(false);
}
const fdFilterEl = document.getElementById('scadaFeederFilterSelect');
if(fdFilterEl && fdFilterEl.value !== 'ALL'){
const activeFdSet = new Set(
String(fdFilterEl.value || '')
.split(/[,;|]+/)
.map((s)=> s.trim().toUpperCase().replace(/\s+/g,''))
.filter((s)=> s && s !== 'ALL')
);
const touchedFeeders = new Set([extractPinFeederCode(res.srcPin)].filter(Boolean));
const visPinMap = new Map(getVisibleScadaPins().map((p)=>[p.id,p]));
(res.candidates ||[]).forEach((c)=>{
const f1 = extractPinFeederCode(visPinMap.get(c.fromId));
const f2 = extractPinFeederCode(visPinMap.get(c.toId));
if(f1)touchedFeeders.add(f1);
if(f2)touchedFeeders.add(f2);
});
if(activeFdSet.size > 0 && Array.from(touchedFeeders).some((fd)=> !activeFdSet.has(String(fd || '').trim().toUpperCase().replace(/\s+/g,'')))){
fdFilterEl.value = 'ALL';window.onScadaFeederFilterChange?.('ALL');
}
}
const bounds =[[Number(res.srcPin.lat),Number(res.srcPin.lon)]];
if(Array.isArray(res.phasePruning?.prunedSegments)){
res.phasePruning.prunedSegments.forEach((pSeg)=>{
const pts = pSeg?.pts || pSeg;
if(!Array.isArray(pts)|| pts.length < 2)return;
L.polyline(pts,{
pane:'scadaFaultLocatorPane',
color:'#64748b',
weight:3,
dashArray:'3, 7',
opacity:0.72,
interactive:false
}).addTo(faultLayerGroup);
});
}
res.tracedSegments.forEach((seg)=>{
if(seg.length < 2)return;
L.polyline(seg,{pane:'scadaFaultLocatorPane',color:'#f43f5e',weight:6,opacity:0.40,interactive:false}).addTo(faultLayerGroup);
L.polyline(seg,{pane:'scadaFaultLocatorPane',color:'#fbbf24',weight:2.6,dashArray:'6, 5',opacity:0.95,interactive:false}).addTo(faultLayerGroup);
});
res.rfArcZones.forEach((arcSeg)=>{
if(arcSeg.length < 2)return;
L.polyline(arcSeg,{pane:'scadaFaultLocatorPane',color:'#f97316',weight:9,dashArray:'4, 8',opacity:0.45,interactive:false}).addTo(faultLayerGroup);
});
res.candidates.forEach((c,idx)=>{
const numLat = Number(c.lat),numLon = Number(c.lon);
bounds.push([numLat,numLon]);
const isTopPick = idx === 0 && res.candidates.length > 1;
const zoneColor = isTopPick?'#10b981':'#ef4444';
if(c.tolZonePath?.length >= 2){
L.polyline(c.tolZonePath,{pane:'scadaFaultLocatorPane',color:zoneColor,weight:10,opacity:0.38,interactive:false}).addTo(faultLayerGroup);
}
const badgeNo = idx + 1;
const offsetStr = c.refOffsetMeters >= 1000?`${(c.refOffsetMeters / 1000).toFixed(2)} กม.`:`${c.refOffsetMeters} เมตร`;
const ampTag =(activeAmpCfg && activeAmpCfg.useAmpSolver !== false)?` • ${activeAmpCfg.ampVal.toLocaleString()} A`:'';
const badgeBg = isTopPick?'#059669':'#dc2626';
const badgePrefix = isTopPick?'⭐':'🎯';
const nearHtml = c.nearbyLandmark
?`<div class="text-[10.5px] text-indigo-800 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md font-bold">🔎 ใกล้ ${c.nearbyLandmark.isTx?'หม้อแปลง ':''}${escHtml(c.nearbyLandmark.name)} (~${c.nearbyLandmark.distMeters} ม.)</div>`
:'';
const reasonHtml = c.reasons?.length
?`<div class="text-[10.5px] text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-md font-semibold">${c.reasons.map(escHtml).join('<br>')}</div>`
:'';
const icon = L.divIcon({
className:'',
html:`<div style="position:relative;width:44px;height:40px;display:flex;align-items:center;justify-content:center;"><div style="position:absolute;inset:0;border-radius:9999px;background:${isTopPick?'rgba(16,185,129,0.34)':'rgba(239,68,68,0.32)'};border:2px solid ${zoneColor};animation:peaFaultTargetPulse 1.2s infinite ease-out;"></div><div style="position:relative;z-index:2;background:${badgeBg};color:#fff;border:2px solid #fde047;border-radius:9999px;padding:1px 6px;font-size:10.5px;font-weight:900;white-space:nowrap;box-shadow:0 3px 10px rgba(0,0,0,0.55);">${badgePrefix}#${badgeNo}</div></div>`,
iconSize:[44,40],iconAnchor:[22,20],popupAnchor:[0,-16]
});
const candMarker = L.marker([numLat,numLon],{icon,pane:'scadaFaultLocatorPane'}).addTo(faultLayerGroup).bindPopup(
`<div style="font-family:'Prompt',sans-serif;min-width:265px;" class="space-y-1.5 text-xs">` +
`<div style="background:${badgeBg};" class="text-white px-2.5 py-1 rounded-lg font-extrabold flex justify-between items-center gap-2"><span>${badgePrefix} จุดคาดการณ์ #${badgeNo} (${c.confidencePct}%)</span><span>${c.totalActualKm.toFixed(2)} กม.${escHtml(ampTag)}</span></div>` +
`<div class="font-bold text-slate-800">📍 เลย <u>${escHtml(c.refPinName)}</u> ไป ${offsetStr}</div>` +
`<div class="text-[11px] text-slate-600">➡️ มุ่งหน้า: <b>${escHtml(c.towardName)}</b> (${escHtml(c.spec)})</div>` +
nearHtml +
reasonHtml +
`<div class="text-[10px] text-slate-400">พิกัด: ${numLat}, ${numLon} (ระยะถนน/ผัง ${c.totalGroundKm.toFixed(2)} กม.${res.stationUgMeters > 0?` • รวมคิด UG สถานี ${res.stationUgMeters} ม.`:''})</div>` +
`<div class="pt-1 grid grid-cols-2 gap-1">` +
`<button type="button" onclick="navigateToFaultCandidate(${idx})" style="background:#2563eb;color:#fff;padding:5px 6px;border-radius:8px;font-weight:700;font-size:10.5px;white-space:nowrap;">🚗 นำทาง Maps</button>` +
`<button type="button" onclick="dispatchFaultCandidateToBranchTechs(${idx})" style="background:#7c3aed;color:#fff;padding:5px 6px;border-radius:8px;font-weight:800;font-size:10.5px;white-space:nowrap;">📲 ส่งนำทางช่าง</button>` +
`<button type="button" onclick="openFaultStreetView(${numLat},${numLon})" style="background:#d97706;color:#fff;padding:5px 6px;border-radius:8px;font-weight:700;font-size:10.5px;white-space:nowrap;">🛣️ ส่องเสาจริง</button>` +
`<button type="button" onclick="window.importFaultToTieAdvisor?.(${numLat},${numLon},${idx})" style="background:#0d9488;color:#fff;padding:5px 6px;border-radius:8px;font-weight:800;font-size:10.5px;white-space:nowrap;">🔀 แผนสับพ่วง</button>` +
`<button type="button" onclick="copyFaultLocatorReport(this)" style="background:#334155;color:#fde047;border:1px solid rgba(251,191,36,0.55);padding:5px 6px;border-radius:8px;font-weight:700;font-size:10.5px;white-space:nowrap;">📋 คัดลอก</button>` +
`<button type="button" onclick="shareFaultLocatorReportToLine()" style="background:#00B900;color:#fff;padding:5px 6px;border-radius:8px;font-weight:700;font-size:10.5px;white-space:nowrap;">💬 ส่งเข้า LINE</button>` +
`</div></div>`
);
candMarker.on('popupopen',()=>{selectedFaultCandidateIdx = idx;});
});
const resBox = document.getElementById('scadaFaultResultBox');
if(resBox){
resBox.classList.remove('hidden');
const diagNotices =[];
if(res.phasePruning?.requirement?.isFiltering){
const pp = res.phasePruning;
const phDisp = window.PeaScadaPhase?.formatFaultPhaseDisplayTh?.(pp.requirement.faultType,pp.requirement.faultPhases)|| pp.requirement.faultPhases;
if(pp.prunedSpansCount > 0){
const cutPhTxt = pp.prunedPhasesList?.length?` (เฟส ${pp.prunedPhasesList.join(', ')})`:'';
diagNotices.push(
`<div data-testid="fault-phase-pruning-banner" class="px-2.5 py-1.5 bg-emerald-950/60 border border-emerald-400/60 rounded-lg text-[10.5px] text-emerald-100 flex flex-wrap items-center justify-between gap-1">` +
`<span>✂️ <b>ตัดซอยสายแยกคนละเฟสอัตโนมัติ [${escHtml(phDisp)}]:</b> ตัดกิ่งสายแยก${escHtml(cutPhTxt)} ออก <b>${pp.prunedBranchesCount} ซอย</b> (${pp.prunedSpansCount} ช่วงสาย • เส้นปะสีเทา)</span>` +
`<span class="bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 px-2 py-0.5 rounded-md font-extrabold whitespace-nowrap">🚗 ลดระยะขับรถไล่สาย ${pp.prunedGroundKm.toFixed(2)} กม. (-${pp.savedPct}%)</span>` +
`</div>`
);
}else if(pp.requirement.faultPhases !== 'ALL' && pp.requirement.faultPhases !== 'NONE'){
diagNotices.push(
`<div data-testid="fault-phase-pruning-banner" class="px-2 py-1 bg-slate-800/90 border border-slate-600 rounded-lg text-[10px] text-slate-300">` +
`🌿 <b>ตัวกรองเฟส [${escHtml(phDisp)}]:</b> ยังไม่มีกิ่งสายแยกในวงจรนี้ที่ระบุเป็นเฟสอื่น (คลิกเส้นสายแยกบนผังเพื่อติดป้ายเฟส A / B / C ไว้ตัดกิ่งอัตโนมัติได้)` +
`</div>`
);
}
}
if(res.autoSteppedBackInfo){
diagNotices.push(`<div class="px-2 py-1 bg-cyan-950/80 border border-cyan-400/50 rounded-lg text-[10.5px] text-cyan-200">🔄 <b>ถอยกลับต้นสายอัตโนมัติ:</b> กระแส ${activeAmpCfg.ampVal.toLocaleString()} A เกิดก่อนถึงสวิตช์ <b>${escHtml(res.autoSteppedBackInfo.fromPinName)}</b> (~${res.autoSteppedBackInfo.fromMaxAmp.toLocaleString()} A) ระบบจึงเริ่มวัดจากต้นวงจร <b>${escHtml(res.autoSteppedBackInfo.toBrkName)}</b> ให้ทันที</div>`);
}
if(res.impliedRfOhm !== null){
const rfDesc = res.impliedRfOhm < 0.8
?'ลัดวงจรโดยตรง (สายขาดช็อตโครง/ลูกถ้วยแตก)'
:(res.impliedRfOhm <= 4.0?'ความต้านทานแฝงปานกลาง (กิ่งไม้สด/สัตว์/อาร์ก)':'ความต้านทานดินสูง (กิ่งไม้พาดสาย/สายตกพื้นแห้ง)');
diagNotices.push(`<div class="px-2 py-1 bg-sky-950/75 border border-sky-400/40 rounded-lg text-[10.5px] text-sky-200">🔍 <b>วิเคราะห์ความต้านทานจุดฟอลต์:</b> ประมาณ <b>~${res.impliedRfOhm} Ω</b> — ${escHtml(rfDesc)}</div>`);
}else if(activeAmpCfg?.faultType === 'LG' && activeAmpCfg.useAmpSolver !== false &&(activeAmpCfg.rfOhm || 0)=== 0){
diagNotices.push(`<div class="px-2 py-1 bg-amber-950/70 border border-amber-400/40 rounded-lg text-[10px] text-amber-200">🟠 <b>ฟอลต์ลงดิน 1 เฟส:</b> เส้นปะสีส้มก่อนถึงจุดหมายคือ<b>โซนเผื่อกิ่งไม้แตะสาย (0–2.5 Ω)</b> แนะนำไล่สายตั้งแต่ต้นเส้นปะสีส้ม</div>`);
}
if(res.candidates.length === 0){
if(res.exceededMidSwitchAmp){
resBox.innerHTML = `${diagNotices.join('')}<div class="p-2 bg-amber-950/80 border border-amber-400/50 rounded-xl text-amber-200 text-[11px]">⚠️ กระแส <b>${activeAmpCfg.ampVal.toLocaleString()} A</b> สูงกว่ากระแสลัดวงจรสูงสุด ณ จุด <b>${escHtml(res.srcPin.name)}</b> (~${res.maxOriginAmp.toLocaleString()} A) จุดเกิดเหตุอยู่<b>ฝั่งต้นสายก่อนถึงสวิตช์นี้</b> (แนะนำเปลี่ยนต้นทางเป็น ■ CB/RC)</div>`;
}else{
const endAmpNote =(activeAmpCfg && isFinite(res.minEndFaultAmp))?` (กระแสลัดวงจรต่ำสุดที่ปลายผังคือ ~${Math.round(res.minEndFaultAmp).toLocaleString()} A)`:'';
const filterHint =(res.mustPassPin || res.excludedPinsList?.length || res.phasePruning?.prunedSpansCount)?' หรือเกิดจากตัวกรองเฟส/จุดผ่าน-ไม่ผ่านที่เลือกไว้':'';
resBox.innerHTML = `${diagNotices.join('')}` +(res.maxReachKm <= 0.001
?`<div class="p-2 bg-amber-950/80 border border-amber-400/50 rounded-xl text-amber-200 text-[11px]">⚠️ หมุด <b>${escHtml(res.srcPin.name)}</b> ยังไม่ได้ลากเส้นสายไฟเชื่อมเข้าผัง (หากมีหมุดชื่อซ้ำ กรุณาเลือกตัวที่มีรหัสวงจรกำกับ)</div>`
:`<div class="p-2 bg-amber-950/80 border border-amber-400/50 rounded-xl text-amber-200 text-[11px]">⚠️ ไม่พบจุดตรงเงื่อนไขบนแนวสาย (สายยาวสุด ${res.maxReachKm.toFixed(2)} กม. ถึงจุด ${escHtml(res.furthestPin?.name || '-')})${escHtml(endAmpNote + filterHint)}</div>`);
if(res.furthestPin)bounds.push([Number(res.furthestPin.lat),Number(res.furthestPin.lon)]);
}
}else{
const ugHeadNote = res.stationUgMeters > 0?` • รวม UG สถานี ${res.stationUgMeters} ม.`:'';
const upNote = res.upstreamKm > 0.05?` • สายต้นน้ำ ${res.upstreamKm.toFixed(2)} กม.`:'';
const headTxt =(activeAmpCfg && activeAmpCfg.useAmpSolver !== false)
?`🎯 จัดอันดับ ${res.candidates.length} จุดคาดการณ์ จากกระแส ${activeAmpCfg.ampVal.toLocaleString()} A${ugHeadNote}${upNote}`
:`🎯 จัดอันดับ ${res.candidates.length} จุดคาดการณ์ตามระยะรีเลย์ (${effectiveKm.toFixed(2)} กม.${ugHeadNote})`;
resBox.innerHTML = `${diagNotices.join('')}` +
`<div class="flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-rose-200 font-bold">` +
`<span class="min-w-0">${escHtml(headTxt)}</span>` +
`<div class="flex items-center gap-1 shrink-0 ml-auto">` +
`<button type="button" onclick="copyFaultLocatorReport(this)" class="bg-slate-700 hover:bg-slate-600 text-amber-300 border border-amber-400/50 px-2.5 py-1 rounded-lg text-[10px] font-extrabold whitespace-nowrap shadow-sm transition">📋 คัดลอก</button>` +
`<button type="button" onclick="shareFaultLocatorReportToLine()" class="bg-[#00B900] hover:bg-[#009900] text-white px-2.5 py-1 rounded-lg text-[10px] font-extrabold whitespace-nowrap shadow-sm transition">💬 ส่งเข้า LINE</button>` +
`</div></div>` +
`<div class="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1 max-h-32 overflow-y-auto">` +
res.candidates.map((c,i)=>{
const offTxt = c.refOffsetMeters >= 1000?`${(c.refOffsetMeters / 1000).toFixed(2)} กม.`:`${c.refOffsetMeters} ม.`;
const topCls =(i === 0 && res.candidates.length > 1)?'border-emerald-400/80 bg-emerald-950/50':'border-rose-400/40 bg-slate-950/90';
const nearShort = c.nearbyLandmark?` • ใกล้ ${c.nearbyLandmark.name}`:(c.reasons?.[0]?` • ${c.reasons[0]}`:'');
return `<div class="flex items-center gap-1 rounded-lg border ${topCls} pr-1"><button type="button" onclick="zoomToFaultCandidate(${i})" class="flex-1 min-w-0 text-left px-2 py-1.5 text-[10px] text-white truncate"><b class="${i === 0?'text-emerald-300':'text-amber-300'}">${i === 0 && res.candidates.length > 1?'⭐':'#'}${i + 1} [${c.confidencePct}%]</b> เลย ${escHtml(c.refPinName)} (${offTxt}) ➔ ${escHtml(c.towardName)}${escHtml(nearShort)}</button><button type="button" onclick="dispatchFaultCandidateToBranchTechs(${i})" title="ส่งหมุดนำทางขึ้นจอช่างหน้างานทันที" class="shrink-0 bg-purple-600 hover:bg-purple-500 text-white px-1.5 py-1 rounded text-[9.5px] font-extrabold cursor-pointer">📲 นำทางช่าง</button><button type="button" data-fault-cand-idx="${i}" onclick="openFaultStreetView(${Number(c.lat)},${Number(c.lon)})" title="ส่องเสาไฟจริงบน Google Street View" class="shrink-0 bg-amber-600/85 hover:bg-amber-500 text-white px-1.5 py-1 rounded text-[9.5px] font-bold">🛣️</button></div>`;
}).join('')+ `</div>`;
}
}
if(bounds.length >= 2)capturedMap.fitBounds(bounds,{padding:[42,42],maxZoom:16});
else if(bounds.length === 1)capturedMap.setView(bounds[0],16);
}
function getFaultLocatorTargetForTie(candIdxOpt = null,candLatOpt = null,candLonOpt = null){
const r = lastFaultResult;
if(!r || !Array.isArray(r.candidates)|| r.candidates.length === 0)return null;
let idx =(typeof candIdxOpt === 'number' && candIdxOpt >= 0 && candIdxOpt < r.candidates.length)
?candIdxOpt
:-1;
if(idx < 0 && candLatOpt != null && candLonOpt != null && !isNaN(Number(candLatOpt))&& !isNaN(Number(candLonOpt))){
const qLat = Number(candLatOpt),qLon = Number(candLonOpt);
idx = r.candidates.findIndex((c)=> Math.abs(Number(c.lat)- qLat)< 1e-4 && Math.abs(Number(c.lon)- qLon)< 1e-4);
}
if(idx < 0){
idx =(selectedFaultCandidateIdx >= 0 && selectedFaultCandidateIdx < r.candidates.length)?selectedFaultCandidateIdx:0;
}
const c = r.candidates[idx];
if(!c)return null;
const srcPin = r.srcPin || null;
const visPinMap = new Map(getVisibleScadaPins().map((p)=>[p.id,p]));
const fdCode = extractPinFeederCode(visPinMap.get(c.fromId))|| extractPinFeederCode(visPinMap.get(c.toId))|| extractPinFeederCode(srcPin)|| '';
return{
idx,
lat:Number(c.lat),
lon:Number(c.lon),
fromId:String(c.fromId || ''),
toId:String(c.toId || ''),
srcPinId:String(srcPin?.id || ''),
srcPinName:String(srcPin?.name || ''),
feederCode:fdCode,
refPinName:String(c.refPinName || ''),
towardName:String(c.towardName || ''),
confidencePct:Number(c.confidencePct || 0)
};
}
function zoomToFaultCandidate(idx){
const c = lastFaultResult?.candidates?.[idx];
if(!c || !capturedMap)return;
selectedFaultCandidateIdx = idx;
capturedMap.setView([c.lat,c.lon],17);
faultLayerGroup?.eachLayer((ly)=>{
const ll = ly.getLatLng?.();
if(ll && Math.abs(ll.lat - c.lat)< 1e-5 && Math.abs(ll.lng - c.lon)< 1e-5)ly.openPopup?.();
});
}
async function dispatchFaultCandidateToBranchTechs(idx){
if(window.PeaCore?.isViewerRole?.()){
window.showToast?.('🔒 บัญชีผู้ชม (Viewer) ไม่สามารถสั่งส่งหมุดนำทางได้');
return;
}
const r = lastFaultResult;
const c = r?.candidates?.[idx];
if(!c){
window.showToast?.('⚠️ ไม่พบพิกัดจุดคาดการณ์');
return;
}
const lat = Number(c.lat),lon = Number(c.lon);
if(!Number.isFinite(lat)|| !Number.isFinite(lon))return;
const srcBranch = r?.srcPin?getPinOwnerGroup(r.srcPin):getCurrentBranchForCalib();
const offTxt = c.refOffsetMeters >= 1000?`${(c.refOffsetMeters / 1000).toFixed(2)} กม.`:`${c.refOffsetMeters} ม.`;
const navTitle = `🎯 จุดคาดการณ์ฟอลต์ #${idx + 1} (${c.confidencePct}%) เลย ${c.refPinName} ${offTxt} ➔ ${c.towardName}`;
const placeId = `fault_cand_${Date.now()}_${idx + 1}`;
if(typeof window.recordEquipmentNavStart === 'function'){
window.recordEquipmentNavStart(
{id:placeId,name:navTitle,lat,lon,ownerGroup:srcBranch},
{distanceKm:(Number(c.totalGroundKm || 1.5)).toFixed(1),durationMin:Math.max(3,Math.round(Number(c.totalGroundKm || 1.5)* 2.5)),isArrived:false}
);
window.showToast?.(`📲 ส่งหมุดนำทาง "${navTitle}" ขึ้นแถบนำทางทีมช่าง ${srcBranch} แล้ว!`);
return;
}
try{
window.PeaCore?.unlockCloudWrite?.(20000);
const curUser = String(rawGetFault('elec_app_current_user')|| 'ศูนย์ควบคุม').trim()|| 'ศูนย์ควบคุม';
const now = new Date();
const safeMs = now.getTime();
const departStr = `${String(now.getHours()).padStart(2,'0')}.${String(now.getMinutes()).padStart(2,'0')} น.`;
const durMin = Math.max(3,Math.round(Number(c.totalGroundKm || 2)* 2.5));
const etaD = new Date(safeMs + durMin * 60000);
const etaStr = `${String(etaD.getHours()).padStart(2,'0')}.${String(etaD.getMinutes()).padStart(2,'0')} น.`;
const scopedKey = `equip_nav_${srcBranch}__${curUser.replace(/\s+/g,'_')}`;
const navObj ={
id:scopedKey,
placeId,
placeTitle:navTitle,
placeName:navTitle,
techName:curUser,
ownerGroup:srcBranch,
isTraveling:true,
destLat:lat,
destLon:lon,
distanceKm:Number(c.totalGroundKm || 1.5).toFixed(1),
initialDistanceKm:Number(c.totalGroundKm || 1.5).toFixed(1),
durationMin:durMin,
departTime:departStr,
departTimestamp:safeMs,
etaTime:etaStr,
etaTimestamp:etaD.getTime(),
isArrived:false,
updatedAt:now.toISOString()
};
const navMap = JSON.parse(localStorage.getItem('elec_active_equip_nav_map_v2')|| '{}');
navMap[scopedKey]= navObj;
localStorage.setItem('elec_active_equip_nav_map_v2',JSON.stringify(navMap));
const locMap = JSON.parse(localStorage.getItem(STORAGE_KEY_TECH_LOC)|| '{}');
if(!locMap[curUser])locMap[curUser]={username:curUser,group:srcBranch,isOnline:true};
locMap[curUser].activeEquipNav = navObj;
locMap[curUser].updatedAt = navObj.updatedAt;
localStorage.setItem(STORAGE_KEY_TECH_LOC,JSON.stringify(locMap));
window.updateEquipNavFloatingBanner?.();
if(typeof window.pushAllJobsToCloud === 'function')window.pushAllJobsToCloud(true);
window.showToast?.(`📲 ส่งหมุดนำทางจุดคาดการณ์ #${idx + 1} ขึ้นกระดานช่าง ${srcBranch} แล้ว!`);
}catch(e){
window.showToast?.('⚠️ ส่งหมุดนำทางไม่สำเร็จ');
}
}
function buildFaultLocatorReportText(){
if(!lastFaultResult?.candidates?.length)return '';
const r = lastFaultResult,ac = r.ampCalcCfg;
const srcBranch = r.srcPin?getPinOwnerGroup(r.srcPin):getCurrentBranchForCalib();
const ugReportTag = r.stationUgMeters > 0?` • รวมสาย UG ในสถานี ${r.stationUgMeters} ม.`:'';
const metricLine =(ac && ac.useAmpSolver !== false)
?`⚡ คำนวณจากกระแส : ${ac.ampVal.toLocaleString()} A (${getFaultTypeLabelThai(ac.faultType)} @ ${ac.busKv}kV${ugReportTag}${ac.rfOhm > 0?` • ดิน ${ac.rfOhm} Ω`:''})`
:`📏 ระยะจากรีเลย์ : ${r.targetKm.toFixed(2)} กม. (±${r.tolKm.toFixed(2)} กม.${ugReportTag})${r.impliedRfOhm !== null?` • ประเมินความต้านทาน ~${r.impliedRfOhm} Ω`:''}`;
const pp = r.phasePruning;
const phasePruneLine =(pp?.requirement?.isFiltering && pp.prunedSpansCount > 0)
?`✂️ ตัดซอยคนละเฟสออก : ${pp.prunedBranchesCount} ซอย${pp.prunedPhasesList?.length?` (เฟส ${pp.prunedPhasesList.join(', ')})`:''} • ลดระยะขับรถไล่สาย ${pp.prunedGroundKm.toFixed(2)} กม. (-${pp.savedPct}%)`
:'';
const fiLine = r.mustPassPin?`📟 ผ่านจุดเห็นฟอลต์ : ${r.mustPassPin.name}`:'';
const isoLine = r.bypassIsolatePin?`🔓 โซนหลังสวิตช์ปลด : ${r.bypassIsolatePin.name}`:'';
const lines =[
`🎯 รายงานจุดคาดการณ์ตามแนวสาย ${r.is115Kv?'115kV':'22kV'} (${srcBranch})`,
`⚡ ต้นทางจ่ายไฟ : ${r.srcPin.name}${r.srcPin.scadaNode?.fd?` (${r.srcPin.scadaNode.fd})`:''}`,
metricLine,
phasePruneLine,
fiLine,
isoLine,
`━━━━━━━━━━━━━━━━━━`
].filter(Boolean);
r.candidates.forEach((c,i)=>{
const offTxt = c.refOffsetMeters >= 1000?`${(c.refOffsetMeters / 1000).toFixed(2)} กม.`:`${c.refOffsetMeters} เมตร`;
const rankStar =(i === 0 && r.candidates.length > 1)?'⭐ แนะนำจุดแรก ':'';
const nearTail = c.nearbyLandmark?`\n   🔎 ใกล้${c.nearbyLandmark.isTx?'หม้อแปลง ':''}${c.nearbyLandmark.name} (~${c.nearbyLandmark.distMeters} ม.)`:'';
const reasonTail = c.reasons?.length?`\n   💡 ${c.reasons.join(' | ')}`:'';
lines.push(
`${i + 1}) ${rankStar}[โอกาส ${c.confidencePct}%] เลย ${c.refPinName} ไป ${offTxt} (มุ่งหน้า ${c.towardName} • ${c.spec})${nearTail}${reasonTail}`,
`   📍 นำทาง: https://www.google.com/maps?q=${c.lat},${c.lon}`,
`   🛣️ ส่องเสาจริง: https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${c.lat},${c.lon}`
);
});
return lines.join('\n');
}
function copyFaultLocatorReport(btnEl = null){
const msg = buildFaultLocatorReportText();
if(!msg)return window.showToast?.('⚠️ ยังไม่มีจุดคาดการณ์สำหรับคัดลอก');
copyTextReliableWithFeedback(msg,'📋 คัดลอกผลและพิกัดแล้ว! (กดวางใน LINE PC ได้เลย)',btnEl);
}
function shareFaultLocatorReportToLine(){
const msg = buildFaultLocatorReportText();
if(!msg)return window.showToast?.('⚠️ ยังไม่มีจุดคาดการณ์สำหรับส่ง LINE');
copyTextReliableWithFeedback(msg,'💬 คัดลอกพิกัดและลิงก์ Street View แล้ว กำลังเปิด LINE...');
openFaultLineShareSafe(msg);
}
async function toggleScadaFaultLocatorPanel(forceOpen){
if(!document.getElementById('scadaFaultLocatorPanel'))injectPage2ToolbarLocatorUI();
const wasOpen = panelOpen;
panelOpen = typeof forceOpen === 'boolean'?forceOpen:!panelOpen;
const tiePanelEl = document.getElementById('scadaTieAdvisorPanel');
if(panelOpen && tiePanelEl && !tiePanelEl.classList.contains('hidden')&& typeof window.toggleScadaTieAdvisorPanel === 'function' && !window.toggleScadaTieAdvisorPanel.__isPeaTieLazyStub){
await window.toggleScadaTieAdvisorPanel(false);
}
document.getElementById('scadaFaultLocatorPanel')?.classList.toggle('hidden',!panelOpen);
const btn = document.getElementById('btnToggleFaultLocator');
if(btn)btn.className = panelOpen
?'bg-rose-600 text-white border border-amber-300 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow'
:'bg-rose-900/90 hover:bg-rose-800 text-rose-100 border border-rose-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow';
if(!panelOpen){
stopFaultCalibWirePickMode();
}else{
if(!wasOpen && !lastFaultResult){
const phSel = document.getElementById('scadaFaultPhaseSelect');
if(phSel)phSel.value = 'LG';
}
updateFaultNonLgWarningUI();
if(window.PeaIdbStore?.isHydrating?.())await window.PeaIdbStore.ready;
pullCloudCalibIntoLocal();
populateFaultSourceDropdown();
}
setTimeout(()=> capturedMap?.invalidateSize?.(),60);
}
function injectPage2ToolbarLocatorUI(){
const tb = document.getElementById('scadaControlToolbar');
if(!tb)return false;
if(document.getElementById('scadaFaultLocatorPanel'))return true;
const existingBtn = document.getElementById('btnToggleFaultLocator');
if(existingBtn){
existingBtn.onclick =()=> window.toggleScadaFaultLocatorPanel();
}else{
const simBtn = document.getElementById('btnToggleScadaSimMode');
if(simBtn?.parentElement){
const btn = document.createElement('button');
btn.type = 'button';
btn.id = 'btnToggleFaultLocator';
btn.onclick =()=> window.toggleScadaFaultLocatorPanel();
btn.className = 'bg-rose-900/90 hover:bg-rose-800 text-rose-100 border border-rose-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow';
btn.innerHTML = '🎯 วัดระยะ/กระแสฟอลต์';
const tieBtn = document.getElementById('btnToggleTieAdvisor');
simBtn.parentElement.insertBefore(btn,tieBtn || simBtn);
}
}
['btnToggleTieAdvisor','btnToggleScadaSimMode','btnToggleScadaDraw','btnToggleWireMoveMode','btnTogglePinMoveMode'].forEach((bId)=>{
const bEl = document.getElementById(bId);
if(bEl && !bEl.__calibPickStopBound){
bEl.__calibPickStopBound = true;
bEl.addEventListener('click',()=>{if(isPickingCalibWireOnMap)stopFaultCalibWirePickMode();});
}
});
const prefs = loadCalcPrefs();
const cableOpts = Object.entries(PEA_22KV_CABLES).filter(([,v])=> !v.is115Kv).map(([k,v])=> `<option value="${k}"${prefs.cableKey === k?' selected':''}>${escHtml(v.label)}</option>`).join('');
const subOpts = Object.entries(PEA_SOURCE_BUS_PRESETS).map(([k,v])=> `<option value="${k}"${prefs.sourceKey === k?' selected':''}>${escHtml(v.label)}</option>`).join('');
const busKvOpts =[22.0,22.4,22.6,22.8,23.0].map((kv)=> `<option value="${kv}"${Math.abs(Number(prefs.busKv)- kv)< 0.06?' selected':''}>บัส ${kv.toFixed(1)} kV</option>`).join('');
const pnl = document.createElement('div');
pnl.id = 'scadaFaultLocatorPanel';
pnl.className = 'hidden pt-2 border-t border-rose-500/40 space-y-2 text-xs';
pnl.innerHTML =
`<div class="p-2.5 rounded-xl bg-gradient-to-r from-rose-950/90 via-slate-900 to-slate-900 border border-rose-400/40 space-y-2">` +
`<div class="grid grid-cols-2 sm:grid-cols-12 gap-1.5 items-center">` +
`<select id="scadaFaultSourceSelect" onchange="onFaultFilterPinsChanged(true)" class="col-span-2 sm:col-span-4 px-2.5 py-1.5 rounded-lg bg-slate-800 text-amber-300 border border-slate-600 text-xs font-bold"></select>` +
`<input type="number" step="0.01" min="0.05" inputmode="decimal" id="scadaFaultKmInput" placeholder="ระยะรีเลย์ กม. (เช่น 4.35)" oninput="onFaultKmManualInput()" onkeydown="if(event.key==='Enter'&&!event.isComposing){event.preventDefault();executeFaultDistanceSearch(0,'km');}" class="col-span-1 sm:col-span-3 px-2.5 py-1.5 rounded-lg bg-slate-800 text-white border border-slate-600 text-xs font-bold">` +
`<select id="scadaFaultTolSelect" class="col-span-1 sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-200 border border-slate-600 text-[11px] font-bold"><option value="0.15">เผื่อ ±150 ม.</option><option value="0.30">เผื่อ ±300 ม.</option><option value="0">จุดเป๊ะ</option></select>` +
`<div class="col-span-2 sm:col-span-3 flex gap-1"><button type="button" onclick="executeFaultDistanceSearch(0,'auto')" class="flex-1 bg-rose-600 hover:bg-rose-500 text-white py-1.5 px-2 rounded-lg text-[11px] font-extrabold shadow whitespace-nowrap">🔍 คำนวณจุด</button><button type="button" onclick="resetFaultLocatorInputs(false)" class="bg-slate-700 hover:bg-slate-600 text-amber-300 border border-slate-500/60 py-1.5 px-2.5 rounded-lg text-[11px] font-extrabold whitespace-nowrap" title="ล้างค่าที่กรอกและหมุดบนแผนที่">🧹 ล้างค่า</button></div></div>` +
`<div class="p-2 rounded-lg bg-slate-950/75 border border-amber-400/30 space-y-1.5">` +
`<div class="grid grid-cols-2 sm:grid-cols-12 gap-1.5 items-center">` +
`<input type="number" step="10" min="50" inputmode="numeric" id="scadaFaultAmpInput" aria-label="กระแสฟอลต์ (แอมป์)" placeholder="⚡ กระแสฟอลต์ (A)" oninput="onFaultAmpParamsChanged(false)" onkeydown="if(event.key==='Enter'&&!event.isComposing){event.preventDefault();onFaultAmpParamsChanged(true);}" class="col-span-1 sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-800 text-amber-300 border border-amber-400/50 text-xs font-extrabold placeholder:text-amber-200/50">` +
`<select id="scadaFaultPhaseSelect" aria-label="ชนิดการลัดวงจร" onchange="onFaultPhaseTypeChanged()" class="col-span-1 sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-800 text-white border border-slate-600 text-[11px] font-bold">` +
`<option value="LG" selected>🌱 ลงดิน 1 เฟส (LG)</option>` +
`<option value="LL">⚡ ช็อต 2 เฟส (LL)</option>` +
`<option value="LLG">⚡🌱 2 เฟสลงดิน (LLG)</option>` +
`<option value="3P">💥 ช็อต 3 เฟส (3P)</option></select>` +
`<select id="scadaFaultCableSelect" aria-label="สเปกสายเมน" onchange="onFaultAmpParamsChanged(true)" class="col-span-2 sm:col-span-3 px-2 py-1.5 rounded-lg bg-slate-800 text-slate-200 border border-slate-600 text-[11px] font-bold">${cableOpts}</select>` +
`<select id="scadaFaultSubZSelect" aria-label="อิมพีแดนซ์หม้อแปลงสถานี" onchange="onFaultAmpParamsChanged(true)" class="col-span-1 sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-800 text-slate-200 border border-slate-600 text-[11px] font-bold">${subOpts}</select>` +
`<select id="scadaFaultBusKvSelect" aria-label="แรงดันบัสสถานี" onchange="onFaultAmpParamsChanged(true)" class="col-span-1 sm:col-span-2 px-2 py-1.5 rounded-lg bg-slate-800 text-cyan-200 border border-slate-600 text-[11px] font-bold">${busKvOpts}</select>` +
`<div class="col-span-2 sm:col-span-1 flex items-center bg-slate-800 border border-slate-600 rounded-lg px-1.5 py-1.5" title="ความต้านทานดิน/กิ่งไม้ (โอห์ม) ปกติช็อตตรงเว้นว่างเป็น 0">` +
`<span class="text-[10px] text-amber-200/80 font-bold whitespace-nowrap mr-1">Ω:</span>` +
`<input type="number" step="0.5" min="0" max="50" id="scadaFaultRfInput" aria-label="ความต้านทานดินโอห์ม" value="" onchange="onFaultAmpParamsChanged(true)" placeholder="0" class="w-full min-w-0 bg-transparent border-0 text-slate-100 text-[11px] font-extrabold text-center focus:outline-none"></div></div>` +
`<div id="scadaFaultNonLgWarnBadge" role="status" aria-live="polite" class="hidden flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400 text-amber-200 text-[11.5px] font-extrabold shadow-sm">` +
`<span>⚠️ 1 เฟสช๊อตจริงจากนั้นคือเบิร์น</span>` +
`<span class="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[11px] font-black shrink-0">SAM🥸</span></div>` +
`<div class="grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center px-2 py-1.5 rounded-lg bg-emerald-950/40 border border-emerald-500/40">` +
`<select id="scadaFaultTargetPhaseSelect" aria-label="เฟสที่เกิดเหตุ (ตัดกิ่งสายแยกคนละเฟส)" onchange="onFaultTargetPhaseChanged()" title="ระบุเฟสที่สถานีแจ้งเหตุเพื่อตัดซอยสายแยกย่อยคนละเฟสออกจากการค้นหาอัตโนมัติ" class="sm:col-span-6 px-2.5 py-1.5 rounded-lg bg-slate-900 text-emerald-300 border border-emerald-400/60 text-[11px] font-extrabold">` +
`<option value="ALL">🌿 เฟสที่เกิดเหตุ: อัตโนมัติตามชนิดฟอลต์ (ไม่เจาะจง A/B/C)</option>` +
`<option value="A">🔴 เฟส A ลงดิน (A-G • ตัดซอยกิ่งเฟส B, C ออก)</option>` +
`<option value="B">🟡 เฟส B ลงดิน (B-G • ตัดซอยกิ่งเฟส A, C ออก)</option>` +
`<option value="C">🔵 เฟส C ลงดิน (C-G • ตัดซอยกิ่งเฟส A, B ออก)</option>` +
`<option value="AB">🟠 คู่เฟส A-B (ตัดซอยกิ่ง 1 เฟส / BC / AC ออก)</option>` +
`<option value="BC">🟢 คู่เฟส B-C (ตัดซอยกิ่ง 1 เฟส / AB / AC ออก)</option>` +
`<option value="AC">🟣 คู่เฟส A-C (ตัดซอยกิ่ง 1 เฟส / AB / BC ออก)</option>` +
`<option value="ABC">💥 ครบ 3 เฟส A-B-C (ค้นหาเฉพาะสายหลัก 3 เฟส)</option>` +
`<option value="NONE">🔓 ปิดการตัดกิ่งตามเฟส (ค้นหาทุกซอย)</option></select>` +
`<div class="sm:col-span-6 text-[10.5px] text-emerald-200 leading-snug">✂️ <b>ตัดซอยสายแยกคนละเฟสอัตโนมัติ:</b> แตะเส้นสายแยก (T-Tap) บนผังเพื่อบันทึกเฟส A / B / C ประจำซอย ลดระยะขับรถไล่สายเกินครึ่ง</div></div>` +
`<div class="grid grid-cols-1 sm:grid-cols-12 gap-1.5 pt-0.5">` +
`<select id="scadaFaultMustPassSelect" onchange="onFaultConstraintChanged()" class="sm:col-span-3 px-2 py-1 rounded-lg bg-slate-800 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold"><option value="">🟢 ผ่านจุด/เห็นฟอลต์: ไม่ระบุ</option></select>` +
`<select id="scadaFaultNotPassSelect" onchange="addFaultExcludedNotPassPin(this.value)" class="sm:col-span-4 px-2 py-1 rounded-lg bg-slate-800 text-rose-300 border border-rose-500/40 text-[11px] font-bold"><option value="">➕ ตัดจุด FI ปกติ/ไฟไม่ผ่าน (เลือกสะสมได้)...</option></select>` +
`<select id="scadaFaultBypassIsolateSelect" onchange="onFaultConstraintChanged()" class="sm:col-span-3 px-2 py-1 rounded-lg bg-slate-800 text-sky-300 border border-sky-500/40 text-[11px] font-bold"><option value="">🔓 ทะลุสวิตช์เพิ่งปลดแยกโซน: ไม่ระบุ</option></select>` +
`<select id="scadaFaultTripModeSelect" onchange="onFaultConstraintChanged()" class="sm:col-span-2 px-2 py-1 rounded-lg bg-slate-800 text-slate-200 border border-slate-600 text-[11px] font-bold"><option value="AUTO">อาการ: อัตโนมัติ</option><option value="TL">🔒 T/L (ล็อกเอาต์)</option><option value="TR">🔄 T/R (ชั่วคราว)</option></select>` +
`</div>` +
`<div id="scadaFaultExcludedChipsBar" class="hidden flex flex-wrap items-center gap-1 pt-0.5"></div>` +
`<div id="scadaFaultAmpCalcBadge" class="text-[10.5px] text-slate-400">${DEFAULT_AMP_HINT_TEXT}</div></div>` +
`<div class="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">` +
`<div class="flex flex-wrap items-center gap-3">` +
`<label class="inline-flex items-center gap-1.5 cursor-pointer select-none"><input type="checkbox" id="scadaFaultStopOpenChk" checked onchange="onFaultConstraintChanged()" class="accent-rose-500 rounded"><span>หยุดที่สวิตช์ปลด (Tie)</span></label>` +
`<label class="inline-flex items-center gap-1.5 cursor-pointer select-none"><input type="checkbox" id="scadaFaultDownstreamChk" checked onchange="onFaultConstraintChanged()" class="accent-rose-500 rounded"><span>เฉพาะท้ายน้ำ</span></label>` +
`<label class="inline-flex items-center gap-1.5 cursor-pointer select-none"><input type="checkbox" id="scadaFaultStationUgChk"${prefs.stationUg !== false?' checked':''} onchange="onFaultAmpParamsChanged(true)" class="accent-cyan-400 rounded"><span class="text-cyan-200 font-semibold">คิดสาย UG ในสถานี 150 ม. ทุกวงจร</span></label>` +
`<label class="inline-flex items-center gap-1.5 cursor-pointer select-none"><input type="checkbox" id="scadaFaultAutoLateralChk"${prefs.autoLateral !== false?' checked':''} onchange="onFaultAmpParamsChanged(true)" class="accent-emerald-500 rounded"><span>ประเมินสายกิ่ง &amp; สายหย่อน (+3.5%)</span></label>` +
`</div>` +
`<button type="button" id="btnFaultToggleCalib" onclick="openFaultCalibrateModal()" class="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-400/40 px-2 py-0.5 rounded-lg text-[10.5px] font-bold">🎯 เทียบสเกลวงจร</button>` +
`</div>` +
`<div id="scadaFaultCalibDrawer" class="hidden p-2.5 rounded-xl bg-slate-950/90 border border-emerald-400/40 space-y-1.5 text-[11px]">` +
`<div class="font-bold text-emerald-300">☁️ เทียบสเกลค่าอิมพีแดนซ์จริงประจำวงจร (ซิงค์ร่วมกันทุกเครื่องในสาขา)</div>` +
`<div id="scadaCalibStatusText" class="text-[10px] text-slate-300"></div>` +
`<div class="fault-calib-write-only grid grid-cols-1 sm:grid-cols-12 gap-1.5 items-center">` +
`<div class="sm:col-span-6 flex items-center gap-1 min-w-0">` +
`<input type="text" id="scadaCalibRefPinInput" readonly onclick="startFaultCalibWirePickMode()" aria-label="รหัสหมุดจุดเกิดเหตุจริงบนสายไฟ (คลิกเพื่อจิ้มเลือกบนสายในผัง SCADA)" placeholder="👆 คลิกเลือกจุดเกิดเหตุจริงบนสายไฟในผัง..." class="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700/90 text-cyan-200 placeholder:text-slate-400 border border-slate-600 text-[11px] font-mono font-bold tabular-nums cursor-pointer truncate focus:outline-none focus:border-emerald-400">` +
`<button type="button" id="btnScadaCalibPickWire" onclick="startFaultCalibWirePickMode()" aria-label="คลิกเลือกจุดเกิดเหตุจริงบนสายไฟในผัง SCADA" class="shrink-0 bg-cyan-600 hover:bg-cyan-500 text-white border border-cyan-400/50 py-1.5 px-2.5 rounded-lg text-[10.5px] font-extrabold whitespace-nowrap transition">🎯 จิ้มบนสาย</button>` +
`</div>` +
`<input type="number" step="10" min="50" inputmode="numeric" id="scadaCalibRealAmpInput" aria-label="กระแสฟอลต์ที่อ่านได้จริง (แอมป์)" placeholder="กระแสที่อ่านได้จริง (A)" class="sm:col-span-3 px-2.5 py-1.5 rounded-lg bg-slate-800 text-amber-300 border border-amber-400/50 text-[11px] font-extrabold tabular-nums">` +
`<div class="sm:col-span-3 flex gap-1"><button type="button" onclick="saveFaultFeederCalibration()" class="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white py-1.5 px-2 rounded-lg text-[10.5px] font-extrabold whitespace-nowrap">✅ บันทึกสเกล</button><button type="button" onclick="clearFaultFeederCalibration()" class="bg-slate-700 hover:bg-rose-700 text-slate-200 py-1.5 px-2.5 rounded-lg text-[10.5px] font-bold whitespace-nowrap">ล้าง</button></div>` +
`</div>` +
`<div id="scadaCalibPickedMetaText" class="fault-calib-write-only hidden text-[10px] text-cyan-200/90 tabular-nums"></div></div>` +
`<div id="scadaFaultResultBox" class="hidden space-y-1"></div></div>`;
tb.appendChild(pnl);
return true;
}
function refreshFaultSourceOptions(){populateFaultSourceDropdown();}
function extractTab1AutoCurrentAndType(){
const phaseVal =(document.getElementById('phaseSelect')?.value || '').trim().toUpperCase();
const parseAmpField =(id)=>{
const raw = String(document.getElementById(id)?.value || '').replace(/,/g,'').trim();
const num = parseFloat(raw);
return(!isNaN(num)&& num > 0)?num:0;
};
const cA = parseAmpField('currA');
const cB = parseAmpField('currB');
const cC = parseAmpField('currC');
const cG = parseAmpField('currG');
const faultType = 'LG';
const maxRaw = Math.max(0,cA,cB,cC,cG);
const autoAmp = Number.isInteger(maxRaw)?maxRaw:Number(maxRaw.toFixed(2));
let faultPhases = 'ALL';
if(window.PeaScadaPhase?.inferFaultPhaseAndTypeFromCurrents){
const inferred = window.PeaScadaPhase.inferFaultPhaseAndTypeFromCurrents({
phaseVal,currA:cA,currB:cB,currC:cC,currG:cG
});
const synced = window.PeaScadaPhase.syncTargetPhasesWithFaultType
?window.PeaScadaPhase.syncTargetPhasesWithFaultType('LG',inferred.faultPhases || 'ALL')
:null;
faultPhases = synced?.faultPhases || 'ALL';
}else{
const nonZeroPh =[
{code:'A',val:cA},
{code:'B',val:cB},
{code:'C',val:cC}
].filter((x)=> x.val > 0);
if(nonZeroPh.length === 1)faultPhases = nonZeroPh[0].code;
}
const causeVal =(document.getElementById('causeSelect')?.value || '').toUpperCase();
const tlVal =(document.getElementById('tlSelect')?.value || '').toUpperCase();
const tripMode =(causeVal === 'T/L' || tlVal === 'T/L')?'TL':(causeVal === 'T/R'?'TR':'AUTO');
return{autoAmp,faultType,faultPhases,tripMode};
}
function syncMainFormFaultCurrentsToQuickBar(){
const ampInp = document.getElementById('tab1QuickFaultAmpInput');
const sumEl = document.getElementById('tab1QuickFaultPhaseSummary');
if(!ampInp && !sumEl)return;
const{autoAmp,faultType,faultPhases}= extractTab1AutoCurrentAndType();
const phDisp = getFaultTypeLabelThai(faultType);
if(ampInp){
ampInp.placeholder = autoAmp > 0?`⚡ สูงสุด ${autoAmp} A (${faultType})`:'⚡ กระแส (แอมป์)';
}
if(sumEl){
const quickKmVal = parseFloat(String(document.getElementById('tab1QuickFaultKmInput')?.value || '').replace(/,/g,'.'));
const dz = document.getElementById('distanceZoneField');
const dist115Km =(dz && !dz.classList.contains('hidden'))?parseFloat(String(document.getElementById('distanceInput')?.value || '').replace(/,/g,'.')):NaN;
const activeKm =(!isNaN(quickKmVal)&& quickKmVal > 0)?quickKmVal:((!isNaN(dist115Km)&& dist115Km > 0)?dist115Km:NaN);
if((!isNaN(activeKm)&& activeKm > 0)|| autoAmp > 0){
const metricParts =[];
if(!isNaN(activeKm)&& activeKm > 0)metricParts.push(`📏 ระยะสาย ${activeKm.toFixed(2)} กม.`);
if(autoAmp > 0)metricParts.push(`⚡ สูงสุด ${autoAmp.toLocaleString()} A`);
const pruneTxt =(faultPhases === 'A' || faultPhases === 'B' || faultPhases === 'C')
?` (เฟส ${faultPhases}-G • ✂️ ตัดซอยกิ่งคนละเฟสอัตโนมัติ)`
:'';
sumEl.textContent = `${metricParts.join(' + ')} • 🌱 ${phDisp}${pruneTxt}`;
sumEl.className = 'text-[11px] font-bold text-emerald-700 min-w-0 truncate';
}else{
sumEl.textContent = '🌿 กรอกกระแส A, B, C, G หรือระยะสาย (กม.) เพื่อชี้จุดฟอลต์ (ใช้ค่ากระแสสูงสุด • ลงดิน 1 เฟส LG)';
sumEl.className = 'text-[11px] font-medium text-slate-600 min-w-0 truncate';
}
}
}
function handleIncomingLocatorMessage(pkt){
if(!pkt || !document.getElementById('techMainApp'))return;
if(pkt.type === 'SCADA_CLEAR_FAULT_LOCATOR'){
if(pkt.ts && pkt.ts <= lastClearedPktTs)return;
lastClearedPktTs = pkt.ts || Date.now();
resetFaultLocatorInputs(true);
return;
}
if(pkt.type === 'SCADA_LOCATE_FAULT_DISTANCE' || pkt.type === 'PEA_SCADA_FAULT_LOCATOR'){
applyIncomingFaultPacket(pkt);
}
}
async function applyIncomingFaultPacket(pkt){
if(!pkt ||(pkt.type !== 'SCADA_LOCATE_FAULT_DISTANCE' && pkt.type !== 'PEA_SCADA_FAULT_LOCATOR')|| !document.getElementById('techMainApp'))return;
if(pkt.ts && pkt.ts <= lastHandledPktTs)return;
lastHandledPktTs = pkt.ts || Date.now();
safeSessionSet(HANDLED_PKT_SESSION_KEY,String(lastHandledPktTs));
incomingReporterCoords =(pkt.reporterCoords && !isNaN(pkt.reporterCoords.lat))?pkt.reporterCoords:null;
const mySeq = ++activePacketApplySeq;
if(window.PeaIdbStore?.ready)await window.PeaIdbStore.ready;
for(let attempt = 0;attempt < 25;attempt++){
if(mySeq !== activePacketApplySeq)return;
const loggedIn = rawGetFault('elec_app_logged_in')=== 'true';
if(!loggedIn){await new Promise((r)=> setTimeout(r,250));continue;}
window.switchTechMainTab?.('map');
tryDiscoverExistingMap();
if(injectPage2ToolbarLocatorUI()&& document.getElementById('scadaFaultKmInput')){
if(window.PeaIdbStore?.isHydrating?.())await window.PeaIdbStore.ready;
pullCloudCalibIntoLocal();
await window.toggleScadaFaultLocatorPanel(true);
active115KvMode = Boolean(pkt.is115Kv);
excludedNotPassIds.clear();
renderExcludedNotPassChips();
['scadaFaultMustPassSelect','scadaFaultBypassIsolateSelect','scadaFaultRfInput'].forEach((id)=>{
const el = document.getElementById(id);
if(el)el.value = '';
});
const matchRes = populateFaultSourceDropdown(
pkt.feeder || pkt.circuit || '',
pkt.deviceHint || '',
pkt.stationHint || '',
pkt.isolateHint || '',
pkt.feederCodeHint || ''
);
const ampInp = document.getElementById('scadaFaultAmpInput');
const kmInp = document.getElementById('scadaFaultKmInput');
const phSel = document.getElementById('scadaFaultPhaseSelect');
const targetPhSel = document.getElementById('scadaFaultTargetPhaseSelect');
const tripSel = document.getElementById('scadaFaultTripModeSelect');
const resolvedFaultType = pkt.forceLgDefault?'LG':normalizeFaultTypeCode(pkt.faultType || 'LG');
if(phSel)phSel.value = resolvedFaultType;
if(targetPhSel){
const rawTarget = window.PeaScadaPhase
?window.PeaScadaPhase.normalizeFaultTargetPhases(pkt.faultPhases || 'ALL')
:'ALL';
if(resolvedFaultType === 'LG' && window.PeaScadaPhase?.syncTargetPhasesWithFaultType){
targetPhSel.value = window.PeaScadaPhase.syncTargetPhasesWithFaultType('LG',rawTarget)?.faultPhases || 'ALL';
}else{
targetPhSel.value = rawTarget;
if(rawTarget !== 'ALL' && phSel && window.PeaScadaPhase){
const synced = window.PeaScadaPhase.syncFaultTypeWithTargetPhases(phSel.value,rawTarget);
if(synced?.faultType)phSel.value = synced.faultType;
}
}
}
updateFaultNonLgWarningUI();
if(pkt.tripMode && tripSel)tripSel.value = pkt.tripMode;
const hasExplicitKm = Boolean(pkt.hasExplicitRelayKm && Number(pkt.distanceKm)> 0);
const hasAmp = Number(pkt.faultAmp)> 0;
if(hasExplicitKm && hasAmp){
lastEditedMetric = 'km';
if(kmInp)kmInp.value = String(pkt.distanceKm);
if(ampInp)ampInp.value = String(pkt.faultAmp);
onFaultAmpParamsChanged(false);
}else if(hasAmp && ampInp){
lastEditedMetric = 'amp';
if(kmInp)kmInp.value = '';
ampInp.value = String(pkt.faultAmp);
onFaultAmpParamsChanged(false);
}else if(kmInp && Number(pkt.distanceKm)> 0){
lastEditedMetric = 'km';
if(ampInp)ampInp.value = '';
kmInp.value = String(pkt.distanceKm);
onFaultAmpParamsChanged(false);
}
if(matchRes.redirectedBackfeedInfo){
window.showToast?.(`🔀 วงจร "${matchRes.redirectedBackfeedInfo.fromName}" ปลดอยู่และรับไฟพ่วงข้ามวงจรจาก "${matchRes.redirectedBackfeedInfo.toName}" — ระบบสลับคำนวณจากต้นทางจ่ายไฟจริงอัตโนมัติ`);
}else if(matchRes.unmatchedDeviceHint){
window.showToast?.(`⚠️ ไม่พบหมุด "${matchRes.unmatchedDeviceHint}" ในผัง ระบบเริ่มวัดจากต้นวงจรแทน`);
}
setTimeout(()=> executeFaultDistanceSearch(0,hasExplicitKm?'km':(hasAmp?'amp':'km')),150);
return;
}
await new Promise((r)=> setTimeout(r,200));
}
}
function checkPendingFaultPacket(){
if(!document.getElementById('techMainApp'))return;
try{
const pkt = readFaultJsonCached(FAULT_PKT_KEY,null,true);
if(pkt && Date.now()-(pkt.ts || 0)< 25000 && pkt.ts > lastHandledPktTs)applyIncomingFaultPacket(pkt);
}catch(e){}
}
function onQuickFaultKmBarInput(val){
const qAmp = document.getElementById('tab1QuickFaultAmpInput');
if(qAmp && val)qAmp.value = '';
const dz = document.getElementById('distanceZoneField'),dist115 = document.getElementById('distanceInput');
if(dz && !dz.classList.contains('hidden')&& dist115)dist115.value = val;
}
function injectIndexTab1QuickLocatorBar(){
const currBox = document.getElementById('currentsField');
if(currBox && !document.getElementById('tab1QuickFaultKmInput')){
let bar = document.getElementById('tab1FaultLocatorQuickBox');
const isNew = !bar;
if(!bar){
bar = document.createElement('div');
bar.id = 'tab1FaultLocatorQuickBox';
}
bar.className = 'mx-2 mt-2 px-2.5 py-2 rounded-xl bg-gradient-to-r from-emerald-50 via-slate-50 to-rose-50 border border-emerald-200/80 flex flex-wrap items-center justify-between gap-2';
bar.innerHTML =
`<div id="tab1QuickFaultPhaseSummary" class="text-[11px] font-medium text-slate-600 min-w-0 flex-1 truncate">🌿 กรอกกระแส A, B, C, G หรือระยะสาย (กม.) เพื่อชี้จุดฟอลต์ (ใช้ค่ากระแสสูงสุด • ลงดิน 1 เฟส LG)</div>` +
`<div class="flex items-center gap-1.5 shrink-0 flex-wrap">` +
`<input type="number" id="tab1QuickFaultKmInput" step="0.01" min="0" inputmode="decimal" aria-label="ระยะสายหาฟอลต์ (กม.)" placeholder="📏 ระยะสาย (กม.)" oninput="onQuickFaultKmBarInput(this.value);syncMainFormFaultCurrentsToQuickBar();" class="w-28 px-2 py-1 text-[11px] font-semibold bg-white border border-emerald-300 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500">` +
`<button type="button" id="btnTab1LocateFaultOnScada" onclick="triggerFaultLocatorFromMainForm()" class="shrink-0 bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 rounded-lg text-[11px] font-extrabold shadow-sm transition whitespace-nowrap">🎯 ชี้จุดฟอลต์บนผัง SCADA</button>` +
`</div>`;
if(isNew)currBox.appendChild(bar);
}
const distZoneBox = document.getElementById('distanceZoneField');
if(distZoneBox && !document.getElementById('tab1FaultLocator115QuickBox')){
const bar115 = document.createElement('div');
bar115.id = 'tab1FaultLocator115QuickBox';
bar115.className = 'mx-2 mt-2 px-2.5 py-2 rounded-xl bg-gradient-to-r from-emerald-50 via-slate-50 to-rose-50 border border-emerald-200/80 flex flex-wrap items-center justify-between gap-2';
bar115.innerHTML =
`<div class="text-[11px] font-medium text-slate-600 min-w-0 flex-1 truncate">📏 ใช้ระยะทาง (km) ด้านบนชี้จุดฟอลต์ตามแนวสายของวงจรที่เลือกบนผัง SCADA</div>` +
`<button type="button" id="btnTab1LocateFault115OnScada" onclick="triggerFaultLocatorFromMainForm()" class="shrink-0 bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 rounded-lg text-[11px] font-extrabold shadow-sm transition whitespace-nowrap">🎯 ชี้จุดฟอลต์บนผัง SCADA</button>`;
distZoneBox.appendChild(bar115);
}
['phaseSelect','currA','currB','currC','currG','distanceInput','causeSelect','tlSelect','tab1QuickFaultKmInput'].forEach((id)=>{
const el = document.getElementById(id);
if(el && !el.__peaFaultQuickBound){
el.__peaFaultQuickBound = true;
el.addEventListener('input',syncMainFormFaultCurrentsToQuickBar);
el.addEventListener('change',syncMainFormFaultCurrentsToQuickBar);
}
});
syncMainFormFaultCurrentsToQuickBar();
if(typeof window.resetFaultForm === 'function' && !window.resetFaultForm.__faultKmHooked){
const origReset = window.resetFaultForm;
window.resetFaultForm = Object.assign(function(){
const r = origReset.apply(this,arguments);
clearQuickFaultLocatorFromMainForm(true);
return r;
},{__faultKmHooked:true});
}
}
async function triggerFaultLocatorFromMainForm(){
const autoExtracted = extractTab1AutoCurrentAndType();
const rawQuickAmp = document.getElementById('tab1QuickFaultAmpInput')?.value || '';
const typedAmp = parseFloat(String(rawQuickAmp).replace(/,/g,'').replace(/[^0-9.]/g,''));
const amp =(!isNaN(typedAmp)&& typedAmp > 0)?typedAmp:autoExtracted.autoAmp;
const dz = document.getElementById('distanceZoneField');
const dist115Val =(dz && !dz.classList.contains('hidden'))?(document.getElementById('distanceInput')?.value || ''):'';
const sysVal = String(document.getElementById('systemSelect')?.value || '').trim().toUpperCase();
const is115Kv = sysVal.includes('115')|| Boolean(dz && !dz.classList.contains('hidden')&& String(dist115Val).trim()!== '');
const rawKm = document.getElementById('tab1QuickFaultKmInput')?.value || dist115Val;
const explicitKm = parseFloat(String(rawKm).replace(/,/g,'.').replace(/[^0-9.]/g,''));
const hasExplicitRelayKm = !isNaN(explicitKm)&& explicitKm > 0;
const quickTypeEl = document.getElementById('tab1QuickFaultTypeSelect');
if(quickTypeEl)quickTypeEl.value = 'LG';
const faultType = 'LG';
const faultPhases = window.PeaScadaPhase?.syncTargetPhasesWithFaultType
?(window.PeaScadaPhase.syncTargetPhasesWithFaultType('LG',autoExtracted.faultPhases)?.faultPhases || 'ALL')
:autoExtracted.faultPhases;
let km = hasExplicitRelayKm?explicitKm:0;
if(!hasExplicitRelayKm && amp > 0){
const prefs = loadCalcPrefs();
const estCabKey = is115Kv?'ACSR380':prefs.cableKey;
const estBusKv = is115Kv?115.0:(prefs.busKv || DEFAULT_BUS_KV);
const baseUgVec =(!is115Kv && prefs.stationUg !== false)?getStationExitUgVector(DEFAULT_STATION_UG_METERS):null;
km = solveUniformDistanceKmFromAmp(amp,faultType,estCabKey,prefs.sourceKey,0,baseUgVec,estBusKv,1.0).km || 1.0;
}
if(km <= 0 &&(!amp || amp <= 0)){
return window.showToast?.('⚠️ กรุณากรอกกระแส A, B, C, G หรือระยะทาง (กม.) ก่อนกดดูจุดบนผัง');
}
const rawGpsTxt =(document.getElementById('gpsInput')?.value || '').trim();
let reporterCoords = typeof window.deepParseCoords === 'function'?window.deepParseCoords(rawGpsTxt):null;
if(!reporterCoords && rawGpsTxt && SHORT_URL_REGEX.test(rawGpsTxt)&& typeof window.resolveGoogleShortLinkUniversal === 'function'){
window.showToast?.('⏳ กำลังแปลงลิงก์สั้น Google Maps...');
try{
reporterCoords = await Promise.race([
window.resolveGoogleShortLinkUniversal(rawGpsTxt),
new Promise((resolve)=> setTimeout(()=> resolve(null),2200))
]);
}catch(e){}
}
const circuitEl = document.getElementById('circuitSelect');
const selectedCircuitOpt = circuitEl?.selectedOptions?.[0]|| null;
const feederCodeHint = selectedCircuitOpt?.dataset?.fd || '';
const rawIsolateHint =(document.getElementById('disconnectDeviceInput')?.value || '').trim()
||(document.getElementById('powerUpToDeviceInput')?.value || '').trim();
const pkt ={
type:'SCADA_LOCATE_FAULT_DISTANCE',
feeder:circuitEl?.value || '',
feederCodeHint,
deviceHint:document.getElementById('deviceInput')?.value || '',
isolateHint:rawIsolateHint,
stationHint:document.getElementById('stationValue')?.value || '',
is115Kv,
faultAmp:amp > 0?amp:0,
faultType:'LG',
forceLgDefault:true,
faultPhases,
tripMode:autoExtracted.tripMode,
distanceKm:km,
hasExplicitRelayKm,
reporterCoords,
ts:Date.now()
};
try{localStorage.setItem(FAULT_PKT_KEY,JSON.stringify(pkt));}catch(e){}
if(typeof window.openScadaDiagramWorkspace === 'function')window.openScadaDiagramWorkspace();
else window.open('page2.html?tab=map','_blank');
const safeOrigin = getSafePostOrigin();
setTimeout(()=>{
const ifr = document.getElementById('leftBrowserIframe');
const sendToFrame =()=>{
try{faultBc?.postMessage(pkt);}catch(e){}
try{ifr?.contentWindow?.postMessage(pkt,safeOrigin);}catch(e){}
};
if(ifr){
if(ifr.__faultLoadHandler)ifr.removeEventListener('load',ifr.__faultLoadHandler);
ifr.__faultLoadHandler =()=> setTimeout(sendToFrame,250);
ifr.addEventListener('load',ifr.__faultLoadHandler,{once:true});
}
sendToFrame();
},420);
}
function syncAuthScopeState(){
const curScope = getCurrentScopeKey();
const isLogged = rawGetFault('elec_app_logged_in')=== 'true';
const scopeChanged = Boolean(lastActiveScopeKey && curScope !== lastActiveScopeKey);
const loginChanged =(isLogged !== lastKnownLoggedState);
if(!isLogged || scopeChanged){
excludedNotPassIds.clear();
renderExcludedNotPassChips();
clearFaultLocatorOverlay();
if(!isLogged && panelOpen)window.toggleScadaFaultLocatorPanel(false);
}
lastActiveScopeKey = curScope;
lastKnownLoggedState = isLogged;
if(isLogged){
if(scopeChanged || loginChanged)pullCloudCalibIntoLocal();
const sel = document.getElementById('scadaFaultSourceSelect');
if(panelOpen &&(scopeChanged || loginChanged || !sel?.options?.length)){
populateFaultSourceDropdown();
}
checkPendingFaultPacket();
}
}
function hookRoleChangeCleanup(){
if(typeof window.__onScadaRoleUpdated === 'function' && !window.__onScadaRoleUpdated.__faultLocatorHooked){
const origRoleUpd = window.__onScadaRoleUpdated;
window.__onScadaRoleUpdated = Object.assign(function(){
const ret = origRoleUpd.apply(this,arguments);
syncAuthScopeState();
return ret;
},{__faultLocatorHooked:true});
}
}
const _faultTestHooks ={
traceFaultLocations,
detectIs115KvSource,
getVisibleScadaPins,
detectTrueFeederRootIds,
computeUpstreamFilterAndVector,
getSelectedSourceUpstreamQuick,
readPage2AmpCalcConfig,
getSourceCalibRecord,
saveSourceCalibRecord,
projectPointOntoPolylineGround,
generateCalibVirtualPinCode,
resolveCalibVirtualWirePoint,
startFaultCalibWirePickMode,
stopFaultCalibWirePickMode,
saveFaultFeederCalibration,
clearFaultFeederCalibration,
setSelectedCalibVirtualPointForTest:(pt)=>{selectedCalibVirtualPoint = pt;renderSelectedCalibVirtualPointUI();},
getSelectedCalibVirtualPointForTest:()=> selectedCalibVirtualPoint,
collectValidWiredPinIds,
resolveWiredTwinSourcePin,
extractFeederHintTokens,
findExactOrTwinPinForCircuit,
findMatchingPinByTextHint,
findAllMatchingPinsByTextHint,
parsePositiveAndNegativePinsFromDeviceHint,
matchBestFaultSourceAndFilters,
populateFaultSourceDropdown,
extractTab1AutoCurrentAndType,
syncMainFormFaultCurrentsToQuickBar,
triggerFaultLocatorFromMainForm,
applyIncomingFaultPacket,
injectPage2ToolbarLocatorUI,
onFaultPhaseTypeChanged,
onFaultTargetPhaseChanged,
resetFaultLocatorInputs,
updateFaultNonLgWarningUI,
loadCalcPrefs
};
if(typeof module === 'object' && module.exports){
module.exports = _faultTestHooks;
}
if(typeof window !== 'undefined' && typeof document !== 'undefined'){
window.addEventListener('message',(ev)=>{
if(!ev ||(window.location.origin && window.location.origin !== 'null' && ev.origin !== window.location.origin))return;
const leftIframeWin = document.getElementById('leftBrowserIframe')?.contentWindow || null;
const isTrustedSource =(ev.source === window || ev.source === window.parent ||(window.opener && ev.source === window.opener)||(leftIframeWin && ev.source === leftIframeWin));
if(!isTrustedSource)return;
handleIncomingLocatorMessage(ev.data);
});
if(faultBc)faultBc.onmessage =(ev)=> handleIncomingLocatorMessage(ev?.data);
window.PeaCore?.onRealtimeChange?.((keys)=>{
if(!Array.isArray(keys))return;
if(keys.includes('elec_app_current_group')|| keys.includes('elec_app_current_role')){
syncAuthScopeState();
return;
}
if(keys.includes(STORAGE_KEY_TECH_LOC))pullCloudCalibIntoLocal();
if(panelOpen &&(keys.includes(STORAGE_KEY_LABELS)|| keys.includes(STORAGE_KEY_DELETED))){
populateFaultSourceDropdown();
}
});
window.addEventListener('storage',(ev)=>{
if(ev?.key === STORAGE_KEY_TECH_LOC)pullCloudCalibIntoLocal();
if(panelOpen &&(ev?.key === STORAGE_KEY_LABELS || ev?.key === STORAGE_KEY_DELETED)){
populateFaultSourceDropdown();
}
});
Object.assign(window,{
toggleScadaFaultLocatorPanel,executeFaultDistanceSearch,clearFaultLocatorOverlay,
openScadaFaultLocatorPanel:()=>{injectPage2ToolbarLocatorUI();return window.toggleScadaFaultLocatorPanel(true);},
runScadaFaultLocatorSearch:()=>{injectPage2ToolbarLocatorUI();return executeFaultDistanceSearch(0,'auto');},
openScadaFaultLocatorFromTab1:triggerFaultLocatorFromMainForm,
resetFaultLocatorInputs,clearQuickFaultLocatorFromMainForm,
zoomToFaultCandidate,navigateToFaultCandidate,dispatchFaultCandidateToBranchTechs,openFaultStreetView,
buildFaultLocatorReportText,copyFaultLocatorReport,shareFaultLocatorReportToLine,
triggerFaultLocatorFromMainForm,refreshFaultSourceOptions,onQuickFaultKmBarInput,
onFaultAmpParamsChanged,onFaultKmManualInput,onFaultFilterPinsChanged,onFaultConstraintChanged,
onFaultTargetPhaseChanged,onFaultPhaseTypeChanged,updateFaultNonLgWarningUI,
addFaultExcludedNotPassPin,removeFaultExcludedNotPassPin,clearAllFaultExcludedPins,
openFaultCalibrateModal,saveFaultFeederCalibration,clearFaultFeederCalibration,
startFaultCalibWirePickMode,stopFaultCalibWirePickMode,
syncMainFormFaultCurrentsToQuickBar,
__peaGetFaultLocatorTarget:getFaultLocatorTargetForTie,
__peaFaultLocatorTestHooks:_faultTestHooks
});
function initFaultLocatorModule(){
lastActiveScopeKey = getCurrentScopeKey();
lastKnownLoggedState = rawGetFault('elec_app_logged_in')=== 'true';
pullCloudCalibIntoLocal();
injectFaultLocatorStyles();hookLeafletInstance();hookRoleChangeCleanup();injectIndexTab1QuickLocatorBar();
if(document.getElementById('techMainApp')){
if(!injectPage2ToolbarLocatorUI()){
const obs = new MutationObserver(()=>{hookLeafletInstance();hookRoleChangeCleanup();if(injectPage2ToolbarLocatorUI())obs.disconnect();});
obs.observe(document.getElementById('techMainApp'),{childList:true,subtree:true});
}
const runFaultWatchTick =(forceRun = false)=>{
if(!forceRun){
if(document.hidden)return;
try{if(window.frameElement?.closest?.('.hidden'))return;}catch(e){}
}
hookLeafletInstance();hookRoleChangeCleanup();syncAuthScopeState();
};
setInterval(()=> runFaultWatchTick(false),2500);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)runFaultWatchTick(true);});
if(lastKnownLoggedState)checkPendingFaultPacket();
}
}
if(document.readyState === 'loading')window.addEventListener('DOMContentLoaded',initFaultLocatorModule);
else initFaultLocatorModule();
}
})(typeof window !== 'undefined'?window:globalThis);
