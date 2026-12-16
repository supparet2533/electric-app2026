(function(root){
'use strict';
const SYSTEM_VERSION = 'v293';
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
rememberWorkingMqttBroker
});
})(typeof window !== 'undefined'?window:globalThis);
