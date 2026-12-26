(function(root){
'use strict';
const SYSTEM_VERSION = 'v346';
const FALLBACK_CLOUD_API_URL =
'https://script.google.com/macros/s/AKfycbzLEIlMtJ2u9U8XsSCAbta_Df2mmhzlNN-O2ZKrxH4RiN8-DTyw8bIIn2PCzl9eokpI/exec';
const DEFAULT_MQTT_BROKERS = Object.freeze([
'wss://mqtt.eclipseprojects.io:443/mqtt',
'wss://broker.emqx.io:8084/mqtt',
'wss://broker.hivemq.com:8884/mqtt'
]);
const LAST_OK_MQTT_STORAGE_KEY = 'pea_last_ok_mqtt_broker_v1';
const PRIVATE_MQTT_STORAGE_KEY = 'elec_private_mqtt_config_v1';
const PRIVATE_MQTT_POLICIES_KEY = 'elec_private_mqtt_policies_v2';
const ROLLED_BACK_REV_STORAGE_KEY = 'pea_priv_mqtt_rolled_back_revs_v1';
const GLOBAL_SCOPE_KEY = '__ALL__';
function isValidMqttBrokerUrl(rawUrl){
const s = String(rawUrl || '').trim();
if(!s || s.length > 260)return false;
return /^wss?:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?(?:\/[^\s]*)?$/i.test(s);
}
function normalizeBranchName(rawGrp){
let g = String(rawGrp || '').replace(/[\r\n\t]+/g,' ').trim().replace(/\s+/g,' ');
if(!g || g.toLowerCase()=== 'admin' || g.toUpperCase()=== 'ALL' || g === '__ALL__' || g === '__ADMIN_ALL__'){
return '';
}
if(/[()[\]{}<>\\\/]/.test(g)|| /^\d+$/.test(g))return '';
g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/,'$1.');
g = g.replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/,'$1.');
g = g.replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/,'$1.');
return g.length > 60?g.substring(0,60).trim():g.trim();
}
function resolveActiveBranchName(branchOpt){
if(branchOpt !== undefined && branchOpt !== null && String(branchOpt).trim()!== ''){
return normalizeBranchName(branchOpt);
}
try{
if(root.PeaCore && typeof root.PeaCore.getCurrentUserGroup === 'function'){
const fromCore = normalizeBranchName(root.PeaCore.getCurrentUserGroup());
if(fromCore)return fromCore;
}
if(root.localStorage){
const cur = normalizeBranchName(root.localStorage.getItem('elec_app_current_group')|| '');
if(cur)return cur;
const last = normalizeBranchName(root.localStorage.getItem('elec_last_logged_group_name')|| '');
if(last)return last;
}
}catch(e){}
return '';
}
function makeDefaultPolicyObject(scope,targetBranch){
return{
enabled:false,
brokerUrl:'',
username:'',
password:'',
allowPublicFallback:true,
scope:scope === 'branch'?'branch':'all',
targetBranch:scope === 'branch'?normalizeBranchName(targetBranch):'',
cleared:false,
updatedAt:'',
updatedBy:''
};
}
function normalizePolicyEntry(raw,fallbackScope,fallbackBranch){
if(!raw || typeof raw !== 'object')return null;
const scope = raw.scope === 'branch' ||(fallbackScope === 'branch' && raw.scope !== 'all')?'branch':'all';
const targetBranch = scope === 'branch'?normalizeBranchName(raw.targetBranch || fallbackBranch || ''):'';
const cleanUrl = String(raw.brokerUrl || '').trim();
const urlOk = isValidMqttBrokerUrl(cleanUrl);
const cleared = Boolean(raw.cleared);
return{
enabled:!cleared && Boolean(raw.enabled)&& urlOk,
brokerUrl:urlOk?cleanUrl:'',
username:String(raw.username || '').trim(),
password:String(raw.password || ''),
allowPublicFallback:raw.allowPublicFallback !== false,
scope,
targetBranch,
cleared,
updatedAt:String(raw.updatedAt || ''),
updatedBy:String(raw.updatedBy || '').trim()
};
}
function computePolicyRevisionId(pol){
if(!pol || typeof pol !== 'object')return '';
const credLen = `${String(pol.username || '').length}:${String(pol.password || '').length}`;
return `${pol.scope || 'all'}|${pol.targetBranch || GLOBAL_SCOPE_KEY}|${pol.enabled?'1':'0'}|${pol.brokerUrl || ''}|${pol.username || ''}|${credLen}|${pol.updatedAt || ''}`;
}
function readRolledBackRevsMap(){
try{
const raw = root.sessionStorage
?root.sessionStorage.getItem(ROLLED_BACK_REV_STORAGE_KEY)
:(root.localStorage?root.localStorage.getItem(ROLLED_BACK_REV_STORAGE_KEY):'');
if(!raw)return{};
const parsed = JSON.parse(raw);
return parsed && typeof parsed === 'object'?parsed:{};
}catch(e){
return{};
}
}
function writeRolledBackRevsMap(mapObj){
const str = JSON.stringify(mapObj && typeof mapObj === 'object'?mapObj:{});
try{
if(root.sessionStorage)root.sessionStorage.setItem(ROLLED_BACK_REV_STORAGE_KEY,str);
else if(root.localStorage)root.localStorage.setItem(ROLLED_BACK_REV_STORAGE_KEY,str);
}catch(e){}
}
function getPrivateMqttPolicyStore(){
const emptyStore ={global:null,branches:{},lastKnownGood:{}};
try{
const rawV2 = root.localStorage?root.localStorage.getItem(PRIVATE_MQTT_POLICIES_KEY):'';
if(rawV2){
const parsed = JSON.parse(rawV2);
if(parsed && typeof parsed === 'object'){
const globalPol = parsed.global?normalizePolicyEntry(parsed.global,'all',''):null;
const branches ={};
Object.entries(parsed.branches ||{}).forEach(([bk,bv])=>{
const nb = normalizeBranchName(bk);
const normPol = nb?normalizePolicyEntry(bv,'branch',nb):null;
if(nb && normPol)branches[nb]= normPol;
});
const lastKnownGood ={};
Object.entries(parsed.lastKnownGood ||{}).forEach(([lk,lv])=>{
const isGlob = lk === GLOBAL_SCOPE_KEY;
const nb = isGlob?GLOBAL_SCOPE_KEY:normalizeBranchName(lk);
const normLkg = nb?normalizePolicyEntry(lv,isGlob?'all':'branch',isGlob?'':nb):null;
if(nb && normLkg)lastKnownGood[nb]= normLkg;
});
return{global:globalPol,branches,lastKnownGood};
}
}
const rawV1 = root.localStorage?root.localStorage.getItem(PRIVATE_MQTT_STORAGE_KEY):'';
if(rawV1){
const p1 = JSON.parse(rawV1);
const migrated = normalizePolicyEntry(p1,'all','');
if(migrated){
emptyStore.global = migrated;
if(migrated.enabled && migrated.brokerUrl){
emptyStore.lastKnownGood[GLOBAL_SCOPE_KEY]= Object.assign({},migrated);
}
}
}
}catch(e){}
return emptyStore;
}
function persistPolicyStore(store){
try{
if(!root.localStorage)return;
root.localStorage.setItem(PRIVATE_MQTT_POLICIES_KEY,JSON.stringify(store));
const mirror = store.global || makeDefaultPolicyObject('all','');
root.localStorage.setItem(PRIVATE_MQTT_STORAGE_KEY,JSON.stringify(mirror));
}catch(e){}
}
function getScopedPrivateMqttPolicy(scope,targetBranch){
const store = getPrivateMqttPolicyStore();
if(scope === 'branch'){
const br = normalizeBranchName(targetBranch || resolveActiveBranchName());
const pol = br?store.branches[br]:null;
if(pol && !pol.cleared)return Object.assign({},pol);
return makeDefaultPolicyObject('branch',br);
}
return store.global?Object.assign({},store.global):makeDefaultPolicyObject('all','');
}
function resolveCandidateAndScope(store,activeBr){
if(activeBr && store.branches[activeBr]&& !store.branches[activeBr].cleared){
return{scopeKey:activeBr,policy:store.branches[activeBr],sourceScope:'branch'};
}
if(store.global && !store.global.cleared){
return{scopeKey:GLOBAL_SCOPE_KEY,policy:store.global,sourceScope:'all'};
}
return{scopeKey:activeBr || GLOBAL_SCOPE_KEY,policy:null,sourceScope:'default'};
}
function getPrivateMqttConfig(branchOpt){
const store = getPrivateMqttPolicyStore();
const activeBr = resolveActiveBranchName(branchOpt);
const{scopeKey,policy,sourceScope}= resolveCandidateAndScope(store,activeBr);
if(!policy){
return{
enabled:false,
brokerUrl:'',
username:'',
password:'',
allowPublicFallback:true,
scope:'default',
targetBranch:activeBr,
rolledBack:false
};
}
const revId = computePolicyRevisionId(policy);
const rolledMap = readRolledBackRevsMap();
if(policy.enabled && revId && rolledMap[revId]){
const lkg = store.lastKnownGood[scopeKey]|| store.lastKnownGood[GLOBAL_SCOPE_KEY]|| null;
const lkgDiffersFromBroken = Boolean(
lkg &&
!lkg.cleared &&
(!lkg.enabled ||
lkg.brokerUrl !== policy.brokerUrl ||
lkg.username !== policy.username ||
lkg.password !== policy.password)
);
if(lkgDiffersFromBroken){
return Object.assign({},lkg,{
rolledBack:true,
sourceScope,
rolledBackFromUrl:policy.brokerUrl,
rolledBackReason:String(rolledMap[revId].reason || 'ใช้ค่าเดิมอัตโนมัติ')
});
}
return{
enabled:false,
brokerUrl:'',
username:'',
password:'',
allowPublicFallback:true,
scope:sourceScope,
targetBranch:activeBr,
rolledBack:true,
rolledBackFromUrl:policy.brokerUrl,
rolledBackReason:String(rolledMap[revId].reason || 'ใช้โบรกเกอร์มาตรฐานเดิมอัตโนมัติ')
};
}
return Object.assign({},policy,{rolledBack:false,sourceScope});
}
function snapshotCurrentWorkingAsLastKnownGood(store,scopeKey,currentEffective){
if(!currentEffective || currentEffective.rolledBack)return;
const cleanCopy = normalizePolicyEntry(currentEffective,scopeKey === GLOBAL_SCOPE_KEY?'all':'branch',scopeKey === GLOBAL_SCOPE_KEY?'':scopeKey);
if(cleanCopy){
store.lastKnownGood[scopeKey]= cleanCopy;
}
}
function saveScopedPrivateMqttPolicy(nextCfg,opts){
const cfg = nextCfg && typeof nextCfg === 'object'?nextCfg:{};
const options = opts && typeof opts === 'object'?opts:{};
const scope = cfg.scope === 'branch'?'branch':'all';
const targetBranch = scope === 'branch'?normalizeBranchName(cfg.targetBranch || resolveActiveBranchName()):'';
const scopeKey = scope === 'branch' && targetBranch?targetBranch:GLOBAL_SCOPE_KEY;
const store = getPrivateMqttPolicyStore();
const prevEffective = getPrivateMqttConfig(scope === 'branch'?targetBranch:'');
snapshotCurrentWorkingAsLastKnownGood(store,scopeKey,prevEffective);
const nowIso = String(cfg.updatedAt || new Date().toISOString());
const normalized = normalizePolicyEntry(
Object.assign({},cfg,{
scope:scopeKey === GLOBAL_SCOPE_KEY?'all':'branch',
targetBranch:scopeKey === GLOBAL_SCOPE_KEY?'':targetBranch,
cleared:Boolean(cfg.cleared),
updatedAt:nowIso
}),
scopeKey === GLOBAL_SCOPE_KEY?'all':'branch',
targetBranch
);
if(scopeKey === GLOBAL_SCOPE_KEY){
store.global = normalized;
if(options.clearBranchOverrides){
Object.keys(store.branches).forEach((bk)=>{
store.branches[bk]= Object.assign(makeDefaultPolicyObject('branch',bk),{
cleared:true,
updatedAt:nowIso,
updatedBy:normalized.updatedBy
});
});
}
}else{
store.branches[targetBranch]= normalized;
}
if(options.markVerifiedGood !== false && !normalized.cleared){
const revId = computePolicyRevisionId(normalized);
const rolledMap = readRolledBackRevsMap();
if(revId && rolledMap[revId]){
delete rolledMap[revId];
writeRolledBackRevsMap(rolledMap);
}
store.lastKnownGood[scopeKey]= Object.assign({},normalized);
}
persistPolicyStore(store);
return normalized;
}
function clearBranchPrivateMqttOverride(targetBranch,updatedBy){
const cleanBr = normalizeBranchName(targetBranch);
if(!cleanBr)return null;
return saveScopedPrivateMqttPolicy(
{
enabled:false,
brokerUrl:'',
scope:'branch',
targetBranch:cleanBr,
cleared:true,
updatedAt:new Date().toISOString(),
updatedBy:String(updatedBy || '')
},
{markVerifiedGood:false}
);
}
function savePrivateMqttConfig(nextCfg){
return saveScopedPrivateMqttPolicy(
Object.assign({},nextCfg ||{},{
scope:nextCfg && nextCfg.scope === 'branch'?'branch':'all',
targetBranch:(nextCfg && nextCfg.targetBranch)|| ''
}),
{markVerifiedGood:true}
);
}
function ingestCloudPrivateMqttShard(rawScopeOrBranch,cloudPolicy){
if(!cloudPolicy || typeof cloudPolicy !== 'object')return{applied:false};
const isGlobal = rawScopeOrBranch === GLOBAL_SCOPE_KEY || cloudPolicy.scope === 'all';
const cleanBr = isGlobal?'':normalizeBranchName(cloudPolicy.targetBranch || rawScopeOrBranch);
if(!isGlobal && !cleanBr)return{applied:false};
const scopeKey = isGlobal?GLOBAL_SCOPE_KEY:cleanBr;
const incoming = normalizePolicyEntry(
Object.assign({},cloudPolicy,{
scope:isGlobal?'all':'branch',
targetBranch:isGlobal?'':cleanBr
}),
isGlobal?'all':'branch',
cleanBr
);
if(!incoming)return{applied:false};
const store = getPrivateMqttPolicyStore();
const existing = isGlobal?store.global:store.branches[cleanBr];
const incMs = Date.parse(incoming.updatedAt || '')|| 0;
const exMs = existing?(Date.parse(existing.updatedAt || '')|| 0):-1;
if(existing && incMs > 0 && exMs > 0 && incMs <= exMs){
return{applied:false,scopeKey,policy:existing};
}
if(
existing &&
existing.enabled === incoming.enabled &&
existing.brokerUrl === incoming.brokerUrl &&
existing.username === incoming.username &&
existing.password === incoming.password &&
existing.allowPublicFallback === incoming.allowPublicFallback &&
existing.cleared === incoming.cleared &&
existing.updatedAt === incoming.updatedAt
){
return{applied:false,scopeKey,policy:existing};
}
const prevEffective = getPrivateMqttConfig(isGlobal?'':cleanBr);
snapshotCurrentWorkingAsLastKnownGood(store,scopeKey,prevEffective);
if(isGlobal)store.global = incoming;
else store.branches[cleanBr]= incoming;
persistPolicyStore(store);
return{applied:true,scopeKey,policy:incoming,previousGood:store.lastKnownGood[scopeKey]|| null};
}
function rollbackPrivateMqttToLastKnownGood(scopeOpt,targetBranchOpt,reason){
const store = getPrivateMqttPolicyStore();
const activeBr = normalizeBranchName(targetBranchOpt || resolveActiveBranchName());
let targetPol = null;
let scopeKey = GLOBAL_SCOPE_KEY;
if(scopeOpt === 'branch' && activeBr && store.branches[activeBr]){
targetPol = store.branches[activeBr];
scopeKey = activeBr;
}else if(scopeOpt === 'all' && store.global){
targetPol = store.global;
scopeKey = GLOBAL_SCOPE_KEY;
}else{
const resolved = resolveCandidateAndScope(store,activeBr);
targetPol = resolved.policy;
scopeKey = resolved.scopeKey;
}
if(!targetPol || !targetPol.enabled){
return{rolledBack:false,effectiveConfig:getPrivateMqttConfig(activeBr)};
}
const revId = computePolicyRevisionId(targetPol);
if(revId){
const rolledMap = readRolledBackRevsMap();
rolledMap[revId]={
at:new Date().toISOString(),
reason:String(reason || 'การเชื่อมต่อไม่สมบูรณ์ ระบบสลับกลับใช้ค่าเดิมอัตโนมัติ')
};
writeRolledBackRevsMap(rolledMap);
}
return{
rolledBack:true,
scopeKey,
failedBrokerUrl:targetPol.brokerUrl,
effectiveConfig:getPrivateMqttConfig(activeBr)
};
}
function getPreferredMqttBrokers(branchOpt){
const priv = getPrivateMqttConfig(branchOpt);
let fallbacks = Array.from(DEFAULT_MQTT_BROKERS);
try{
const remembered = String(
(root.sessionStorage && root.sessionStorage.getItem(LAST_OK_MQTT_STORAGE_KEY))|| ''
).trim();
if(remembered && fallbacks.includes(remembered)){
fallbacks =[remembered,...fallbacks.filter((u)=> u !== remembered)];
}
}catch(e){}
if(priv.enabled && priv.brokerUrl){
if(!priv.allowPublicFallback)return[priv.brokerUrl];
return[priv.brokerUrl,...fallbacks.filter((u)=> u !== priv.brokerUrl)];
}
return fallbacks;
}
function getMqttConnectOptions(brokerUrl,baseOptions,branchOpt){
const opts = Object.assign({},baseOptions ||{});
const cleanTarget = String(brokerUrl || '').trim();
const priv = getPrivateMqttConfig(branchOpt);
if(priv.enabled && priv.brokerUrl && cleanTarget === priv.brokerUrl){
if(priv.username)opts.username = priv.username;
else delete opts.username;
if(priv.password)opts.password = priv.password;
else delete opts.password;
}else{
delete opts.username;
delete opts.password;
}
return opts;
}
function rememberWorkingMqttBroker(brokerUrl,branchOpt){
const clean = String(brokerUrl || '').trim();
if(!clean)return;
const priv = getPrivateMqttConfig(branchOpt);
const isKnown = DEFAULT_MQTT_BROKERS.includes(clean)||(priv.enabled && clean === priv.brokerUrl);
if(!isKnown)return;
try{
if(root.sessionStorage){
root.sessionStorage.setItem(LAST_OK_MQTT_STORAGE_KEY,clean);
}
}catch(e){}
}
const OLC_ALPHABET = '23456789CFGHJMPQRVWX';
const COORD_SHORTLINK_CACHE_KEY = 'elec_resolved_shortlinks_cache_v2';
const MAP_OR_SHORT_URL_RE = /(?:https?:\/\/[^\s"'<>)\]]+|(?:maps\.app\.goo\.gl|goo\.gl(?:\/maps)?|g\.co(?:\/kgs)?|g\.page|(?:www\.|maps\.)?google\.[a-z.]{2,6}\/maps|maps\.google\.[a-z.]{2,6}|maps\.apple\.com|(?:www\.|ul\.)?waze\.com|(?:www\.|th\.)?bing\.com\/maps|(?:www\.)?(?:openstreetmap|osm)\.org|map\.longdo\.com|(?:wego|share)\.here\.com|line\.me\/R\/nv\/location|liff\.line\.me|bit\.ly|tinyurl\.com|cutt\.ly|shorturl\.at|rebrand\.ly|is\.gd|v\.gd|rb\.gy|tiny\.cc|t\.co)\/[^\s"'<>)\]]*)/i;
let localResolveEndpointState = 'unknown';

function safePercentDecode(rawStr){
let s = String(rawStr || '')
.replace(/&amp;/gi,'&')
.replace(/&#38;/g,'&')
.replace(/&#x26;/gi,'&')
.replace(/&#x2f;/gi,'/')
.replace(/&#47;/g,'/');
for(let pass = 0;pass < 2;pass++){
if(!/%[0-9A-Fa-f]{2}/.test(s))break;
try{
const dec = decodeURIComponent(s);
if(dec === s)break;
s = dec;
}catch(_e){
const next = s.replace(/(?:%[0-9A-Fa-f]{2})+/g,(seq)=>{
try{return decodeURIComponent(seq);}catch(_e2){
return seq.replace(/%(?:2[0-9A-Fa-f]|3[0-9A-Fa-f]|[4-7][0-9A-Fa-f])/g,(b)=>{
try{return decodeURIComponent(b);}catch(_e3){return b;}
});
}
});
if(next === s)break;
s = next;
}
}
return s;
}

function unwrapRedirectWrapperUrl(rawStr){
let s = String(rawStr || '').trim();
for(let i = 0;i < 3;i++){
const m = s.match(/^https?:\/\/(?:consent\.google\.[a-z.]+|(?:www\.)?google\.[a-z.]+\/url|l(?:m)?\.facebook\.com\/l\.php|liff\.line\.me)[^\s"'<>]*?[?&](?:continue|q|url|u|liff\.state)=([^&#\s"'<>]+)/i);
if(!m || !m[1])break;
const inner = safePercentDecode(m[1]).trim();
if(!inner || inner === s)break;
s = inner;
}
return s;
}

function normalizeLatLonCandidate(rawA,rawB,opts){
let la = parseFloat(rawA),lo = parseFloat(rawB);
if(!Number.isFinite(la)|| !Number.isFinite(lo))return null;
const swapAllowed = !opts || opts.allowLonLatSwap !== false;
if(swapAllowed && la >= 95 && la <= 108 && lo >= 4 && lo <= 23){
const t = la;la = lo;lo = t;
}
if(Math.abs(la)> 90 || Math.abs(lo)> 180)return null;
if(la === 0 && lo === 0)return null;
return{lat:Number(la.toFixed(6)),lon:Number(lo.toFixed(6))};
}

function convertUtmToWgs84(zoneNum,isSouth,easting,northing){
const z = Number(zoneNum),E = Number(easting),N = Number(northing);
if(!Number.isInteger(z)|| z < 1 || z > 60)return null;
if(!Number.isFinite(E)|| !Number.isFinite(N)|| E < 100000 || E > 900000)return null;
const yAdj = isSouth?N - 10000000:N;
if(yAdj < -1000000 || yAdj > 9500000)return null;
const a = 6378137.0;
const f = 1 / 298.257223563;
const k0 = 0.9996;
const e2 = 2 * f - f * f;
const ep2 = e2 /(1 - e2);
const e1 =(1 - Math.sqrt(1 - e2))/(1 + Math.sqrt(1 - e2));
const x = E - 500000.0;
const M = yAdj / k0;
const mu = M /(a *(1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 * e2 * e2 / 256));
const phi1 = mu
+(3 * e1 / 2 - 27 * Math.pow(e1,3)/ 32)* Math.sin(2 * mu)
+(21 * e1 * e1 / 16 - 55 * Math.pow(e1,4)/ 32)* Math.sin(4 * mu)
+(151 * Math.pow(e1,3)/ 96)* Math.sin(6 * mu)
+(1097 * Math.pow(e1,4)/ 512)* Math.sin(8 * mu);
const sinPhi = Math.sin(phi1),cosPhi = Math.cos(phi1),tanPhi = Math.tan(phi1);
const N1 = a / Math.sqrt(1 - e2 * sinPhi * sinPhi);
const T1 = tanPhi * tanPhi;
const C1 = ep2 * cosPhi * cosPhi;
const R1 = a *(1 - e2)/ Math.pow(1 - e2 * sinPhi * sinPhi,1.5);
const D = x /(N1 * k0);
const latRad = phi1 -(N1 * tanPhi / R1)*(
D * D / 2
-(5 + 3 * T1 + 10 * C1 - 4 * C1 * C1 - 9 * ep2)* Math.pow(D,4)/ 24
+(61 + 90 * T1 + 298 * C1 + 45 * T1 * T1 - 252 * ep2 - 3 * C1 * C1)* Math.pow(D,6)/ 720
);
const lon0 =((z - 1)* 6 - 180 + 3)* Math.PI / 180;
const lonRad = lon0 +(
D
-(1 + 2 * T1 + C1)* Math.pow(D,3)/ 6
+(5 - 2 * C1 + 28 * T1 - 3 * C1 * C1 + 8 * ep2 + 24 * T1 * T1)* Math.pow(D,5)/ 120
)/ cosPhi;
return normalizeLatLonCandidate(latRad * 180 / Math.PI,lonRad * 180 / Math.PI,{allowLonLatSwap:false});
}

function decodeFullPlusCode(codeRaw){
const clean = String(codeRaw || '').trim().toUpperCase();
const m = clean.match(/^([23456789CFGHJMPQRVWX]{8})\+([23456789CFGHJMPQRVWX]{2,7})$/);
if(!m)return null;
const digits = m[1]+ m[2];
const pairRes =[20.0,1.0,0.05,0.0025,0.000125];
let lat = -90.0,lon = -180.0;
let latRes = 20.0,lonRes = 20.0;
const pairLen = Math.min(10,digits.length -(digits.length % 2));
for(let i = 0;i < pairLen;i += 2){
const step = pairRes[i / 2];
const vLat = OLC_ALPHABET.indexOf(digits[i]);
const vLon = OLC_ALPHABET.indexOf(digits[i + 1]);
if(vLat < 0 || vLon < 0)return null;
lat += vLat * step;
lon += vLon * step;
latRes = step;
lonRes = step;
}
for(let i = 10;i < digits.length;i++){
const v = OLC_ALPHABET.indexOf(digits[i]);
if(v < 0)return null;
latRes /= 5;
lonRes /= 4;
lat += Math.floor(v / 4)* latRes;
lon +=(v % 4)* lonRes;
}
return normalizeLatLonCandidate(lat + latRes / 2,lon + lonRes / 2,{allowLonLatSwap:false});
}

function recoverShortPlusCode(shortCodeRaw,refLat,refLon){
const clean = String(shortCodeRaw || '').trim().toUpperCase();
const m = clean.match(/^([23456789CFGHJMPQRVWX]{4}|[23456789CFGHJMPQRVWX]{6})\+([23456789CFGHJMPQRVWX]{2,7})$/);
if(!m || !Number.isFinite(Number(refLat))|| !Number.isFinite(Number(refLon)))return null;
const prefixLen = 8 - m[1].length;
const padRes = prefixLen === 4?1.0:0.05;
const clampedLat = Math.max(-90,Math.min(90,Number(refLat)));
let clampedLon = Number(refLon);
while(clampedLon < -180)clampedLon += 360;
while(clampedLon >= 180)clampedLon -= 360;
const encodePrefix =(val,maxBase,count)=>{
let adjusted = val + maxBase;
const steps =[20.0,1.0,0.05];
let out = '';
for(let i = 0;i < count / 2;i++){
const d = Math.min(19,Math.max(0,Math.floor(adjusted / steps[i])));
out += OLC_ALPHABET[d];
adjusted -= d * steps[i];
}
return out;
};
const latChars = encodePrefix(clampedLat,90,prefixLen);
const lonChars = encodePrefix(clampedLon,180,prefixLen);
let prefix = '';
for(let i = 0;i < latChars.length;i++)prefix += latChars[i]+ lonChars[i];
const decoded = decodeFullPlusCode(`${prefix}${m[1]}+${m[2]}`);
if(!decoded)return null;
let nearLat = decoded.lat,nearLon = decoded.lon;
if(nearLat - clampedLat > padRes / 2)nearLat -= padRes;
else if(nearLat - clampedLat < -padRes / 2)nearLat += padRes;
if(nearLon - clampedLon > padRes / 2)nearLon -= padRes;
else if(nearLon - clampedLon < -padRes / 2)nearLon += padRes;
return normalizeLatLonCandidate(nearLat,nearLon,{allowLonLatSwap:false});
}

function extractShortPlusCodeAndLocality(rawStr){
const s = safePercentDecode(unwrapRedirectWrapperUrl(rawStr)).replace(/\+/g,(ch,idx,full)=>{
const prev = full.slice(Math.max(0,idx - 8),idx);
const next = full.slice(idx + 1,idx + 8);
if(/[23456789CFGHJMPQRVWX]{4,8}$/i.test(prev)&& /^[23456789CFGHJMPQRVWX]{2,7}/i.test(next))return '+';
return /^https?:\/\//i.test(full)?' ':'+';
});
const placePath = s.match(/\/maps\/(?:place|search)\/([^/?#]+)/i);
const candidate = placePath && placePath[1]?placePath[1].replace(/\+/g,(ch,idx,str)=>{
const prev = str.slice(Math.max(0,idx - 8),idx);
const next = str.slice(idx + 1,idx + 8);
return(/[23456789CFGHJMPQRVWX]{4,8}$/i.test(prev)&& /^[23456789CFGHJMPQRVWX]{2,7}/i.test(next))?'+':' ';
}):s;
const m = candidate.match(/(?:^|[\s,/(])([23456789CFGHJMPQRVWX]{4}|[23456789CFGHJMPQRVWX]{6})\+([23456789CFGHJMPQRVWX]{2,7})(?=$|[\s,/)])([\s,/-]+[^\n\r/?#]+)?/i);
if(!m)return null;
const code = `${m[1].toUpperCase()}+${m[2].toUpperCase()}`;
const locality = String(m[3]|| '').replace(/^[\s,/-]+/,'').replace(/\s+/g,' ').trim();
return{code,locality};
}

function extractMapUrlFromText(rawInput){
const s = String(rawInput || '').trim();
if(!s)return '';
const m = s.match(MAP_OR_SHORT_URL_RE);
if(!m || !m[0])return '';
let u = m[0].replace(/[.,;!?)'"\]]+$/,'').trim();
if(!u)return '';
if(!/^https?:\/\//i.test(u))u = 'https://' + u;
return u;
}

function extractPlaceQueryFromUrl(rawUrl){
const unwrapped = unwrapRedirectWrapperUrl(rawUrl);
const decoded = safePercentDecode(unwrapped);
if(!decoded)return '';
const mPlace = decoded.match(/\/maps\/(?:place|search)\/([^/?#@]+)/i);
if(mPlace && mPlace[1]){
const q = mPlace[1].replace(/\+/g,' ').replace(/\s+/g,' ').trim();
if(q && !/^[+-]?\d+(?:\.\d+)?\s*,\s*[+-]?\d+(?:\.\d+)?$/.test(q)&& !/^data=!/i.test(q)){
return q;
}
}
try{
const u = new URL(/^https?:\/\//i.test(unwrapped)?unwrapped:'https://' + unwrapped);
for(const key of['q','query','destination','daddr','address']){
const val = String(u.searchParams.get(key)|| '').trim();
if(val && !/^[+-]?\d+(?:\.\d+)?\s*,\s*[+-]?\d+(?:\.\d+)?$/.test(val)){
return val;
}
}
}catch(_e){}
return '';
}

function parseDmsOrDmmCoords(decodedStr){
const s = String(decodedStr || '')
.replace(/องศา/g,'°')
.replace(/(?:พิลิปดา|ฟิลิปดา)/g,'"')
.replace(/ลิปดา/g,"'")
.replace(/เหนือ/g,'N')
.replace(/ใต้/g,'S')
.replace(/ตะวันออก/g,'E')
.replace(/ตะวันตก/g,'W');
const dmsAfter = s.match(/(\d{1,2})\s*(?:°|deg)\s*(\d{1,2})\s*['′’m]?\s*(\d{1,2}(?:\.\d+)?)?\s*["″”s]?\s*([NSns])\s*[,;/+\s]+\s*(\d{1,3})\s*(?:°|deg)\s*(\d{1,2})\s*['′’m]?\s*(\d{1,2}(?:\.\d+)?)?\s*["″”s]?\s*([EWew])/);
if(dmsAfter){
const la =(Number(dmsAfter[1])+ Number(dmsAfter[2])/ 60 +(dmsAfter[3]?Number(dmsAfter[3])/ 3600:0))*(/s/i.test(dmsAfter[4])?-1:1);
const lo =(Number(dmsAfter[5])+ Number(dmsAfter[6])/ 60 +(dmsAfter[7]?Number(dmsAfter[7])/ 3600:0))*(/w/i.test(dmsAfter[8])?-1:1);
return normalizeLatLonCandidate(la,lo,{allowLonLatSwap:false});
}
const dmmAfter = s.match(/(\d{1,2})\s*(?:°|deg|\s)\s*(\d{1,2}\.\d+)\s*['′’]?\s*([NSns])\s*[,;/+\s]+\s*(\d{1,3})\s*(?:°|deg|\s)\s*(\d{1,2}\.\d+)\s*['′’]?\s*([EWew])/);
if(dmmAfter){
const la =(Number(dmmAfter[1])+ Number(dmmAfter[2])/ 60)*(/s/i.test(dmmAfter[3])?-1:1);
const lo =(Number(dmmAfter[4])+ Number(dmmAfter[5])/ 60)*(/w/i.test(dmmAfter[6])?-1:1);
return normalizeLatLonCandidate(la,lo,{allowLonLatSwap:false});
}
const dmsBefore = s.match(/\b([NSns])\s*(\d{1,2})\s*(?:°|deg|\s)\s*(\d{1,2})\s*(?:['′’]|\s)\s*(\d{1,2}(?:\.\d+)?)\s*["″”]?\s*[,;/+\s]+\s*([EWew])\s*(\d{1,3})\s*(?:°|deg|\s)\s*(\d{1,2})\s*(?:['′’]|\s)\s*(\d{1,2}(?:\.\d+)?)\s*["″”]?/);
if(dmsBefore){
const la =(Number(dmsBefore[2])+ Number(dmsBefore[3])/ 60 + Number(dmsBefore[4])/ 3600)*(/s/i.test(dmsBefore[1])?-1:1);
const lo =(Number(dmsBefore[6])+ Number(dmsBefore[7])/ 60 + Number(dmsBefore[8])/ 3600)*(/w/i.test(dmsBefore[5])?-1:1);
return normalizeLatLonCandidate(la,lo,{allowLonLatSwap:false});
}
return null;
}

function parseUtmCoords(decodedStr,opts){
const s = String(decodedStr || '');
const mZoneEN = s.match(/(?:\bUTM\b[\s:=,-]*)?(?:\bZone\b[\s:=,-]*)?\b([1-5]?\d)\s*([C-HJ-NP-X]|[NS])\b[\s,;/|-]*(?:E(?:asting)?[\s:=]*)?(\d{6}(?:\.\d+)?)[\s,;/|-]+(?:N(?:orthing)?[\s:=]*)?(\d{6,7}(?:\.\d+)?)(?!\d)/i);
if(mZoneEN){
const band = mZoneEN[2].toUpperCase();
const isSouth = band === 'S' ||(band.length === 1 && band >= 'C' && band <= 'M');
const c = convertUtmToWgs84(Number(mZoneEN[1]),isSouth,Number(mZoneEN[3]),Number(mZoneEN[4]));
if(c)return c;
}
const mZoneNE = s.match(/(?:\bUTM\b[\s:=,-]*)?(?:\bZone\b[\s:=,-]*)?\b([1-5]?\d)\s*([C-HJ-NP-X]|[NS])\b[\s,;/|-]*N(?:orthing)?[\s:=]*(\d{6,7}(?:\.\d+)?)[\s,;/|-]+E(?:asting)?[\s:=]*(\d{6}(?:\.\d+)?)(?!\d)/i);
if(mZoneNE){
const band = mZoneNE[2].toUpperCase();
const isSouth = band === 'S' ||(band.length === 1 && band >= 'C' && band <= 'M');
const c = convertUtmToWgs84(Number(mZoneNE[1]),isSouth,Number(mZoneNE[4]),Number(mZoneNE[3]));
if(c)return c;
}
const mThaiUtm = s.match(/\bUTM\b[\s:=,-]*(?:E(?:asting)?[\s:=]*)?(\d{6}(?:\.\d+)?)[\s,;/|-]+(?:N(?:orthing)?[\s:=]*)?(\d{7}(?:\.\d+)?)(?!\d)/i)
|| s.match(/\bE(?:asting)?[\s:=]+(\d{6}(?:\.\d+)?)[\s,;/|-]+N(?:orthing)?[\s:=]+(\d{7}(?:\.\d+)?)(?!\d)/i);
if(mThaiUtm){
const defZone =(opts && Number(opts.refLon)>= 102)?48:47;
const c = convertUtmToWgs84(defZone,false,Number(mThaiUtm[1]),Number(mThaiUtm[2]));
if(c)return c;
}
return null;
}

function parseAnyCoordSync(rawInput,opts){
if(rawInput == null)return null;
const raw = String(rawInput).trim();
if(!raw || raw === '-' || raw.length > 160000)return null;
if(/^%PDF-/i.test(raw)|| /[\x00-\x08\x0E-\x1F]/.test(raw.slice(0,200)))return null;
const options = opts && typeof opts === 'object'?opts:{};
const unwrapped = unwrapRedirectWrapperUrl(raw);
const s = safePercentDecode(unwrapped);

const all3d4d = Array.from(s.matchAll(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/gi));
if(all3d4d.length){
const last = all3d4d[all3d4d.length - 1];
const c = normalizeLatLonCandidate(last[1],last[2],options);
if(c)return Object.assign(c,{source:'url'});
}
const all2d3d = Array.from(s.matchAll(/!2d(-?\d{1,3}\.\d+)!3d(-?\d{1,2}\.\d+)/gi));
if(all2d3d.length){
const last = all2d3d[all2d3d.length - 1];
const c = normalizeLatLonCandidate(last[2],last[1],options);
if(c)return Object.assign(c,{source:'url'});
}

const staticCenter = s.match(/staticmap\?[^"'\s<>]*?(?:center|markers)=(?:[^&"'\s|]*\|)?\+?(-?\d{1,2}\.\d+)\s*(?:,|%2C)\s*\+?(-?\d{1,3}\.\d+)/i);
if(staticCenter){
const c = normalizeLatLonCandidate(staticCenter[1],staticCenter[2],options);
if(c)return Object.assign(c,{source:'url'});
}

const qPair = s.match(/[?&](?:q|ll|sll|destination|daddr|saddr|query|center|coordinate|coords|latlng|viewpoint|loc|point)=(?:loc:)?\s*\+?(-?\d{1,3}\.\d+)\s*(?:,|%2C|\s+|\+)\s*\+?(-?\d{1,3}\.\d+)/i);
if(qPair){
const c = normalizeLatLonCandidate(qPair[1],qPair[2],options);
if(c)return Object.assign(c,{source:'url'});
}

const sepLat = s.match(/(?:[?&#]|^)(?:lat|latitude|mlat|center_lat)=(-?\d{1,2}\.\d+)/i);
const sepLon = sepLat?s.match(/(?:[?&#]|^)(?:lon|lng|long|longitude|mlon|center_lon)=\+?(-?\d{1,3}\.\d+)/i):null;
if(sepLat && sepLon){
const c = normalizeLatLonCandidate(sepLat[1],sepLon[1],options);
if(c)return Object.assign(c,{source:'url'});
}

const bingCp = s.match(/(?:[?&]cp=(-?\d{1,2}\.\d+)\s*~\s*(-?\d{1,3}\.\d+)|point\.(-?\d{1,2}\.\d+)_(-?\d{1,3}\.\d+))/i);
if(bingCp){
const c = normalizeLatLonCandidate(bingCp[1]|| bingCp[3],bingCp[2]|| bingCp[4],options);
if(c)return Object.assign(c,{source:'url'});
}

const osmHash = s.match(/(?:#map=\d+\/(-?\d{1,2}\.\d+)\/(-?\d{1,3}\.\d+)|[?&#]map=(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*,\s*\d+)/i);
if(osmHash){
const c = normalizeLatLonCandidate(osmHash[1]|| osmHash[3],osmHash[2]|| osmHash[4],options);
if(c)return Object.assign(c,{source:'url'});
}

const dmsCoord = parseDmsOrDmmCoords(s);
if(dmsCoord)return Object.assign(dmsCoord,{source:'dms'});

const pathPair = s.match(/\/(?:place|dir|search)\/(?:[^/?#]*\/)?\+?(-?\d{1,3}\.\d{3,})\s*(?:,|%2C|\+|\s)\s*\+?(-?\d{1,3}\.\d{3,})/i);
if(pathPair){
const c = normalizeLatLonCandidate(pathPair[1],pathPair[2],options);
if(c)return Object.assign(c,{source:'url'});
}

const atPair = s.match(/@(-?\d{1,2}\.\d+)\s*(?:,|%2C)\s*\+?(-?\d{1,3}\.\d+)/);
if(atPair){
const c = normalizeLatLonCandidate(atPair[1],atPair[2],options);
if(c)return Object.assign(c,{source:'url'});
}

const geoUri = s.match(/\bgeo:\s*(-?\d{1,2}\.\d+)\s*,\s*\+?(-?\d{1,3}\.\d+)/i);
if(geoUri){
const c = normalizeLatLonCandidate(geoUri[1],geoUri[2],options);
if(c)return Object.assign(c,{source:'url'});
}

const googleInitArr = s.match(/\[\s*null\s*,\s*null\s*,\s*(-?\d{1,2}\.\d{4,})\s*,\s*(-?\d{2,3}\.\d{4,})\s*\]/);
if(googleInitArr){
const c = normalizeLatLonCandidate(googleInitArr[1],googleInitArr[2],{allowLonLatSwap:false});
if(c)return Object.assign(c,{source:'html'});
}

const fullPlusMatch = s.match(/(?:^|[\s,/(=])([23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,7})(?=$|[\s,/&?#)])/i);
if(fullPlusMatch){
const c = decodeFullPlusCode(fullPlusMatch[1]);
if(c)return Object.assign(c,{source:'pluscode'});
}

if(Number.isFinite(Number(options.refLat))&& Number.isFinite(Number(options.refLon))){
const shortPlus = extractShortPlusCodeAndLocality(s);
if(shortPlus && !shortPlus.locality){
const c = recoverShortPlusCode(shortPlus.code,Number(options.refLat),Number(options.refLon));
if(c)return Object.assign(c,{source:'pluscode'});
}
}

const utmCoord = parseUtmCoords(s,options);
if(utmCoord)return Object.assign(utmCoord,{source:'utm'});

const mLabel = s.match(/(?:lat(?:itude)?|ละติจูด)\s*[:：=]?\s*(-?\d{1,3}\.\d{2,})[\s,;\/|]+(?:long(?:itude)?|lon|lng|ลองจิจูด)\s*[:：=]?\s*\+?(-?\d{1,3}\.\d{2,})/i)
|| s.match(/(?:long(?:itude)?|lon|lng|ลองจิจูด)\s*[:：=]?\s*\+?(-?\d{1,3}\.\d{2,})[\s,;\/|]+(?:lat(?:itude)?|ละติจูด)\s*[:：=]?\s*(-?\d{1,3}\.\d{2,})/i);
if(mLabel){
const lonFirst = /^(?:long|lon|lng|ลองจิจูด)/i.test(mLabel[0]);
const c = normalizeLatLonCandidate(lonFirst?mLabel[2]:mLabel[1],lonFirst?mLabel[1]:mLabel[2],options);
if(c)return Object.assign(c,{source:'coord'});
}

const mCard = s.match(/\b([NS])\s*(-?\d{1,2}\.\d{3,})\s*[,;/|\s]+\s*([EW])\s*\+?(-?\d{1,3}\.\d{3,})\b/i);
if(mCard){
const la = parseFloat(mCard[2])*(/s/i.test(mCard[1])?-1:1);
const lo = parseFloat(mCard[4])*(/w/i.test(mCard[3])?-1:1);
const c = normalizeLatLonCandidate(la,lo,{allowLonLatSwap:false});
if(c)return Object.assign(c,{source:'coord'});
}

const strictExactPair = s.match(/^\s*\(?\s*(-?\d{1,3}\.\d{3,})\s*(?:[,;/|]|\s+)\s*\+?(-?\d{1,3}\.\d{3,})\s*\)?\s*$/);
if(strictExactPair){
const c = normalizeLatLonCandidate(strictExactPair[1],strictExactPair[2],options);
if(c)return Object.assign(c,{source:'coord'});
}

if(options.allowPlainPair === false)return null;
if(extractMapUrlFromText(s))return null;

const loosePair = s.match(/(?:^|[^\d.-])(-?\d{1,3}\.\d{3,})\s*(?:[,;/|]|\s+)\s*\+?(-?\d{1,3}\.\d{3,})(?=$|[^\d.])/);
if(loosePair){
const c = normalizeLatLonCandidate(loosePair[1],loosePair[2],options);
if(c)return Object.assign(c,{source:'coord'});
}
return null;
}

function readShortLinkLocalCache(){
try{
if(!root.localStorage)return{};
return JSON.parse(root.localStorage.getItem(COORD_SHORTLINK_CACHE_KEY)|| '{}')||{};
}catch(_e){return{};}
}

function writeShortLinkLocalCache(cacheKey,coordObj){
if(!cacheKey || !coordObj || !Number.isFinite(coordObj.lat)|| !Number.isFinite(coordObj.lon))return;
try{
if(!root.localStorage)return;
const cache = readShortLinkLocalCache();
cache[cacheKey]={lat:Number(coordObj.lat.toFixed(6)),lon:Number(coordObj.lon.toFixed(6))};
const trimmed = Object.fromEntries(Object.entries(cache).slice(-250));
root.localStorage.setItem(COORD_SHORTLINK_CACHE_KEY,JSON.stringify(trimmed));
}catch(_e){}
}

async function geocodePlaceOrShortPlusAsync(textOrQuery,opts,fetchImpl){
const qRaw = String(textOrQuery || '').trim();
if(!qRaw || typeof fetchImpl !== 'function')return null;
const shortPlus = extractShortPlusCodeAndLocality(qRaw);
if(shortPlus){
let refLat = Number(opts?.refLat),refLon = Number(opts?.refLon);
if(shortPlus.locality){
try{
const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=th&limit=3&accept-language=th&q=${encodeURIComponent(shortPlus.locality)}`;
const res = await fetchImpl(nomUrl,{headers:{'Accept':'application/json'}});
if(res && res.ok){
const rows = await res.json();
if(Array.isArray(rows)&& rows[0]?.lat && rows[0]?.lon){
refLat = parseFloat(rows[0].lat);
refLon = parseFloat(rows[0].lon);
}
}
}catch(_e){}
}
if(!Number.isFinite(refLat)|| !Number.isFinite(refLon)){
refLat = 13.1361;refLon = 101.0322;
}
const rec = recoverShortPlusCode(shortPlus.code,refLat,refLon);
if(rec)return Object.assign(rec,{source:'pluscode'});
}
if(opts && opts.allowPlaceGeocode === false)return null;
const cleanPlace = qRaw.replace(/\b[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,7}\b/gi,'').trim();
if(cleanPlace.length < 2 || /^https?:\/\//i.test(cleanPlace))return null;
try{
const nomUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=th&limit=3&accept-language=th&q=${encodeURIComponent(cleanPlace)}`;
const res = await fetchImpl(nomUrl,{headers:{'Accept':'application/json'}});
if(res && res.ok){
const rows = await res.json();
if(Array.isArray(rows)&& rows[0]?.lat && rows[0]?.lon){
const c = normalizeLatLonCandidate(rows[0].lat,rows[0].lon,{allowLonLatSwap:false});
if(c)return Object.assign(c,{source:'geocode'});
}
}
}catch(_e){}
return null;
}

async function resolveAnyCoordInputAsync(rawInput,opts){
const raw = String(rawInput || '').trim();
if(!raw)return null;
const options = opts && typeof opts === 'object'?opts:{};
const fetchImpl = typeof options.fetchFn === 'function'
?options.fetchFn
:(typeof root.fetch === 'function'?root.fetch.bind(root):null);
const linkUrl = extractMapUrlFromText(raw);
const direct = parseAnyCoordSync(raw,Object.assign({},options,{allowPlainPair:!linkUrl}));
if(direct){
return Object.assign({},direct,{
convertedFromLink:Boolean(linkUrl)|| direct.source === 'url' || direct.source === 'html'
});
}
if(!linkUrl){
const shortPlusInfo = extractShortPlusCodeAndLocality(raw);
if(shortPlusInfo){
const plusResolved = await geocodePlaceOrShortPlusAsync(raw,Object.assign({},options,{allowPlaceGeocode:false}),fetchImpl);
if(plusResolved)return Object.assign({},plusResolved,{convertedFromLink:true});
}
return null;
}

const cacheKey = linkUrl.split('#')[0];
const cache = readShortLinkLocalCache();
if(cache[cacheKey]?.lat != null && cache[cacheKey]?.lon != null){
const cached = normalizeLatLonCandidate(cache[cacheKey].lat,cache[cacheKey].lon,options);
if(cached)return Object.assign({},cached,{source:'cache',convertedFromLink:true});
}

if(typeof options.customResolverFn === 'function'){
try{
const customOut = await options.customResolverFn(linkUrl);
if(customOut?.lat != null && customOut?.lon != null){
const c = normalizeLatLonCandidate(customOut.lat,customOut.lon,options);
if(c){writeShortLinkLocalCache(cacheKey,c);return Object.assign({},c,{source:'resolved',convertedFromLink:true});}
}
if(typeof customOut === 'string'){
const cp = parseAnyCoordSync(customOut,options);
if(cp){writeShortLinkLocalCache(cacheKey,cp);return Object.assign({},cp,{convertedFromLink:true});}
}
}catch(_e){}
}

let expandedUrl = '';
let expandedPlaceQuery = extractPlaceQueryFromUrl(linkUrl);
const tryExtractFromPayload =(payload)=>{
if(!payload || typeof payload !== 'object')return null;
if(payload.lat != null && payload.lon != null){
const directPair = normalizeLatLonCandidate(payload.lat,payload.lon,options);
if(directPair)return directPair;
}
const candidateUrl = String(payload.resolvedUrl || payload.finalUrl || payload.locationUrl || payload.url || '').trim();
if(candidateUrl){
expandedUrl = candidateUrl;
const fromUrl = parseAnyCoordSync(candidateUrl,options);
if(fromUrl)return fromUrl;
if(!expandedPlaceQuery)expandedPlaceQuery = extractPlaceQueryFromUrl(candidateUrl);
}
if(payload.placeQuery && !expandedPlaceQuery){
expandedPlaceQuery = String(payload.placeQuery).trim();
}
if(payload.html){
const fromHtml = parseAnyCoordSync(String(payload.html),options);
if(fromHtml)return fromHtml;
}
return null;
};

if(fetchImpl && localResolveEndpointState !== 'unavailable'){
try{
const apiRes = await fetchImpl(`./api/resolve-map-url?url=${encodeURIComponent(linkUrl)}`,{
method:'GET',
headers:{'Accept':'application/json'}
});
if(apiRes && apiRes.status === 404){
localResolveEndpointState = 'unavailable';
}else if(apiRes && apiRes.ok){
localResolveEndpointState = 'available';
const data = await apiRes.json().catch(()=> null);
const found = tryExtractFromPayload(data);
if(found){
writeShortLinkLocalCache(cacheKey,found);
return Object.assign({},found,{source:'resolved',resolvedUrl:expandedUrl || linkUrl,convertedFromLink:true});
}
}
}catch(_e){}
}

if(fetchImpl){
try{
const activeBranch = resolveActiveBranchName(options.group)|| 'กฟส.บึง';
let gasUrl = String(options.gasApiUrl || '').trim();
if(!gasUrl){
if(root.PeaCore && typeof root.PeaCore.getActiveCloudApiUrl === 'function'){
gasUrl = root.PeaCore.getActiveCloudApiUrl(false);
}else{
gasUrl = FALLBACK_CLOUD_API_URL;
}
}
if(gasUrl){
for(let hop = 0;hop < 2;hop++){
const gRes = await fetchImpl(gasUrl,{
method:'POST',
redirect:'follow',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:JSON.stringify({action:'resolveShortUrl',group:activeBranch,url:linkUrl})
});
if(!gRes || !gRes.ok)break;
const gData = await gRes.json().catch(()=> null);
if(gData?.wrongNode === true && gData?.targetApiUrl && /^https:\/\/script\.google\.com\/macros\/s\//i.test(String(gData.targetApiUrl))){
gasUrl = String(gData.targetApiUrl).trim();
continue;
}
const found = tryExtractFromPayload(gData);
if(found){
writeShortLinkLocalCache(cacheKey,found);
return Object.assign({},found,{source:'resolved',resolvedUrl:expandedUrl || linkUrl,convertedFromLink:true});
}
break;
}
}
}catch(_e){}
}

if(fetchImpl){
try{
const uRes = await fetchImpl(`https://unshorten.me/json/${encodeURIComponent(linkUrl)}`);
if(uRes && uRes.ok){
const uData = await uRes.json().catch(()=> null);
const found = tryExtractFromPayload({resolvedUrl:uData?.resolved_url || ''});
if(found){
writeShortLinkLocalCache(cacheKey,found);
return Object.assign({},found,{source:'resolved',resolvedUrl:expandedUrl || linkUrl,convertedFromLink:true});
}
}
}catch(_e){}
}

if(expandedPlaceQuery){
const geoFound = await geocodePlaceOrShortPlusAsync(expandedPlaceQuery,options,fetchImpl);
if(geoFound){
writeShortLinkLocalCache(cacheKey,geoFound);
return Object.assign({},geoFound,{resolvedUrl:expandedUrl || linkUrl,convertedFromLink:true});
}
}
return null;
}

function looksLikeResolvableLinkOrSpecialCoord(rawInput){
const s = String(rawInput || '').trim();
if(!s)return false;
if(extractMapUrlFromText(s))return true;
if(extractShortPlusCodeAndLocality(s))return true;
if(/(?:^|[\s,/(=])[23456789CFGHJMPQRVWX]{8}\+[23456789CFGHJMPQRVWX]{2,7}(?=$|[\s,/&?#)])/i.test(s))return true;
if(/\bUTM\b|\b[1-5]?\d\s*[C-HJ-NP-X]\s*\d{6}/i.test(s))return true;
return false;
}

const PeaCoordsKit = Object.freeze({
safePercentDecode,
unwrapRedirectWrapperUrl,
normalizeLatLonCandidate,
convertUtmToWgs84,
decodeFullPlusCode,
recoverShortPlusCode,
extractShortPlusCodeAndLocality,
extractMapUrlFromText,
extractPlaceQueryFromUrl,
parseAnyCoordSync,
resolveAnyCoordInputAsync,
looksLikeResolvableLinkOrSpecialCoord
});

root.PeaCoordsKit = PeaCoordsKit;
root.PEA_FALLBACK_CLOUD_API_URL = FALLBACK_CLOUD_API_URL;
root.PEA_SMART_GRID_CONFIG = Object.freeze({
version:SYSTEM_VERSION,
fallbackCloudApiUrl:FALLBACK_CLOUD_API_URL,
defaultMqttBrokers:DEFAULT_MQTT_BROKERS,
privateMqttStorageKey:PRIVATE_MQTT_STORAGE_KEY,
privateMqttPoliciesKey:PRIVATE_MQTT_POLICIES_KEY,
globalScopeKey:GLOBAL_SCOPE_KEY,
isValidMqttBrokerUrl,
normalizeBranchName,
getPrivateMqttPolicyStore,
getScopedPrivateMqttPolicy,
getPrivateMqttConfig,
saveScopedPrivateMqttPolicy,
clearBranchPrivateMqttOverride,
savePrivateMqttConfig,
ingestCloudPrivateMqttShard,
rollbackPrivateMqttToLastKnownGood,
getPreferredMqttBrokers,
getMqttConnectOptions,
rememberWorkingMqttBroker,
coordsKit:PeaCoordsKit
});
})(typeof window !== 'undefined'?window:globalThis);
