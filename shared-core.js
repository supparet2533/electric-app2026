(function(){
'use strict';
const DEFAULT_PLACEHOLDER_GAS_URL =
"https://script.google.com/macros/s/AKfycbzLEIlMtJ2u9U8XsSCAbta_Df2mmhzlNN-O2ZKrxH4RiN8-DTyw8bIIn2PCzl9eokpI/exec";
const CLOUD_USER_API_URL =
(typeof window !== 'undefined' && window.PEA_FALLBACK_CLOUD_API_URL)||
DEFAULT_PLACEHOLDER_GAS_URL;
const LAST_WORKING_MASTER_URL_KEY = 'elec_last_working_master_api_url_v1';
const CONFIRMED_LIVE_MASTER_URL_KEY = 'elec_confirmed_live_master_api_url_v1';
const DEAD_MASTER_URL_SESSION_KEY = 'elec_dead_master_api_url_sess_v1';
const SAVED_ADMIN_GAS_NODES_KEY = 'elec_admin_gas_nodes_v1';
const ASSIGNED_WORKER_API_KEY = 'elec_assigned_worker_api_url';
const GROUP_NODES_MAP_KEY = 'elec_group_nodes_route_map';
const LEGACY_GROUP_NODES_MAP_KEY = 'elec_group_nodes_map';
const MAX_JOBS_PER_TYPE = 500;
const MAX_CLOSED_REGISTRY_ENTRIES = 650;
const MAX_DELETED_REGISTRY_ENTRIES = 1100;
const INACTIVITY_TIMEOUT_MS = 60 * 60 * 1000;
const MAX_REGISTRY_AGE_MS = 35 * 24 * 60 * 60 * 1000;
const MAX_OUTAGE_RETENTION_MS = 365 * 24 * 60 * 60 * 1000;
const MAX_STALE_LOC_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const ONLINE_THRESHOLD_MS = 180 * 1000;
const CHANNEL_NAME = 'pea_smart_grid_hyper_v4';
const SHORT_LINK_CACHE_KEY = 'elec_resolved_shortlinks_cache_v2';
const SHORT_URL_REGEX = /(?:https?:\/\/[^\s"'<>)\]]+|(?:maps\.app\.goo\.gl|goo\.gl(?:\/maps)?|g\.co(?:\/kgs)?|g\.page|(?:www\.|maps\.)?google\.[a-z.]{2,6}\/maps|maps\.google\.[a-z.]{2,6}|maps\.apple\.com|(?:www\.|ul\.)?waze\.com|(?:www\.|th\.)?bing\.com\/maps|(?:www\.)?(?:openstreetmap|osm)\.org|map\.longdo\.com|(?:wego|share)\.here\.com|line\.me\/R\/nv\/location|liff\.line\.me|bit\.ly|tinyurl\.com|cutt\.ly|shorturl\.at|rebrand\.ly|is\.gd|v\.gd|rb\.gy|tiny\.cc|t\.co)\/[^\s"'<>)\]]*)/i;
const LAST_GROUP_SESSION_KEY = 'elec_last_logged_group_name';
const SHEET_CACHE_STORAGE_KEY = 'elec_sheet_cache_by_group_v3';
const REGISTRY_LOC_KEY = '__NAV_CANCEL_REGISTRY__';
const PM_LOC_PREFIX = '__PM_SCHEDULE__';
const CALIB_LOC_PREFIX = '__FAULT_CALIB__';
const JOB_RESET_META_PREFIX = '__JOB_RESET_META__';
const DUTY_ROSTER_LOC_PREFIX = '__SYSTEM_DUTY_ROSTER__';
const GRID_SAFETY_LOC_PREFIX = '__GRID_SAFETY_V1__';
const KYT_LOC_PREFIX = '__KYT_ZERO_ACCIDENT__';
const LINE_PATROL_LOC_PREFIX = '__LINE_PATROL_V1__';
const SHIFT_HANDOVER_LOC_PREFIX = '__SHIFT_HANDOVER_V1__';
const MAT_CATALOG_LOC_PREFIX = '__PEA_MAT_CATALOG__';
const BRANCH_PREFS_LOC_PREFIX = '__BRANCH_PREFS_V1__';
const AUDIT_TRAIL_LOC_PREFIX = '__SYS_AUDIT_TRAIL__';
const WORK_TRACKING_LOC_PREFIX = '__SYSTEM_WORK_TRACKING__';
const OUTAGE_RADIO_LOC_PREFIX = '__SYSTEM_OUTAGE_RADIO__';
const DAMAGE_CONSENT_LOC_PREFIX = '__SYSTEM_DAMAGE_CONSENT__';
const INCIDENT_REPORT_LOC_PREFIX = '__SYSTEM_INCIDENT_REPORTS__';
const PRIV_MQTT_LOC_PREFIX = '__SYS_PRIV_MQTT__';
const PRIV_MQTT_GLOBAL_KEY = '__SYS_PRIV_MQTT____ALL__';
const METER_LINK_LOC_PREFIX = '__SYSTEM_METER_LINK__';
const MQTT_SECRET_STORAGE_KEY = 'elec_mqtt_secret_key';
function mqttTopicFilterMatches(filter,topic){
const f = String(filter || '');
const t = String(topic || '');
if(!f || !t)return false;
if(f === t || f === '#')return true;
const fParts = f.split('/');
const tParts = t.split('/');
for(let i = 0;i < fParts.length;i++){
const fp = fParts[i];
if(fp === '#')return true;
if(i >= tParts.length)return false;
if(fp !== '+' && fp !== tParts[i])return false;
}
return tParts.length === fParts.length;
}
function encodeBytesBase64Url(u8){
let bin = '';
const chunk = 0x8000;
for(let i = 0;i < u8.length;i += chunk){
bin += String.fromCharCode.apply(null,u8.subarray(i,i + chunk));
}
return globalThis.btoa(bin).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
}
async function deriveCoreSyncTopicsHmac(secretKeyStr,masterScopeUrl,rawGroupName){
const c = typeof globalThis !== 'undefined'?globalThis.crypto:null;
if(!c || !c.subtle){
throw new Error('WebCrypto HMAC unavailable');
}
const cleanSecret = String(secretKeyStr || '').trim();
if(cleanSecret.length < 32){
throw new Error('Invalid MQTT secret key');
}
const cleanScope = String(masterScopeUrl || '')
.trim()
.split('?')[0]
.replace(/\/+$/,'')
.toLowerCase()|| 'pea-smartgrid-default-org';
const cleanGrp = String(rawGroupName || 'กฟส.บึง').trim()|| 'กฟส.บึง';
const enc = new TextEncoder();
const seedHash = await c.subtle.digest(
'SHA-256',
enc.encode(`PEA-SG-CORE-SYNC-HMAC-V2|${cleanScope}|${cleanSecret}`)
);
const hmacKey = await c.subtle.importKey(
'raw',
seedHash,
{name:'HMAC',hash:'SHA-256'},
false,
['sign']
);
const[orgSig,grpSig]= await Promise.all([
c.subtle.sign('HMAC',hmacKey,enc.encode(`ORG|${cleanScope}`)),
c.subtle.sign('HMAC',hmacKey,enc.encode(`GRP|${cleanGrp}`))
]);
const orgTag = 'og_' + encodeBytesBase64Url(new Uint8Array(orgSig).subarray(0,14));
const grpTag = 'g_' + encodeBytesBase64Url(new Uint8Array(grpSig).subarray(0,16));
return{
orgTag,
globalTopic:`psg2/${orgTag}/ALL`,
groupTopic:`psg2/${orgTag}/${grpTag}`,
wildcardTopic:`psg2/${orgTag}/+`
};
}
const SHA256_K_CORE = new Uint32Array([
0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
]);
function utf8BytesCore(str){
const s = String(str ?? '');
if(typeof TextEncoder === 'function')return new TextEncoder().encode(s);
const bin = unescape(encodeURIComponent(s));
const out = new Uint8Array(bin.length);
for(let i = 0;i < bin.length;i++)out[i]= bin.charCodeAt(i);
return out;
}
function bytesToUtf8Core(bytes){
if(typeof TextDecoder === 'function')return new TextDecoder('utf-8').decode(bytes);
let bin = '';
for(let i = 0;i < bytes.length;i++)bin += String.fromCharCode(bytes[i]);
return decodeURIComponent(escape(bin));
}
function computeSha256BytesSync(data){
const msg = data instanceof Uint8Array?data:utf8BytesCore(data);
const bitLen = msg.length * 8;
const padLen =(((msg.length + 8)>> 6)+ 1)<< 6;
const buf = new Uint8Array(padLen);
buf.set(msg,0);
buf[msg.length]= 0x80;
const dv = new DataView(buf.buffer);
dv.setUint32(padLen - 8,Math.floor(bitLen / 0x100000000),false);
dv.setUint32(padLen - 4,bitLen >>> 0,false);
let h0 = 0x6a09e667,h1 = 0xbb67ae85,h2 = 0x3c6ef372,h3 = 0xa54ff53a;
let h4 = 0x510e527f,h5 = 0x9b05688c,h6 = 0x1f83d9ab,h7 = 0x5be0cd19;
const w = new Uint32Array(64);
const rotr =(v,n)=>((v >>> n)|(v <<(32 - n)))>>> 0;
for(let off = 0;off < padLen;off += 64){
for(let i = 0;i < 16;i++)w[i]= dv.getUint32(off + i * 4,false);
for(let i = 16;i < 64;i++){
const s0 =(rotr(w[i - 15],7)^ rotr(w[i - 15],18)^(w[i - 15]>>> 3))>>> 0;
const s1 =(rotr(w[i - 2],17)^ rotr(w[i - 2],19)^(w[i - 2]>>> 10))>>> 0;
w[i]=(w[i - 16]+ s0 + w[i - 7]+ s1)>>> 0;
}
let a = h0,b = h1,c = h2,d = h3,e = h4,f = h5,g = h6,h = h7;
for(let i = 0;i < 64;i++){
const S1 =(rotr(e,6)^ rotr(e,11)^ rotr(e,25))>>> 0;
const ch =((e & f)^((~e)& g))>>> 0;
const temp1 =(h + S1 + ch + SHA256_K_CORE[i]+ w[i])>>> 0;
const S0 =(rotr(a,2)^ rotr(a,13)^ rotr(a,22))>>> 0;
const maj =((a & b)^(a & c)^(b & c))>>> 0;
const temp2 =(S0 + maj)>>> 0;
h = g;g = f;f = e;e =(d + temp1)>>> 0;
d = c;c = b;b = a;a =(temp1 + temp2)>>> 0;
}
h0 =(h0 + a)>>> 0;h1 =(h1 + b)>>> 0;h2 =(h2 + c)>>> 0;h3 =(h3 + d)>>> 0;
h4 =(h4 + e)>>> 0;h5 =(h5 + f)>>> 0;h6 =(h6 + g)>>> 0;h7 =(h7 + h)>>> 0;
}
const out = new Uint8Array(32);
const odv = new DataView(out.buffer);
[h0,h1,h2,h3,h4,h5,h6,h7].forEach((hv,idx)=> odv.setUint32(idx * 4,hv,false));
return out;
}
function bytesToHexCore(bytes){
let s = '';
for(let i = 0;i < bytes.length;i++)s += bytes[i].toString(16).padStart(2,'0');
return s;
}
function computeSha256HexSync(str){
return bytesToHexCore(computeSha256BytesSync(str));
}
function hmacSha256BytesCore(keyInput,msgInput){
let key = keyInput instanceof Uint8Array?keyInput:utf8BytesCore(keyInput);
const msg = msgInput instanceof Uint8Array?msgInput:utf8BytesCore(msgInput);
if(key.length > 64)key = computeSha256BytesSync(key);
const kPad = new Uint8Array(64);
kPad.set(key,0);
const ipad = new Uint8Array(64),opad = new Uint8Array(64);
for(let i = 0;i < 64;i++){ipad[i]= kPad[i]^ 0x36;opad[i]= kPad[i]^ 0x5c;}
const inner = new Uint8Array(64 + msg.length);
inner.set(ipad,0);inner.set(msg,64);
const innerHash = computeSha256BytesSync(inner);
const outer = new Uint8Array(64 + 32);
outer.set(opad,0);outer.set(innerHash,64);
return computeSha256BytesSync(outer);
}
const UNCHANGED_SENTINEL_SHA256 = computeSha256HexSync('UNCHANGED');
const MASKED_DOTS_SENTINEL_SHA256 = computeSha256HexSync('••••••');
function hashAccountPasswordIfPlainSync(rawPwd){
const s = String(rawPwd ?? '').trim();
if(!s || s === 'UNCHANGED' || s === '••••••')return s;
if(/^pbkdf2\$/i.test(s))return s;
if(/^sha256\$[a-f0-9]{64}$/i.test(s))return 'sha256$' + s.slice(7).toLowerCase();
if(/^sha256:[a-f0-9]{64}$/i.test(s)){
const hex = s.slice(7).toLowerCase();
if(hex === UNCHANGED_SENTINEL_SHA256 || hex === MASKED_DOTS_SENTINEL_SHA256)return 'UNCHANGED';
return 'sha256:' + hex;
}
return 'sha256:' + computeSha256HexSync(s);
}
function isPublicMqttBrokerUrlSync(brokerUrl){
return /(?:mqtt\.eclipseprojects\.io|broker\.emqx\.io|broker\.hivemq\.com|test\.mosquitto\.org)/i.test(String(brokerUrl || ''));
}
function getCandidateMqttEncryptionPassphrases(){
const list =[];
const pushUnique =(v)=>{
const clean = String(v || '').trim();
if(clean && !list.includes(clean))list.push(clean);
};
try{
const g = typeof window !== 'undefined'?window:globalThis;
pushUnique(g?.PEA_SMART_GRID_CONFIG?.MQTT_SHARED_SECRET);
pushUnique(g?.localStorage?.getItem(MQTT_SECRET_STORAGE_KEY));
const masterUrl = String(g?.PEA_MASTER_CLOUD_API_URL || g?.PEA_FALLBACK_CLOUD_API_URL || '').trim();
if(masterUrl)pushUnique(masterUrl.split('?')[0].replace(/\/+$/,'').toLowerCase());
const localNodeUrl = String(g?.localStorage?.getItem('elec_cloud_user_api_url')|| '').trim();
if(localNodeUrl)pushUnique(localNodeUrl.split('?')[0].replace(/\/+$/,'').toLowerCase());
}catch(_e){}
pushUnique('pea-smartgrid-default-sync-v1');
return list;
}
function resolveActiveMqttEncryptionPassphrase(){
return getCandidateMqttEncryptionPassphrases()[0]|| 'pea-smartgrid-default-sync-v1';
}
function bytesToHexMqttCore(u8){
let h = '';
for(let i = 0;i < u8.length;i++)h += u8[i].toString(16).padStart(2,'0');
return h;
}
function hexToBytesMqttCore(hex){
const clean = String(hex || '').trim().toLowerCase();
if(!clean || clean.length % 2 !== 0 || !/^[0-9a-f]+$/.test(clean))return new Uint8Array(0);
const out = new Uint8Array(clean.length / 2);
for(let i = 0;i < out.length;i++)out[i]= parseInt(clean.slice(i * 2,i * 2 + 2),16);
return out;
}
function sealPublicMqttPayloadInternal(plainText,topicStr = '',passphraseOpt = ''){
const g = typeof window !== 'undefined'?window:globalThis;
const pass = String(passphraseOpt || resolveActiveMqttEncryptionPassphrase());
if(g?.PeaFieldSuite && typeof g.PeaFieldSuite.sealPublicMqttPayloadSync === 'function'){
return g.PeaFieldSuite.sealPublicMqttPayloadSync(String(plainText ?? ''),topicStr,pass);
}
const encKey = computeSha256BytesSync(`PEA_MQTT_ENC_V1|${pass}|${topicStr}`);
const macKey = computeSha256BytesSync(`PEA_MQTT_MAC_V1|${pass}|${topicStr}`);
const iv = new Uint8Array(12);
if(g?.crypto?.getRandomValues)g.crypto.getRandomValues(iv);
else for(let i = 0;i < 12;i++)iv[i]= Math.floor(Math.random()* 256);
const pt = utf8BytesCore(String(plainText ?? ''));
const ct = new Uint8Array(pt.length);
for(let block = 0,off = 0;off < pt.length;block++){
const seed = new Uint8Array(32 + 12 + 4);
seed.set(encKey,0);seed.set(iv,32);
new DataView(seed.buffer).setUint32(44,block,false);
const ks = computeSha256BytesSync(seed);
const take = Math.min(32,pt.length - off);
for(let j = 0;j < take;j++)ct[off + j]= pt[off + j]^ ks[j];
off += take;
}
const ivAndCt = new Uint8Array(iv.length + ct.length);
ivAndCt.set(iv,0);ivAndCt.set(ct,iv.length);
const mac = hmacSha256BytesCore(macKey,ivAndCt).subarray(0,16);
return JSON.stringify({
__peaEnc:'v1',
iv:bytesToHexMqttCore(iv),
ct:bytesToHexMqttCore(ct),
mac:bytesToHexMqttCore(mac)
});
}
function tryOpenPublicMqttWithSinglePass(raw,topicStr,pass){
const g = typeof window !== 'undefined'?window:globalThis;
if(g?.PeaFieldSuite && typeof g.PeaFieldSuite.openPublicMqttPayloadSync === 'function'){
return g.PeaFieldSuite.openPublicMqttPayloadSync(raw,topicStr,pass);
}
try{
const parsed = JSON.parse(raw);
if(!parsed || parsed.__peaEnc !== 'v1')return raw;
const iv = hexToBytesMqttCore(parsed.iv);
const ct = hexToBytesMqttCore(parsed.ct);
const mac = hexToBytesMqttCore(parsed.mac);
if(iv.length !== 12 || mac.length !== 16)return null;
const encKey = computeSha256BytesSync(`PEA_MQTT_ENC_V1|${pass}|${topicStr}`);
const macKey = computeSha256BytesSync(`PEA_MQTT_MAC_V1|${pass}|${topicStr}`);
const ivAndCt = new Uint8Array(iv.length + ct.length);
ivAndCt.set(iv,0);ivAndCt.set(ct,iv.length);
const expected = hmacSha256BytesCore(macKey,ivAndCt).subarray(0,16);
let diff = 0;
for(let i = 0;i < 16;i++)diff |= mac[i]^ expected[i];
if(diff !== 0)return null;
const pt = new Uint8Array(ct.length);
for(let block = 0,off = 0;off < ct.length;block++){
const seed = new Uint8Array(32 + 12 + 4);
seed.set(encKey,0);seed.set(iv,32);
new DataView(seed.buffer).setUint32(44,block,false);
const ks = computeSha256BytesSync(seed);
const take = Math.min(32,ct.length - off);
for(let j = 0;j < take;j++)pt[off + j]= ct[off + j]^ ks[j];
off += take;
}
return bytesToUtf8Core(pt);
}catch(_e){
return null;
}
}
function openPublicMqttPayloadInternal(rawPayloadStr,topicStr = '',passphraseOpt = ''){
const raw = String(rawPayloadStr ?? '');
if(!raw.includes('"__peaEnc"'))return raw;
const candidates = passphraseOpt?[String(passphraseOpt)]:getCandidateMqttEncryptionPassphrases();
for(let i = 0;i < candidates.length;i++){
const opened = tryOpenPublicMqttWithSinglePass(raw,topicStr,candidates[i]);
if(opened !== null)return opened;
}
return null;
}
function createMqttTopicMultiplexer({brokers,createClient,onPrimaryBrokerUnhealthy}){
const brokerList = Array.isArray(brokers)&& brokers.length?brokers.slice():[];
const consumers = new Map();
const activeBrokerTopics = new Set();
let client = null;
let brokerIdx = 0;
let consecutiveErrors = 0;
let failoverTimer = null;
let connectEpoch = 0;
let subAckReadyEpoch = 0;
function computeUnionTopics(){
const out = new Set();
for(const c of consumers.values()){
for(const tp of c.topics){
if(tp)out.add(tp);
}
}
return out;
}
function teardownClient(){
if(failoverTimer){
clearTimeout(failoverTimer);
failoverTimer = null;
}
const prev = client;
client = null;
activeBrokerTopics.clear();
if(prev){
try{prev.end(true);}catch(e){}
}
}
function scheduleBrokerFailover(failedUrl){
if(failoverTimer || computeUnionTopics().size === 0)return;
if(brokerIdx === 0 && typeof onPrimaryBrokerUnhealthy === 'function'){
try{
const replacementList = onPrimaryBrokerUnhealthy(failedUrl);
if(Array.isArray(replacementList)&& replacementList.length > 0){
brokerList.length = 0;
replacementList.forEach((u)=>{if(u)brokerList.push(u);});
brokerIdx = 0;
consecutiveErrors = 0;
teardownClient();
reconcile();
return;
}
}catch(e){}
}
if(brokerList.length <= 1)return;
failoverTimer = setTimeout(()=>{
failoverTimer = null;
consecutiveErrors = 0;
if(computeUnionTopics().size === 0){
teardownClient();
return;
}
brokerIdx =(brokerIdx + 1)% brokerList.length;
teardownClient();
reconcile();
},2500);
}
function notifyEligibleConsumers(targetConsumerIds = null){
if(!client || !client.connected || subAckReadyEpoch !== connectEpoch)return;
for(const[cid,c]of consumers.entries()){
if(c.topics.size === 0)continue;
if(targetConsumerIds && !targetConsumerIds.has(cid))continue;
let allSubbed = true;
for(const tp of c.topics){
if(!activeBrokerTopics.has(tp)){
allSubbed = false;
break;
}
}
if(allSubbed && c.notifiedEpoch !== connectEpoch){
c.notifiedEpoch = connectEpoch;
if(typeof c.onConnect === 'function'){
try{c.onConnect();}catch(e){}
}
}
}
}
function reconcile(changedConsumerId = ''){
const desired = computeUnionTopics();
if(desired.size === 0){
teardownClient();
return;
}
if(!client){
if(!brokerList.length || typeof createClient !== 'function')return;
const url = brokerList[brokerIdx % brokerList.length];
let sock = null;
try{
sock = createClient(url,brokerIdx);
}catch(e){
sock = null;
}
if(!sock)return;
client = sock;
let countedDisconnectThisCycle = false;
sock.on('connect',()=>{
if(client !== sock)return;
consecutiveErrors = 0;
countedDisconnectThisCycle = false;
try{window.PEA_SMART_GRID_CONFIG?.rememberWorkingMqttBroker?.(url);}catch(e){}
const myConnectEpoch = ++connectEpoch;
activeBrokerTopics.clear();
const initialTopics = Array.from(computeUnionTopics());
if(!initialTopics.length){
teardownClient();
return;
}
initialTopics.forEach((tp)=> activeBrokerTopics.add(tp));
sock.subscribe(initialTopics,{qos:0},()=>{
if(client !== sock || connectEpoch !== myConnectEpoch)return;
subAckReadyEpoch = myConnectEpoch;
notifyEligibleConsumers();
});
});
sock.on('message',(topic,payloadBuf)=>{
if(client !== sock)return;
const tStr = String(topic || '');
let effectivePayload = payloadBuf;
try{
const asText = typeof payloadBuf === 'string'
?payloadBuf
:(payloadBuf instanceof Uint8Array?new TextDecoder('utf-8').decode(payloadBuf):String(payloadBuf ?? ''));
if(asText && asText.includes('"__peaEnc"')){
const opened = openPublicMqttPayloadInternal(asText,tStr);
if(opened === null)return;
effectivePayload = payloadBuf instanceof Uint8Array?utf8BytesCore(opened):opened;
}
}catch(_e){}
const snapshot = Array.from(consumers.values());
for(let i = 0;i < snapshot.length;i++){
const c = snapshot[i];
if(typeof c.onMessage !== 'function' || c.topics.size === 0)continue;
let matched = false;
for(const f of c.topics){
if(mqttTopicFilterMatches(f,tStr)){
matched = true;
break;
}
}
if(matched){
try{c.onMessage(tStr,effectivePayload);}catch(e){}
}
}
});
const handleFailedAttempt =()=>{
if(client !== sock || sock.connected || countedDisconnectThisCycle)return;
countedDisconnectThisCycle = true;
consecutiveErrors++;
if(consecutiveErrors >= 2){
scheduleBrokerFailover(url);
}else{
setTimeout(()=>{countedDisconnectThisCycle = false;},1200);
}
};
sock.on('error',handleFailedAttempt);
sock.on('close',handleFailedAttempt);
return;
}
if(client.connected){
const toSub =[];
const toUnsub =[];
for(const tp of desired){
if(!activeBrokerTopics.has(tp))toSub.push(tp);
}
for(const tp of activeBrokerTopics){
if(!desired.has(tp))toUnsub.push(tp);
}
if(toUnsub.length > 0){
toUnsub.forEach((tp)=> activeBrokerTopics.delete(tp));
try{
if(typeof client.unsubscribe === 'function')client.unsubscribe(toUnsub);
}catch(e){}
}
if(toSub.length > 0){
toSub.forEach((tp)=> activeBrokerTopics.add(tp));
const notifySet = changedConsumerId?new Set([changedConsumerId]):null;
try{
client.subscribe(toSub,{qos:0},()=>{
if(!client || !client.connected)return;
notifyEligibleConsumers(notifySet);
});
}catch(e){}
}else{
notifyEligibleConsumers(changedConsumerId?new Set([changedConsumerId]):null);
}
}
}
return{
upsertConsumer(consumerId,{topics =[],onConnect = null,onMessage = null}={}){
const id = String(consumerId || '').trim();
if(!id)return;
const cleanTopics = new Set(
(Array.isArray(topics)?topics:[])
.map((t)=> String(t || '').trim())
.filter(Boolean)
);
const prev = consumers.get(id);
let sameTopics = Boolean(prev && prev.topics.size === cleanTopics.size);
if(sameTopics && prev){
for(const tp of cleanTopics){
if(!prev.topics.has(tp)){
sameTopics = false;
break;
}
}
}
consumers.set(id,{
topics:cleanTopics,
onConnect:typeof onConnect === 'function'?onConnect:(prev?prev.onConnect:null),
onMessage:typeof onMessage === 'function'?onMessage:(prev?prev.onMessage:null),
notifiedEpoch:sameTopics && prev?prev.notifiedEpoch:0
});
reconcile(id);
},
removeConsumer(consumerId){
const id = String(consumerId || '').trim();
if(!id || !consumers.has(id))return;
consumers.delete(id);
reconcile();
},
publish(topic,payloadStr,opts ={qos:0}){
if(!topic || !client || !client.connected)return false;
try{
const activeUrl = brokerList.length?brokerList[brokerIdx % brokerList.length]:'';
let outPayload = payloadStr;
if(isPublicMqttBrokerUrlSync(activeUrl)&& typeof payloadStr === 'string' && !payloadStr.includes('"__peaEnc"')){
outPayload = sealPublicMqttPayloadInternal(payloadStr,String(topic || ''));
}
client.publish(topic,outPayload,opts);
return true;
}catch(e){
return false;
}
},
isConnected(){
return Boolean(client && client.connected);
},
getActiveBrokerUrl(){
return client && client.connected && brokerList.length?brokerList[brokerIdx % brokerList.length]:'';
},
setBrokersAndReconnect(nextBrokers){
const cleaned =(Array.isArray(nextBrokers)?nextBrokers:[])
.map((u)=> String(u || '').trim())
.filter(Boolean);
if(!cleaned.length)return false;
brokerList.length = 0;
cleaned.forEach((u)=> brokerList.push(u));
brokerIdx = 0;
consecutiveErrors = 0;
for(const c of consumers.values()){
c.notifiedEpoch = 0;
}
teardownClient();
reconcile();
return true;
},
getStats(){
let activeConsumers = 0;
for(const c of consumers.values()){
if(c.topics.size > 0)activeConsumers++;
}
return{
connected:Boolean(client && client.connected),
hasSocketInstance:Boolean(client),
activeBrokerUrl:brokerList.length?brokerList[brokerIdx % brokerList.length]:'',
brokers:brokerList.slice(),
consumerCount:activeConsumers,
subscribedTopicCount:activeBrokerTopics.size,
subscribedTopics:Array.from(activeBrokerTopics)
};
}
};
}
if(typeof window === 'undefined'){
globalThis.__PeaSharedCoreTestApi ={
mqttTopicFilterMatches,
deriveCoreSyncTopicsHmac,
createMqttTopicMultiplexer,
hashAccountPasswordIfPlainSync,
getCandidateMqttEncryptionPassphrases,
resolveActiveMqttEncryptionPassphrase,
sealPublicMqttPayloadInternal,
openPublicMqttPayloadInternal
};
return;
}
function detectInternalSubframe(){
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
const isEmbeddedIframe = detectInternalSubframe();
const MY_PEER_ID = 'p20k_' + Math.random().toString(36).substring(2,9)+ '_' +(Date.now()% 100000);
const SYNC_KEYS = new Set([
'elecReportsComplete_all','fault_reports_all',
'elec_closed_jobs_registry','elec_deleted_jobs_registry',
'elec_tech_locations_map','elec_active_equip_nav_map_v2',
'elec_cancelled_equip_nav_map','elec_cancelled_job_nav_map',
'elec_labeled_places_list','elec_deleted_labeled_places_map',
'elec_deleted_equip_audit_logs'
]);
const LOCAL_WATCHED_KEYS = new Set([...SYNC_KEYS,'elec_user_accounts']);
const THEME_RGB_LIST =[
{key:'green',hex:'#10b981',r:16,g:185,b:129},
{key:'lime',hex:'#65a30d',r:101,g:163,b:13},
{key:'teal',hex:'#0d9488',r:13,g:148,b:136},
{key:'yellow',hex:'#eab308',r:234,g:179,b:8},
{key:'orange',hex:'#f97316',r:249,g:115,b:22},
{key:'red',hex:'#ef4444',r:239,g:68,b:68},
{key:'crimson',hex:'#9f1239',r:159,g:18,b:57},
{key:'pink',hex:'#ec4899',r:236,g:72,b:153},
{key:'magenta',hex:'#c026d3',r:192,g:38,b:211},
{key:'purple',hex:'#8b5cf6',r:139,g:92,b:246},
{key:'blue',hex:'#0ea5e9',r:14,g:165,b:233},
{key:'navy',hex:'#1d4ed8',r:29,g:78,b:216},
{key:'brown',hex:'#a16207',r:161,g:98,b:7},
{key:'gray',hex:'#64748b',r:100,g:116,b:139},
{key:'black',hex:'#1e293b',r:30,g:41,b:59}
];
const nativeGetItem = Storage.prototype.getItem;
const nativeSetItem = Storage.prototype.setItem;
const nativeRemoveItem = Storage.prototype.removeItem;
const nativeFetch = window.fetch;
try{
nativeRemoveItem.call(localStorage,'elec_sheet_cache_2k');
nativeRemoveItem.call(localStorage,SHEET_CACHE_STORAGE_KEY);
}catch(e){}
let cachedAccountsStr = '';
let cachedParsedAccounts =[];
let isGroupViewFilterActive = false;
let isApplyingRemotePacket = false;
let isInternalSanitizing = false;
let inFlightCloudGetCount = 0;
let allowWriteUntilMs = 0;
let forceManualGet = false;
let recentLogoutAuthCache ={user:'',token:'',workerUrl:'',ts:0};
let sharedCloudWriteChain = Promise.resolve();
const sheetMemoryCacheMap = new Map();
const sheetEtagSnapshotMap = new Map();
const scopeSyncStateMap = new Map();
const knownSessionGasUrls = new Set([CLOUD_USER_API_URL.split('?')[0]]);
const simSandbox ={
active:false,committing:false,bypassRead:false,
workingJson:'[]',deferredCloudLocReg:null
};
const ramIndex ={
pinsRaw:null,pinsList:[],pinsById:new Map(),hasBackboneSwitches:false,
delPinsRaw:null,delPinsObj:{},knownPinUpdatedMs:new Map(),
pendingJsonImportMap:new Map(),topoEpoch:1
};
const mqttSentPinMetaMap = new Map();
const mqttSentDelPinMap = new Map();
const mqttSentJobSigMap = new Map();
const lastAppliedResetMsMap = new Map();
function enqueueSharedCloudWrite(taskFn){
const nextInQueue = sharedCloudWriteChain.then(taskFn,taskFn);
sharedCloudWriteChain = nextInQueue.catch(()=>{});
return nextInQueue;
}
function decodeUrlQueryParam(rawStr){
if(!rawStr)return '';
const plusReplaced = String(rawStr).replace(/\+/g,' ');
try{return decodeURIComponent(plusReplaced);}catch(e){return plusReplaced;}
}
function injectCoreModalZIndexFixes(){
if(document.getElementById('peaCoreZIndexFixCss')|| !document.head)return;
const st = document.createElement('style');
st.id = 'peaCoreZIndexFixCss';
st.textContent = `
            #onlineUsersModal, #techOnlineModal { z-index: 1280 !important; }
            #monthlyResetArchiveModal { z-index: 1460 !important; }
            #customUserEditModal, #customTambonEditModal { z-index: 1470 !important; }
            #customAlertModal, #customConfirmModal, #customPromptModal { z-index: 1480 !important; }
        `;
document.head.appendChild(st);
}
injectCoreModalZIndexFixes();
const zeroStaleJsonCache = new Map();
function cloneCachedJsonValue(val){
if(val === null || typeof val !== 'object')return val;
if(typeof structuredClone === 'function'){
try{return structuredClone(val);}catch(e){}
}
try{return JSON.parse(JSON.stringify(val));}catch(e){return val;}
}
function readJsonCached(key,fallbackVal = null,options = null){
const useRaw = Boolean(options && options.raw);
const isReadonly = Boolean(options && options.readonly);
const raw = useRaw?rawStorageGet(key):localStorage.getItem(key);
if(raw === null || raw === undefined || raw === '')return fallbackVal;
const hit = zeroStaleJsonCache.get(key);
if(hit && hit.raw === raw){
return isReadonly?hit.parsed:cloneCachedJsonValue(hit.parsed);
}
try{
const parsed = JSON.parse(raw);
if(zeroStaleJsonCache.size >= 64){
const firstK = zeroStaleJsonCache.keys().next().value;
if(firstK !== undefined)zeroStaleJsonCache.delete(firstK);
}
zeroStaleJsonCache.set(key,{raw,parsed});
return isReadonly?parsed:cloneCachedJsonValue(parsed);
}catch(e){
return fallbackVal;
}
}
function rawStorageGet(key){
return nativeGetItem.call(localStorage,key);
}
function isPmOrAuthProtectedStorageKey(k){
const s = String(k || '');
return s === 'elec_pm_calendar_plans_v1' ||
s.startsWith('elec_pm_')||
s.startsWith('elec_app_')&& s !== 'elec_app_auto_backup_snapshot' ||
s.startsWith('elec_cloud_')&& s !== 'elec_cloud_group_backups_map';
}
function rawStorageSet(key,val){
const sVal = String(val??'');
try{
nativeSetItem.call(localStorage,key,sVal);
}catch(err){
try{
const disposableKeys =[
'elec_closed_reports_map',
'elec_sheet_cache_2k',
SHEET_CACHE_STORAGE_KEY,
SHORT_LINK_CACHE_KEY,
'elec_job_shortlink_coords_cache_v1',
'elec_auto_backup_snapshot',
'elec_app_auto_backup_snapshot'
];
disposableKeys.forEach((dk)=>{
if(dk && dk !== key && !isPmOrAuthProtectedStorageKey(dk)){
try{nativeRemoveItem.call(localStorage,dk);}catch(e2){}
}
});
if(key !== 'elec_closed_jobs_registry'){
try{
const reg = JSON.parse(rawStorageGet('elec_closed_jobs_registry')|| '{}');
nativeSetItem.call(localStorage,'elec_closed_jobs_registry',JSON.stringify(pruneClosedRegistryMap(reg)));
}catch(e2){}
}
try{
window.PeaIdbStore?.emergencyFreeSpace?.(key,sVal.length + 16384);
}catch(e2){}
nativeSetItem.call(localStorage,key,sVal);
}catch(e){
if(typeof showToast === 'function'){
showToast('⚠️ ความจำเบราว์เซอร์เต็ม กรุณาส่งออก Excel หรือสำรองข้อมูล');
}
}
}
}
function isSystemLocRegistryKey(k,itemObj){
if(!k)return true;
const s = String(k);
return s === REGISTRY_LOC_KEY ||
s.startsWith(PM_LOC_PREFIX)||
s.startsWith(CALIB_LOC_PREFIX)||
s.startsWith(JOB_RESET_META_PREFIX)||
s.startsWith(DUTY_ROSTER_LOC_PREFIX)||
s.startsWith(GRID_SAFETY_LOC_PREFIX)||
s.startsWith(KYT_LOC_PREFIX)||
s.startsWith(LINE_PATROL_LOC_PREFIX)||
s.startsWith(SHIFT_HANDOVER_LOC_PREFIX)||
s.startsWith(MAT_CATALOG_LOC_PREFIX)||
s.startsWith(BRANCH_PREFS_LOC_PREFIX)||
s.startsWith(AUDIT_TRAIL_LOC_PREFIX)||
s.startsWith(WORK_TRACKING_LOC_PREFIX)||
s.startsWith(OUTAGE_RADIO_LOC_PREFIX)||
s.startsWith(DAMAGE_CONSENT_LOC_PREFIX)||
s.startsWith(INCIDENT_REPORT_LOC_PREFIX)||
s.startsWith(PRIV_MQTT_LOC_PREFIX)||
s.startsWith(METER_LINK_LOC_PREFIX)||
Boolean(itemObj &&(itemObj.isSystemRegistry || itemObj.isSystemShard));
}
function normalizeGasExecUrl(urlStr){
const raw = String(urlStr || '').trim();
if(!raw)return '';
const base = raw.split(/[?#]/)[0].trim();
return /^https:\/\/script\.google\.com\/(?:a\/macros\/[A-Za-z0-9.-]+\/|macros\/)s\/[A-Za-z0-9_-]{16,220}\/exec$/i.test(base)?base:'';
}
function isValidGasExecUrl(urlStr){
return Boolean(normalizeGasExecUrl(urlStr));
}
function isPlaceholderDefaultGasUrl(urlStr){
const clean = normalizeGasExecUrl(urlStr);
if(!clean)return true;
return /\/s\/(?:YOUR_|REPLACE_|PLACEHOLDER|EXAMPLE|CHANGE_ME)/i.test(clean);
}
function readSavedAdminGasNodesSafe(){
try{
const raw = rawStorageGet(SAVED_ADMIN_GAS_NODES_KEY);
const arr = raw?JSON.parse(raw):[];
return Array.isArray(arr)?arr.filter(it => it && typeof it === 'object'):[];
}catch(_e){
return[];
}
}
function getMasterCloudApiUrl(){
const directKeys =[
'elec_cloud_user_api_url',
'elec_master_cloud_api_url',
'elec_cloud_api_url',
'cloud_api_url_custom',
'pea_cached_cloud_url'
];
for(let i = 0;i < directKeys.length;i++){
const candidate = normalizeGasExecUrl(rawStorageGet(directKeys[i]));
if(candidate && !isPlaceholderDefaultGasUrl(candidate))return candidate;
}
const explicitCustom = normalizeGasExecUrl(rawStorageGet('elec_cloud_user_api_url'));
if(explicitCustom)return explicitCustom;
const savedNodes = readSavedAdminGasNodesSafe();
for(let i = 0;i < savedNodes.length;i++){
const node = savedNodes[i];
if(!node.isWorkerNode){
const nodeUrl = normalizeGasExecUrl(node.webAppUrl);
if(nodeUrl && !isPlaceholderDefaultGasUrl(nodeUrl))return nodeUrl;
}
}
const lastWorkingMaster = normalizeGasExecUrl(rawStorageGet(LAST_WORKING_MASTER_URL_KEY));
if(lastWorkingMaster && !isPlaceholderDefaultGasUrl(lastWorkingMaster)){
return lastWorkingMaster;
}
const configuredFallback = normalizeGasExecUrl(CLOUD_USER_API_URL);
if(configuredFallback && !isPlaceholderDefaultGasUrl(configuredFallback)){
return configuredFallback;
}
return configuredFallback || CLOUD_USER_API_URL;
}
function isMasterTemporarilyMarkedDead(urlStr){
const clean = normalizeGasExecUrl(urlStr);
if(!clean)return false;
try{
const raw = typeof sessionStorage !== 'undefined'?sessionStorage.getItem(DEAD_MASTER_URL_SESSION_KEY):null;
if(!raw)return false;
const parsed = JSON.parse(raw);
if(parsed && parsed.url === clean &&(Date.now()- Number(parsed.ts || 0)< 120000))return true;
}catch(_e){}
return false;
}
function markMasterTemporarilyDead(urlStr){
const clean = normalizeGasExecUrl(urlStr);
if(!clean)return;
try{
if(typeof sessionStorage !== 'undefined'){
sessionStorage.setItem(DEAD_MASTER_URL_SESSION_KEY,JSON.stringify({url:clean,ts:Date.now()}));
}
if(normalizeGasExecUrl(rawStorageGet(CONFIRMED_LIVE_MASTER_URL_KEY))=== clean){
nativeRemoveItem.call(localStorage,CONFIRMED_LIVE_MASTER_URL_KEY);
if(typeof refreshLoginApiBadgeIndicators === 'function')refreshLoginApiBadgeIndicators();
}
}catch(_e){}
}
function clearMasterTemporarilyDead(urlStr){
const clean = normalizeGasExecUrl(urlStr);
if(!clean)return;
try{
if(typeof sessionStorage !== 'undefined'){
const raw = sessionStorage.getItem(DEAD_MASTER_URL_SESSION_KEY);
if(raw){
const parsed = JSON.parse(raw);
if(!parsed || parsed.url === clean)sessionStorage.removeItem(DEAD_MASTER_URL_SESSION_KEY);
}
}
}catch(_e){}
}
function rememberWorkingMasterCloudApiUrl(urlStr){
const clean = normalizeGasExecUrl(urlStr);
if(!clean)return;
try{
clearMasterTemporarilyDead(clean);
const prevConfirmed = rawStorageGet(CONFIRMED_LIVE_MASTER_URL_KEY);
rawStorageSet(CONFIRMED_LIVE_MASTER_URL_KEY,clean);
if(!isPlaceholderDefaultGasUrl(clean)){
rawStorageSet(LAST_WORKING_MASTER_URL_KEY,clean);
}
knownSessionGasUrls.add(clean);
if(prevConfirmed !== clean && typeof refreshLoginApiBadgeIndicators === 'function'){
refreshLoginApiBadgeIndicators();
}
}catch(_e){}
}
function setCustomMasterCloudApiUrl(urlOrEmpty){
const raw = String(urlOrEmpty || '').trim();
if(!raw){
['elec_cloud_user_api_url','elec_master_cloud_api_url','elec_cloud_api_url','cloud_api_url_custom',LAST_WORKING_MASTER_URL_KEY,CONFIRMED_LIVE_MASTER_URL_KEY].forEach(k =>{
try{nativeRemoveItem.call(localStorage,k);}catch(_e){}
});
try{if(typeof sessionStorage !== 'undefined')sessionStorage.removeItem(DEAD_MASTER_URL_SESSION_KEY);}catch(_e){}
return{ok:true,cleared:true,activeUrl:getMasterCloudApiUrl()};
}
if(/\/dev(?:[?#]|$)/i.test(raw)){
return{ok:false,reason:'DEV_URL',message:'กรุณาใช้ลิงก์ที่ลงท้ายด้วย /exec (จากการกด Deploy > Manage deployments > Web app) ไม่ใช่ลิงก์ /dev'};
}
const clean = normalizeGasExecUrl(raw);
if(!clean){
return{ok:false,reason:'INVALID_URL',message:'รูปแบบลิงก์ไม่ถูกต้อง ต้องขึ้นต้นด้วย https://script.google.com/macros/s/... และลงท้ายด้วย /exec'};
}
rawStorageSet('elec_cloud_user_api_url',clean);
rawStorageSet('elec_master_cloud_api_url',clean);
rememberWorkingMasterCloudApiUrl(clean);
knownSessionGasUrls.add(clean);
return{ok:true,cleared:false,activeUrl:clean};
}
function extractGroupNodeExecUrl(info){
if(!info)return '';
if(typeof info === 'string')return info;
if(typeof info === 'object')return String(info.customWebAppUrl || info.webAppUrl || info.url || '');
return '';
}
function getCandidateLoginApiUrls(usernameHint = ''){
const out =[];
const seen = new Set();
const pushCandidate =(rawUrl,isMasterCandidate,source)=>{
const clean = normalizeGasExecUrl(rawUrl);
if(!clean || seen.has(clean))return;
seen.add(clean);
out.push({url:clean,isMasterCandidate:Boolean(isMasterCandidate),source:String(source || '')});
};
const primaryMaster = getMasterCloudApiUrl();
if(!isMasterTemporarilyMarkedDead(primaryMaster)){
pushCandidate(primaryMaster,true,'master_primary');
}
pushCandidate(rawStorageGet(LAST_WORKING_MASTER_URL_KEY),true,'master_last_working');
const savedNodes = readSavedAdminGasNodesSafe();
savedNodes.forEach(n =>{
if(!n.isWorkerNode)pushCandidate(n.webAppUrl,true,'saved_master_node');
});
const map = readCachedGroupNodesMap();
const hintGroups =[
normalizePeaGroupName(getUserGroupName(String(usernameHint || ''))),
normalizePeaGroupName(rawStorageGet('elec_app_current_group')|| ''),
normalizePeaGroupName(rawStorageGet(LAST_GROUP_SESSION_KEY)|| '')
].filter(Boolean);
hintGroups.forEach(g =>{
const branchUrl = extractGroupNodeExecUrl(map?.[g]);
if(branchUrl){
pushCandidate(branchUrl,false,`branch_worker:${g}`);
}
});
pushCandidate(rawStorageGet(ASSIGNED_WORKER_API_KEY),false,'assigned_worker');
pushCandidate(rawStorageGet('elec_pm_fcm_api_url_v1'),false,'pm_fcm_worker');
Object.entries(map ||{}).forEach(([g,info])=>{
const branchUrl = extractGroupNodeExecUrl(info);
if(branchUrl){
pushCandidate(branchUrl,false,`cached_group_worker:${g}`);
}
});
savedNodes.forEach(n =>{
if(n.isWorkerNode)pushCandidate(n.webAppUrl,false,'saved_worker_node');
});
pushCandidate(primaryMaster,true,'master_fallback');
pushCandidate(CLOUD_USER_API_URL,true,'config_fallback');
return out;
}
function readCachedGroupNodesMap(){
try{
const primary = rawStorageGet(GROUP_NODES_MAP_KEY);
if(primary)return JSON.parse(primary)||{};
const legacy = rawStorageGet(LEGACY_GROUP_NODES_MAP_KEY);
if(legacy)return JSON.parse(legacy)||{};
}catch(e){}
return{};
}
function writeCachedGroupNodesMap(mapObj){
if(!mapObj || typeof mapObj !== 'object')return;
const jsonStr = JSON.stringify(mapObj);
rawStorageSet(GROUP_NODES_MAP_KEY,jsonStr);
rawStorageSet(LEGACY_GROUP_NODES_MAP_KEY,jsonStr);
}
function syncServerNodeRoutingMeta(dataObj,isFromLogin = false,fallbackGroupOpt = ''){
if(!dataObj || typeof dataObj !== 'object')return;
const masterClean = getMasterCloudApiUrl().split('?')[0];
knownSessionGasUrls.add(masterClean);
if(dataObj.groupNodes && typeof dataObj.groupNodes === 'object'){
try{
const prevMap = readCachedGroupNodesMap();
Object.values(prevMap ||{}).forEach(v =>{
if(v?.customWebAppUrl)knownSessionGasUrls.add(String(v.customWebAppUrl).split('?')[0].trim());
});
Object.values(dataObj.groupNodes).forEach(v =>{
if(v?.customWebAppUrl)knownSessionGasUrls.add(String(v.customWebAppUrl).split('?')[0].trim());
});
writeCachedGroupNodesMap(dataObj.groupNodes);
}catch(e){}
}
if(Array.isArray(dataObj.workerPool)){
dataObj.workerPool.forEach(u =>{
const cleanW = String(typeof u === 'string'?u:(u?.url || '')).split('?')[0].trim();
if(cleanW)knownSessionGasUrls.add(cleanW);
});
try{window.PeaNodeBalancer?.ingestServerNodeMetadata?.(dataObj);}catch(e){}
}
const tUrl = String(dataObj.targetApiUrl || '').trim();
if(isValidGasExecUrl(tUrl))knownSessionGasUrls.add(tUrl.split('?')[0]);
if(dataObj.wrongNode === true){
const targetGrp = normalizePeaGroupName(dataObj.group || fallbackGroupOpt || getCurrentUserGroup());
if(targetGrp){
try{
const map = readCachedGroupNodesMap();
const prevUrl = map?.[targetGrp]?.customWebAppUrl;
if(prevUrl)knownSessionGasUrls.add(String(prevUrl).split('?')[0].trim());
if(isValidGasExecUrl(tUrl)&& tUrl.split('?')[0]!== masterClean){
map[targetGrp]={...(map[targetGrp]||{}),customWebAppUrl:tUrl};
}else if(map[targetGrp]){
delete map[targetGrp].customWebAppUrl;
}
writeCachedGroupNodesMap(map);
}catch(e){}
}
}
const role =(rawStorageGet('elec_app_current_role')|| dataObj?.user?.role || 'user').split('::')[0].trim();
if(role !== 'admin'){
if(isFromLogin || dataObj.wrongNode === true){
if(isValidGasExecUrl(tUrl))rawStorageSet(ASSIGNED_WORKER_API_KEY,tUrl);
else nativeRemoveItem.call(localStorage,ASSIGNED_WORKER_API_KEY);
}else if(tUrl && isValidGasExecUrl(tUrl)){
rawStorageSet(ASSIGNED_WORKER_API_KEY,tUrl);
}
}else if(isFromLogin){
nativeRemoveItem.call(localStorage,ASSIGNED_WORKER_API_KEY);
}
}
function updateGroupNodesCache(nodesMapObj){
if(nodesMapObj && typeof nodesMapObj === 'object'){
syncServerNodeRoutingMeta({groupNodes:nodesMapObj},false);
}
}
function getWorkerUrlForGroupFromCache(groupName){
const cleanGrp = normalizePeaGroupName(groupName);
if(!cleanGrp)return '';
const map = readCachedGroupNodesMap();
const customUrl = String(map?.[cleanGrp]?.customWebAppUrl || '').trim();
return isValidGasExecUrl(customUrl)?customUrl:'';
}
function getApiUrlForGroup(groupName){
const cleanGrp = normalizePeaGroupName(groupName);
if(!cleanGrp)return getMasterCloudApiUrl();
const workerUrl = getWorkerUrlForGroupFromCache(cleanGrp);
if(workerUrl)return workerUrl;
const role =(rawStorageGet('elec_app_current_role')|| 'user').trim();
if(role !== 'admin' && cleanGrp === normalizePeaGroupName(getCurrentUserGroup())){
const assigned =(rawStorageGet(ASSIGNED_WORKER_API_KEY)|| '').trim();
if(isValidGasExecUrl(assigned))return assigned;
}
return getMasterCloudApiUrl();
}
function getActiveCloudApiUrl(forceMaster = false){
const masterUrl = getMasterCloudApiUrl();
if(forceMaster)return masterUrl;
if(rawStorageGet('elec_app_logged_in')=== 'true'){
const role =(rawStorageGet('elec_app_current_role')|| 'user').trim();
if(role !== 'admin'){
return getApiUrlForGroup(getCurrentUserGroup());
}
const adminSelGrp = normalizePeaGroupName(rawStorageGet('elec_app_current_group')|| '');
return adminSelGrp?getApiUrlForGroup(adminSelGrp):masterUrl;
}
if(recentLogoutAuthCache.workerUrl &&(Date.now()- recentLogoutAuthCache.ts < 5000)){
return recentLogoutAuthCache.workerUrl;
}
return masterUrl;
}
function isKnownPeaGasBaseUrl(urlOrBase){
const clean = String(urlOrBase || '').split('?')[0].trim();
if(!clean)return false;
if(knownSessionGasUrls.has(clean))return true;
if(clean === CLOUD_USER_API_URL.split('?')[0])return true;
if(clean === getMasterCloudApiUrl().split('?')[0])return true;
if(clean === getActiveCloudApiUrl(false).split('?')[0])return true;
const assigned =(rawStorageGet(ASSIGNED_WORKER_API_KEY)|| '').split('?')[0].trim();
if(assigned && clean === assigned){
knownSessionGasUrls.add(clean);
return true;
}
if(recentLogoutAuthCache.workerUrl && clean === recentLogoutAuthCache.workerUrl.split('?')[0].trim())return true;
const map = readCachedGroupNodesMap();
for(const v of Object.values(map ||{})){
if(v?.customWebAppUrl && String(v.customWebAppUrl).split('?')[0].trim()=== clean){
knownSessionGasUrls.add(clean);
return true;
}
}
return false;
}
function normalizePeaGroupName(rawGrp){
let g = String(rawGrp || '').replace(/[\r\n\t]+/g,' ').trim().replace(/\s+/g,' ');
if(!g || g.toLowerCase()=== 'admin' || g.toUpperCase()=== 'ALL' || g === '__ALL__' || g === '__ADMIN_ALL__')return '';
if(/[()[\]{}<>\\\/]/.test(g)|| /^\d+$/.test(g))return '';
g = g.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/,'$1.');
g = g.replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/,'$1.');
g = g.replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/,'$1.');
return g.length > 60?g.substring(0,60).trim():g.trim();
}
function stripPeaGroupSuffix(rawUsername){
return String(rawUsername || '').trim().replace(/\s+/g,' ').replace(/\s*(กฟ(?:[ก-ฮ]{1,2}\.|[สฟจตอยภผกนฉ]\.?).*)$/i,'').trim();
}
function getUserGroupName(username){
if(!username)return '';
const s = String(username).replace(/\([^)]*\)/g,' ').trim().replace(/\s+/g,' ');
if(!s || s.toLowerCase()=== 'admin')return '';
const peaMatch = s.match(/(กฟ(?:[ก-ฮ]{1,2}\.|[สฟจตอยภผกนฉ]\.?).*)$/);
if(peaMatch)return normalizePeaGroupName(peaMatch[1]);
const numGroupMatch = s.match(/^(\d{3,12})\s*([ก-๙a-zA-Z].*)$/);
if(numGroupMatch && !/^(?:นาย|นาง|น\.ส\.|นางสาว|คุณ|ช่าง)/.test(numGroupMatch[2])){
return normalizePeaGroupName(numGroupMatch[2]);
}
const parts = s.split(/\s+/);
if(parts.length > 1 && /^กฟ/.test(parts[parts.length - 1]))return normalizePeaGroupName(parts[parts.length - 1]);
return '';
}
function getUserBaseId(username){
if(!username)return '';
const s = String(username).replace(/\([^)]*\)/g,' ').trim().replace(/\s+/g,' ');
if(s.toLowerCase()=== 'admin')return 'admin';
const withoutPea = stripPeaGroupSuffix(s);
if(!withoutPea)return s.toLowerCase();
const numMatch = withoutPea.match(/^(\d{3,12})(?:\b|$)/);
if(numMatch)return numMatch[1].toLowerCase();
const stuckNumMatch = s.match(/^(\d{3,12})(?=[ก-๙a-zA-Z])/);
if(stuckNumMatch)return stuckNumMatch[1].toLowerCase();
return withoutPea.toLowerCase();
}
function numGroupMatchCheck(m){
return Boolean(m && !/^(?:นาย|นาง|น\.ส\.|นางสาว|คุณ|ช่าง)/.test(m[2]));
}
function normalizeUsernameFormat(rawUsername){
const s = String(rawUsername || '').trim().replace(/\s+/g,' ');
if(!s)return '';
if(s.toLowerCase()=== 'admin')return 'admin';
const peaMatch = s.match(/^(.*?)\s*(กฟ(?:[ก-ฮ]{1,2}\.|[สฟจตอยภผกนฉ]\.?).*)$/);
if(peaMatch){
const front = peaMatch[1].trim(),grp = normalizePeaGroupName(peaMatch[2]);
return(front && grp && front.toLowerCase()!== grp.toLowerCase())?`${front} ${grp}`:(front || grp || s);
}
const numMatch = s.match(/^(\d{3,12})\s*([ก-๙a-zA-Z].*)$/);
if(numGroupMatchCheck(numMatch)){
const grp = normalizePeaGroupName(numMatch[2]);
return grp?`${numMatch[1]} ${grp}`:s;
}
return s;
}
function isUsernameMatchingAccount(inputUser,accountUser){
if(!inputUser || !accountUser)return false;
const inTrim = String(inputUser).trim().replace(/\s+/g,' ').toLowerCase();
const accTrim = String(accountUser).trim().replace(/\s+/g,' ').toLowerCase();
if(inTrim === accTrim)return true;
const inBase = getUserBaseId(inputUser);
const accBase = getUserBaseId(accountUser);
if(!inBase || !accBase || inBase !== accBase)return false;
const inGroup = getUserGroupName(inputUser).toLowerCase();
const accGroup = getUserGroupName(accountUser).toLowerCase();
if(inGroup && accGroup && inGroup !== accGroup)return false;
return true;
}
function parseAccountRecord(rawAcc){
const rawRole = String(rawAcc?.role || 'user');
const parts = rawRole.split('::');
const normUser = normalizeUsernameFormat(rawAcc?.username || '');
const origToken = rawAcc?.sessionToken !== undefined?String(rawAcc.sessionToken):(parts[1]|| '');
const isLogged = rawStorageGet('elec_app_logged_in')=== 'true';
const isAdmin = isLogged &&(rawStorageGet('elec_app_current_role')|| '').trim()=== 'admin';
const curUser = isLogged?(rawStorageGet('elec_app_current_user')|| ''):'';
const localToken = isLogged?(rawStorageGet('elec_app_session_token')|| ''):'';
const isMe = Boolean(curUser && isUsernameMatchingAccount(curUser,normUser));
let effectiveToken = origToken;
if(isLogged){
if(isMe && localToken)effectiveToken = localToken;
else if(!isAdmin)effectiveToken = '';
}
return{
username:normUser,
password:String(rawAcc?.password || '').trim(),
role:parts[0]|| 'user',
sessionToken:effectiveToken,
displayName:rawAcc?.displayName !== undefined?String(rawAcc.displayName).trim():(parts[2]|| '').trim()
};
}
function sanitizeUserAccountsForStorage(accountsArr,explicitRoleOpt = undefined,ownPwdHashOpt = ''){
if(!Array.isArray(accountsArr))return[];
const isLogged = explicitRoleOpt !== 'guest' && rawStorageGet('elec_app_logged_in')=== 'true';
const effRole = explicitRoleOpt !== undefined
?explicitRoleOpt
:(isLogged?(rawStorageGet('elec_app_current_role')|| 'user').trim():'guest');
const curUser = isLogged?(rawStorageGet('elec_app_current_user')|| '').trim():'';
const localToken = isLogged?(rawStorageGet('elec_app_session_token')|| '').trim():'';
let prevCachedArr =[];
try{
const parsedPrev = JSON.parse(rawStorageGet('elec_user_accounts')|| '[]');
if(Array.isArray(parsedPrev))prevCachedArr = parsedPrev;
}catch(_e){}
const findPrevEarnedHash =(uNorm)=>{
const hit = prevCachedArr.find(p => p && isUsernameMatchingAccount(uNorm,p.username));
const prevPwd = String(hit?.password || '').trim();
return /^sha256[:$][0-9a-f]{64}$/i.test(prevPwd)?prevPwd:'';
};
return accountsArr.map(rawAcc =>{
const rawRoleStr = String(rawAcc?.role || 'user');
const hadPackedRole = rawRoleStr.includes('::');
const rawParts = rawRoleStr.split('::');
const baseRole = rawParts[0]|| 'user';
const origSessionToken = rawAcc?.sessionToken !== undefined?String(rawAcc.sessionToken):(rawParts[1]|| '');
const dispName = rawAcc?.displayName !== undefined?String(rawAcc.displayName).trim():(rawParts[2]|| '').trim();
const normUser = normalizeUsernameFormat(rawAcc?.username || '');
const prevEarnedHash = findPrevEarnedHash(normUser);
const rawPwd = String(rawAcc?.password || '').trim()|| prevEarnedHash;
const isMe = Boolean(curUser && isUsernameMatchingAccount(curUser,normUser));
if(effRole === 'admin'){
const keepToken = isMe?(localToken || origSessionToken):origSessionToken;
return{
...rawAcc,
username:normUser,
password:hashAccountPasswordIfPlainSync(rawPwd),
role:hadPackedRole?`${baseRole}::${keepToken}::${dispName}`:baseRole,
sessionToken:keepToken,
displayName:dispName
};
}
let safeOwnPwd = '';
if(isMe){
if(ownPwdHashOpt)safeOwnPwd = /^sha256[:$]/i.test(ownPwdHashOpt)?ownPwdHashOpt:`sha256:${ownPwdHashOpt}`;
else if(rawPwd)safeOwnPwd = hashAccountPasswordIfPlainSync(rawPwd);
else if(prevEarnedHash)safeOwnPwd = prevEarnedHash;
}else if(!isLogged && rawPwd){
safeOwnPwd = hashAccountPasswordIfPlainSync(rawPwd);
}else if(prevEarnedHash){
safeOwnPwd = prevEarnedHash;
}
const safeToken = isMe?localToken:'';
return{
username:normUser,
password:safeOwnPwd,
role:hadPackedRole?`${baseRole}::${safeToken}::${dispName}`:baseRole,
sessionToken:safeToken,
displayName:dispName
};
});
}
function getParsedUserAccounts(){
const rawStr = rawStorageGet('elec_user_accounts')|| '[]';
if(rawStr !== cachedAccountsStr){
cachedAccountsStr = rawStr;
try{
const arr = JSON.parse(rawStr);
if(Array.isArray(arr)){
let migratedAnyPlain = false;
const cleanedRaw = arr.map((item)=>{
if(item && typeof item === 'object' && item.password){
const p = String(item.password).trim();
const nextP = hashAccountPasswordIfPlainSync(p);
if(nextP !== p){
migratedAnyPlain = true;
return {...item,password:nextP};
}
}
return item;
});
if(migratedAnyPlain){
const nextJson = JSON.stringify(cleanedRaw);
rawStorageSet('elec_user_accounts',nextJson);
cachedAccountsStr = nextJson;
}
cachedParsedAccounts = cleanedRaw.map(parseAccountRecord);
}else{
cachedParsedAccounts =[];
}
}catch(e){cachedParsedAccounts =[];}
}
return cachedParsedAccounts;
}
function formatTechDisplayName(rawNameOrList){
if(!rawNameOrList || rawNameOrList === '-')return '-';
const str = String(rawNameOrList).replace(/::+/g,' ').replace(/\s+/g,' ').trim();
if(str.includes(','))return str.split(',').map(s => formatTechDisplayName(s.trim())).join(', ');
const matched = getParsedUserAccounts().find(a => isUsernameMatchingAccount(str,a.username));
if(matched && matched.displayName){
const grp = getUserGroupName(matched.username)|| getUserGroupName(str);
return(grp && !matched.displayName.includes(grp))?`${matched.displayName} ${grp}`:matched.displayName;
}
return str;
}
function isSameTechPerson(nameA,nameB){
if(!nameA || !nameB)return false;
if(isUsernameMatchingAccount(nameA,nameB))return true;
const dA = formatTechDisplayName(nameA).toLowerCase().replace(/\s+/g,'');
const dB = formatTechDisplayName(nameB).toLowerCase().replace(/\s+/g,'');
return Boolean(dA && dB && dA === dB);
}
function getValidSystemGroupsSet(){
const set = new Set();
getParsedUserAccounts().forEach(a =>{const g = getUserGroupName(a.username);if(g)set.add(g);});
const nodes = readCachedGroupNodesMap();
Object.keys(nodes ||{}).forEach(g =>{const ng = normalizePeaGroupName(g);if(ng)set.add(ng);});
return set;
}
function getCurrentUserGroup(){
const curUser = rawStorageGet('elec_app_current_user')|| '';
const role =(rawStorageGet('elec_app_current_role')|| 'user').trim();
if(role === 'admin'){
return normalizePeaGroupName(rawStorageGet('elec_app_current_group')|| '');
}
const direct = getUserGroupName(curUser);
if(direct)return direct;
const saved = normalizePeaGroupName(rawStorageGet('elec_app_current_group')|| '');
if(saved)return saved;
const baseId = getUserBaseId(curUser);
const matched = getParsedUserAccounts().find(a => isUsernameMatchingAccount(curUser,a.username)||(baseId && getUserBaseId(a.username)=== baseId));
const fromAcc = matched?getUserGroupName(matched.username):'';
if(fromAcc)return fromAcc;
const lastGrp = normalizePeaGroupName(rawStorageGet(LAST_GROUP_SESSION_KEY)|| '');
if(lastGrp && lastGrp !== '__ADMIN_ALL__')return lastGrp;
const validGroups = Array.from(getValidSystemGroupsSet());
return validGroups.length === 1?validGroups[0]:'กฟส.บึง';
}
function getJobGroupName(job){
if(!job)return 'กฟส.บึง';
const validGroups = getValidSystemGroupsSet();
if(job.ownerGroup && String(job.ownerGroup).trim()!== ''){
const og = normalizePeaGroupName(job.ownerGroup);
if(og &&(validGroups.size === 0 || validGroups.has(og)|| /^กฟ/.test(og)))return og;
}
const accounts = getParsedUserAccounts();
for(const c of[job.ownerUser,job.techNav?.techName,job.techReport?.inspector].filter(Boolean)){
const g = getUserGroupName(c);
if(g &&(validGroups.size === 0 || validGroups.has(g)|| /^กฟ/.test(g)))return g;
const cBase = getUserBaseId(c);
if(cBase){
const acc = accounts.find(a => isUsernameMatchingAccount(c,a.username)|| getUserBaseId(a.username)=== cBase);
if(acc && getUserGroupName(acc.username))return getUserGroupName(acc.username);
}
}
return 'กฟส.บึง';
}
const CLIENT_SESSION_SIG_KEY = 'elec_app_session_sig_v1';
const CLIENT_SESSION_PEPPER_KEY = 'elec_app_sec_pepper_v1';
const CLIENT_AUTH_GUARD_KEY = 'elec_app_sec_guard_v1';
const WEAK_PASSWORD_BLOCKLIST = new Set([
'123456','1234567','12345678','123456789','1234567890',
'111111','000000','654321','password','qwerty','abcdef','admin123','pea1234'
]);
const outboundAuthTsWindow =[];
let lockoutTickerTimerId = null;

function getOrCreateClientSessionPepper(){
let p = String(rawStorageGet(CLIENT_SESSION_PEPPER_KEY)|| '').trim();
if(p && p.length >= 32)return p;
const rnd = new Uint8Array(24);
if(typeof crypto !== 'undefined' && crypto.getRandomValues)crypto.getRandomValues(rnd);
else for(let i = 0;i < rnd.length;i++)rnd[i]= Math.floor(Math.random()* 256);
p = bytesToHexCore(rnd);
rawStorageSet(CLIENT_SESSION_PEPPER_KEY,p);
return p;
}
function computeClientSessionSealSync(username,role,token){
const baseU = String(getUserBaseId(username || '')|| String(username || '').trim().toLowerCase());
const cleanR = String(role || 'user').split('::')[0].trim().toLowerCase();
const cleanT = String(token || '').trim();
const key = `PEA_SESS_SEAL_V337|${getOrCreateClientSessionPepper()}`;
const msg = `${baseU}|${cleanR}|${cleanT}`;
return bytesToHexCore(hmacSha256BytesCore(key,msg));
}
function sealCurrentClientSession(userOpt,roleOpt,tokenOpt){
const u = userOpt !== undefined?userOpt:(rawStorageGet('elec_app_current_user')|| '');
const r = roleOpt !== undefined?roleOpt:(rawStorageGet('elec_app_current_role')|| 'user');
const t = tokenOpt !== undefined?tokenOpt:(rawStorageGet('elec_app_session_token')|| '');
if(!u && rawStorageGet('elec_app_logged_in')!== 'true')return '';
const sig = computeClientSessionSealSync(u,r,t);
rawStorageSet(CLIENT_SESSION_SIG_KEY,sig);
return sig;
}
function clearClientSessionSeal(){
try{nativeRemoveItem.call(localStorage,CLIENT_SESSION_SIG_KEY);}catch(_e){}
}
function verifyClientSessionIntegrity(){
if(rawStorageGet('elec_app_logged_in')!== 'true')return false;
const curU = String(rawStorageGet('elec_app_current_user')|| '').trim();
const curR = String(rawStorageGet('elec_app_current_role')|| 'user').split('::')[0].trim();
const curT = String(rawStorageGet('elec_app_session_token')|| '').trim();
const storedSig = String(rawStorageGet(CLIENT_SESSION_SIG_KEY)|| '').trim();
if(storedSig){
const expected = computeClientSessionSealSync(curU,curR,curT);
if(storedSig !== expected){
['elec_app_logged_in','elec_app_current_user','elec_app_current_group','elec_app_current_role','elec_app_session_token',CLIENT_SESSION_SIG_KEY].forEach(k =>{
try{nativeRemoveItem.call(localStorage,k);}catch(_e){}
});
try{if(typeof refreshLoginApiBadgeIndicators === 'function')refreshLoginApiBadgeIndicators();}catch(_e){}
if(typeof showToast === 'function'){
showToast('🛡️ ตรวจพบการดัดแปลงสิทธิ์เซสชันในเบราว์เซอร์ ระบบล็อกอัตโนมัติ กรุณาเข้าสู่ระบบใหม่');
}
return false;
}
return true;
}
if(curR === 'admin' && curU){
const parsedList = getParsedUserAccounts();
if(Array.isArray(parsedList)&& parsedList.length > 0){
const matched = parsedList.find(a => isUsernameMatchingAccount(curU,a.username));
if(matched){
const actualRole = String(matched.role || 'user').split('::')[0].trim();
if(actualRole && actualRole !== 'admin'){
rawStorageSet('elec_app_current_role',actualRole);
sealCurrentClientSession(curU,actualRole,curT);
return true;
}
}
}
}
return true;
}
function hasDangerousProtoKeys(val,depth = 0){
if(!val || typeof val !== 'object' || depth > 8)return false;
if(Array.isArray(val)){
for(let i = 0;i < val.length;i++){
if(hasDangerousProtoKeys(val[i],depth + 1))return true;
}
return false;
}
const ownKeys = Object.getOwnPropertyNames(val);
for(let i = 0;i < ownKeys.length;i++){
const k = ownKeys[i];
if(k === '__proto__' || k === 'constructor' || k === 'prototype')return true;
if(hasDangerousProtoKeys(val[k],depth + 1))return true;
}
return false;
}
function checkOutboundAuthFloodLimit(actionName = 'auth'){
const now = Date.now();
while(outboundAuthTsWindow.length > 0 && now - outboundAuthTsWindow[0]> 30000){
outboundAuthTsWindow.shift();
}
if(outboundAuthTsWindow.length >= 15){
const waitSec = Math.max(1,Math.ceil((30000 -(now - outboundAuthTsWindow[0]))/ 1000));
return{allowed:false,waitSec,action:actionName};
}
outboundAuthTsWindow.push(now);
return{allowed:true,waitSec:0,action:actionName};
}
function readAuthGuardMapSafe(){
try{
const raw = rawStorageGet(CLIENT_AUTH_GUARD_KEY);
const obj = raw?JSON.parse(raw):{};
return(obj && typeof obj === 'object' && !Array.isArray(obj))?obj:{};
}catch(_e){
return{};
}
}
function getAuthLockoutState(scope = 'login'){
const key = String(scope || 'login').trim();
const map = readAuthGuardMapSafe();
const rec = map[key];
if(!rec || typeof rec !== 'object')return{locked:false,waitSec:0,fails:0};
const now = Date.now();
const lastFailAt = Number(rec.lastFailAt || 0);
if(lastFailAt > 0 && now - lastFailAt > 15 * 60 * 1000){
delete map[key];
rawStorageSet(CLIENT_AUTH_GUARD_KEY,JSON.stringify(map));
return{locked:false,waitSec:0,fails:0};
}
const lockedUntil = Number(rec.lockedUntil || 0);
const fails = Math.max(0,parseInt(rec.fails || 0,10)|| 0);
if(lockedUntil > now){
return{locked:true,waitSec:Math.max(1,Math.ceil((lockedUntil - now)/ 1000)),fails,lockedUntil};
}
return{locked:false,waitSec:0,fails};
}
function recordAuthAttemptFailure(scope = 'login',serverRateLimited = false){
const key = String(scope || 'login').trim();
const map = readAuthGuardMapSafe();
const now = Date.now();
const prev = map[key]&& typeof map[key]=== 'object'?map[key]:{fails:0,lastFailAt:0,lockedUntil:0};
const expired = prev.lastFailAt &&(now - Number(prev.lastFailAt)> 15 * 60 * 1000);
const nextFails =(expired?0:Math.max(0,parseInt(prev.fails || 0,10)|| 0))+ 1;
let lockSec = 0;
if(serverRateLimited){
lockSec = 300;
}else if(nextFails === 3){
lockSec = 5;
}else if(nextFails === 4){
lockSec = 15;
}else if(nextFails === 5){
lockSec = 60;
}else if(nextFails >= 6){
lockSec = 300;
}
const lockedUntil = lockSec > 0?Math.max(Number(prev.lockedUntil || 0),now + lockSec * 1000):0;
map[key]={fails:nextFails,lastFailAt:now,lockedUntil};
rawStorageSet(CLIENT_AUTH_GUARD_KEY,JSON.stringify(map));
syncLoginSecurityLockoutBanner();
return getAuthLockoutState(key);
}
function clearAuthAttemptFailures(scope = 'login'){
const key = String(scope || 'login').trim();
const map = readAuthGuardMapSafe();
if(map[key]){
delete map[key];
rawStorageSet(CLIENT_AUTH_GUARD_KEY,JSON.stringify(map));
}
syncLoginSecurityLockoutBanner();
}
function syncLoginSecurityLockoutBanner(){
if(typeof document === 'undefined')return;
const st = getAuthLockoutState('login');
['mainLoginSecLockoutBox','techLoginSecLockoutBox'].forEach(id =>{
const el = document.getElementById(id);
if(!el)return;
if(st.locked && st.waitSec > 0){
el.textContent = `🛡️ ระบบป้องกันการสุ่มรหัสผ่านทำงาน: กรุณารออีก ${st.waitSec} วินาที (รหัสผิด ${st.fails} ครั้ง)`;
el.classList.remove('hidden');
}else{
el.textContent = '';
el.classList.add('hidden');
}
});
if(st.locked && st.waitSec > 0){
if(!lockoutTickerTimerId){
lockoutTickerTimerId = setInterval(()=>{
const cur = getAuthLockoutState('login');
syncLoginSecurityLockoutBanner();
if(!cur.locked && lockoutTickerTimerId){
clearInterval(lockoutTickerTimerId);
lockoutTickerTimerId = null;
}
},1000);
}
}else if(lockoutTickerTimerId){
clearInterval(lockoutTickerTimerId);
lockoutTickerTimerId = null;
}
}

function isCurrentUserAdmin(){
if(!verifyClientSessionIntegrity())return false;
return rawStorageGet('elec_app_logged_in')=== 'true' &&(rawStorageGet('elec_app_current_role')|| '').trim()=== 'admin';
}
function isViewerRole(){
if(!verifyClientSessionIntegrity())return false;
return rawStorageGet('elec_app_logged_in')=== 'true' &&(rawStorageGet('elec_app_current_role')|| '').trim()=== 'viewer';
}
function canCurrentUserEditScada(){
if(!verifyClientSessionIntegrity())return false;
if(rawStorageGet('elec_app_logged_in')!== 'true')return false;
const r =(rawStorageGet('elec_app_current_role')|| '').trim();
return r === 'admin' || r === 'user';
}
function canCurrentUserSeeJob(job){
if((rawStorageGet('elec_app_current_role')|| 'user')=== 'admin'){
const selGrp = normalizePeaGroupName(rawStorageGet('elec_app_current_group')|| '');
if(!selGrp)return true;
return selGrp === normalizePeaGroupName(getJobGroupName(job)|| 'กฟส.บึง');
}
const myGrp = normalizePeaGroupName(getCurrentUserGroup()|| 'กฟส.บึง');
return myGrp === normalizePeaGroupName(getJobGroupName(job)|| 'กฟส.บึง');
}
function runWithGroupViewFilter(fn,context,args){
isGroupViewFilterActive = true;
try{return fn.apply(context,args ||[]);}finally{isGroupViewFilterActive = false;}
}
function escapeHtmlStr(str){
return String(str??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function hexToClosestPinColorKey(hexStr){
const s = String(hexStr || '').trim();
if(!/^#[0-9A-Fa-f]{6}$/.test(s))return 'green';
const r = parseInt(s.slice(1,3),16),g = parseInt(s.slice(3,5),16),b = parseInt(s.slice(5,7),16);
let best = 'green',minD = Infinity;
THEME_RGB_LIST.forEach(t =>{const d =(r - t.r)** 2 +(g - t.g)** 2 +(b - t.b)** 2;if(d < minD){minD = d;best = t.key;}});
return best;
}
function showToast(msg){
let t = document.getElementById('toast');
if(!t && typeof document !== 'undefined' && document.body && typeof document.createElement === 'function'){
t = document.createElement('div');
t.id = 'toast';
t.setAttribute('role','status');
t.setAttribute('aria-live','polite');
t.className = 'no-print fixed bottom-5 left-1/2 -translate-x-1/2 bg-slate-900 text-white px-5 py-2.5 rounded-xl shadow-2xl opacity-0 pointer-events-none transition-opacity text-xs z-[1500]';
document.body.appendChild(t);
}
if(!t)return;
t.textContent = msg;t.classList.remove('opacity-0');t.classList.add('opacity-100');
clearTimeout(t.__hideTimer);
t.__hideTimer = setTimeout(()=>{t.classList.remove('opacity-100');t.classList.add('opacity-0');},2500);
}
function showCustomAlert(message,title = '⚡ แจ้งเตือนระบบ'){
let modal = document.getElementById('customAlertModal');
if(!modal){
modal = document.createElement('div');modal.id = 'customAlertModal';
modal.className = 'fixed inset-0 z-[1480] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 transition-opacity';
modal.innerHTML = `<div class="bg-slate-800 text-white rounded-3xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-slate-700"><h3 id="customAlertTitle" class="text-lg font-bold text-amber-400"></h3><p id="customAlertMessage" class="text-sm text-slate-200 leading-relaxed whitespace-pre-line"></p><div class="flex justify-end pt-2"><button type="button" onclick="document.getElementById('customAlertModal').classList.add('hidden')" class="bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm px-5 py-2 rounded-xl shadow transition">ตกลง</button></div></div>`;
document.body.appendChild(modal);
}
const titleEl = document.getElementById('customAlertTitle');
const msgEl = document.getElementById('customAlertMessage');
if(titleEl)titleEl.textContent = title;
if(msgEl)msgEl.textContent = message;
modal.classList.remove('hidden');
}
window.alert =(msg)=> showCustomAlert(msg,'⚡ แจ้งเตือนระบบ');
function showCustomConfirm(message,onConfirm,title = '⚡ ยืนยันการทำรายการ'){
if(typeof window.__customConfirmInterceptor === 'function' && window.__customConfirmInterceptor(message,onConfirm,title))return;
let modal = document.getElementById('customConfirmModal');
if(!modal){
modal = document.createElement('div');modal.id = 'customConfirmModal';
modal.className = 'fixed inset-0 z-[1480] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 transition-opacity';
modal.innerHTML = `<div class="bg-slate-800 text-white rounded-3xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-slate-700"><h3 id="customConfirmTitle" class="text-lg font-bold text-amber-400"></h3><p id="customConfirmMessage" class="text-sm text-slate-200 leading-relaxed whitespace-pre-line"></p><div class="flex justify-end gap-2 pt-2"><button type="button" onclick="document.getElementById('customConfirmModal').classList.add('hidden')" class="text-slate-300 hover:text-white font-semibold text-sm px-4 py-2 rounded-xl hover:bg-slate-700/50 transition">ยกเลิก</button><button type="button" id="customConfirmOkBtn" class="bg-rose-500 hover:bg-rose-600 text-white font-bold text-sm px-5 py-2 rounded-xl shadow transition">ตกลง</button></div></div>`;
document.body.appendChild(modal);
}
document.getElementById('customConfirmTitle').textContent = title;
document.getElementById('customConfirmMessage').textContent = message;
document.getElementById('customConfirmOkBtn').onclick = function(){modal.classList.add('hidden');unlockCloudWrite(20000);if(typeof onConfirm === 'function')onConfirm();};
modal.classList.remove('hidden');
}
function showCustomPrompt(message,defaultValue = '',onConfirm,title = '✏️ แก้ไขข้อมูล'){
let modal = document.getElementById('customPromptModal');
if(!modal){
modal = document.createElement('div');modal.id = 'customPromptModal';
modal.className = 'fixed inset-0 z-[1480] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 transition-opacity';
modal.innerHTML = `<div class="bg-slate-800 text-white rounded-3xl shadow-2xl w-full max-w-sm p-6 space-y-4 border border-slate-700"><h3 id="customPromptTitle" class="text-lg font-bold text-amber-400"></h3><p id="customPromptMessage" class="text-sm text-slate-200 leading-relaxed"></p><input type="text" id="customPromptInput" class="w-full px-3.5 py-2 text-slate-800 font-medium rounded-xl text-sm bg-white focus:outline-none"><div class="flex justify-end gap-2 pt-2"><button type="button" onclick="document.getElementById('customPromptModal').classList.add('hidden')" class="text-slate-300 hover:text-white font-semibold text-sm px-4 py-2 rounded-xl hover:bg-slate-700/50 transition">ยกเลิก</button><button type="button" id="customPromptOkBtn" class="bg-blue-500 hover:bg-blue-600 text-white font-bold text-sm px-5 py-2 rounded-xl shadow transition">บันทึก</button></div></div>`;
document.body.appendChild(modal);
}
document.getElementById('customPromptTitle').textContent = title;
document.getElementById('customPromptMessage').textContent = message;
const inp = document.getElementById('customPromptInput');inp.value = defaultValue;
const submit =()=>{modal.classList.add('hidden');unlockCloudWrite(20000);if(typeof onConfirm === 'function')onConfirm(inp.value);};
document.getElementById('customPromptOkBtn').onclick = submit;
inp.onkeydown =(e)=>{if(e.key === 'Enter' && !e.isComposing){e.preventDefault();submit();}};
modal.classList.remove('hidden');setTimeout(()=> inp.focus(),50);
}
function fallbackCopy(text,successMsg){
const ta = document.createElement('textarea');ta.value = text;ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
document.body.appendChild(ta);ta.focus();ta.select();
try{document.execCommand('copy');showToast(successMsg);}catch(e){showToast('⚠️ คัดลอกไม่สำเร็จ');}
document.body.removeChild(ta);
}
function copyTextToClipboard(text,successMsg = '📋 คัดลอกข้อความสำเร็จ!'){
if(navigator.clipboard && window.isSecureContext)navigator.clipboard.writeText(text).then(()=> showToast(successMsg)).catch(()=> fallbackCopy(text,successMsg));
else fallbackCopy(text,successMsg);
}
let coreXlsxLoadingPromise = null;
function ensureXlsxLibraryLoaded(){
if(typeof XLSX !== 'undefined')return Promise.resolve(true);
if(coreXlsxLoadingPromise)return coreXlsxLoadingPromise;
const tryLoad =(url)=> new Promise((resolve)=>{
const s = document.createElement('script');
const timer = setTimeout(()=>{s.onload = s.onerror = null;resolve(false);},8000);
s.src = url;s.async = true;
s.onload =()=>{clearTimeout(timer);resolve(typeof XLSX !== 'undefined');};
s.onerror =()=>{clearTimeout(timer);resolve(false);};
document.head.appendChild(s);
});
coreXlsxLoadingPromise =(async()=>{
if(await tryLoad('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'))return true;
if(await tryLoad('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'))return true;
coreXlsxLoadingPromise = null;
return false;
})();
return coreXlsxLoadingPromise;
}
function sanitizeCsvFormulaText(val){
const raw = String(val??'');
if(!raw)return '';
if(/^[\t\r]/.test(raw))return "'" + raw;
const trimmed = raw.trimStart();
if(!trimmed || trimmed === '-')return raw;
if(/^[=+\-@]/.test(trimmed)){
if(/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(trimmed))return raw;
return "'" + raw;
}
return raw;
}
function escapeCsvCellSafe(val){
return `"${sanitizeCsvFormulaText(val).replace(/"/g,'""')}"`;
}
function downloadCsvFallback(headers,rows,filename){
const csv = '\uFEFF' +[headers.map(escapeCsvCellSafe).join(','),...rows.map(r => r.map(escapeCsvCellSafe).join(','))].join('\r\n');
const blobUrl = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
const link = document.createElement('a');link.href = blobUrl;
link.download = String(filename || 'export.csv').replace(/\.xlsx?$/i,'.csv');
document.body.appendChild(link);link.click();link.remove();
setTimeout(()=>{try{URL.revokeObjectURL(blobUrl);}catch(e){}},5000);
}
function isAutoGeneratedFakeClosure(rep){
if(!rep)return false;
if(rep.realCause === 'ปิดงานโดยผู้ใช้งานทั่วไป' && rep.actionTaken === 'ดำเนินการเสร็จสิ้นจากระบบหลัก')return true;
return rep.status === 'แก้ไขเสร็จสิ้น (ปิดงานแล้ว)' || rep.updatedAt === '1970-01-01T00:00:00.000Z';
}
function parseThaiOrIsoDateMs(rawVal){
if(!rawVal || rawVal === true)return 0;
if(typeof rawVal === 'number')return isNaN(rawVal)?0:rawVal;
const s = String(rawVal).trim();
if(!s || s === '-')return 0;
if(/^\d{10,15}$/.test(s)){
const numTs = s.length === 10?Number(s)* 1000:Number(s);
return(!isNaN(numTs)&& numTs > 0)?numTs:0;
}
const th = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4}|\d{2})(?!\d)(?:[,\s|\-]+(?:เวลา\s*)?(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2})(?:\.(\d+))?)?)?/);
if(th){
let d = parseInt(th[1],10)|| 1;
let m = parseInt(th[2],10)|| 1;
if(m > 12 && d <= 12){const tmp = d;d = m;m = tmp;}
let yr = parseInt(th[3],10)||(new Date().getFullYear()+ 543);
if(yr < 100)yr +=(yr >= 45?1957:2000);
else if(yr > 2400)yr -= 543;
let hr = parseInt(th[4]|| '0',10);
if(/\bPM\b/i.test(s)&& hr < 12)hr += 12;
else if(/\bAM\b/i.test(s)&& hr === 12)hr = 0;
const msSub = th[7]?parseInt((th[7]+ '00').substring(0,3),10):0;
const ms = Date.UTC(
yr,m - 1,d,
hr,parseInt(th[5]|| '0',10),parseInt(th[6]|| '0',10),msSub || 0
)-(7 * 3600 * 1000);
if(!isNaN(ms)&& ms > 0)return ms;
}
const isoNoTz = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2})(?:\.(\d{1,3}))?)?)?$/);
if(isoNoTz){
let yr2 = parseInt(isoNoTz[1],10);
if(yr2 > 2400)yr2 -= 543;
const msSub2 = isoNoTz[7]?parseInt((isoNoTz[7]+ '00').substring(0,3),10):0;
const ms2 = Date.UTC(
yr2,(parseInt(isoNoTz[2],10)|| 1)- 1,parseInt(isoNoTz[3],10)|| 1,
parseInt(isoNoTz[4]|| '0',10),parseInt(isoNoTz[5]|| '0',10),parseInt(isoNoTz[6]|| '0',10),msSub2 || 0
)-(7 * 3600 * 1000);
if(!isNaN(ms2)&& ms2 > 0)return ms2;
}
const t = new Date(s).getTime();
return isNaN(t)?0:t;
}
function parseJobTimeMs(item){
if(!item)return 0;
if(item.createdAtMs && Number(item.createdAtMs)> 0)return Number(item.createdAtMs);
if(item.timestamp){const t = parseThaiOrIsoDateMs(item.timestamp);if(t > 0)return t;}
if(item.dateTimeSaved){const d = parseThaiOrIsoDateMs(item.dateTimeSaved);if(d > 0)return d;}
return 0;
}
function isJobCompletedShared(item,closedRegOpt = null){
if(!item || typeof item !== 'object' || item.jobType === 'tech_loc' || item.dateTimeSaved === 'TECH_LOC_REGISTRY'){
return false;
}
const rk = item.jobType === 'fault'?(item.timestamp || ''):(item.dateTimeSaved || item.timestamp || '');
const directRep =(item.techReport && !isAutoGeneratedFakeClosure(item.techReport))?item.techReport:null;
const regRep =(!directRep && rk && closedRegOpt && closedRegOpt[rk]&& !isAutoGeneratedFakeClosure(closedRegOpt[rk]))
?closedRegOpt[rk]
:null;
const rep = directRep || regRep;
const reopenMs = parseThaiOrIsoDateMs(item.reopenedAt);
if(reopenMs > 0){
const repMs = rep?parseThaiOrIsoDateMs(rep.updatedAt):0;
if(!rep || repMs <= 0 || reopenMs > repMs)return false;
}
if(rep && String(rep.status || '').includes('เสร็จสิ้น'))return true;
if(!reopenMs && typeof item.formattedText === 'string' &&
item.formattedText.includes('--- 🛠️ ผลตรวจสอบหน้างาน ---')&&
item.formattedText.includes('เสร็จสิ้น')){
return true;
}
return false;
}
function isExpiredOutageJob(item,isFaultJob = false,closedRegOpt = null){
if(!item || isFaultJob || item.jobType === 'fault' || item.jobType === 'tech_loc')return false;
if(!isJobCompletedShared(item,closedRegOpt))return false;
const ms = parseJobTimeMs(item);
return ms > 0 &&(Date.now()- ms > MAX_OUTAGE_RETENTION_MS);
}
function capJobsListPreservePending(jobsArr,isFaultJob = false,closedRegOpt = null,maxCap = MAX_JOBS_PER_TYPE){
if(!Array.isArray(jobsArr))return[];
const effClosed = closedRegOpt || JSON.parse(rawStorageGet('elec_closed_jobs_registry')|| '{}');
const pending =[];
const completed =[];
jobsArr.forEach(it =>{
if(!it || isExpiredOutageJob(it,isFaultJob,effClosed))return;
const tagged = isFaultJob?{...it,jobType:'fault'}:it;
if(isJobCompletedShared(tagged,effClosed))completed.push(it);
else pending.push(it);
});
const byNewest =(a,b)=> parseJobTimeMs(b)- parseJobTimeMs(a);
pending.sort(byNewest);
completed.sort(byNewest);
const remainSlots = Math.max(0,(Number(maxCap)|| MAX_JOBS_PER_TYPE)- pending.length);
const combined = pending.concat(completed.slice(0,remainSlots));
combined.sort(byNewest);
return combined;
}
function makeScopedJobSigKey(groupName,isFault,rawKey){
if(!rawKey)return '';
const cleanGrp = normalizePeaGroupName(groupName || 'กฟส.บึง')|| 'กฟส.บึง';
return `${cleanGrp}::${isFault?'F_':'O_'}${rawKey}`;
}
function getEffectiveResetCutoffForType(resetMetaObj,isFault){
if(!resetMetaObj || typeof resetMetaObj !== 'object')return 0;
const specificMs = Number(isFault?resetMetaObj.lastFaultResetAtMs:resetMetaObj.lastOutageResetAtMs)|| 0;
const legacyMs = Number(resetMetaObj.lastResetAtMs || 0);
const legacyScope = String(resetMetaObj.lastScope || 'all').toLowerCase();
const legacyApplies = legacyMs > 0 &&(legacyScope === 'all' ||(isFault?legacyScope === 'fault':legacyScope === 'outage'));
return Math.max(specificMs,legacyApplies?legacyMs:0);
}
function mergeJobResetMetaRecord(oldMeta,incMeta,metaGroup){
const cleanGrp = normalizePeaGroupName(metaGroup || incMeta?.group || oldMeta?.group || 'กฟส.บึง')|| 'กฟส.บึง';
if(!oldMeta || typeof oldMeta !== 'object'){
const initCopy ={...(incMeta ||{}),isSystemRegistry:true,group:cleanGrp};
initCopy.lastOutageResetAtMs = getEffectiveResetCutoffForType(initCopy,false);
initCopy.lastFaultResetAtMs = getEffectiveResetCutoffForType(initCopy,true);
return initCopy;
}
if(!incMeta || typeof incMeta !== 'object'){
const keepCopy ={...oldMeta,isSystemRegistry:true,group:cleanGrp};
keepCopy.lastOutageResetAtMs = getEffectiveResetCutoffForType(keepCopy,false);
keepCopy.lastFaultResetAtMs = getEffectiveResetCutoffForType(keepCopy,true);
return keepCopy;
}
const oldRst = Number(oldMeta.lastResetAtMs || parseThaiOrIsoDateMs(oldMeta.updatedAt)|| 0);
const incRst = Number(incMeta.lastResetAtMs || parseThaiOrIsoDateMs(incMeta.updatedAt)|| 0);
const maxOutageMs = Math.max(getEffectiveResetCutoffForType(oldMeta,false),getEffectiveResetCutoffForType(incMeta,false));
const maxFaultMs = Math.max(getEffectiveResetCutoffForType(oldMeta,true),getEffectiveResetCutoffForType(incMeta,true));
const winner =(incRst >= oldRst)?{...oldMeta,...incMeta}:{...incMeta,...oldMeta};
winner.lastResetAtMs = Math.max(oldRst,incRst,maxOutageMs,maxFaultMs);
winner.lastOutageResetAtMs = maxOutageMs;
winner.lastFaultResetAtMs = maxFaultMs;
winner.isSystemRegistry = true;
winner.group = cleanGrp;
return winner;
}
function applyJobResetMetaToLocalStorage(resetMetaObj){
if(!resetMetaObj || typeof resetMetaObj !== 'object')return false;
const outageCutoffMs = getEffectiveResetCutoffForType(resetMetaObj,false);
const faultCutoffMs = getEffectiveResetCutoffForType(resetMetaObj,true);
if(outageCutoffMs <= 0 && faultCutoffMs <= 0)return false;
const targetGrp = normalizePeaGroupName(resetMetaObj.group || getCurrentUserGroup()|| 'กฟส.บึง')|| 'กฟส.บึง';
let closedReg ={};
try{closedReg = JSON.parse(rawStorageGet('elec_closed_jobs_registry')|| '{}')||{};}catch(e){}
let outChanged = false;
let fltChanged = false;
let closedChanged = false;
const survivingJobKeys = new Set();
const sweepStorageKey =(sk,isFault)=>{
let arr =[];
try{arr = JSON.parse(rawStorageGet(sk)|| '[]');}catch(e){return false;}
if(!Array.isArray(arr)|| !arr.length)return false;
const typeCutoffMs = isFault?faultCutoffMs:outageCutoffMs;
if(typeCutoffMs <= 0){
arr.forEach(it =>{
const rk = isFault?it?.timestamp:it?.dateTimeSaved;
if(rk)survivingJobKeys.add(rk);
});
return false;
}
const kept = arr.filter(it =>{
if(!it)return false;
const rk = isFault?it.timestamp:it.dateTimeSaved;
const itemGrp = normalizePeaGroupName(getJobGroupName(it)|| 'กฟส.บึง')|| 'กฟส.บึง';
if(itemGrp !== targetGrp){
if(rk)survivingJobKeys.add(rk);
return true;
}
const checkObj = isFault?{...it,jobType:'fault'}:it;
if(!isJobCompletedShared(checkObj,closedReg)){
if(rk)survivingJobKeys.add(rk);
return true;
}
const rep = it.techReport ||(rk?closedReg[rk]:null);
const latestTouchMs = Math.max(
parseJobTimeMs(it),
parseThaiOrIsoDateMs(it.editedAt),
parseThaiOrIsoDateMs(it.reopenedAt),
parseThaiOrIsoDateMs(rep?.updatedAt),
Number(it.restoredAtMs || 0)
);
if(latestTouchMs > 0 && latestTouchMs <(typeCutoffMs - 1500)){
if(rk && closedReg[rk]){
delete closedReg[rk];
closedChanged = true;
}
mqttSentJobSigMap.delete(makeScopedJobSigKey(itemGrp,isFault,rk));
return false;
}
if(rk)survivingJobKeys.add(rk);
return true;
});
if(kept.length !== arr.length){
rawStorageSet(sk,JSON.stringify(kept));
return true;
}
return false;
};
outChanged = sweepStorageKey('elecReportsComplete_all',false);
fltChanged = sweepStorageKey('fault_reports_all',true);
Object.keys(closedReg).forEach(ck =>{
if(survivingJobKeys.has(ck))return;
const entry = closedReg[ck];
const entryGrp = normalizePeaGroupName(entry?.ownerGroup || getUserGroupName(entry?.inspector || '')|| '');
if(isCurrentUserAdmin()){
if(!entryGrp || entryGrp !== targetGrp)return;
}else if(entryGrp && entryGrp !== targetGrp){
return;
}
const isFKey = entry?.jobType?entry.jobType === 'fault':/^\d{4}-\d{2}-\d{2}T/.test(ck);
const ckCutoffMs = isFKey?faultCutoffMs:outageCutoffMs;
if(ckCutoffMs <= 0)return;
const repMs = parseThaiOrIsoDateMs(entry?.updatedAt);
if(repMs > 0 && repMs <(ckCutoffMs - 1500)){
delete closedReg[ck];
closedChanged = true;
}
});
if(closedChanged){
rawStorageSet('elec_closed_jobs_registry',JSON.stringify(pruneClosedRegistryMap(closedReg)));
}
if(outChanged || fltChanged || closedChanged){
invalidateSheetCaches();
if(outChanged)scheduleRealtimeRefresh('elecReportsComplete_all');
if(fltChanged)scheduleRealtimeRefresh('fault_reports_all');
if(closedChanged)scheduleRealtimeRefresh('elec_closed_jobs_registry');
return true;
}
return false;
}
function getBranchJobResetMeta(groupNameOpt){
const grp = normalizePeaGroupName(groupNameOpt || getCurrentUserGroup()|| 'กฟส.บึง')|| 'กฟส.บึง';
const locMap = getTechLocationsMap();
return locMap[JOB_RESET_META_PREFIX + grp]|| null;
}
function seedMqttPinBaseline(pinsArr){
if(!Array.isArray(pinsArr)|| simSandbox.active)return;
mqttSentPinMetaMap.clear();
pinsArr.forEach(p =>{
if(!p?.id)return;
mqttSentPinMetaMap.set(p.id,{
sig:JSON.stringify(p),
grp:normalizePeaGroupName(p.ownerGroup || 'กฟส.บึง')|| 'กฟส.บึง'
});
});
}
function seedMqttDelPinBaseline(delObj){
if(!delObj || typeof delObj !== 'object' || simSandbox.active)return;
mqttSentDelPinMap.clear();
Object.entries(delObj).forEach(([pid,iso])=>{
if(pid && iso)mqttSentDelPinMap.set(pid,String(iso));
});
}
function updateRamPinsFromList(list,jsonStr){
ramIndex.pinsRaw = jsonStr;
ramIndex.pinsList = Array.isArray(list)?list:[];
ramIndex.topoEpoch++;
ramIndex.pinsById.clear();
ramIndex.hasBackboneSwitches = false;
ramIndex.pinsList.forEach(p =>{
if(!p || !p.id)return;
ramIndex.pinsById.set(p.id,p);
const ms = parseThaiOrIsoDateMs(p.updatedAt);
if(ms >(ramIndex.knownPinUpdatedMs.get(p.id)|| 0))ramIndex.knownPinUpdatedMs.set(p.id,ms);
const t = p.scadaNode?.t;
if(t === 'RC' || t === 'CB' || t === 'VB' || t === 'VS' || t === 'VSC' || t === 'S' || t === 'GEN'){
ramIndex.hasBackboneSwitches = true;
}
});
}
function refreshRamPinsIndex(preParsedList = null){
const raw =(simSandbox.active && !simSandbox.bypassRead)
?simSandbox.workingJson
:(rawStorageGet('elec_labeled_places_list')|| '[]');
if(raw === ramIndex.pinsRaw && !Array.isArray(preParsedList))return;
try{
const arr = Array.isArray(preParsedList)?preParsedList:JSON.parse(raw);
updateRamPinsFromList(Array.isArray(arr)?arr:[],raw);
}catch(e){
updateRamPinsFromList([],raw);
}
}
function refreshRamDelPinsIndex(){
const raw = rawStorageGet('elec_deleted_labeled_places_map')|| '{}';
if(raw !== ramIndex.delPinsRaw){
ramIndex.delPinsRaw = raw;
ramIndex.topoEpoch++;
try{ramIndex.delPinsObj = JSON.parse(raw)||{};}catch(e){ramIndex.delPinsObj ={};}
}
}
function slimGroupBackupsJson(rawStr){
try{
if(!rawStr || rawStr.length <= 16000)return rawStr || '{}';
const mapObj = JSON.parse(rawStr);
Object.keys(mapObj).forEach(grp =>{
const b = mapObj[grp];
if(!b || typeof b !== 'object')return;
if(Array.isArray(b.outages))b.outages = b.outages.slice(0,25).map(o =>{const c ={...o};delete c.formattedText;return c;});
if(Array.isArray(b.faults))b.faults = b.faults.slice(0,25).map(f =>{const c ={...f};delete c.formattedText;return c;});
if(b.settings){
delete b.settings.elec_labeled_places_list;
delete b.settings.elec_deleted_labeled_places_map;
delete b.settings.elec_deleted_equip_audit_logs;
}
});
return JSON.stringify(mapObj);
}catch(e){return '{}';}
}
function filterBackupsJsonForGroup(rawBkStr,groupName){
const cleanGrp = normalizePeaGroupName(groupName);
const slimmed = slimGroupBackupsJson(rawBkStr || '{}');
if(!cleanGrp)return slimmed;
try{
const mapObj = JSON.parse(slimmed || '{}');
const scoped ={};
Object.keys(mapObj ||{}).forEach(bkGrp =>{
if((normalizePeaGroupName(bkGrp)|| bkGrp)=== cleanGrp && mapObj[bkGrp]){
scoped[cleanGrp]= mapObj[bkGrp];
}
});
return JSON.stringify(scoped);
}catch(e){
return '{}';
}
}
function trimAuditLogsForSheetQuota(logsArr){
if(!Array.isArray(logsArr))return[];
let trimmed = logsArr.slice(0,50);
if(JSON.stringify(trimmed).length > 10000){
trimmed = trimmed.map((log,idx)=>{
if(idx < 10 || !Array.isArray(log?.scadaLines))return log;
return{...log,scadaLines:log.scadaLines.map(l =>{const c ={...l};delete c.w;return c;})};
});
}
return trimmed;
}
function pruneDeletedJobsMap(rawMap){
if(!rawMap || typeof rawMap !== 'object')return{};
const now = Date.now();
const entries = Object.entries(rawMap)
.map(([jk,v])=>{
const ts = typeof v === 'number'?v:(/^\d+$/.test(String(v || ''))?Number(v):(v === true?now:parseThaiOrIsoDateMs(v)));
return[jk,ts];
})
.filter(([jk,ts])=> Boolean(jk)&& ts > 0 &&(now - ts < MAX_REGISTRY_AGE_MS))
.sort((a,b)=> b[1]- a[1])
.slice(0,MAX_DELETED_REGISTRY_ENTRIES);
return Object.fromEntries(entries);
}
function extractLocItemBranchGroup(k,v){
const s = String(k || '');
if(s.startsWith(PM_LOC_PREFIX))return normalizePeaGroupName(s.slice(PM_LOC_PREFIX.length)|| v?.group);
if(s.startsWith(CALIB_LOC_PREFIX))return normalizePeaGroupName(s.slice(CALIB_LOC_PREFIX.length)|| v?.group);
if(s.startsWith(JOB_RESET_META_PREFIX))return normalizePeaGroupName(s.slice(JOB_RESET_META_PREFIX.length)|| v?.group);
if(s.startsWith(DUTY_ROSTER_LOC_PREFIX))return normalizePeaGroupName(s.slice(DUTY_ROSTER_LOC_PREFIX.length)|| v?.group);
if(s.startsWith(GRID_SAFETY_LOC_PREFIX))return normalizePeaGroupName(s.slice(GRID_SAFETY_LOC_PREFIX.length)|| v?.group);
if(s.startsWith(KYT_LOC_PREFIX))return normalizePeaGroupName(s.slice(KYT_LOC_PREFIX.length)|| v?.group);
if(s.startsWith(LINE_PATROL_LOC_PREFIX))return normalizePeaGroupName(s.slice(LINE_PATROL_LOC_PREFIX.length)|| v?.group);
if(s.startsWith(SHIFT_HANDOVER_LOC_PREFIX))return normalizePeaGroupName(s.slice(SHIFT_HANDOVER_LOC_PREFIX.length)|| v?.group);
if(s.startsWith(MAT_CATALOG_LOC_PREFIX))return normalizePeaGroupName(s.slice(MAT_CATALOG_LOC_PREFIX.length)|| v?.group);
if(s.startsWith(BRANCH_PREFS_LOC_PREFIX))return normalizePeaGroupName(s.slice(BRANCH_PREFS_LOC_PREFIX.length)|| v?.group);
if(s.startsWith(AUDIT_TRAIL_LOC_PREFIX))return normalizePeaGroupName(s.slice(AUDIT_TRAIL_LOC_PREFIX.length)|| v?.group);
if(s.startsWith(WORK_TRACKING_LOC_PREFIX))return normalizePeaGroupName(s.slice(WORK_TRACKING_LOC_PREFIX.length)|| v?.group);
if(s.startsWith(OUTAGE_RADIO_LOC_PREFIX))return normalizePeaGroupName(s.slice(OUTAGE_RADIO_LOC_PREFIX.length)|| v?.group);
if(s.startsWith(DAMAGE_CONSENT_LOC_PREFIX))return normalizePeaGroupName(s.slice(DAMAGE_CONSENT_LOC_PREFIX.length)|| v?.group);
if(s.startsWith(INCIDENT_REPORT_LOC_PREFIX))return normalizePeaGroupName(s.slice(INCIDENT_REPORT_LOC_PREFIX.length)|| v?.group);
if(s === PRIV_MQTT_GLOBAL_KEY)return '';
if(s.startsWith(PRIV_MQTT_LOC_PREFIX))return normalizePeaGroupName(s.slice(PRIV_MQTT_LOC_PREFIX.length)|| v?.group);
if(s.startsWith(METER_LINK_LOC_PREFIX))return normalizePeaGroupName(s.slice(METER_LINK_LOC_PREFIX.length)|| v?.group);
const directGrp = normalizePeaGroupName(v?.group || getUserGroupName(s)|| getUserGroupName(v?.username));
if(directGrp)return directGrp;
const curUser =(rawStorageGet('elec_app_current_user')|| '').trim();
if(curUser &&(isUsernameMatchingAccount(s,curUser)||(v?.username && isUsernameMatchingAccount(v.username,curUser)))){
const myGrp = normalizePeaGroupName(getCurrentUserGroup());
if(myGrp)return myGrp;
}
const accounts = getParsedUserAccounts();
if(accounts.length > 0){
const baseCandidate = getUserBaseId(v?.username || s);
const matched = accounts.find(a =>
(s && isUsernameMatchingAccount(s,a.username))||
(v?.username && isUsernameMatchingAccount(v.username,a.username))||
(baseCandidate && getUserBaseId(a.username)=== baseCandidate)
);
if(matched){
const accGrp = getUserGroupName(matched.username);
if(accGrp)return accGrp;
}
}
return '';
}
function pruneTechLocationsForSheetQuota(locMapObj){
if(!locMapObj || typeof locMapObj !== 'object')return{};
const now = Date.now();
const isLogged = rawStorageGet('elec_app_logged_in')=== 'true';
const isAdmin = isLogged &&(rawStorageGet('elec_app_current_role')|| 'user').trim()=== 'admin';
const strictBranch =(isLogged && !isAdmin)
?(normalizePeaGroupName(getCurrentUserGroup()|| 'กฟส.บึง')|| 'กฟส.บึง')
:'';
const hasLoadedAccounts = getParsedUserAccounts().length > 0;
const out ={};
Object.entries(locMapObj).forEach(([k,v])=>{
if(!k || !v || typeof v !== 'object')return;
if(k === REGISTRY_LOC_KEY || k === PRIV_MQTT_GLOBAL_KEY){out[k]= v;return;}
if(strictBranch){
const resolvedGrp = extractLocItemBranchGroup(k,v);
if(resolvedGrp && resolvedGrp !== strictBranch)return;
if(!resolvedGrp && hasLoadedAccounts && strictBranch !== 'กฟส.บึง')return;
}
if(isSystemLocRegistryKey(k,v)){out[k]= v;return;}
const seenMs = parseThaiOrIsoDateMs(v.lastSeenAt || v.updatedAt);
if(seenMs > 0 &&(now - seenMs > MAX_STALE_LOC_AGE_MS)&& v.isOnline === false)return;
out[k]= v;
});
if(JSON.stringify(out).length > 42000){
const techKeys = Object.keys(out).filter(k => !isSystemLocRegistryKey(k,out[k]))
.sort((a,b)=> parseThaiOrIsoDateMs(out[a]?.lastSeenAt)- parseThaiOrIsoDateMs(out[b]?.lastSeenAt));
while(techKeys.length > 15 && JSON.stringify(out).length > 42000){
delete out[techKeys.shift()];
}
}
return out;
}
function sanitizePinsBeforeWrite(rawValStr,updateRamNow = false,allowStorageMutation = true,defaultGroupOpt = ''){
try{
const parsed = JSON.parse(rawValStr);
if(!Array.isArray(parsed))return rawValStr;
refreshRamDelPinsIndex();
const delMap ={...(ramIndex.delPinsObj ||{})};
const isLogged = rawStorageGet('elec_app_logged_in')=== 'true';
const isAdmin = isLogged &&(rawStorageGet('elec_app_current_role')|| 'user').trim()=== 'admin';
const activeMyGrp =(isLogged && !isAdmin)?(normalizePeaGroupName(getCurrentUserGroup()|| 'กฟส.บึง')|| 'กฟส.บึง'):'';
const fallbackPinGrp = normalizePeaGroupName(defaultGroupOpt || getCurrentUserGroup()|| 'กฟส.บึง')|| 'กฟส.บึง';
let delMapChanged = false;
const byId = new Map();
parsed.forEach(p =>{
if(!p || !p.id)return;
p.ownerGroup = normalizePeaGroupName(p.ownerGroup ||(p.ownerUser?getUserGroupName(p.ownerUser):'')|| fallbackPinGrp)|| 'กฟส.บึง';
if(activeMyGrp && p.ownerGroup !== activeMyGrp)return;
const pMs = parseThaiOrIsoDateMs(p.updatedAt);
if(!simSandbox.active && delMap[p.id]){
const dMs = parseThaiOrIsoDateMs(delMap[p.id]);
if(pMs > dMs){delete delMap[p.id];delMapChanged = true;}
else return;
}
if(allowStorageMutation && ramIndex.pendingJsonImportMap.size > 0){
const locK = `LOC:${String(p.name || '').trim().toLowerCase()}__${Number(p.lat || 0).toFixed(5)}__${Number(p.lon || 0).toFixed(5)}`;
const ov = ramIndex.pendingJsonImportMap.get('ID:' + p.id)|| ramIndex.pendingJsonImportMap.get(locK);
if(ov){
if(ov.scadaNode !== undefined)p.scadaNode = ov.scadaNode;
if(ov.scadaLines !== undefined)p.scadaLines = ov.scadaLines;
if(ov.isTTap !== undefined)p.isTTap = ov.isTTap;
}
}
if(!p.pinColor){
p.pinColor = p.scadaNode?.col?hexToClosestPinColorKey(p.scadaNode.col):'green';
}
const ex = byId.get(p.id);
if(!ex || pMs >= parseThaiOrIsoDateMs(ex.updatedAt))byId.set(p.id,p);
});
if(allowStorageMutation && delMapChanged && !simSandbox.active){
const delStr = JSON.stringify(delMap);
rawStorageSet('elec_deleted_labeled_places_map',delStr);
ramIndex.delPinsRaw = delStr;
ramIndex.delPinsObj = delMap;
}
const list = Array.from(byId.values());
const seenLocKeys = new Map();
list.forEach(p =>{
const grp = p.ownerGroup || fallbackPinGrp;
const lat5 = Number(p.lat || 0).toFixed(5),lon5 = Number(p.lon || 0).toFixed(5);
let locK = `${grp}__${String(p.name || '').trim().toLowerCase()}__${lat5}__${lon5}`;
if(seenLocKeys.has(locK)&& seenLocKeys.get(locK)!== p.id){
let seq = 2;
const baseName = String(p.name || 'T-Tap').replace(/\s*#\d+$/,'').trim();
while(seenLocKeys.has(`${grp}__${(baseName + ' #' + seq).toLowerCase()}__${lat5}__${lon5}`))seq++;
p.name = `${baseName} #${seq}`;
locK = `${grp}__${p.name.toLowerCase()}__${lat5}__${lon5}`;
}
seenLocKeys.set(locK,p.id);
});
if(typeof window.__scadaSanitizePinsHook === 'function')window.__scadaSanitizePinsHook(list);
const finalStr = JSON.stringify(list);
if(updateRamNow && !simSandbox.bypassRead)updateRamPinsFromList(list,finalStr);
return finalStr;
}catch(e){return rawValStr;}
}
Storage.prototype.getItem = function(key){
if(this === localStorage){
if(simSandbox.active && !simSandbox.bypassRead && key === 'elec_labeled_places_list')return simSandbox.workingJson;
if(isGroupViewFilterActive &&(key === 'elecReportsComplete_all' || key === 'fault_reports_all')){
const raw = nativeGetItem.call(this,key);
const isAdmin =(nativeGetItem.call(this,'elec_app_current_role')|| 'user')=== 'admin';
const adminSelGrp = isAdmin?normalizePeaGroupName(nativeGetItem.call(this,'elec_app_current_group')|| ''):'';
if(isAdmin && !adminSelGrp)return raw;
try{return JSON.stringify(JSON.parse(raw || '[]').filter(canCurrentUserSeeJob));}catch(e){return raw;}
}
}
return nativeGetItem.apply(this,arguments);
};
Storage.prototype.setItem = function(key,value){
if(this !== localStorage || typeof value !== 'string')return nativeSetItem.apply(this,arguments);
if(simSandbox.active && !simSandbox.committing && key === 'elec_labeled_places_list'){
simSandbox.workingJson = sanitizePinsBeforeWrite(value,true,true);
return;
}
const prevVal =(LOCAL_WATCHED_KEYS.has(key)|| key === 'elec_app_current_group')?rawStorageGet(key):null;
if(!isInternalSanitizing){
isInternalSanitizing = true;
try{
if(key === 'elec_user_accounts'){
cachedAccountsStr = '';
value = JSON.stringify(sanitizeUserAccountsForStorage(JSON.parse(value || '[]')));
}else if(key === 'elec_labeled_places_list'){
value = sanitizePinsBeforeWrite(value,true,true);
}else if(key === 'elec_deleted_labeled_places_map'){
const prevDel = JSON.parse(rawStorageGet('elec_deleted_labeled_places_map')|| '{}');
const nextDel = JSON.parse(value || '{}');
const now = Date.now();
Object.keys(nextDel).forEach(id =>{
if(!prevDel[id]){
const pinMs = ramIndex.knownPinUpdatedMs.get(id)|| 0;
const delMs = parseThaiOrIsoDateMs(nextDel[id]);
if(pinMs > 0 && delMs <= pinMs)nextDel[id]= new Date(pinMs + 500).toISOString();
}
});
const entries = Object.entries(nextDel)
.filter(([id,iso])=>{if(!id)return false;const t = parseThaiOrIsoDateMs(iso);return t <= 0 ||(now - t <= MAX_REGISTRY_AGE_MS);})
.sort((a,b)=> parseThaiOrIsoDateMs(b[1])- parseThaiOrIsoDateMs(a[1]))
.slice(0,2000);
const cleanDelObj = Object.fromEntries(entries);
value = JSON.stringify(cleanDelObj);
if(!simSandbox.active){
const curPins = ramIndex.pinsRaw?ramIndex.pinsList:JSON.parse(rawStorageGet('elec_labeled_places_list')|| '[]');
const surviving = curPins.filter(p => p?.id &&(!cleanDelObj[p.id]|| parseThaiOrIsoDateMs(p.updatedAt)> parseThaiOrIsoDateMs(cleanDelObj[p.id])));
if(surviving.length !== curPins.length){
const sStr = JSON.stringify(surviving);
rawStorageSet('elec_labeled_places_list',sStr);
updateRamPinsFromList(surviving,sStr);
}
}
}else if(key === 'elec_deleted_equip_audit_logs'){
value = JSON.stringify(trimAuditLogsForSheetQuota(JSON.parse(value || '[]')));
}else if(key === 'elec_cloud_group_backups_map'){
value = slimGroupBackupsJson(value);
}else if(key === 'elec_deleted_jobs_registry'){
const closedRegSnap = JSON.parse(rawStorageGet('elec_closed_jobs_registry')|| '{}');
const mergedDelJobs = pruneDeletedJobsMap({...JSON.parse(rawStorageGet('elec_deleted_jobs_registry')|| '{}'),...JSON.parse(value || '{}')});
value = JSON.stringify(mergedDelJobs);
['elecReportsComplete_all','fault_reports_all'].forEach(sk =>{
const isF =(sk === 'fault_reports_all');
const curArr = JSON.parse(rawStorageGet(sk)|| '[]');
const nextArr = curArr.filter(it =>{
if(!it || isExpiredOutageJob(it,isF,closedRegSnap))return false;
const jk = isF?it.timestamp:it.dateTimeSaved;
if(!jk || !mergedDelJobs[jk])return true;
const delMs = Number(mergedDelJobs[jk])|| 0;
const revMs = Math.max(Number(it.restoredAtMs || 0),parseThaiOrIsoDateMs(it.editedAt),parseThaiOrIsoDateMs(it.reopenedAt));
return delMs > 0 && revMs > delMs;
});
if(nextArr.length !== curArr.length){
rawStorageSet(sk,JSON.stringify(nextArr));
scheduleRealtimeRefresh(sk);
if(!isApplyingRemotePacket)broadcastSameDevice(sk);
}
});
}else if(key === 'elec_tech_locations_map'){
const curUser =(rawStorageGet('elec_app_current_user')|| '').trim();
const role = rawStorageGet('elec_app_current_role')|| 'user';
const locObj = pruneTechLocationsForSheetQuota(JSON.parse(value || '{}'));
if(curUser && locObj[curUser]&& !isSystemLocRegistryKey(curUser,locObj[curUser])){
if(isEmbeddedIframe && String(locObj[curUser].currentPage || '').includes('หน้าช่าง'))locObj[curUser].currentPage = '💻 หน้าหลัก (เปิดคู่หน้าช่าง)';
if(isEmbeddedIframe || role === 'viewer'){locObj[curUser].gpsDisabled = true;locObj[curUser].lat = null;locObj[curUser].lon = null;}
}
value = JSON.stringify(locObj);
}else if(key === 'elecReportsComplete_all' || key === 'fault_reports_all'){
const isF =(key === 'fault_reports_all');
const closedReg = JSON.parse(rawStorageGet('elec_closed_jobs_registry')|| '{}');
const delJobsReg = JSON.parse(rawStorageGet('elec_deleted_jobs_registry')|| '{}');
let closedDirty = false;
let delDirty = false;
const rawArr = JSON.parse(value || '[]').filter(Boolean);
rawArr.forEach(item =>{
item.ownerGroup = getJobGroupName(item);
const jk = isF?item.timestamp:item.dateTimeSaved;
if(jk && delJobsReg[jk]){
const revMs = Math.max(Number(item.restoredAtMs || 0),parseThaiOrIsoDateMs(item.editedAt),parseThaiOrIsoDateMs(item.reopenedAt));
if(revMs > Number(delJobsReg[jk]|| 0)){
delete delJobsReg[jk];
delDirty = true;
}
}
if(item.reopenedAt){
const rMs = parseThaiOrIsoDateMs(item.reopenedAt);
const repMs = parseThaiOrIsoDateMs(item.techReport?.updatedAt);
if(item.techReport){if(repMs > rMs)delete item.reopenedAt;else delete item.techReport;}
if(!item.techReport){
if(item.formattedText && item.formattedText.includes('--- 🛠️ ผลตรวจสอบหน้างาน ---'))item.formattedText = item.formattedText.split('\n\n--- 🛠️ ผลตรวจสอบหน้างาน ---')[0];
if(jk && closedReg[jk]&& rMs >= parseThaiOrIsoDateMs(closedReg[jk]?.updatedAt)){delete closedReg[jk];closedDirty = true;}
}
}
});
if(closedDirty)rawStorageSet('elec_closed_jobs_registry',JSON.stringify(closedReg));
if(delDirty)rawStorageSet('elec_deleted_jobs_registry',JSON.stringify(pruneDeletedJobsMap(delJobsReg)));
const cappedArr = capJobsListPreservePending(rawArr,isF,closedReg,MAX_JOBS_PER_TYPE);
value = JSON.stringify(cappedArr);
}
}catch(e){}finally{isInternalSanitizing = false;}
}
rawStorageSet(key,value);
if(key === 'elec_labeled_places_list')refreshRamPinsIndex();
else if(key === 'elec_deleted_labeled_places_map')refreshRamDelPinsIndex();
else if(key === 'elec_app_current_group' && prevVal !== value){
invalidateSheetCaches();
if(rawStorageGet('elec_app_logged_in')=== 'true')connectMqttLiveBus(true);
if(!isApplyingRemotePacket){
broadcastSameDevice(key);
scheduleRealtimeRefresh(key);
}
}
if(!isApplyingRemotePacket && LOCAL_WATCHED_KEYS.has(key)&& prevVal !== value){
broadcastSameDevice(key);
broadcastDeltaOverMqtt(key,value);
}
};
Storage.prototype.removeItem = function(key){
const isLogoutRemove =(this === localStorage)&&(key === 'elec_app_logged_in' || key === 'elec_app_session_token');
if(this === localStorage){
if(key === 'elec_app_current_user' || key === 'elec_app_session_token' || key === 'elec_app_logged_in'){
const u =(rawStorageGet('elec_app_current_user')|| recentLogoutAuthCache.user || '').trim();
const t =(rawStorageGet('elec_app_session_token')|| recentLogoutAuthCache.token || '').trim();
const w =(rawStorageGet(ASSIGNED_WORKER_API_KEY)|| recentLogoutAuthCache.workerUrl || '').trim();
if(u && t)recentLogoutAuthCache ={user:u,token:t,workerUrl:w,ts:Date.now()};
}
}
const res = nativeRemoveItem.apply(this,arguments);
if(isLogoutRemove){
try{
nativeRemoveItem.call(localStorage,MQTT_SECRET_STORAGE_KEY);
nativeRemoveItem.call(localStorage,ASSIGNED_WORKER_API_KEY);
const rawAccStr = rawStorageGet('elec_user_accounts');
if(rawAccStr){
cachedAccountsStr = '';
rawStorageSet('elec_user_accounts',JSON.stringify(sanitizeUserAccountsForStorage(JSON.parse(rawAccStr),'guest','')));
}
}catch(e){}
scopeSyncStateMap.clear();
sheetMemoryCacheMap.clear();
sheetEtagSnapshotMap.clear();
mqttSentJobSigMap.clear();
mqttSentDelPinMap.clear();
lastAppliedResetMsMap.clear();
clearMqttKeyAndDisconnect();
}
if(key === 'elec_labeled_places_list'){ramIndex.pinsRaw = null;refreshRamPinsIndex();}
else if(key === 'elec_deleted_labeled_places_map'){ramIndex.delPinsRaw = null;refreshRamDelPinsIndex();}
return res;
};
document.addEventListener('change',function(e){
if(e.target?.id !== 'importLabelsFileInput')return;
const file = e.target.files?.[0];
if(!file || !/\.(?:json|geojson)$/i.test(file.name))return;
const reader = new FileReader();
reader.onload = function(ev){
try{
const parsed = JSON.parse(String(ev.target.result || '[]'));
const list = Array.isArray(parsed)?parsed:(Array.isArray(parsed.features)?parsed.features:[]);
ramIndex.pendingJsonImportMap.clear();
list.forEach(it =>{
const obj = it?.properties || it;
if(!obj ||(obj.scadaNode === undefined && obj.scadaLines === undefined && obj.isTTap === undefined))return;
const payload ={scadaNode:obj.scadaNode,scadaLines:obj.scadaLines,isTTap:obj.isTTap};
if(obj.id)ramIndex.pendingJsonImportMap.set('ID:' + obj.id,payload);
const lat = obj.lat??it?.geometry?.coordinates?.[1],lon = obj.lon??it?.geometry?.coordinates?.[0];
if(obj.name && lat != null && lon != null)ramIndex.pendingJsonImportMap.set(`LOC:${String(obj.name).trim().toLowerCase()}__${Number(lat).toFixed(5)}__${Number(lon).toFixed(5)}`,payload);
});
setTimeout(()=> ramIndex.pendingJsonImportMap.clear(),5000);
}catch(err){}
};
reader.readAsText(file,'UTF-8');
},true);
function getStorageUsageStats(){
let physBytes = 0,idbBytes = 0;
const idbStats = typeof window.PeaIdbStore?.getStats === 'function'?window.PeaIdbStore.getStats():null;
for(let i = 0;i < localStorage.length;i++){
const k = localStorage.key(i)|| '';
const isOffloaded = Boolean(idbStats?.[k]?.mode && String(idbStats[k].mode).includes('Offloaded'));
const v = rawStorageGet(k)|| '';
if(isOffloaded){
physBytes +=(k.length + 22)* 2;
idbBytes += v.length * 2;
}else{
physBytes +=(k.length + v.length)* 2;
}
}
return{
usedMb:(physBytes /(1024 * 1024)).toFixed(2),
idbMb:(idbBytes /(1024 * 1024)).toFixed(2),
maxMb:'5.00',
pct:Math.min(100,Math.round((physBytes /(5 * 1024 * 1024))* 100))
};
}
function cleanTemporaryCacheSafe(){
invalidateSheetCaches();
const closedReg = getClosedJobsRegistry();
['elecReportsComplete_all','fault_reports_all'].forEach(k =>{
const isF =(k === 'fault_reports_all'),arr = JSON.parse(rawStorageGet(k)|| '[]');
arr.forEach(it =>{const id = isF?it?.timestamp:it?.dateTimeSaved;if(it && !it.techReport && !it.reopenedAt && id && closedReg[id])it.techReport = closedReg[id];});
localStorage.setItem(k,JSON.stringify(arr));
});
syncClosedRegistryObject(closedReg);
showToast('🧹 ล้างแคชซ้ำซ้อนเรียบร้อย (ประวัติใบงานและหมุดอยู่ครบ 100%)');
}
function getReopenedTimestampsMap(){
const map = new Map();
try{
['elecReportsComplete_all','fault_reports_all'].forEach(sk =>{
const isF =(sk === 'fault_reports_all');
JSON.parse(rawStorageGet(sk)|| '[]').forEach(it =>{
const jk = isF?it?.timestamp:it?.dateTimeSaved;
if(!jk || !it?.reopenedAt)return;
const rMs = parseThaiOrIsoDateMs(it.reopenedAt),repMs = parseThaiOrIsoDateMs(it.techReport?.updatedAt);
if(rMs > repMs)map.set(jk,rMs);
});
});
}catch(e){}
return map;
}
function pruneClosedRegistryMap(rawMap){
if(!rawMap || typeof rawMap !== 'object')return{};
const now = Date.now(),reopenedMap = getReopenedTimestampsMap();
const entries = Object.entries(rawMap).filter(([jk,val])=>{
if(!val || typeof val !== 'object' || isAutoGeneratedFakeClosure(val))return false;
const t = val.updatedAt?parseThaiOrIsoDateMs(val.updatedAt):now;
if(t <= 0 ||(now - t > MAX_REGISTRY_AGE_MS))return false;
const rMs = reopenedMap.get(jk)|| 0;
return !(rMs > 0 && rMs >= t);
});
entries.sort((a,b)=> parseThaiOrIsoDateMs(b[1]?.updatedAt)- parseThaiOrIsoDateMs(a[1]?.updatedAt));
return Object.fromEntries(entries.slice(0,MAX_CLOSED_REGISTRY_ENTRIES));
}
let closedRegMemo ={rawA:null,rawB:null,minBucket:-1,pruned:{}};
function getClosedJobsRegistry(){
try{
const rawA = rawStorageGet('elec_closed_jobs_registry')|| '{}';
const rawB = rawStorageGet('elec_closed_reports_map')|| '{}';
const minBucket = Math.floor(Date.now()/ 60000);
if(rawA === closedRegMemo.rawA && rawB === closedRegMemo.rawB && minBucket === closedRegMemo.minBucket){
return{...closedRegMemo.pruned};
}
const pruned = pruneClosedRegistryMap({...JSON.parse(rawA),...JSON.parse(rawB)});
closedRegMemo ={rawA,rawB,minBucket,pruned};
return{...pruned};
}catch(e){return{};}
}
function syncClosedRegistryObject(mapObj){
if(!mapObj || typeof mapObj !== 'object')return;
localStorage.setItem('elec_closed_jobs_registry',JSON.stringify(pruneClosedRegistryMap(mapObj)));
nativeRemoveItem.call(localStorage,'elec_closed_reports_map');
}
function saveClosedJobToRegistry(jobKey,reportObj){
if(!jobKey)return;
const reg = getClosedJobsRegistry();
const myGrp = normalizePeaGroupName(getCurrentUserGroup()|| 'กฟส.บึง')|| 'กฟส.บึง';
reg[jobKey]= reportObj
?{...reportObj,ownerGroup:normalizePeaGroupName(reportObj.ownerGroup || myGrp)|| myGrp}
:{
status:'แก้ไขเสร็จสิ้น (จ่ายไฟคืนแล้ว)',
realCause:'-',
actionTaken:'ปิดงานเรียบร้อย',
finishTime:new Date().toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'})+ ' น.',
inspector:formatTechDisplayName(rawStorageGet('elec_app_current_user')|| 'ผู้ใช้งาน'),
ownerGroup:myGrp,
updatedAt:new Date().toISOString()
};
syncClosedRegistryObject(reg);
}
let deletedRegMemo ={raw:null,minBucket:-1,pruned:{}};
function getDeletedJobsRegistry(){
try{
const raw = rawStorageGet('elec_deleted_jobs_registry')|| '{}';
const minBucket = Math.floor(Date.now()/ 60000);
if(raw === deletedRegMemo.raw && minBucket === deletedRegMemo.minBucket){
return{...deletedRegMemo.pruned};
}
const pruned = pruneDeletedJobsMap(JSON.parse(raw));
deletedRegMemo ={raw,minBucket,pruned};
return{...pruned};
}catch(e){return{};}
}
function recordDeletedJobToRegistry(jobKey){
if(!jobKey)return;
unlockCloudWrite(20000);
const reg = getDeletedJobsRegistry();reg[jobKey]= Date.now();
localStorage.setItem('elec_deleted_jobs_registry',JSON.stringify(reg));
}
function syncDeletedRegistryObject(mergedObj){
if(!mergedObj || typeof mergedObj !== 'object')return;
localStorage.setItem('elec_deleted_jobs_registry',JSON.stringify(pruneDeletedJobsMap(mergedObj)));
}
function getTechLocationsMap(){
try{return JSON.parse(rawStorageGet('elec_tech_locations_map')|| '{}');}catch(e){return{};}
}
function mergeTechLocationsMap(cloudLocs){
if(!cloudLocs || typeof cloudLocs !== 'object')return;
const localMap = getTechLocationsMap();
const curUser =(rawStorageGet('elec_app_current_user')|| '').trim();
const isAdmin = isCurrentUserAdmin();
const myGrp = !isAdmin?(normalizePeaGroupName(getCurrentUserGroup()|| 'กฟส.บึง')|| 'กฟส.บึง'):'';
const hasLoadedAccounts = getParsedUserAccounts().length > 0;
const gpsDisabledLocal = rawStorageGet('elec_tech_gps_enabled')=== 'false' || isEmbeddedIframe || isViewerRole();
const nowMs = Date.now(),RECENT_PM_MS = 7 * 24 * 60 * 60 * 1000;
const resetMetasToApply =[];
Object.keys(cloudLocs).forEach(uKey =>{
const cItem = cloudLocs[uKey];
if(!cItem || typeof cItem !== 'object')return;
if(!isAdmin && uKey !== REGISTRY_LOC_KEY){
const resolvedGrp = extractLocItemBranchGroup(uKey,cItem);
if(resolvedGrp && resolvedGrp !== myGrp)return;
if(!resolvedGrp && hasLoadedAccounts && myGrp !== 'กฟส.บึง')return;
}
if(uKey.startsWith(PM_LOC_PREFIX)){
const lItem = localMap[uKey];
const mergedPlans ={...(lItem?.pmPlansMap ||{})};
Object.entries(cItem.pmPlansMap ||{}).forEach(([pid,pObj])=>{
if(!pObj?.id)return;
const exP = mergedPlans[pid];
const cUpd = parseThaiOrIsoDateMs(pObj.updatedAt),lUpd = exP?parseThaiOrIsoDateMs(exP.updatedAt):-1;
if(!exP || cUpd > lUpd ||(cUpd === lUpd && pObj.pmDeleted && !exP.pmDeleted))mergedPlans[pid]= pObj;
});
const validEntries = Object.entries(mergedPlans).filter(([,p])=> p?.id && !(p.pmDeleted &&(nowMs - parseThaiOrIsoDateMs(p.updatedAt))> MAX_REGISTRY_AGE_MS));
const recentTrans = validEntries.filter(([,p])=>(p.pmDeleted || p.status === 'done')&&(nowMs - parseThaiOrIsoDateMs(p.updatedAt))<= RECENT_PM_MS)
.sort((a,b)=> parseThaiOrIsoDateMs(b[1]?.updatedAt)- parseThaiOrIsoDateMs(a[1]?.updatedAt)).slice(0,15);
const rSet = new Set(recentTrans.map(([id])=> id));
const restEntries = validEntries.filter(([id])=> !rSet.has(id)).sort((a,b)=>{
const pa = a[1],pb = b[1],rk = x =>(!x.pmDeleted && x.status !== 'done')?0:(x.pmDeleted?1:2);
return(rk(pa)- rk(pb))|| String(pa.date || '').localeCompare(String(pb.date || ''))||(parseThaiOrIsoDateMs(pb.updatedAt)- parseThaiOrIsoDateMs(pa.updatedAt));
});
const cT = parseThaiOrIsoDateMs(cItem.updatedAt || cItem.lastSeenAt),lT = parseThaiOrIsoDateMs(lItem?.updatedAt || lItem?.lastSeenAt);
const bestIso =(cT >= lT?(cItem.updatedAt || cItem.lastSeenAt):(lItem?.updatedAt || lItem?.lastSeenAt))|| new Date().toISOString();
localMap[uKey]={...(lItem ||{}),...cItem,pmPlansMap:Object.fromEntries([...recentTrans,...restEntries].slice(0,60)),lastSeenAt:bestIso,updatedAt:bestIso};
return;
}
if(uKey.startsWith(CALIB_LOC_PREFIX)){
const lItem = localMap[uKey];
const mergedCalib ={...(lItem?.calibMap ||{})};
Object.entries(cItem.calibMap ||{}).forEach(([cid,cRec])=>{
if(!cid || !cRec || typeof cRec !== 'object')return;
const exC = mergedCalib[cid];
const cUpd = parseThaiOrIsoDateMs(cRec.updatedAt),lUpd = exC?parseThaiOrIsoDateMs(exC.updatedAt):-1;
if(!exC || cUpd > lUpd ||(cUpd === lUpd && cRec.deleted && !exC.deleted))mergedCalib[cid]= cRec;
});
const cT = parseThaiOrIsoDateMs(cItem.updatedAt),lT = parseThaiOrIsoDateMs(lItem?.updatedAt);
const bestIso =(cT >= lT?cItem.updatedAt:lItem?.updatedAt)|| new Date().toISOString();
localMap[uKey]={...(lItem ||{}),...cItem,calibMap:mergedCalib,updatedAt:bestIso,lastSeenAt:bestIso};
return;
}
if(uKey.startsWith(JOB_RESET_META_PREFIX)){
const lItem = localMap[uKey];
const metaGrp = normalizePeaGroupName(uKey.slice(JOB_RESET_META_PREFIX.length)|| cItem.group || lItem?.group || 'กฟส.บึง')|| 'กฟส.บึง';
const winner = mergeJobResetMetaRecord(lItem,cItem,metaGrp);
localMap[uKey]= winner;
const winMs = Number(winner.lastResetAtMs || 0);
const winOutMs = getEffectiveResetCutoffForType(winner,false);
const winFltMs = getEffectiveResetCutoffForType(winner,true);
const prevApplied = lastAppliedResetMsMap.get(uKey)||{r:0,o:0,f:0};
if(winMs > prevApplied.r || winOutMs > prevApplied.o || winFltMs > prevApplied.f){
lastAppliedResetMsMap.set(uKey,{
r:Math.max(prevApplied.r,winMs),
o:Math.max(prevApplied.o,winOutMs),
f:Math.max(prevApplied.f,winFltMs)
});
resetMetasToApply.push(winner);
}
return;
}
if(uKey.startsWith(DUTY_ROSTER_LOC_PREFIX)){
const lItem = localMap[uKey];
const parseRosterObj =(entry)=>{
const rawJson = entry?.recordsJson || entry?.payloadJson || '';
if(typeof rawJson === 'string' && rawJson.trim()){
try{
const obj = JSON.parse(rawJson);
if(obj && typeof obj === 'object' && !Array.isArray(obj))return obj;
}catch(e){}
}
return null;
};
const lObj = parseRosterObj(lItem);
const cObj = parseRosterObj(cItem);
if(lObj && cObj){
const lInnerMs = parseThaiOrIsoDateMs(lObj.updatedAt)|| Math.max(parseThaiOrIsoDateMs(lItem?.updatedAt),parseThaiOrIsoDateMs(lItem?.lastSeenAt));
const cInnerMs = parseThaiOrIsoDateMs(cObj.updatedAt)|| Math.max(parseThaiOrIsoDateMs(cItem.updatedAt),parseThaiOrIsoDateMs(cItem.lastSeenAt));
const cloudNewer = cInnerMs > lInnerMs;
const winnerObj = cloudNewer?cObj:lObj;
const olderObj = cloudNewer?lObj:cObj;
const winnerDays =(winnerObj.days && typeof winnerObj.days === 'object')?winnerObj.days:{};
const olderDays =(olderObj.days && typeof olderObj.days === 'object')?olderObj.days:{};
const winnerDayKeys = Object.keys(winnerDays).sort();
const mergedDays ={};
if(winnerDayKeys.length >= 120){
const oldestWinDay = winnerDayKeys[0];
Object.keys(olderDays).forEach((dk)=>{
if(dk < oldestWinDay)mergedDays[dk]= olderDays[dk];
});
}
Object.assign(mergedDays,winnerDays);
const compactDayKeys = Object.keys(mergedDays).sort().slice(-120);
const compactDays ={};
compactDayKeys.forEach((dk)=>{compactDays[dk]= mergedDays[dk];});
const bestIso =(cloudNewer?(cObj.updatedAt || cItem.updatedAt || cItem.lastSeenAt):(lObj.updatedAt || lItem?.updatedAt || lItem?.lastSeenAt))|| new Date().toISOString();
localMap[uKey]={
...(lItem ||{}),
...(cloudNewer?cItem:{}),
isSystemRegistry:true,
isSystemShard:true,
recordsJson:JSON.stringify({
...winnerObj,
updatedAt:winnerObj.updatedAt || bestIso,
days:compactDays
}),
updatedAt:bestIso,
lastSeenAt:bestIso
};
return;
}
}
if(
uKey.startsWith(GRID_SAFETY_LOC_PREFIX)||
uKey.startsWith(KYT_LOC_PREFIX)||
uKey.startsWith(LINE_PATROL_LOC_PREFIX)||
uKey.startsWith(SHIFT_HANDOVER_LOC_PREFIX)||
uKey.startsWith(AUDIT_TRAIL_LOC_PREFIX)||
uKey.startsWith(WORK_TRACKING_LOC_PREFIX)||
uKey.startsWith(OUTAGE_RADIO_LOC_PREFIX)||
uKey.startsWith(DAMAGE_CONSENT_LOC_PREFIX)||
uKey.startsWith(INCIDENT_REPORT_LOC_PREFIX)
){
const lItem = localMap[uKey];
const parseRecArr =(entry)=>{
const rawJson = entry?.recordsJson || entry?.payloadJson || '';
if(typeof rawJson === 'string' && rawJson.trim()){
try{
const parsed = JSON.parse(rawJson);
if(Array.isArray(parsed))return parsed;
if(parsed && Array.isArray(parsed.records))return parsed.records;
}catch(e){}
}
return Array.isArray(entry?.records)?entry.records:null;
};
const mergeResetMetaPair =(mA,mB)=>{
if(!mA && !mB)return null;
const a = mA && typeof mA === 'object'?mA:{};
const b = mB && typeof mB === 'object'?mB:{};
const yearResetAtMs = Object.assign({},a.yearResetAtMs && typeof a.yearResetAtMs === 'object'?a.yearResetAtMs:{});
if(b.yearResetAtMs && typeof b.yearResetAtMs === 'object'){
Object.keys(b.yearResetAtMs).forEach((yk)=>{
const ts = Number(b.yearResetAtMs[yk])|| 0;
if(ts >(Number(yearResetAtMs[yk])|| 0))yearResetAtMs[yk]= ts;
});
}
const allResetAtMs = Math.max(Number(a.allResetAtMs)|| 0,Number(b.allResetAtMs)|| 0);
let maxY = 0;
Object.keys(yearResetAtMs).forEach((yk)=>{if((Number(yearResetAtMs[yk])|| 0)> maxY)maxY = Number(yearResetAtMs[yk]);});
const updatedAtMs = Math.max(Number(a.updatedAtMs)|| 0,Number(b.updatedAtMs)|| 0,allResetAtMs,maxY);
if(!(updatedAtMs > 0))return null;
const bNewer =(Number(b.updatedAtMs)|| 0)>=(Number(a.updatedAtMs)|| 0);
return{
allResetAtMs,
yearResetAtMs,
updatedAtMs,
updatedBy:String((bNewer?(b.updatedBy || a.updatedBy):(a.updatedBy || b.updatedBy))|| '').slice(0,60)
};
};
const getRecOrderMs =(rec)=> Math.max(
Number(rec?.updatedAtMs || rec?.deletedAtMs || 0)|| 0,
parseThaiOrIsoDateMs(rec?.updatedAt || rec?.createdAt || rec?.ts)
);
const lArr = parseRecArr(lItem);
const cArr = parseRecArr(cItem);
if(uKey.startsWith(AUDIT_TRAIL_LOC_PREFIX)&& Array.isArray(cArr)&& typeof window.__peaIngestCloudAuditShard === 'function'){
try{window.__peaIngestCloudAuditShard(cArr,extractLocItemBranchGroup(uKey,cItem));}catch(e){}
}
if(Array.isArray(lArr)&& Array.isArray(cArr)){
const isOutageRadioShard = uKey.startsWith(OUTAGE_RADIO_LOC_PREFIX);
const preserveOrSigFields =(winnerRec,loserRec,loserMs)=>{
if(!isOutageRadioShard || !winnerRec || !loserRec)return winnerRec;
if(winnerRec._deleted || winnerRec.deleted || loserRec._deleted || loserRec.deleted)return winnerRec;
const wData = winnerRec.data;
const lData = loserRec.data;
if(!wData || typeof wData !== 'object' || !lData || typeof lData !== 'object')return winnerRec;
if(lData.signToken && wData.signToken && lData.signToken !== wData.signToken)return winnerRec;
let patchedData = null;
const wMgrCleared = Number(wData.managerSigClearedAtMs)|| 0;
const lMgrSigned = Number(lData.managerSigSignedAtMs)|| loserMs || 0;
if(!wData.managerSig && lData.managerSig && !(wMgrCleared > 0 && wMgrCleared >= lMgrSigned)){
patchedData = Object.assign({},patchedData || wData,{
managerSig:lData.managerSig,
managerSigSignedAtMs:Number(lData.managerSigSignedAtMs)|| lMgrSigned
});
}
const wFootCleared = Number(wData.footerMiniSigClearedAtMs)|| 0;
const lFootSigned = Number(lData.footerMiniSigSignedAtMs)|| loserMs || 0;
if(!wData.footerMiniSig && lData.footerMiniSig && !(wFootCleared > 0 && wFootCleared >= lFootSigned)){
patchedData = Object.assign({},patchedData || wData,{
footerMiniSig:lData.footerMiniSig,
footerMiniSigSignedAtMs:Number(lData.footerMiniSigSignedAtMs)|| lFootSigned
});
}
if(!wData.diagramTopoSnap && lData.diagramTopoSnap && wData.includeDiagramPage2 !== false){
patchedData = Object.assign({},patchedData || wData,{diagramTopoSnap:lData.diagramTopoSnap});
}
if(!wData.signShortCode && lData.signShortCode){
patchedData = Object.assign({},patchedData || wData,{signShortCode:String(lData.signShortCode).slice(0,16)});
}
return patchedData?Object.assign({},winnerRec,{data:patchedData}):winnerRec;
};
const byId = new Map();
const ingest =(arr)=>{
arr.forEach((rec)=>{
if(!rec || typeof rec !== 'object' || !rec.id)return;
const prev = byId.get(rec.id);
if(!prev){
byId.set(rec.id,rec);
return;
}
const prevMs = getRecOrderMs(prev);
const nextMs = getRecOrderMs(rec);
const nextDel = Boolean(rec._deleted || rec.deleted);
const prevDel = Boolean(prev._deleted || prev.deleted);
if(nextMs > prevMs ||(nextMs === prevMs &&(nextDel || !prevDel))){
byId.set(rec.id,preserveOrSigFields(rec,prev,prevMs));
}else{
byId.set(rec.id,preserveOrSigFields(prev,rec,nextMs));
}
});
};
ingest(lArr);
ingest(cArr);
const cap =(uKey.startsWith(GRID_SAFETY_LOC_PREFIX)|| uKey.startsWith(AUDIT_TRAIL_LOC_PREFIX))
?400
:(uKey.startsWith(KYT_LOC_PREFIX)?250:(uKey.startsWith(LINE_PATROL_LOC_PREFIX)?200:(isOutageRadioShard?120:150)));
const mergedArr = Array.from(byId.values())
.sort((a,b)=> getRecOrderMs(b)- getRecOrderMs(a))
.slice(0,cap);
const mergedResetMeta = mergeResetMetaPair(lItem?.annualResetMeta,cItem?.annualResetMeta);
const cT = Math.max(parseThaiOrIsoDateMs(cItem.updatedAt),parseThaiOrIsoDateMs(cItem.lastSeenAt));
const lT = Math.max(parseThaiOrIsoDateMs(lItem?.updatedAt),parseThaiOrIsoDateMs(lItem?.lastSeenAt));
const bestIso =(cT >= lT?(cItem.updatedAt || cItem.lastSeenAt):(lItem?.updatedAt || lItem?.lastSeenAt))|| new Date().toISOString();
const nextShardObj ={
...(lItem ||{}),
...cItem,
isSystemRegistry:true,
isSystemShard:true,
recordsJson:JSON.stringify(mergedArr),
updatedAt:bestIso,
lastSeenAt:bestIso
};
if(isOutageRadioShard &&(lItem?.branchDefaults || cItem?.branchDefaults)){
const lDef = lItem?.branchDefaults && typeof lItem.branchDefaults === 'object'?lItem.branchDefaults:null;
const cDef = cItem?.branchDefaults && typeof cItem.branchDefaults === 'object'?cItem.branchDefaults:null;
const lDefMs = Number(lDef?.updatedAtMs)|| 0;
const cDefMs = Number(cDef?.updatedAtMs)|| 0;
nextShardObj.branchDefaults =(cDef &&(!lDef || cDefMs >= lDefMs))?cDef:(lDef || cDef);
}
if(mergedResetMeta)nextShardObj.annualResetMeta = mergedResetMeta;
localMap[uKey]= nextShardObj;
return;
}
}
if(uKey.startsWith(MAT_CATALOG_LOC_PREFIX)){
const lItem = localMap[uKey];
const parseMatPayload =(entry)=>{
if(!entry || typeof entry !== 'object')return null;
const raw = entry.recordsJson || entry.payloadJson || '';
if(typeof raw === 'string' && raw.trim()){
try{
const obj = JSON.parse(raw);
if(obj && typeof obj === 'object')return obj;
}catch(e){}
}
return(Array.isArray(entry.customItems)|| Array.isArray(entry.customKits))?entry:null;
};
const lObj = parseMatPayload(lItem)||{};
const cObj = parseMatPayload(cItem)||{};
const lMs = Math.max(parseThaiOrIsoDateMs(lObj.updatedAt),parseThaiOrIsoDateMs(lItem?.updatedAt),parseThaiOrIsoDateMs(lItem?.lastSeenAt));
const cMs = Math.max(parseThaiOrIsoDateMs(cObj.updatedAt),parseThaiOrIsoDateMs(cItem.updatedAt),parseThaiOrIsoDateMs(cItem.lastSeenAt));
const cloudNewer = cMs >= lMs;
const byCode = new Map();
const ingestCustoms =(arr,parentMs)=>{
if(!Array.isArray(arr))return;
arr.forEach((it)=>{
if(!it || typeof it !== 'object')return;
const code = String(it.code || '').trim();
const name = String(it.name || '').trim();
if(!code ||(!name && !it._deleted))return;
const k = code.toLowerCase();
const itMs = parseThaiOrIsoDateMs(it.updatedAt)|| parentMs || 0;
const ex = byCode.get(k);
if(!ex || itMs >= ex._ms){
byCode.set(k,{
code,
name,
updatedAt:it.updatedAt || new Date(itMs || Date.now()).toISOString(),
_deleted:Boolean(it._deleted),
_ms:itMs
});
}
});
};
ingestCustoms(lObj.customItems,lMs);
ingestCustoms(cObj.customItems,cMs);
const mergedCustomItems = Array.from(byCode.values())
.filter((r)=> !r._deleted && r.name)
.map(({code,name,updatedAt})=>({code,name,updatedAt}))
.slice(0,250);
const kitsMap = new Map();
const ingestKits =(arr,parentMs)=>{
if(!Array.isArray(arr))return;
arr.forEach((kit)=>{
if(!kit || typeof kit !== 'object' || !kit.id)return;
const kid = String(kit.id).trim();
const kMs = parseThaiOrIsoDateMs(kit.updatedAt)|| parentMs || 0;
const ex = kitsMap.get(kid);
if(!ex || kMs >= ex._ms){
kitsMap.set(kid,{...kit,_ms:kMs});
}
});
};
ingestKits(lObj.customKits,lMs);
ingestKits(cObj.customKits,cMs);
const mergedKits = Array.from(kitsMap.values()).map((k)=>{
const copy ={...k};
delete copy._ms;
return copy;
}).slice(0,40);
const primaryDel = cloudNewer?cObj.deletedDefaultCodes:lObj.deletedDefaultCodes;
const deletedDefaultCodes = Array.isArray(primaryDel)?primaryDel.slice(0,100):[];
const bestIso =(cloudNewer
?(cObj.updatedAt || cItem.updatedAt || cItem.lastSeenAt)
:(lObj.updatedAt || lItem?.updatedAt || lItem?.lastSeenAt))|| new Date().toISOString();
const mergedShardPayload ={
version:2,
updatedAt:bestIso,
customItems:mergedCustomItems,
deletedDefaultCodes,
customKits:mergedKits
};
localMap[uKey]={
...(lItem ||{}),
...(cloudNewer?cItem:{}),
isSystemRegistry:true,
isSystemShard:true,
recordsJson:JSON.stringify(mergedShardPayload),
updatedAt:bestIso,
lastSeenAt:bestIso
};
const myActiveBr = normalizePeaGroupName(getCurrentUserGroup()|| 'กฟส.บึง')|| 'กฟส.บึง';
const shardBr = normalizePeaGroupName(uKey.slice(MAT_CATALOG_LOC_PREFIX.length))|| myActiveBr;
if(shardBr === myActiveBr && typeof window !== 'undefined' && window.PeaTechMaterials?.mergeMaterialCatalogFromCloudShard){
try{
const applied = window.PeaTechMaterials.mergeMaterialCatalogFromCloudShard(mergedShardPayload);
if(applied?.ok && Array.isArray(applied.items)){
localStorage.setItem(
window.PeaTechMaterials.MATERIAL_CATALOG_STORAGE_KEY || 'elec_pea_material_catalog_v1',
JSON.stringify({
version:2,
updatedAt:bestIso,
items:applied.items,
customKits:Array.isArray(applied.customKits)?applied.customKits:mergedKits
})
);
}
}catch(e){}
}
return;
}
if(uKey.startsWith(BRANCH_PREFS_LOC_PREFIX)){
const lItem = localMap[uKey];
const parsePrefPayload =(entry)=>{
if(!entry || typeof entry !== 'object')return null;
const raw = entry.recordsJson || entry.payloadJson || '';
if(typeof raw === 'string' && raw.trim()){
try{
const obj = JSON.parse(raw);
if(obj && typeof obj === 'object')return obj;
}catch(e){}
}
return(entry.fields && typeof entry.fields === 'object')?entry:null;
};
const lObj = parsePrefPayload(lItem)||{};
const cObj = parsePrefPayload(cItem)||{};
const lFields =(lObj.fields && typeof lObj.fields === 'object')?lObj.fields:{};
const cFields =(cObj.fields && typeof cObj.fields === 'object')?cObj.fields:{};
const mergedFields ={};
['stations','tambons','issues','stripWords','stripRules'].forEach((fk)=>{
const lf = lFields[fk];
const cf = cFields[fk];
if(lf && cf){
const lFMs = parseThaiOrIsoDateMs(lf.updatedAt)|| parseThaiOrIsoDateMs(lObj.updatedAt)|| 0;
const cFMs = parseThaiOrIsoDateMs(cf.updatedAt)|| parseThaiOrIsoDateMs(cObj.updatedAt)|| 0;
mergedFields[fk]= cFMs >= lFMs?cf:lf;
}else if(cf || lf){
mergedFields[fk]= cf || lf;
}
});
const lMs = Math.max(parseThaiOrIsoDateMs(lObj.updatedAt),parseThaiOrIsoDateMs(lItem?.updatedAt));
const cMs = Math.max(parseThaiOrIsoDateMs(cObj.updatedAt),parseThaiOrIsoDateMs(cItem.updatedAt));
const bestIso =(cMs >= lMs?(cObj.updatedAt || cItem.updatedAt):(lObj.updatedAt || lItem?.updatedAt))|| new Date().toISOString();
localMap[uKey]={
...(lItem ||{}),
...(cMs >= lMs?cItem:{}),
isSystemRegistry:true,
isSystemShard:true,
recordsJson:JSON.stringify({version:1,updatedAt:bestIso,fields:mergedFields}),
updatedAt:bestIso,
lastSeenAt:bestIso
};
const myActiveBr = normalizePeaGroupName(getCurrentUserGroup()|| 'กฟส.บึง')|| 'กฟส.บึง';
const shardBr = normalizePeaGroupName(uKey.slice(BRANCH_PREFS_LOC_PREFIX.length))|| myActiveBr;
if(shardBr === myActiveBr && typeof window !== 'undefined' && typeof window.applySyncedBranchPrefsFromShard === 'function'){
try{window.applySyncedBranchPrefsFromShard(mergedFields,bestIso);}catch(e){}
}
return;
}
if(uKey.startsWith(PRIV_MQTT_LOC_PREFIX)){
const lItem = localMap[uKey];
const parseMqPolicy =(entry)=>{
if(!entry || typeof entry !== 'object')return null;
const raw = entry.recordsJson || entry.payloadJson || '';
if(typeof raw === 'string' && raw.trim()){
try{
const obj = JSON.parse(raw);
if(obj && typeof obj === 'object')return obj;
}catch(e){}
}
return null;
};
const lObj = parseMqPolicy(lItem);
const cObj = parseMqPolicy(cItem);
const lMs = Math.max(parseThaiOrIsoDateMs(lObj?.updatedAt),parseThaiOrIsoDateMs(lItem?.updatedAt),parseThaiOrIsoDateMs(lItem?.lastSeenAt));
const cMs = Math.max(parseThaiOrIsoDateMs(cObj?.updatedAt),parseThaiOrIsoDateMs(cItem.updatedAt),parseThaiOrIsoDateMs(cItem.lastSeenAt));
const cloudWins = !lItem || cMs >= lMs;
const winObj = cloudWins?(cObj || lObj):(lObj || cObj);
const bestIso =(cloudWins?(cObj?.updatedAt || cItem.updatedAt || cItem.lastSeenAt):(lObj?.updatedAt || lItem?.updatedAt || lItem?.lastSeenAt))|| new Date().toISOString();
localMap[uKey]={
...(lItem ||{}),
...(cloudWins?cItem:{}),
isSystemRegistry:true,
isSystemShard:true,
recordsJson:winObj?JSON.stringify(winObj):(cItem.recordsJson || lItem?.recordsJson || '{}'),
updatedAt:bestIso,
lastSeenAt:bestIso
};
if(winObj && typeof window !== 'undefined'){
const isGlobalKey = uKey === PRIV_MQTT_GLOBAL_KEY || winObj.scope === 'all';
const myActiveBr = normalizePeaGroupName(getCurrentUserGroup()|| 'กฟส.บึง')|| 'กฟส.บึง';
const shardBr = isGlobalKey?'__ALL__':(normalizePeaGroupName(uKey.slice(PRIV_MQTT_LOC_PREFIX.length))|| myActiveBr);
if(isGlobalKey || shardBr === myActiveBr || isCurrentUserAdmin()){
if(typeof window.__peaHandleIncomingCloudPrivMqttPolicy === 'function'){
try{window.__peaHandleIncomingCloudPrivMqttPolicy(shardBr,winObj);}catch(e){}
}else if(window.PEA_SMART_GRID_CONFIG?.ingestCloudPrivateMqttShard){
try{window.PEA_SMART_GRID_CONFIG.ingestCloudPrivateMqttShard(shardBr,winObj);}catch(e){}
}
}
}
return;
}
if(uKey.startsWith(METER_LINK_LOC_PREFIX)){
const lItem = localMap[uKey];
const lMs = Math.max(parseThaiOrIsoDateMs(lItem?.updatedAt),parseThaiOrIsoDateMs(lItem?.lastSeenAt));
const cMs = Math.max(parseThaiOrIsoDateMs(cItem.updatedAt),parseThaiOrIsoDateMs(cItem.lastSeenAt));
const cloudWins = !lItem || cMs >= lMs;
const winEntry = cloudWins?{...(lItem ||{}),...cItem}:{...cItem,...(lItem ||{})};
const rawLink = String(winEntry.meterFormLink || '').trim();
if(/^(?:javascript|data|vbscript|file|blob):/i.test(rawLink)){
winEntry.meterFormLink = 'meter-form.html';
winEntry.isCustomLink = false;
}
const bestIso =(cloudWins?(cItem.updatedAt || cItem.lastSeenAt):(lItem?.updatedAt || lItem?.lastSeenAt))|| new Date().toISOString();
const shardBr = normalizePeaGroupName(uKey.slice(METER_LINK_LOC_PREFIX.length)|| winEntry.group)|| 'กฟส.บึง';
localMap[uKey]={
...winEntry,
name:METER_LINK_LOC_PREFIX + shardBr,
group:shardBr,
isSystemRegistry:true,
isSystemShard:true,
updatedAt:bestIso,
lastSeenAt:bestIso
};
return;
}
if(gpsDisabledLocal && curUser && !isSystemLocRegistryKey(uKey,cItem)&&(isSameTechPerson(uKey,curUser)|| isSameTechPerson(cItem.username,curUser)))return;
const lItem = localMap[uKey];
const cTime = Math.max(parseThaiOrIsoDateMs(cItem.lastSeenAt),parseThaiOrIsoDateMs(cItem.updatedAt));
const lTime = Math.max(parseThaiOrIsoDateMs(lItem?.lastSeenAt),parseThaiOrIsoDateMs(lItem?.updatedAt));
const getEqNavMs =(nav)=> !nav?0:Math.max(Number(nav.departTimestamp || 0)|| 0,parseThaiOrIsoDateMs(nav.updatedAt),Number(nav.cancelledAtMs || 0)|| 0);
const exNavT = getEqNavMs(lItem?.activeEquipNav),inNavT = getEqNavMs(cItem?.activeEquipNav);
if(!lItem || cTime >= lTime){
localMap[uKey]=(exNavT > inNavT && lItem?.activeEquipNav)?{...cItem,activeEquipNav:lItem.activeEquipNav}:cItem;
}else if(inNavT > exNavT && cItem?.activeEquipNav){
localMap[uKey]={...lItem,activeEquipNav:cItem.activeEquipNav,updatedAt:cItem.updatedAt || lItem.updatedAt};
}
});
const prevLocStr = rawStorageGet('elec_tech_locations_map')|| '';
const nextLocStr = JSON.stringify(localMap);
localStorage.setItem('elec_tech_locations_map',nextLocStr);
if(typeof window !== 'undefined'){
try{window.applySyncedMeterFormLinkFromLocationsMap?.();}catch(e){}
try{window.syncMeterFormLinkFromLocationsMapTech?.();}catch(e){}
}
resetMetasToApply.forEach(rm => applyJobResetMetaToLocalStorage(rm));
if(!isApplyingRemotePacket && nextLocStr !== prevLocStr){
scheduleRealtimeRefresh('elec_tech_locations_map');
}
}
function cleanReopenedAndCancelledJobsInStorage(){
try{
const closedReg = getClosedJobsRegistry(),cancelJobMap = JSON.parse(rawStorageGet('elec_cancelled_job_nav_map')|| '{}');
let regChanged = false;
['elecReportsComplete_all','fault_reports_all'].forEach(sk =>{
const isF =(sk === 'fault_reports_all'),list = JSON.parse(rawStorageGet(sk)|| '[]');
let listChanged = false;
list.forEach(item =>{
if(!item)return;
const k = isF?item.timestamp:item.dateTimeSaved,cancelIso =(k && cancelJobMap[k])?cancelJobMap[k]:(item.navCancelledAt || '');
if(cancelIso && item.techNav && parseThaiOrIsoDateMs(cancelIso)>= parseThaiOrIsoDateMs(item.techNav.updatedAt)){delete item.techNav;item.navCancelledAt = cancelIso;listChanged = true;}
if(!item.reopenedAt)return;
const rMs = parseThaiOrIsoDateMs(item.reopenedAt);
if(item.techReport && rMs >= parseThaiOrIsoDateMs(item.techReport.updatedAt)){delete item.techReport;listChanged = true;}
if(!item.techReport){
if(k && closedReg[k]&& rMs >= parseThaiOrIsoDateMs(closedReg[k]?.updatedAt)){delete closedReg[k];regChanged = true;}
if(item.formattedText && item.formattedText.includes('--- 🛠️ ผลตรวจสอบหน้างาน ---')){item.formattedText = item.formattedText.split('\n\n--- 🛠️ ผลตรวจสอบหน้างาน ---')[0];listChanged = true;}
}
});
if(listChanged)localStorage.setItem(sk,JSON.stringify(list));
});
if(regChanged)syncClosedRegistryObject(closedReg);
}catch(e){}
}
const WS_BROKERS =
(typeof window !== 'undefined' && window.PEA_SMART_GRID_CONFIG?.getPreferredMqttBrokers?.())||[
'wss://mqtt.eclipseprojects.io:443/mqtt',
'wss://broker.emqx.io:8084/mqtt',
'wss://broker.hivemq.com:8884/mqtt'
];
const MQTT_MAX_SKEW_MS = 5 * 60 * 1000;
const seenMqttNoncesMap = new Map();
const hmacSyncTopicCache = new Map();
const sharedMqttMux = createMqttTopicMultiplexer({
brokers:WS_BROKERS,
createClient:(brokerUrl)=>{
if(typeof mqtt === 'undefined' || typeof mqtt.connect !== 'function')return null;
const baseOpts ={
clientId:`${MY_PEER_ID}_${Math.random().toString(36).slice(2,6)}`,
clean:true,
connectTimeout:6000,
reconnectPeriod:4000
};
const connectOpts =(typeof window !== 'undefined' && window.PEA_SMART_GRID_CONFIG?.getMqttConnectOptions)
?window.PEA_SMART_GRID_CONFIG.getMqttConnectOptions(brokerUrl,baseOpts)
:baseOpts;
return mqtt.connect(brokerUrl,connectOpts);
},
onPrimaryBrokerUnhealthy:(failedUrl)=>{
const cfgApi = typeof window !== 'undefined'?window.PEA_SMART_GRID_CONFIG:null;
if(!cfgApi || !failedUrl)return null;
const defaults = Array.isArray(cfgApi.defaultMqttBrokers)?cfgApi.defaultMqttBrokers:[];
if(defaults.includes(failedUrl))return null;
const curPriv = cfgApi.getPrivateMqttConfig?.();
if(!curPriv || !curPriv.enabled || curPriv.brokerUrl !== failedUrl)return null;
const rolled = cfgApi.rollbackPrivateMqttToLastKnownGood?.(
undefined,
undefined,
`เชื่อมต่อโบรกเกอร์ใหม่ (${failedUrl}) ไม่สำเร็จเกินกำหนด ระบบสลับกลับใช้ค่าเดิมอัตโนมัติ`
);
if(rolled && rolled.rolledBack){
return cfgApi.getPreferredMqttBrokers?.()|| defaults;
}
return null;
}
});
function reconnectMqttWithLatestConfig(){
const latestBrokers =(typeof window !== 'undefined' && window.PEA_SMART_GRID_CONFIG?.getPreferredMqttBrokers?.())|| WS_BROKERS;
return sharedMqttMux.setBrokersAndReconnect(latestBrokers);
}
async function pushAdminPrivateMqttPolicyToCloud(policyObj,opts ={}){
if(!isCurrentUserAdmin()){
throw new Error('เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่ตั้งค่าและซิงค์ Private MQTT ได้');
}
if(!policyObj || typeof policyObj !== 'object'){
throw new Error('รูปแบบข้อมูลนโยบาย Private MQTT ไม่ถูกต้อง');
}
const isGlobal = policyObj.scope !== 'branch';
const targetBr = isGlobal?'':normalizePeaGroupName(policyObj.targetBranch || '');
if(!isGlobal && !targetBr){
throw new Error('กรุณาเลือกกลุ่ม กฟส. ที่ต้องการบังคับใช้นโยบาย');
}
const nowIso = String(policyObj.updatedAt || new Date().toISOString());
const primaryKey = isGlobal?PRIV_MQTT_GLOBAL_KEY:(PRIV_MQTT_LOC_PREFIX + targetBr);
const makeShardEnv =(keyName,grpName,payloadRec)=>({
username:keyName,
group:grpName,
isSystemRegistry:true,
isSystemShard:true,
isOnline:false,
gpsDisabled:true,
lat:null,
lon:null,
updatedAt:nowIso,
lastSeenAt:nowIso,
recordsJson:JSON.stringify(payloadRec)
});
const deltaTechLocs ={};
deltaTechLocs[primaryKey]= makeShardEnv(primaryKey,isGlobal?'__ALL__':targetBr,policyObj);
const knownBranches = new Set(['กฟส.บึง',...Array.from(getValidSystemGroupsSet())]);
const curSelBr = normalizePeaGroupName(getCurrentUserGroup());
if(curSelBr)knownBranches.add(curSelBr);
try{
const pins = JSON.parse(rawStorageGet('elec_labeled_places_list')|| '[]');
if(Array.isArray(pins)){
pins.forEach((p)=>{
const og = normalizePeaGroupName(p?.ownerGroup);
if(og)knownBranches.add(og);
});
}
}catch(e){}
if(isGlobal && opts.clearBranchOverrides){
knownBranches.forEach((br)=>{
if(!br)return;
const clearedRec ={
enabled:false,
brokerUrl:'',
username:'',
password:'',
allowPublicFallback:true,
scope:'branch',
targetBranch:br,
cleared:true,
updatedAt:nowIso,
updatedBy:policyObj.updatedBy || 'admin'
};
deltaTechLocs[PRIV_MQTT_LOC_PREFIX + br]= makeShardEnv(PRIV_MQTT_LOC_PREFIX + br,br,clearedRec);
});
}
let nextLocJson = '';
try{
const locMap = JSON.parse(rawStorageGet('elec_tech_locations_map')|| '{}')||{};
locMap[primaryKey]= deltaTechLocs[primaryKey];
if(isGlobal && opts.clearBranchOverrides){
Object.keys(deltaTechLocs).forEach((k)=>{
if(k.startsWith(PRIV_MQTT_LOC_PREFIX)&& k !== PRIV_MQTT_GLOBAL_KEY){
locMap[k]= deltaTechLocs[k];
}
});
}
nextLocJson = JSON.stringify(locMap);
localStorage.setItem('elec_tech_locations_map',nextLocJson);
}catch(e){}
try{
if(sharedMqttMux.isConnected()&& hasValidMqttSecret()){
const ts = Date.now();
const topics = await getMqttTopicPairAsync(isGlobal?'กฟส.บึง':targetBr);
const destTopic = isGlobal?topics.globalTopic:topics.groupTopic;
const wireMap ={};
Object.keys(deltaTechLocs).forEach((dk)=>{wireMap[dk]= deltaTechLocs[dk];});
const enc = await encryptMqttPayloadAesGcm(JSON.stringify(wireMap),ts,'elec_tech_locations_map');
if(enc && sharedMqttMux.isConnected()){
sharedMqttMux.publish(destTopic,JSON.stringify({v:2,p:MY_PEER_ID,t:ts,k:'elec_tech_locations_map',d:enc}));
}
}
}catch(e){}
if(opts.reconnectLocalAfterAnnounce !== false){
try{reconnectMqttWithLatestConfig();}catch(e){}
}
try{notifyStorageUpdated('elec_tech_locations_map');}catch(e){}
unlockCloudWrite(30000);
const authUser = String(rawStorageGet('elec_app_current_user')|| '').trim();
const authToken = String(rawStorageGet('elec_app_session_token')|| '').trim();
const deltaBody ={
action:'patchDelta',
group:isGlobal?'':targetBr,
authUser,
authToken,
forceSheetWrite:true,
upsertedJobs:[],
removedJobKeys:[],
techLocDelta:{
_keepPins:true,
_keepDelPins:true,
_keepAuditLogs:true,
_keepBackups:true,
techLocations:deltaTechLocs
}
};
const targetUrls = new Map();
if(isGlobal){
const masterBase = getMasterCloudApiUrl();
targetUrls.set(masterBase.split('?')[0],buildScopedSheetUrl(masterBase,''));
const nodes = readCachedGroupNodesMap();
Object.values(nodes ||{}).forEach((nv)=>{
const wUrl = String(nv?.customWebAppUrl || '').trim();
if(isValidGasExecUrl(wUrl)){
const cleanBase = wUrl.split('?')[0];
if(!targetUrls.has(cleanBase)){
targetUrls.set(cleanBase,buildScopedSheetUrl(wUrl,''));
}
}
});
}else{
const brBase = getApiUrlForGroup(targetBr);
targetUrls.set(brBase.split('?')[0],buildScopedSheetUrl(brBase,targetBr));
}
const isConfirmedGasDeltaOk =(postOut)=>{
if(!postOut || !postOut.res)return false;
const txt = String(postOut.resText || '').trim();
if(!txt || txt.startsWith('<'))return false;
try{
const j = JSON.parse(txt);
return Boolean(
j &&
j.status === 'ok' &&
j.ok !== false &&
j.patched !== false &&
!j.unauthorized &&
!j.skippedQuota &&
!j.skippedBusyRam
);
}catch(e){
return false;
}
};
const results = await Promise.allSettled(
Array.from(targetUrls.values()).map((u)=> enqueueSharedCloudWrite(()=> nativePostWithBackoff(u,deltaBody,2)))
);
const syncedCount = results.filter((r)=> r.status === 'fulfilled' && isConfirmedGasDeltaOk(r.value)).length;
return{ok:syncedCount > 0,syncedNodes:syncedCount,totalNodes:targetUrls.size,key:primaryKey};
}
let lastMqttAuthSig = '';
let mqttConnectEpoch = 0;
const debounceMqttTimers ={};
const realtimeSubscribers = new Set();
let uiRefreshRaf = null;
const pendingRefreshKeys = new Set();
let mqttIncomingChain = Promise.resolve();
let cachedAesKeySource = '';
let cachedAesCryptoKeyPromise = null;
const pendingPostQueueByGroup = new Map();
let isPostWorkerRunning = false;
let inFlightPostGroupKey = '';
let localBroadcastCh = null;
try{if('BroadcastChannel' in window)localBroadcastCh = new BroadcastChannel(CHANNEL_NAME);}catch(e){}
function buildSyncScopeSig(explicitGroupOpt = undefined){
const logged = rawStorageGet('elec_app_logged_in')=== 'true';
if(!logged)return '__LOGGED_OUT__';
const u =(rawStorageGet('elec_app_current_user')|| '').trim();
const r =(rawStorageGet('elec_app_current_role')|| 'user').trim();
const g = explicitGroupOpt !== undefined
?normalizePeaGroupName(explicitGroupOpt)
:normalizePeaGroupName(getCurrentUserGroup());
const api = g?getApiUrlForGroup(g).split('?')[0]:getActiveCloudApiUrl(false).split('?')[0];
return `${u}::${r}::${g}::${api}`;
}
function getOrCreateScopeState(scopeSigOpt = undefined){
const sig = scopeSigOpt || buildSyncScopeSig();
if(!scopeSyncStateMap.has(sig)){
if(scopeSyncStateMap.size >= 15){
const oldestKey = scopeSyncStateMap.keys().next().value;
scopeSyncStateMap.delete(oldestKey);
}
scopeSyncStateMap.set(sig,{
syncedJobHashes:new Map(),
syncedDeletedJobKeys:new Map(),
lastCloudTechLocSnapshot:null,
hasFirstBaseline:false,
hasLocalEquipMutation:false,
equipMutationSeq:0,
lastPinsHash:'',
lastDelPinsHash:'',
lastAuditLogsHash:'',
lastBackupsHash:'',
lastSyncedLocalPinsStr:null,
lastSyncedLocalDelPinsStr:null,
lastSyncedLocalAuditStr:null,
lastSyncedLocalBackupsStr:null
});
}
return scopeSyncStateMap.get(sig);
}
function getSafePostMessageTargetOrigin(){
return(window.location.origin && window.location.origin !== 'null')?window.location.origin:'*';
}
function sendSafeFramePostMessage(msg){
const targetOrigin = getSafePostMessageTargetOrigin();
try{
if(isEmbeddedIframe && window.parent && window.parent !== window)window.parent.postMessage(msg,targetOrigin);
document.getElementById('leftBrowserIframe')?.contentWindow?.postMessage(msg,targetOrigin);
}catch(e){}
}
function seedMqttJobBaseline(){
try{
mqttSentJobSigMap.clear();
['elecReportsComplete_all','fault_reports_all'].forEach(sk =>{
const isF =(sk === 'fault_reports_all');
const kf = isF?'timestamp':'dateTimeSaved';
const arr = JSON.parse(rawStorageGet(sk)|| '[]');
if(!Array.isArray(arr))return;
arr.forEach(it =>{
if(it && it[kf]){
const jGrp = normalizePeaGroupName(getJobGroupName(it)|| 'กฟส.บึง')|| 'กฟส.บึง';
mqttSentJobSigMap.set(makeScopedJobSigKey(jGrp,isF,it[kf]),JSON.stringify(it));
}
});
});
}catch(e){}
}
function snapshotCleanLocalEquipStrings(){
if(rawStorageGet('elec_tech_has_pending_push')=== 'true' || simSandbox.active)return;
const grp = normalizePeaGroupName(getCurrentUserGroup()|| '');
const st = getOrCreateScopeState(buildSyncScopeSig(grp));
let pinsStr = rawStorageGet('elec_labeled_places_list')|| '[]';
let auditStr = rawStorageGet('elec_deleted_equip_audit_logs')|| '[]';
const rawBkStr = rawStorageGet('elec_cloud_group_backups_map')|| '{}';
if(grp){
try{
pinsStr = JSON.stringify(JSON.parse(pinsStr || '[]').filter(p => p && normalizePeaGroupName(p.ownerGroup || 'กฟส.บึง')=== grp));
auditStr = JSON.stringify(JSON.parse(auditStr || '[]').filter(l => l && normalizePeaGroupName(l.ownerGroup || 'กฟส.บึง')=== grp));
}catch(e){}
}
st.lastSyncedLocalPinsStr = pinsStr;
st.lastSyncedLocalDelPinsStr = rawStorageGet('elec_deleted_labeled_places_map')|| '{}';
st.lastSyncedLocalAuditStr = auditStr;
st.lastSyncedLocalBackupsStr = grp?filterBackupsJsonForGroup(rawBkStr,grp):slimGroupBackupsJson(rawBkStr);
}
function hashString(str){
let h = 0;const s = String(str || 'default');
for(let i = 0;i < s.length;i++){h =((h << 5)- h)+ s.charCodeAt(i);h |= 0;}
return Math.abs(h);
}
function uint8ToBase64(bytes){
let bin = '';
const chunk = 0x8000;
for(let i = 0;i < bytes.length;i += chunk){
bin += String.fromCharCode.apply(null,bytes.subarray(i,i + chunk));
}
return btoa(bin);
}
function base64ToUint8(b64Str){
const norm = String(b64Str || '').trim().replace(/-/g,'+').replace(/_/g,'/');
const pad = norm.length % 4 === 0?'':'='.repeat(4 -(norm.length % 4));
const bin = atob(norm + pad);
const out = new Uint8Array(bin.length);
for(let i = 0;i < bin.length;i++)out[i]= bin.charCodeAt(i);
return out;
}
function getStoredMqttSecretB64(){
return String(rawStorageGet(MQTT_SECRET_STORAGE_KEY)|| '').trim();
}
function hasValidMqttSecret(){
return getStoredMqttSecretB64().length >= 32 && Boolean(window.crypto?.subtle);
}
function clearMqttKeyAndDisconnect(){
mqttConnectEpoch++;
cachedAesKeySource = '';
cachedAesCryptoKeyPromise = null;
lastMqttAuthSig = '';
hmacSyncTopicCache.clear();
sharedMqttMux.removeConsumer('core-sync');
}
function applyServerMqttKey(rawKeyB64,broadcastToPeers = true){
const cleanKey = String(rawKeyB64 || '').trim();
if(cleanKey.length < 32)return false;
const prevKey = getStoredMqttSecretB64();
if(prevKey !== cleanKey){
rawStorageSet(MQTT_SECRET_STORAGE_KEY,cleanKey);
cachedAesKeySource = '';
cachedAesCryptoKeyPromise = null;
hmacSyncTopicCache.clear();
if(broadcastToPeers){
const syncMsg ={type:'PEA_MQTT_KEY_SYNC',sender:MY_PEER_ID,ts:Date.now()};
try{localBroadcastCh?.postMessage(syncMsg);}catch(e){}
sendSafeFramePostMessage(syncMsg);
}
}
if(rawStorageGet('elec_app_logged_in')=== 'true' &&(!sharedMqttMux.isConnected()|| prevKey !== cleanKey || !lastMqttAuthSig)){
connectMqttLiveBus(true);
}
return true;
}
async function getAesGcmCryptoKey(){
const secretB64 = getStoredMqttSecretB64();
if(!secretB64 || !window.crypto?.subtle)return null;
if(cachedAesCryptoKeyPromise && cachedAesKeySource === secretB64){
return cachedAesCryptoKeyPromise;
}
cachedAesKeySource = secretB64;
cachedAesCryptoKeyPromise =(async()=>{
try{
let keyBytes = base64ToUint8(secretB64);
if(keyBytes.byteLength !== 32){
const hashBuf = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secretB64));
keyBytes = new Uint8Array(hashBuf);
}
return await crypto.subtle.importKey(
'raw',
keyBytes,
{name:'AES-GCM'},
false,
['encrypt','decrypt']
);
}catch(e){
cachedAesKeySource = '';
cachedAesCryptoKeyPromise = null;
return null;
}
})();
return cachedAesCryptoKeyPromise;
}
async function encryptMqttPayloadAesGcm(plainStr,ts,pktKey){
const cryptoKey = await getAesGcmCryptoKey();
if(!cryptoKey)return null;
try{
const iv = crypto.getRandomValues(new Uint8Array(12));
const aadBytes = new TextEncoder().encode(`${MY_PEER_ID}|${ts}|${pktKey}`);
const plainBytes = new TextEncoder().encode(String(plainStr??''));
const cipherBuf = await crypto.subtle.encrypt(
{name:'AES-GCM',iv,additionalData:aadBytes,tagLength:128},
cryptoKey,
plainBytes
);
const cipherBytes = new Uint8Array(cipherBuf);
const combined = new Uint8Array(iv.byteLength + cipherBytes.byteLength);
combined.set(iv,0);
combined.set(cipherBytes,iv.byteLength);
return 'ENC2_' + uint8ToBase64(combined);
}catch(e){
return null;
}
}
async function decryptMqttPayloadAesGcm(pkt){
if(!pkt || typeof pkt.d !== 'string' || !pkt.d.startsWith('ENC2_')|| !pkt.p || !pkt.t || !pkt.k)return null;
const now = Date.now();
const pktTs = Number(pkt.t)|| 0;
if(!pktTs || Math.abs(now - pktTs)> MQTT_MAX_SKEW_MS)return null;
const cryptoKey = await getAesGcmCryptoKey();
if(!cryptoKey)return null;
try{
const rawBytes = base64ToUint8(pkt.d.slice(5));
if(rawBytes.byteLength <= 28)return null;
const iv = rawBytes.subarray(0,12);
const nonceId = `${pkt.p}_${uint8ToBase64(iv)}`;
if(seenMqttNoncesMap.has(nonceId))return null;
const cipherWithTag = rawBytes.subarray(12);
const aadBytes = new TextEncoder().encode(`${pkt.p}|${pktTs}|${pkt.k}`);
const plainBuf = await crypto.subtle.decrypt(
{name:'AES-GCM',iv,additionalData:aadBytes,tagLength:128},
cryptoKey,
cipherWithTag
);
seenMqttNoncesMap.set(nonceId,now);
if(seenMqttNoncesMap.size > 600){
for(const[nk,seenAt]of seenMqttNoncesMap.entries()){
if(now - seenAt > MQTT_MAX_SKEW_MS)seenMqttNoncesMap.delete(nk);
}
if(seenMqttNoncesMap.size > 1200){
for(const nk of seenMqttNoncesMap.keys()){
seenMqttNoncesMap.delete(nk);
if(seenMqttNoncesMap.size <= 900)break;
}
}
}
return new TextDecoder('utf-8').decode(plainBuf);
}catch(e){
return null;
}
}
function getMqttSecurityStatus(){
const busStats = sharedMqttMux.getStats();
return{
cipher:'AES-256-GCM (WebCrypto 128-bit Auth Tag)',
topicDerivation:'HMAC-SHA-256',
hasServerKey:hasValidMqttSecret(),
mqttConnected:busStats.connected,
activeNodeUrl:getActiveCloudApiUrl(false),
broker:busStats.activeBrokerUrl,
sharedBus:busStats
};
}
function ensureMySessionTokenSyncedInUsers(usersArr){
if(!Array.isArray(usersArr)|| rawStorageGet('elec_app_logged_in')!== 'true')return usersArr;
const curUser =(rawStorageGet('elec_app_current_user')|| '').trim();if(!curUser)return usersArr;
const isAdmin = isCurrentUserAdmin();
let localToken = rawStorageGet('elec_app_session_token')|| '';
if(!localToken){localToken = 'sess_' + Date.now();rawStorageSet('elec_app_session_token',localToken);}
usersArr.forEach(u =>{
if(!u?.username)return;
if(isUsernameMatchingAccount(curUser,u.username)){
u.sessionToken = localToken;
if(typeof u.role === 'string' && u.role.includes('::')){const parts = u.role.split('::');parts[1]= localToken;u.role = parts.join('::');}
}else if(!isAdmin){
u.sessionToken = '';
}
});
return sanitizeUserAccountsForStorage(usersArr);
}
function scheduleRealtimeRefresh(changedKey){
if(changedKey)pendingRefreshKeys.add(changedKey);
if(uiRefreshRaf)return;
uiRefreshRaf = requestAnimationFrame(()=>{
uiRefreshRaf = null;
const keys = Array.from(pendingRefreshKeys);
pendingRefreshKeys.clear();
const hasPendingPinMqtt = Boolean(debounceMqttTimers['elec_labeled_places_list']|| debounceMqttTimers['elec_deleted_labeled_places_map']);
if(keys.includes('elec_labeled_places_list')){
refreshRamPinsIndex();
if(!hasPendingPinMqtt)seedMqttPinBaseline(ramIndex.pinsList);
}
if(keys.includes('elec_deleted_labeled_places_map')){
refreshRamDelPinsIndex();
if(!hasPendingPinMqtt)seedMqttDelPinBaseline(ramIndex.delPinsObj);
}
if(keys.includes('elecReportsComplete_all')|| keys.includes('fault_reports_all')){
if(!debounceMqttTimers['elecReportsComplete_all']&& !debounceMqttTimers['fault_reports_all']){
seedMqttJobBaseline();
}
}
if(keys.includes('elec_user_accounts'))cachedAccountsStr = '';
realtimeSubscribers.forEach(fn =>{try{fn(keys);}catch(e){}});
keys.forEach(k =>{
try{window.dispatchEvent(new StorageEvent('storage',{key:k,newValue:rawStorageGet(k)}));}catch(e){}
});
});
}
function isPinIncomingStrictlyNewer(inPin,exPin){
if(!exPin)return true;
const inMs = parseThaiOrIsoDateMs(inPin.updatedAt);
const exMs = parseThaiOrIsoDateMs(exPin.updatedAt);
if(inMs > exMs)return true;
if(inMs === exMs && JSON.stringify(inPin)!== JSON.stringify(exPin))return true;
return false;
}
function applyIncomingPinDeltaPacket(deltaJsonStr){
if(!deltaJsonStr)return;
isApplyingRemotePacket = true;
try{
const d = JSON.parse(deltaJsonStr);
const isAdmin =(rawStorageGet('elec_app_current_role')|| 'user')=== 'admin';
const myGrp = isAdmin
?normalizePeaGroupName(getCurrentUserGroup())
:(normalizePeaGroupName(getCurrentUserGroup()|| 'กฟส.บึง')|| 'กฟส.บึง');
const curSt = getOrCreateScopeState(buildSyncScopeSig(myGrp));
refreshRamDelPinsIndex();
const curDel ={...(ramIndex.delPinsObj ||{})};
let delChanged = false;
if(d?.deletedMap && typeof d.deletedMap === 'object'){
Object.entries(d.deletedMap).forEach(([pid,iso])=>{
if(!pid || !iso)return;
if(!curDel[pid]|| parseThaiOrIsoDateMs(iso)> parseThaiOrIsoDateMs(curDel[pid])){
curDel[pid]= iso;
delChanged = true;
}
mqttSentDelPinMap.set(pid,String(curDel[pid]));
});
}
if(delChanged)localStorage.setItem('elec_deleted_labeled_places_map',JSON.stringify(curDel));
const curPins = simSandbox.active
?JSON.parse(rawStorageGet('elec_labeled_places_list')|| '[]')
:(ramIndex.pinsRaw?ramIndex.pinsList:JSON.parse(rawStorageGet('elec_labeled_places_list')|| '[]'));
const pinMap = new Map();
curPins.forEach(p =>{
if(!p?.id)return;
const pMs = parseThaiOrIsoDateMs(p.updatedAt);
if(curDel[p.id]&& pMs <= parseThaiOrIsoDateMs(curDel[p.id]))return;
pinMap.set(p.id,p);
});
let pinsChanged = pinMap.size !== curPins.length;
if(Array.isArray(d?.upserted)){
d.upserted.forEach(p =>{
if(!p?.id)return;
const pGrp = normalizePeaGroupName(p.ownerGroup || 'กฟส.บึง')|| 'กฟส.บึง';
if(!isAdmin && pGrp !== myGrp)return;
if(isAdmin && myGrp && pGrp !== myGrp)return;
const pMs = parseThaiOrIsoDateMs(p.updatedAt);
if(curDel[p.id]&& pMs <= parseThaiOrIsoDateMs(curDel[p.id]))return;
if(isPinIncomingStrictlyNewer(p,pinMap.get(p.id))){
pinMap.set(p.id,p);
pinsChanged = true;
}
});
}
if(simSandbox.active){
if(pinsChanged){
const cleanRealStr = sanitizePinsBeforeWrite(JSON.stringify(Array.from(pinMap.values())),false,false,myGrp);
rawStorageSet('elec_labeled_places_list',cleanRealStr);
curSt.lastSyncedLocalPinsStr = myGrp
?JSON.stringify(JSON.parse(cleanRealStr || '[]').filter(p => p && normalizePeaGroupName(p.ownerGroup || 'กฟส.บึง')=== myGrp))
:cleanRealStr;
}
if(delChanged)curSt.lastSyncedLocalDelPinsStr = rawStorageGet('elec_deleted_labeled_places_map')|| '{}';
if((pinsChanged || delChanged)&& typeof window.__mergeCloudEquipRegistry === 'function'){
window.__mergeCloudEquipRegistry({
electricEquipmentPins:Array.from(pinMap.values()),
deletedElectricEquipmentMap:curDel
});
}
invalidateSheetCaches();
return;
}
if(pinsChanged){
localStorage.setItem('elec_labeled_places_list',JSON.stringify(Array.from(pinMap.values())));
seedMqttPinBaseline(ramIndex.pinsList);
snapshotCleanLocalEquipStrings();
invalidateSheetCaches();
scheduleRealtimeRefresh('elec_labeled_places_list');
}else if(delChanged){
seedMqttDelPinBaseline(ramIndex.delPinsObj);
snapshotCleanLocalEquipStrings();
invalidateSheetCaches();
scheduleRealtimeRefresh('elec_deleted_labeled_places_map');
}
}catch(e){}finally{isApplyingRemotePacket = false;}
}
function applyIncomingJobResetPacket(resetJsonStr){
if(!resetJsonStr)return;
isApplyingRemotePacket = true;
try{
const meta = JSON.parse(resetJsonStr);
if(!meta || !meta.lastResetAtMs)return;
if(Array.isArray(meta.clearedKeys)&& meta.clearedKeys.length > 0){
const delReg = getDeletedJobsRegistry(),closedReg = getClosedJobsRegistry();
const rstMs = Number(meta.lastResetAtMs)|| Date.now();
meta.clearedKeys.forEach(rk =>{
if(rk){
delReg[rk]= Math.max(Number(delReg[rk]|| 0),rstMs);
delete closedReg[rk];
}
});
localStorage.setItem('elec_deleted_jobs_registry',JSON.stringify(delReg));
syncClosedRegistryObject(closedReg);
scheduleRealtimeRefresh('elecReportsComplete_all');
scheduleRealtimeRefresh('fault_reports_all');
}
delete meta.clearedKeys;
const grp = normalizePeaGroupName(meta.group || getCurrentUserGroup()|| 'กฟส.บึง')|| 'กฟส.บึง';
const locMap = getTechLocationsMap();
const metaKey = JOB_RESET_META_PREFIX + grp;
const prevMeta = locMap[metaKey]|| null;
const incRstMs = Number(meta.lastResetAtMs || 0);
const prevMs = Number(prevMeta?.lastResetAtMs || 0);
const hasNewerCutoff = incRstMs >= prevMs ||
getEffectiveResetCutoffForType(meta,false)> getEffectiveResetCutoffForType(prevMeta,false)||
getEffectiveResetCutoffForType(meta,true)> getEffectiveResetCutoffForType(prevMeta,true);
if(hasNewerCutoff){
const mergedMeta = mergeJobResetMetaRecord(prevMeta,meta,grp);
locMap[metaKey]= mergedMeta;
lastAppliedResetMsMap.set(metaKey,{
r:Number(mergedMeta.lastResetAtMs || 0),
o:getEffectiveResetCutoffForType(mergedMeta,false),
f:getEffectiveResetCutoffForType(mergedMeta,true)
});
localStorage.setItem('elec_tech_locations_map',JSON.stringify(locMap));
applyJobResetMetaToLocalStorage(mergedMeta);
scheduleRealtimeRefresh('elec_tech_locations_map');
}
}catch(e){}finally{isApplyingRemotePacket = false;}
}
function applyIncomingLivePacket(key,incomingValStr){
if(!incomingValStr)return;
if(simSandbox.active && key === 'elec_labeled_places_list'){
try{applyIncomingPinDeltaPacket(JSON.stringify({upserted:JSON.parse(incomingValStr || '[]')}));}catch(e){}
return;
}
isApplyingRemotePacket = true;
try{
const curStr = rawStorageGet(key);
if(curStr === incomingValStr)return;
const isAdmin =(rawStorageGet('elec_app_current_role')|| 'user')=== 'admin';
const myGrp = isAdmin
?normalizePeaGroupName(getCurrentUserGroup())
:(normalizePeaGroupName(getCurrentUserGroup()|| 'กฟส.บึง')|| 'กฟส.บึง');
if(key === 'elecReportsComplete_all' || key === 'fault_reports_all'){
const isFault =(key === 'fault_reports_all'),kField = isFault?'timestamp':'dateTimeSaved';
const delReg = getDeletedJobsRegistry(),closedReg = getClosedJobsRegistry();
const cancelJobMap = JSON.parse(rawStorageGet('elec_cancelled_job_nav_map')|| '{}');
let closedChanged = false;
const map = new Map();
JSON.parse(curStr || '[]').forEach(it =>{
if(it?.[kField]&& !delReg[it[kField]]&&(isAdmin || canCurrentUserSeeJob(it))){
const jGrp = normalizePeaGroupName(getJobGroupName(it)|| 'กฟส.บึง')|| 'กฟส.บึง';
map.set(makeScopedJobSigKey(jGrp,isFault,it[kField]),it);
}
});
JSON.parse(incomingValStr || '[]').forEach(inItem =>{
if(!inItem?.[kField]|| delReg[inItem[kField]])return;
if(inItem.techReport && isAutoGeneratedFakeClosure(inItem.techReport))delete inItem.techReport;
const itemOwnerGrp = normalizePeaGroupName(getJobGroupName(inItem)|| 'กฟส.บึง')|| 'กฟส.บึง';
inItem.ownerGroup = itemOwnerGrp;
if(!isAdmin && !canCurrentUserSeeJob(inItem))return;
const rawId = inItem[kField];
const scopedJobKey = makeScopedJobSigKey(itemOwnerGrp,isFault,rawId);
const itemResetMeta = getBranchJobResetMeta(itemOwnerGrp);
const typeCutoffMs = getEffectiveResetCutoffForType(itemResetMeta,isFault);
if(typeCutoffMs > 0 && !map.has(scopedJobKey)){
const chk = isFault?{...inItem,jobType:'fault'}:inItem;
if(isJobCompletedShared(chk,closedReg)){
const touchMs = Math.max(parseJobTimeMs(inItem),parseThaiOrIsoDateMs(inItem.editedAt),parseThaiOrIsoDateMs(inItem.techReport?.updatedAt));
if(touchMs > 0 && touchMs <(typeCutoffMs - 1500))return;
}
}
const ex = map.get(scopedJobKey);
if(!ex){
map.set(scopedJobKey,inItem);
mqttSentJobSigMap.set(scopedJobKey,JSON.stringify(inItem));
return;
}
const inRepMs = parseThaiOrIsoDateMs(inItem.techReport?.updatedAt);
const exRepMs = parseThaiOrIsoDateMs(ex.techReport?.updatedAt);
const bestRep = inRepMs >= exRepMs?(inItem.techReport || ex.techReport):ex.techReport;
const bestRepMs = parseThaiOrIsoDateMs(bestRep?.updatedAt);
const inReopenMs = parseThaiOrIsoDateMs(inItem.reopenedAt);
const exReopenMs = parseThaiOrIsoDateMs(ex.reopenedAt);
const latestReopen = inReopenMs >= exReopenMs?inItem.reopenedAt:ex.reopenedAt;
const latestReopenMs = Math.max(inReopenMs,exReopenMs);
const validRep =(latestReopenMs > 0 &&(bestRepMs <= 0 || latestReopenMs > bestRepMs))?undefined:bestRep;
if(!validRep && latestReopenMs > 0 && closedReg[rawId]&& latestReopenMs >= parseThaiOrIsoDateMs(closedReg[rawId]?.updatedAt)){
delete closedReg[rawId];
closedChanged = true;
}
const inCancelMs = parseThaiOrIsoDateMs(inItem.navCancelledAt);
const exCancelMs = parseThaiOrIsoDateMs(ex.navCancelledAt);
const cancelIso = cancelJobMap[rawId]||(inCancelMs >= exCancelMs?inItem.navCancelledAt:ex.navCancelledAt)|| '';
const cancelMs = parseThaiOrIsoDateMs(cancelIso);
const inNavMs = parseThaiOrIsoDateMs(inItem.techNav?.updatedAt);
const exNavMs = parseThaiOrIsoDateMs(ex.techNav?.updatedAt);
let bestNav = inNavMs >= exNavMs?(inItem.techNav || ex.techNav):ex.techNav;
const bestNavMs = parseThaiOrIsoDateMs(bestNav?.updatedAt);
if((validRep && String(validRep.status || '').includes('เสร็จสิ้น'))||(cancelMs > 0 &&(bestNavMs <= 0 || cancelMs >= bestNavMs))){
bestNav = undefined;
}
const exEditMs = parseThaiOrIsoDateMs(ex.editedAt);
const inEditMs = parseThaiOrIsoDateMs(inItem.editedAt);
const baseCore = exEditMs > inEditMs?{...inItem,...ex}:{...ex,...inItem};
let fmtText = baseCore.formattedText || '';
if(!validRep && fmtText.includes('--- 🛠️ ผลตรวจสอบหน้างาน ---'))fmtText = fmtText.split('\n\n--- 🛠️ ผลตรวจสอบหน้างาน ---')[0];
const merged ={...baseCore,formattedText:fmtText,ownerGroup:itemOwnerGrp,techReport:validRep,reopenedAt:latestReopen || undefined,navCancelledAt:cancelIso || undefined};
if(!validRep)delete merged.techReport;
if(bestNav)merged.techNav = bestNav;else delete merged.techNav;
map.set(scopedJobKey,merged);
mqttSentJobSigMap.set(scopedJobKey,JSON.stringify(merged));
});
const capped = capJobsListPreservePending(Array.from(map.values()),isFault,closedReg,MAX_JOBS_PER_TYPE);
localStorage.setItem(key,JSON.stringify(capped));
if(closedChanged){syncClosedRegistryObject(closedReg);scheduleRealtimeRefresh('elec_closed_jobs_registry');}
}else if(key === 'elec_deleted_labeled_places_map'){
const mergedDel ={...JSON.parse(curStr || '{}'),...JSON.parse(incomingValStr || '{}')};
localStorage.setItem(key,JSON.stringify(mergedDel));
seedMqttDelPinBaseline(ramIndex.delPinsObj);
snapshotCleanLocalEquipStrings();
scheduleRealtimeRefresh('elec_labeled_places_list');
}else if(key === 'elec_labeled_places_list'){
const delEquip = JSON.parse(rawStorageGet('elec_deleted_labeled_places_map')|| '{}');
const curArr = JSON.parse(curStr || '[]');
const pinMap = new Map();
curArr.forEach(p =>{
if(!p?.id)return;
const pMs = parseThaiOrIsoDateMs(p.updatedAt);
if(delEquip[p.id]&& pMs <= parseThaiOrIsoDateMs(delEquip[p.id]))return;
pinMap.set(p.id,p);
});
let changed = pinMap.size !== curArr.length;
JSON.parse(incomingValStr || '[]').forEach(p =>{
if(!p?.id)return;
const pGrp = normalizePeaGroupName(p.ownerGroup || 'กฟส.บึง')|| 'กฟส.บึง';
if(!isAdmin && pGrp !== myGrp)return;
if(isAdmin && myGrp && pGrp !== myGrp)return;
const pMs = parseThaiOrIsoDateMs(p.updatedAt);
if(delEquip[p.id]&& pMs <= parseThaiOrIsoDateMs(delEquip[p.id]))return;
if(isPinIncomingStrictlyNewer(p,pinMap.get(p.id))){pinMap.set(p.id,p);changed = true;}
});
if(!changed)return;
localStorage.setItem(key,JSON.stringify(Array.from(pinMap.values())));
seedMqttPinBaseline(ramIndex.pinsList);
snapshotCleanLocalEquipStrings();
}else if(key === 'elec_deleted_equip_audit_logs'){
const logMap = new Map();
JSON.parse(curStr || '[]').forEach(l =>{
const lGrp = normalizePeaGroupName(l?.ownerGroup || 'กฟส.บึง')|| 'กฟส.บึง';
if(l?.logId &&(isAdmin || lGrp === myGrp))logMap.set(l.logId,l);
});
JSON.parse(incomingValStr || '[]').forEach(l =>{
const lGrp = normalizePeaGroupName(l?.ownerGroup || 'กฟส.บึง')|| 'กฟส.บึง';
if(l?.logId &&((isAdmin && !myGrp)|| lGrp === myGrp))logMap.set(l.logId,l);
});
localStorage.setItem(key,JSON.stringify(Array.from(logMap.values())));
snapshotCleanLocalEquipStrings();
}else if(key === 'elec_tech_locations_map'){
mergeTechLocationsMap(JSON.parse(incomingValStr || '{}'));
}else if(key === 'elec_user_accounts'){
cachedAccountsStr = '';
localStorage.setItem(key,JSON.stringify(ensureMySessionTokenSyncedInUsers(JSON.parse(incomingValStr || '[]'))));
}else if(key === 'elec_closed_jobs_registry'){
const curClosed = JSON.parse(curStr || '{}');
const incClosed = JSON.parse(incomingValStr || '{}');
const mergedClosed ={...curClosed};
Object.entries(incClosed).forEach(([jk,repObj])=>{
if(!jk || !repObj)return;
if(!isAdmin){
const rGrp = normalizePeaGroupName(repObj.ownerGroup || getUserGroupName(repObj.inspector || '')|| '');
if(rGrp && rGrp !== myGrp)return;
}
if(!mergedClosed[jk]|| parseThaiOrIsoDateMs(repObj.updatedAt)>= parseThaiOrIsoDateMs(mergedClosed[jk]?.updatedAt)){
mergedClosed[jk]= repObj;
}
});
syncClosedRegistryObject(mergedClosed);
}else if(key === 'elec_deleted_jobs_registry' || key === 'elec_active_equip_nav_map_v2' || key.includes('cancelled')){
localStorage.setItem(key,JSON.stringify({...JSON.parse(curStr || '{}'),...JSON.parse(incomingValStr || '{}')}));
}else{
localStorage.setItem(key,incomingValStr);
}
if(rawStorageGet(key)!== curStr){
invalidateSheetCaches();
scheduleRealtimeRefresh(key);
}
}catch(e){}finally{isApplyingRemotePacket = false;}
}
function unlockCloudWrite(durationMs = 20000){
allowWriteUntilMs = Math.max(allowWriteUntilMs,Date.now()+(Number(durationMs)|| 20000));
}
function isCloudWriteUnlocked(){
return Date.now()<= allowWriteUntilMs;
}
function invalidateSheetCaches(){
sheetMemoryCacheMap.clear();
sheetEtagSnapshotMap.clear();
}
function forceCloudRead(){
forceManualGet = true;
invalidateSheetCaches();
}
function onRealtimeChange(fn){
if(typeof fn === 'function')realtimeSubscribers.add(fn);
return()=> realtimeSubscribers.delete(fn);
}
function notifyStorageUpdated(keysArr){
(Array.isArray(keysArr)?keysArr:[keysArr]).forEach(k =>{
if(k)scheduleRealtimeRefresh(k);
});
}
function createTrailingAsyncQueue(asyncFn){
let running = false,queuedArgs = null,waiters =[];
const drain = async()=>{
if(running || !queuedArgs)return;
running = true;
const args = queuedArgs,batch = waiters;
queuedArgs = null;waiters =[];
try{
const res = await asyncFn.apply(null,args);
batch.forEach(w => w.resolve(res));
}catch(err){
batch.forEach(w => w.reject(err));
}finally{
running = false;
if(queuedArgs)drain();
}
};
return function(...args){
return new Promise((resolve,reject)=>{
queuedArgs = args;
waiters.push({resolve,reject});
drain();
});
};
}
function enterSimSandbox(workingPins){
simSandbox.active = true;
simSandbox.committing = false;
simSandbox.deferredCloudLocReg = null;
simSandbox.workingJson = JSON.stringify(Array.isArray(workingPins)?workingPins:[]);
refreshRamPinsIndex(workingPins);
}
function exitSimSandbox(commitPinsOrNull = null){
const deferred = simSandbox.deferredCloudLocReg;
simSandbox.deferredCloudLocReg = null;
if(Array.isArray(commitPinsOrNull)){
simSandbox.committing = true;
simSandbox.active = false;
localStorage.setItem('elec_labeled_places_list',JSON.stringify(commitPinsOrNull));
simSandbox.committing = false;
}else{
simSandbox.active = false;
simSandbox.committing = false;
ramIndex.pinsRaw = null;
refreshRamPinsIndex();
if(deferred && typeof window.__mergeCloudEquipRegistry === 'function'){
window.__mergeCloudEquipRegistry(deferred);
}
}
}
function broadcastSameDevice(key,extraMeta = null){
const msg ={type:'PEA_SAME_DEVICE_KV',sender:MY_PEER_ID,key,extraMeta,ts:Date.now()};
try{localBroadcastCh?.postMessage(msg);}catch(e){}
sendSafeFramePostMessage(msg);
}
function handleSameDeviceMsg(msg){
if(!msg || typeof msg !== 'object' || msg.sender === MY_PEER_ID)return;
if(msg.type === 'PEA_MQTT_KEY_SYNC'){
cachedAesKeySource = '';
cachedAesCryptoKeyPromise = null;
if(rawStorageGet('elec_app_logged_in')=== 'true' && hasValidMqttSecret()){
connectMqttLiveBus(true);
}
return;
}
if(msg.type === 'PEA_JOB_RESET_BROADCAST' && msg.resetMeta){
applyIncomingJobResetPacket(JSON.stringify(msg.resetMeta));
return;
}
if(msg.type === 'PEA_SAME_DEVICE_KV' && msg.key){
if(msg.key === 'elec_app_current_group'){
invalidateSheetCaches();
if(rawStorageGet('elec_app_logged_in')=== 'true')connectMqttLiveBus(true);
}
scheduleRealtimeRefresh(msg.key);
}
}
if(localBroadcastCh)localBroadcastCh.onmessage =(e)=> handleSameDeviceMsg(e.data);
window.addEventListener('message',(e)=>{
if(window.location.origin && window.location.origin !== 'null' && e.origin !== window.location.origin)return;
const iframeWin = document.getElementById('leftBrowserIframe')?.contentWindow;
const isTrustedFrame =(e.source === window)||
(window.parent && window.parent !== window && e.source === window.parent)||
Boolean(iframeWin && e.source === iframeWin);
if(!isTrustedFrame)return;
handleSameDeviceMsg(e.data);
});
async function getMqttTopicPairAsync(explicitGroupOpt = undefined){
const secret = getStoredMqttSecretB64();
const masterUrl = getMasterCloudApiUrl().split('?')[0];
const rawGrp = explicitGroupOpt !== undefined?explicitGroupOpt:getCurrentUserGroup();
const grp = normalizePeaGroupName(rawGrp || 'กฟส.บึง')|| 'กฟส.บึง';
const cacheKey = `${masterUrl}::${secret}::${grp}`;
const hit = hmacSyncTopicCache.get(cacheKey);
if(hit)return hit;
const derived = await deriveCoreSyncTopicsHmac(secret,masterUrl,grp);
if(hmacSyncTopicCache.size >= 120){
const oldest = hmacSyncTopicCache.keys().next().value;
if(oldest !== undefined)hmacSyncTopicCache.delete(oldest);
}
hmacSyncTopicCache.set(cacheKey,derived);
return derived;
}
function handleCoreSyncMqttMessage(_topic,payloadBuf){
let pkt = null;
try{pkt = JSON.parse(payloadBuf.toString());}catch(e){return;}
if(!pkt || pkt.p === MY_PEER_ID || !pkt.d || !pkt.t || !pkt.k)return;
mqttIncomingChain = mqttIncomingChain.then(async()=>{
const plain = await decryptMqttPayloadAesGcm(pkt);
if(plain === null)return;
if(pkt.k === '__PIN_DELTA__')applyIncomingPinDeltaPacket(plain);
else if(pkt.k === '__JOB_RESET_META__')applyIncomingJobResetPacket(plain);
else if(SYNC_KEYS.has(pkt.k))applyIncomingLivePacket(pkt.k,plain);
}).catch(()=>{});
}
function connectMqttLiveBus(forceResubscribe = false){
if(typeof mqtt === 'undefined' || typeof mqtt.connect !== 'function')return;
if(rawStorageGet('elec_app_logged_in')!== 'true' || !hasValidMqttSecret()){
lastMqttAuthSig = '';
sharedMqttMux.removeConsumer('core-sync');
return;
}
const desiredBrokers =(typeof window !== 'undefined' && window.PEA_SMART_GRID_CONFIG?.getPreferredMqttBrokers?.())|| WS_BROKERS;
const curMuxStats = sharedMqttMux.getStats();
const brokersChanged =
Array.isArray(desiredBrokers)&&
desiredBrokers.length > 0 &&
desiredBrokers.join('|')!==(curMuxStats.brokers ||[]).join('|');
if(brokersChanged){
lastMqttAuthSig = '';
sharedMqttMux.setBrokersAndReconnect(desiredBrokers);
}
const myEpoch = ++mqttConnectEpoch;
const isAdminAllMode = isCurrentUserAdmin()&& !normalizePeaGroupName(getCurrentUserGroup());
getMqttTopicPairAsync().then((topics)=>{
if(myEpoch !== mqttConnectEpoch)return;
if(rawStorageGet('elec_app_logged_in')!== 'true' || !hasValidMqttSecret()){
lastMqttAuthSig = '';
sharedMqttMux.removeConsumer('core-sync');
return;
}
const subList = isAdminAllMode?[topics.wildcardTopic]:[topics.globalTopic,topics.groupTopic];
const authSig = subList.join('|');
if(lastMqttAuthSig === authSig && !forceResubscribe && sharedMqttMux.isConnected())return;
lastMqttAuthSig = authSig;
sharedMqttMux.upsertConsumer('core-sync',{
topics:subList,
onMessage:handleCoreSyncMqttMessage
});
}).catch(()=>{});
}
async function broadcastJobResetOverMqtt(resetMetaObj){
if(!resetMetaObj)return;
const msg ={type:'PEA_JOB_RESET_BROADCAST',sender:MY_PEER_ID,resetMeta:resetMetaObj,ts:Date.now()};
try{localBroadcastCh?.postMessage(msg);}catch(e){}
sendSafeFramePostMessage(msg);
if(!sharedMqttMux.isConnected()|| !hasValidMqttSecret())return;
try{
const ts = Date.now();
const targetGrp = normalizePeaGroupName(resetMetaObj.group || getCurrentUserGroup()|| 'กฟส.บึง')|| 'กฟส.บึง';
const topics = await getMqttTopicPairAsync(targetGrp);
const plainStr = JSON.stringify(resetMetaObj);
const enc = await encryptMqttPayloadAesGcm(plainStr,ts,'__JOB_RESET_META__');
if(enc && sharedMqttMux.isConnected()){
sharedMqttMux.publish(topics.groupTopic,JSON.stringify({v:2,p:MY_PEER_ID,t:ts,k:'__JOB_RESET_META__',d:enc}));
}
}catch(e){}
}
function broadcastDeltaOverMqtt(key,value){
if(!isApplyingRemotePacket &&(key === 'elec_labeled_places_list' || key === 'elec_deleted_labeled_places_map' || key === 'elec_deleted_equip_audit_logs')){
const curSt = getOrCreateScopeState(buildSyncScopeSig());
curSt.hasLocalEquipMutation = true;
curSt.equipMutationSeq++;
unlockCloudWrite(25000);
}
if(!SYNC_KEYS.has(key)|| simSandbox.active || isViewerRole())return;
clearTimeout(debounceMqttTimers[key]);
debounceMqttTimers[key]= setTimeout(async()=>{
delete debounceMqttTimers[key];
if(!sharedMqttMux.isConnected()|| simSandbox.active || !hasValidMqttSecret())return;
const ts = Date.now();
const activeGrp = normalizePeaGroupName(getCurrentUserGroup());
const isAdminAllMode = isCurrentUserAdmin()&& !activeGrp;
let baseTopics;
try{
baseTopics = await getMqttTopicPairAsync();
}catch(e){
return;
}
if(key === 'elec_labeled_places_list' || key === 'elec_deleted_labeled_places_map'){
refreshRamPinsIndex();refreshRamDelPinsIndex();
const byPinBranch = new Map();
const getBucket =(bucketKey)=>{
if(!byPinBranch.has(bucketKey)){
byPinBranch.set(bucketKey,{upserted:[],deletedMap:{},stagedMeta:[],stagedDeletes:[]});
}
return byPinBranch.get(bucketKey);
};
ramIndex.pinsList.forEach(p =>{
if(!p?.id)return;
const sig = JSON.stringify(p);
if(mqttSentPinMetaMap.get(p.id)?.sig !== sig){
const pGrp = normalizePeaGroupName(p.ownerGroup || activeGrp || 'กฟส.บึง')|| 'กฟส.บึง';
const b = getBucket(pGrp);
b.upserted.push(p);
b.stagedMeta.push([p.id,{sig,grp:pGrp}]);
}
});
Object.entries(ramIndex.delPinsObj ||{}).forEach(([pid,iso])=>{
const isoStr = String(iso || '');
if(!pid || !isoStr)return;
if(mqttSentPinMetaMap.has(pid)|| mqttSentDelPinMap.get(pid)!== isoStr){
const knownGrp = normalizePeaGroupName(mqttSentPinMetaMap.get(pid)?.grp || activeGrp);
const bucketKey = knownGrp ||(isAdminAllMode?'__GLOBAL__':'กฟส.บึง');
const b = getBucket(bucketKey);
b.deletedMap[pid]= isoStr;
b.stagedDeletes.push([pid,isoStr]);
}
});
for(const[bKey,bucket]of byPinBranch.entries()){
if(!bucket.upserted.length && !Object.keys(bucket.deletedMap).length)continue;
const deltaStr = JSON.stringify({upserted:bucket.upserted,deletedMap:bucket.deletedMap});
if(deltaStr.length > 130000)continue;
const enc = await encryptMqttPayloadAesGcm(deltaStr,ts,'__PIN_DELTA__');
if(!enc || !sharedMqttMux.isConnected())continue;
let destTopic = baseTopics.globalTopic;
if(bKey !== '__GLOBAL__'){
try{
destTopic =(await getMqttTopicPairAsync(bKey)).groupTopic;
}catch(e){
continue;
}
}
bucket.stagedMeta.forEach(([id,meta])=> mqttSentPinMetaMap.set(id,meta));
bucket.stagedDeletes.forEach(([pid,isoStr])=>{
mqttSentPinMetaMap.delete(pid);
mqttSentDelPinMap.set(pid,isoStr);
});
sharedMqttMux.publish(destTopic,JSON.stringify({v:2,p:MY_PEER_ID,t:ts,k:'__PIN_DELTA__',d:enc}));
}
return;
}
if(key === 'elecReportsComplete_all' || key === 'fault_reports_all'){
const isF =(key === 'fault_reports_all');
const kf = isF?'timestamp':'dateTimeSaved';
let allJobs =[];
try{allJobs = JSON.parse(value??rawStorageGet(key)??'[]');}catch(e){return;}
if(!Array.isArray(allJobs)|| !allJobs.length)return;
const byJobBranch = new Map();
allJobs.forEach(it =>{
const rk = it?.[kf];
if(!rk)return;
const jGrp = normalizePeaGroupName(getJobGroupName(it)|| activeGrp || 'กฟส.บึง')|| 'กฟส.บึง';
const sigKey = makeScopedJobSigKey(jGrp,isF,rk);
const sig = JSON.stringify(it);
if(mqttSentJobSigMap.get(sigKey)!== sig){
const touchMs = Math.max(
parseJobTimeMs(it),
parseThaiOrIsoDateMs(it.editedAt),
parseThaiOrIsoDateMs(it.techReport?.updatedAt),
parseThaiOrIsoDateMs(it.techNav?.updatedAt)
);
if(!byJobBranch.has(jGrp))byJobBranch.set(jGrp,[]);
byJobBranch.get(jGrp).push({sigKey,it,sig,touchMs});
}
});
if(!byJobBranch.size)return;
for(const[jGrp,changedPairs]of byJobBranch.entries()){
changedPairs.sort((a,b)=> b.touchMs - a.touchMs);
let batch = changedPairs.slice(0,30);
let deltaJobsStr = JSON.stringify(batch.map(x => x.it));
while(deltaJobsStr.length > 120000 && batch.length > 1){
batch = batch.slice(0,Math.max(1,Math.floor(batch.length / 2)));
deltaJobsStr = JSON.stringify(batch.map(x => x.it));
}
if(deltaJobsStr.length > 130000)continue;
const encJobs = await encryptMqttPayloadAesGcm(deltaJobsStr,ts,key);
if(!encJobs || !sharedMqttMux.isConnected())continue;
let branchTopic = '';
try{
branchTopic =(await getMqttTopicPairAsync(jGrp)).groupTopic;
}catch(e){
continue;
}
batch.forEach(x => mqttSentJobSigMap.set(x.sigKey,x.sig));
sharedMqttMux.publish(branchTopic,JSON.stringify({v:2,p:MY_PEER_ID,t:ts,k:key,d:encJobs}));
}
return;
}
let curVal = value??rawStorageGet(key)??'';
if(!curVal)return;
if(curVal.length > 120000 &&(key === 'elec_closed_jobs_registry' || key === 'elec_deleted_jobs_registry')){
try{
const obj = JSON.parse(curVal);
const sortedEntries = Object.entries(obj).sort((a,b)=>{
const tA = typeof a[1]=== 'number'?a[1]:parseThaiOrIsoDateMs(a[1]?.updatedAt || a[1]);
const tB = typeof b[1]=== 'number'?b[1]:parseThaiOrIsoDateMs(b[1]?.updatedAt || b[1]);
return tB - tA;
});
curVal = JSON.stringify(Object.fromEntries(sortedEntries.slice(0,key === 'elec_closed_jobs_registry'?120:350)));
}catch(e){}
}
if(curVal.length > 130000)return;
if(isAdminAllMode && key !== 'elec_deleted_jobs_registry' && key !== 'elec_cancelled_equip_nav_map' && key !== 'elec_cancelled_job_nav_map'){
if(key === 'elec_closed_jobs_registry')return;
const adminOwnGrp = normalizePeaGroupName(getUserGroupName(rawStorageGet('elec_app_current_user')|| ''));
if(!adminOwnGrp)return;
let scopedVal = curVal;
if(key === 'elec_tech_locations_map'){
try{
const rawMap = JSON.parse(curVal || '{}');
const slimmed ={};
Object.entries(rawMap).forEach(([lk,lv])=>{
if(lk === REGISTRY_LOC_KEY ||(extractLocItemBranchGroup(lk,lv)|| '')=== adminOwnGrp){
slimmed[lk]= lv;
}
});
scopedVal = JSON.stringify(slimmed);
}catch(e){return;}
}else if(key === 'elec_deleted_equip_audit_logs'){
try{
const filteredLogs = JSON.parse(curVal || '[]').filter(l =>(normalizePeaGroupName(l?.ownerGroup || '')|| '')=== adminOwnGrp);
scopedVal = JSON.stringify(filteredLogs);
}catch(e){return;}
}
if(!scopedVal || scopedVal.length > 130000)return;
const encOwn = await encryptMqttPayloadAesGcm(scopedVal,ts,key);
if(encOwn && sharedMqttMux.isConnected()){
try{
const ownTopic =(await getMqttTopicPairAsync(adminOwnGrp)).groupTopic;
sharedMqttMux.publish(ownTopic,JSON.stringify({v:2,p:MY_PEER_ID,t:ts,k:key,d:encOwn}));
}catch(e){}
}
return;
}
const enc = await encryptMqttPayloadAesGcm(curVal,ts,key);
if(!enc || !sharedMqttMux.isConnected())return;
const generalDestTopic = isAdminAllMode?baseTopics.globalTopic:baseTopics.groupTopic;
sharedMqttMux.publish(generalDestTopic,JSON.stringify({v:2,p:MY_PEER_ID,t:ts,k:key,d:enc}));
},180);
}
function canonicalizeForJobHash(val){
if(val === null || typeof val !== 'object')return val;
if(Array.isArray(val))return val.map(canonicalizeForJobHash);
const sorted ={};
Object.keys(val).sort().forEach(k =>{
if(k === 'pendingInitialUpload' || k === 'restoredAtMs' || k === 'needsMainSync' || k === 'recommendedTech')return;
const v = val[k];
if(v === undefined || v === '')return;
sorted[k]= canonicalizeForJobHash(v);
});
return sorted;
}
function computeCanonicalJobHash(job){
if(!job || typeof job !== 'object')return 0;
const norm ={...job,ownerGroup:normalizePeaGroupName(getJobGroupName(job)|| 'กฟส.บึง')|| 'กฟส.บึง'};
if(!norm.jobType)norm.jobType =(norm.circuit || norm.system)&& !norm.jobNo?'fault':'outage';
return hashString(JSON.stringify(canonicalizeForJobHash(norm)));
}
function extractRawJobKeyFromScopedKey(scopedKey){
const s = String(scopedKey || '');
const sepIdx = s.indexOf('::');
const tail = sepIdx !== -1?s.slice(sepIdx + 2):s;
return tail.replace(/^[FO]_/,'');
}
function ensureSyncScopeFresh(explicitGroupOpt = undefined){
const sig = buildSyncScopeSig(explicitGroupOpt);
if(sig === '__LOGGED_OUT__'){
scopeSyncStateMap.clear();
return null;
}
return getOrCreateScopeState(sig);
}
function getActiveAuthCredentialsForFetch(){
const curUser =(rawStorageGet('elec_app_current_user')|| '').trim();
const curTok =(rawStorageGet('elec_app_session_token')|| '').trim();
if(curUser && curTok){
recentLogoutAuthCache ={
user:curUser,
token:curTok,
workerUrl:(rawStorageGet(ASSIGNED_WORKER_API_KEY)|| '').trim(),
ts:Date.now()
};
return{user:curUser,token:curTok};
}
if(recentLogoutAuthCache.user && recentLogoutAuthCache.token &&(Date.now()- recentLogoutAuthCache.ts < 5000)){
return{user:recentLogoutAuthCache.user,token:recentLogoutAuthCache.token};
}
return{user:'',token:''};
}
function extractUrlAuthParams(urlStr){
const s = String(urlStr || '');
const uMatch = s.match(/[?&]authUser=([^&#]*)/);
const tMatch = s.match(/[?&]authToken=([^&#]*)/);
return{
user:uMatch?decodeUrlQueryParam(uMatch[1]|| ''):'',
token:tMatch?decodeUrlQueryParam(tMatch[1]|| ''):''
};
}
function isStaleRequestAuth_(reqAuthOpt){
if(!reqAuthOpt || typeof reqAuthOpt !== 'object')return false;
const curTok =(rawStorageGet('elec_app_session_token')|| '').trim();
const curUsr =(rawStorageGet('elec_app_current_user')|| '').trim();
const sentTok = String(reqAuthOpt.token || '').trim();
const sentUsr = String(reqAuthOpt.user || '').trim();
if(sentTok && curTok && sentTok !== curTok)return true;
if(sentUsr && curUsr && !isUsernameMatchingAccount(sentUsr,curUsr))return true;
return false;
}
function handleServerUnauthorizedIfNeeded(parsedJson,fallbackGroupOpt = '',reqAuthOpt = null){
if(parsedJson?.mqttKey)applyServerMqttKey(parsedJson.mqttKey);
if(parsedJson?.groupNodes || parsedJson?.targetApiUrl || parsedJson?.wrongNode){
syncServerNodeRoutingMeta(parsedJson,false,fallbackGroupOpt);
}
if(!parsedJson || parsedJson.unauthorized !== true)return;
if(rawStorageGet('elec_app_logged_in')!== 'true' || isStaleRequestAuth_(reqAuthOpt))return;
if(typeof window.revokePeaBackgroundPushOnManualLogout === 'function'){
try{window.revokePeaBackgroundPushOnManualLogout();}catch(e){}
}
['elec_app_logged_in','elec_app_session_token','elec_app_session_sig_v1',MQTT_SECRET_STORAGE_KEY,ASSIGNED_WORKER_API_KEY].forEach(k => localStorage.removeItem(k));
recentLogoutAuthCache ={user:'',token:'',workerUrl:'',ts:0};
scopeSyncStateMap.clear();
sheetMemoryCacheMap.clear();
sheetEtagSnapshotMap.clear();
clearMqttKeyAndDisconnect();
if(typeof window.checkLoginStatus === 'function')window.checkLoginStatus();
if(typeof window.checkTechAuth === 'function')window.checkTechAuth();
showToast('🔒 เซสชันหมดอายุหรือรหัสผ่านมีการเปลี่ยนแปลง กรุณาเข้าสู่ระบบใหม่');
}
function buildScopedSheetUrl(rawUrl,explicitGroupOpt = undefined,omitAutoGroup = false){
if(!omitAutoGroup)ensureSyncScopeFresh(explicitGroupOpt);
let u = String(rawUrl || '');
const role =(rawStorageGet('elec_app_current_role')|| 'user').trim();
const grp = explicitGroupOpt !== undefined?explicitGroupOpt:getCurrentUserGroup();
const auth = getActiveAuthCredentialsForFetch();
if(explicitGroupOpt !== undefined && /[?&]group=[^&#]*/.test(u)){
u = u.replace(/([?&])group=[^&#]*/,`$1group=${encodeURIComponent(grp)}`);
}
if(!omitAutoGroup && /[?&]role=[^&#]*/.test(u)){
u = u.replace(/([?&])role=[^&#]*/,`$1role=${encodeURIComponent(role)}`);
}
if(auth.user && /[?&]authUser=[^&#]*/.test(u)){
u = u.replace(/([?&])authUser=[^&#]*/,`$1authUser=${encodeURIComponent(auth.user)}`);
}
if(auth.token && /[?&]authToken=[^&#]*/.test(u)){
u = u.replace(/([?&])authToken=[^&#]*/,`$1authToken=${encodeURIComponent(auth.token)}`);
}
const sep = u.includes('?')?'&':'?';
const extras =[];
if(!omitAutoGroup && !/[?&]group=/.test(u))extras.push(`group=${encodeURIComponent(grp)}`);
if(!omitAutoGroup && !/[?&]role=/.test(u))extras.push(`role=${encodeURIComponent(role)}`);
if(auth.user && !/[?&]authUser=/.test(u))extras.push(`authUser=${encodeURIComponent(auth.user)}`);
if(auth.token && !/[?&]authToken=/.test(u))extras.push(`authToken=${encodeURIComponent(auth.token)}`);
return extras.length?`${u}${sep}${extras.join('&')}`:u;
}
function captureSaveJobsSnapshot(bodyObj){
const role =(rawStorageGet('elec_app_current_role')|| 'user').trim();
const rawGrp = bodyObj?.group !== undefined?bodyObj.group:getCurrentUserGroup();
const grp = normalizePeaGroupName(rawGrp)||(role === 'admin'?'':'กฟส.บึง');
const scopeSig = buildSyncScopeSig(grp);
const st = getOrCreateScopeState(scopeSig);
const rawJobs = Array.isArray(bodyObj?.jobs)?bodyObj.jobs:[];
const locIn = rawJobs.find(j => j && j.jobType === 'tech_loc')||{};
const restoredMap = new Map();
['elecReportsComplete_all','fault_reports_all'].forEach(sk =>{
const isF =(sk === 'fault_reports_all');
try{
JSON.parse(rawStorageGet(sk)|| '[]').forEach(it =>{
if(!it)return;
const itGrp = normalizePeaGroupName(getJobGroupName(it)|| 'กฟส.บึง')|| 'กฟส.บึง';
if(grp && itGrp !== grp)return;
const rk = isF?it.timestamp:it.dateTimeSaved;
if(rk && it.restoredAtMs){
restoredMap.set(makeScopedJobSigKey(itGrp,isF,rk),Number(it.restoredAtMs));
}
});
}catch(e){}
});
let pinsStr = rawStorageGet('elec_labeled_places_list')|| '[]';
let auditStr = rawStorageGet('elec_deleted_equip_audit_logs')|| '[]';
const rawBkStr = rawStorageGet('elec_cloud_group_backups_map')|| '{}';
if(grp){
try{
pinsStr = JSON.stringify(JSON.parse(pinsStr || '[]').filter(p => p && normalizePeaGroupName(p.ownerGroup || 'กฟส.บึง')=== grp));
}catch(e){}
try{
auditStr = JSON.stringify(JSON.parse(auditStr || '[]').filter(l => l && normalizePeaGroupName(l.ownerGroup || 'กฟส.บึง')=== grp));
}catch(e){}
}
const bkStr = grp?filterBackupsJsonForGroup(rawBkStr,grp):slimGroupBackupsJson(rawBkStr);
const rawClosedSnap = locIn.closedJobsMap || getClosedJobsRegistry();
const filteredClosedSnap ={};
Object.entries(rawClosedSnap ||{}).forEach(([jk,rep])=>{
if(!jk || !rep)return;
const repGrp = normalizePeaGroupName(rep.ownerGroup || getUserGroupName(rep.inspector || '')|| '');
if(grp && repGrp && repGrp !== grp)return;
filteredClosedSnap[jk]= rep;
});
return{
scopeSig,
role,
group:grp,
mutSeq:st.equipMutationSeq,
sandboxActive:simSandbox.active,
writeUnlocked:isCloudWriteUnlocked(),
pinsStr,
delPinsStr:rawStorageGet('elec_deleted_labeled_places_map')|| '{}',
auditStr,
bkStr,
techLocationsSnap:locIn.techLocations || getTechLocationsMap(),
closedRegSnap:filteredClosedSnap,
delRegSnap:{...getDeletedJobsRegistry(),...(locIn.deletedJobsMap ||{})},
clearedAuditTs:parseInt(rawStorageGet('elec_cleared_audit_logs_ts')|| '0',10)|| 0,
restoredMap
};
}
function buildPatchDeltaFromSaveJobs(bodyObj,snapOpt = null){
const snap = snapOpt || captureSaveJobsSnapshot(bodyObj);
const st = getOrCreateScopeState(snap.scopeSig);
const mutSeqAtBuild = snap.mutSeq;
const role = snap.role;
const grp = snap.group;
const isAdminAllScope =(role === 'admin' && !grp);
const rawJobs = Array.isArray(bodyObj?.jobs)?bodyObj.jobs:[];
const locIn = rawJobs.find(j => j && j.jobType === 'tech_loc')||{};
const closedRegSnap = snap.closedRegSnap;
const restoredMap = snap.restoredMap;
const upsertedJobs =[],nextJobHashes = new Map();
const restoredRawKeysSet = new Set();
restoredMap.forEach((_ms,sk)=> restoredRawKeysSet.add(extractRawJobKeyFromScopedKey(sk)));
const syncedRawKeysSet = new Set();
st.syncedJobHashes.forEach((_h,sk)=> syncedRawKeysSet.add(extractRawJobKeyFromScopedKey(sk)));
const delReg = snap.delRegSnap;
const cloudDelMap = st.lastCloudTechLocSnapshot?.deletedJobsMap ||{};
const removedJobKeys = Object.keys(delReg).filter(rk =>{
if(restoredRawKeysSet.has(rk))return false;
const ts = Number(delReg[rk]|| 0);
if(syncedRawKeysSet.has(rk))return true;
const knownTs = Math.max(Number(cloudDelMap[rk]|| 0),Number(st.syncedDeletedJobKeys.get(rk)|| 0));
return !st.hasFirstBaseline || knownTs <= 0 || ts > knownTs;
});
const removedKeySet = new Set(removedJobKeys);
rawJobs.forEach(j =>{
if(!j || j.jobType === 'tech_loc' || isExpiredOutageJob(j,j.jobType === 'fault',closedRegSnap))return;
const jobGrp = normalizePeaGroupName(getJobGroupName(j)|| 'กฟส.บึง')|| 'กฟส.บึง';
if(grp && jobGrp !== grp)return;
const isF =(j.jobType === 'fault');
const rk = isF?j.timestamp:j.dateTimeSaved;
if(!rk || removedKeySet.has(rk))return;
const scopedKey = makeScopedJobSigKey(jobGrp,isF,rk);
const restMs = j.restoredAtMs || restoredMap.get(scopedKey)|| 0;
const jobOut = restMs?{...j,ownerGroup:jobGrp,restoredAtMs:restMs}:{...j,ownerGroup:jobGrp};
const h = computeCanonicalJobHash(jobOut);
nextJobHashes.set(scopedKey,h);
if(restMs || !st.hasFirstBaseline || st.syncedJobHashes.get(scopedKey)!== h)upsertedJobs.push(jobOut);
});
const pinsStr = snap.pinsStr;
const delPinsStr = snap.delPinsStr;
const auditStr = snap.auditStr;
const bkStr = snap.bkStr;
const pHash = `${hashString(pinsStr)}_${pinsStr.length}`;
const dpHash = `${hashString(delPinsStr)}_${delPinsStr.length}`;
const auHash = `${hashString(auditStr)}_${auditStr.length}`;
const bkHash = `${hashString(bkStr)}_${bkStr.length}`;
const emptyBkHash = `${hashString('{}')}_2`;
const isSandbox = Boolean(snap.sandboxActive);
const adminSkipIdleEquip = Boolean(isAdminAllScope && !st.hasLocalEquipMutation);
const keepPins = Boolean(
isSandbox ||
adminSkipIdleEquip ||
(!st.hasFirstBaseline && !st.hasLocalEquipMutation && pinsStr === '[]')||
(st.hasFirstBaseline && pHash === st.lastPinsHash && pinsStr === st.lastSyncedLocalPinsStr)
);
const keepDelPins = Boolean(
isSandbox ||
adminSkipIdleEquip ||
(st.hasFirstBaseline && dpHash === st.lastDelPinsHash && delPinsStr === st.lastSyncedLocalDelPinsStr)||
(!st.hasFirstBaseline && !st.hasLocalEquipMutation && delPinsStr === '{}')
);
const keepAudit = Boolean(
isSandbox ||
adminSkipIdleEquip ||
(!st.hasFirstBaseline && !st.hasLocalEquipMutation && auditStr === '[]')||
(st.hasFirstBaseline && auHash === st.lastAuditLogsHash && auditStr === st.lastSyncedLocalAuditStr)
);
const parsedBk = JSON.parse(bkStr || '{}');
const hadNonEmptyBk = Boolean((st.lastSyncedLocalBackupsStr && st.lastSyncedLocalBackupsStr !== '{}')||(st.lastBackupsHash && st.lastBackupsHash !== emptyBkHash));
const keepBk = Boolean(
(isAdminAllScope && Object.keys(parsedBk).length === 0)||
(st.hasFirstBaseline && bkHash === st.lastBackupsHash && bkStr === st.lastSyncedLocalBackupsStr)||
(Object.keys(parsedBk).length === 0 && !(st.hasFirstBaseline && hadNonEmptyBk && snap.writeUnlocked))
);
const techLocDelta ={
...(st.lastCloudTechLocSnapshot ||{}),...locIn,
id:'TECH_LOC_REGISTRY',jobType:'tech_loc',dateTimeSaved:'TECH_LOC_REGISTRY',
techLocations:snap.techLocationsSnap,
closedJobsMap:closedRegSnap,
deletedJobsMap:delReg,
clearedAuditLogsTimestamp:snap.clearedAuditTs,
updatedAt:new Date().toISOString()
};
if(keepPins){techLocDelta._keepPins = true;delete techLocDelta.electricEquipmentPins;}
else{techLocDelta.electricEquipmentPins = JSON.parse(pinsStr);techLocDelta._keepPins = false;}
if(keepDelPins){techLocDelta._keepDelPins = true;delete techLocDelta.deletedElectricEquipmentMap;}
else{techLocDelta.deletedElectricEquipmentMap = JSON.parse(delPinsStr);techLocDelta._keepDelPins = false;}
if(keepAudit){techLocDelta._keepAuditLogs = true;delete techLocDelta.deletedEquipAuditLogs;}
else{techLocDelta.deletedEquipAuditLogs = trimAuditLogsForSheetQuota(JSON.parse(auditStr));techLocDelta._keepAuditLogs = false;}
if(keepBk){techLocDelta._keepBackups = true;delete techLocDelta.cloudGroupBackups;}
else{techLocDelta.cloudGroupBackups = parsedBk;techLocDelta._keepBackups = false;}
const SEED_ROSTER_CUTOFF_MS = Date.parse('2025-01-02T00:00:00.000Z');
const isAdminScope = Boolean(snap.scopeSig && snap.scopeSig.includes('::admin::'));
const SYSTEM_SHARD_PREFIXES =[
PM_LOC_PREFIX,
CALIB_LOC_PREFIX,
JOB_RESET_META_PREFIX,
DUTY_ROSTER_LOC_PREFIX,
GRID_SAFETY_LOC_PREFIX,
KYT_LOC_PREFIX,
LINE_PATROL_LOC_PREFIX,
SHIFT_HANDOVER_LOC_PREFIX,
MAT_CATALOG_LOC_PREFIX,
BRANCH_PREFS_LOC_PREFIX,
AUDIT_TRAIL_LOC_PREFIX,
WORK_TRACKING_LOC_PREFIX,
OUTAGE_RADIO_LOC_PREFIX,
DAMAGE_CONSENT_LOC_PREFIX,
INCIDENT_REPORT_LOC_PREFIX,
METER_LINK_LOC_PREFIX,
...(isAdminScope?[PRIV_MQTT_LOC_PREFIX]:[])
];
const cloudLocMap = st.lastCloudTechLocSnapshot?.techLocations ||{};
const sentSystemShardsMap ={};
let hasChangedSystemShard = false;
if(!isSandbox && snap.techLocationsSnap && typeof snap.techLocationsSnap === 'object'){
Object.entries(snap.techLocationsSnap).forEach(([sk,inItem])=>{
if(!sk || !inItem || typeof inItem !== 'object')return;
if(!SYSTEM_SHARD_PREFIXES.some(pfx => sk.startsWith(pfx)))return;
if(grp){
const shardGrp = extractLocItemBranchGroup(sk,inItem);
if(shardGrp && shardGrp !== grp)return;
}
const exItem = cloudLocMap[sk];
if(sk.startsWith(JOB_RESET_META_PREFIX)){
const inRst = Number(inItem.lastResetAtMs || 0);
const exRst = Number(exItem?.lastResetAtMs || 0);
if(
(st.hasFirstBaseline || snap.writeUnlocked)&&
(inRst > exRst ||
getEffectiveResetCutoffForType(inItem,false)> getEffectiveResetCutoffForType(exItem,false)||
getEffectiveResetCutoffForType(inItem,true)> getEffectiveResetCutoffForType(exItem,true))
){
sentSystemShardsMap[sk]= inItem;
hasChangedSystemShard = true;
}
return;
}
const inMs = Math.max(parseThaiOrIsoDateMs(inItem.updatedAt),parseThaiOrIsoDateMs(inItem.lastSeenAt));
const exMs = exItem?Math.max(parseThaiOrIsoDateMs(exItem.updatedAt),parseThaiOrIsoDateMs(exItem.lastSeenAt)):-1;
if(exItem){
if(inMs > exMs){
sentSystemShardsMap[sk]= inItem;
hasChangedSystemShard = true;
}
}else if((st.hasFirstBaseline || snap.writeUnlocked)&&(snap.writeUnlocked || inMs > SEED_ROSTER_CUTOFF_MS)){
sentSystemShardsMap[sk]= inItem;
hasChangedSystemShard = true;
}
});
}
const payload ={action:'patchDelta',group:grp,upsertedJobs,removedJobKeys,techLocDelta};
if(hasChangedSystemShard){
payload.forceSheetWrite = true;
}
return{
payload,
meta:{
scopeSig:snap.scopeSig,
mutSeqAtBuild,
nextJobHashes,removedJobKeys,delReg,pHash,dpHash,auHash,bkHash,
sentPinsStr:keepPins?null:pinsStr,
sentDelPinsStr:keepDelPins?null:delPinsStr,
sentAuditStr:keepAudit?null:auditStr,
sentBkStr:keepBk?null:bkStr,
sentSystemShardsMap:hasChangedSystemShard?sentSystemShardsMap:null
}
};
}
async function nativePostWithBackoff(url,payloadObj,maxRetries = 3){
let attempt = 0;
let currentUrl = url;
let healedWrongNode = false;
while(true){
try{
const res = await nativeFetch.call(window,currentUrl,{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:JSON.stringify(payloadObj)
});
const resText = await res.text();
const trimmed = String(resText || '').trim();
let isBusy =[408,429,500,502,503,504].includes(res.status);
if(!isBusy){
if(!trimmed || trimmed.startsWith('<')){
if(/too many|service invoked|temporarily unavailable|server error|exceeded/i.test(trimmed)){
isBusy = !payloadObj?.ramOnly;
}
}else{
try{
const j = JSON.parse(trimmed);
if(j && j.wrongNode === true && !healedWrongNode){
healedWrongNode = true;
const explicitGrp = payloadObj?.group??payloadObj?.ownerGroup??payloadObj?.record?.ownerGroup;
const targetGrp = explicitGrp !== undefined?normalizePeaGroupName(explicitGrp):getCurrentUserGroup();
syncServerNodeRoutingMeta(j,false,targetGrp);
currentUrl = buildScopedSheetUrl(getApiUrlForGroup(targetGrp),targetGrp);
continue;
}
if(j &&(j.busy === true || j.retryable === true || j.code === 'SERVER_BUSY' || j.skippedBusyRam === true)){
isBusy = !payloadObj?.ramOnly;
}else if(j && j.status === 'error' && /server busy|lock timeout|too many|service invoked/i.test(String(j.message || ''))){
isBusy = !payloadObj?.ramOnly;
}
}catch(e){}
}
}
if(!isBusy || attempt >= maxRetries || navigator.onLine === false){
return{res,resText};
}
}catch(netErr){
if(attempt >= maxRetries || navigator.onLine === false)throw netErr;
}
attempt++;
unlockCloudWrite(20000);
const waitMs =(1300 * Math.pow(2,attempt - 1))+ Math.floor(Math.random()* 650);
if(!payloadObj?.ramOnly){
showToast(`⏳ คิวเซิร์ฟเวอร์หนาแน่น ระบบกำลังส่งซ้ำอัตโนมัติ (รอบที่ ${attempt}/${maxRetries})...`);
}
await new Promise(r => setTimeout(r,waitMs));
}
}
async function drainCloudPostWorker(){
if(isPostWorkerRunning || pendingPostQueueByGroup.size === 0)return;
isPostWorkerRunning = true;
try{
while(pendingPostQueueByGroup.size > 0){
const firstKey = pendingPostQueueByGroup.keys().next().value;
const task = pendingPostQueueByGroup.get(firstKey);
pendingPostQueueByGroup.delete(firstKey);
if(!task)continue;
const waiters = task.waiters ||[];
inFlightPostGroupKey = firstKey;
try{
const{res,resText,built,dispatchedAuth}= await enqueueSharedCloudWrite(async()=>{
const b = buildPatchDeltaFromSaveJobs(task.bodyObj,task.snap);
const targetDeltaBase = b.payload.group
?getApiUrlForGroup(b.payload.group)
:(b.meta.scopeSig.includes('::admin::')?getMasterCloudApiUrl():getActiveCloudApiUrl(false));
const targetDeltaUrl = buildScopedSheetUrl(targetDeltaBase,b.payload.group);
const postOut = await nativePostWithBackoff(targetDeltaUrl,b.payload,3);
return{...postOut,built:b,dispatchedAuth:extractUrlAuthParams(targetDeltaUrl)};
});
let ok = false;
try{
const j = JSON.parse(resText);
handleServerUnauthorizedIfNeeded(j,built?.payload?.group || '',dispatchedAuth);
if(j?.status === 'ok' && j?.ok !== false && j?.patched !== false && !j?.skippedQuota && !j?.skippedBusyRam){
ok = true;
}
}catch(e){
ok = false;
}
if(ok && built?.meta && scopeSyncStateMap.has(built.meta.scopeSig)){
const st = scopeSyncStateMap.get(built.meta.scopeSig);
built.meta.nextJobHashes.forEach((h,k)=> st.syncedJobHashes.set(k,h));
if(built.meta.removedJobKeys?.length > 0){
const rmSet = new Set(built.meta.removedJobKeys);
built.meta.removedJobKeys.forEach(rk =>{
st.syncedDeletedJobKeys.set(rk,Number(built.meta.delReg?.[rk]|| Date.now()));
});
Array.from(st.syncedJobHashes.keys()).forEach(sk =>{
if(rmSet.has(extractRawJobKeyFromScopedKey(sk))){
st.syncedJobHashes.delete(sk);
}
});
}
if(built.meta.sentPinsStr !== null){st.lastPinsHash = built.meta.pHash;st.lastSyncedLocalPinsStr = built.meta.sentPinsStr;}
if(built.meta.sentDelPinsStr !== null){st.lastDelPinsHash = built.meta.dpHash;st.lastSyncedLocalDelPinsStr = built.meta.sentDelPinsStr;}
if(built.meta.sentAuditStr !== null){st.lastAuditLogsHash = built.meta.auHash;st.lastSyncedLocalAuditStr = built.meta.sentAuditStr;}
if(built.meta.sentBkStr !== null){st.lastBackupsHash = built.meta.bkHash;st.lastSyncedLocalBackupsStr = built.meta.sentBkStr;}
if(built.meta.sentSystemShardsMap){
st.lastCloudTechLocSnapshot ={
...(st.lastCloudTechLocSnapshot ||{}),
techLocations:{
...(st.lastCloudTechLocSnapshot?.techLocations ||{}),
...built.meta.sentSystemShardsMap
}
};
}
if(st.equipMutationSeq === built.meta.mutSeqAtBuild)st.hasLocalEquipMutation = false;
st.hasFirstBaseline = true;
}
if(ok)invalidateSheetCaches();
waiters.forEach(w => w.resolve(new Response(resText,{status:res.status || 200,headers:{'Content-Type':'application/json'}})));
}catch(err){
waiters.forEach(w => w.reject(err));
}finally{
inFlightPostGroupKey = '';
}
}
}finally{
isPostWorkerRunning = false;
inFlightPostGroupKey = '';
if(pendingPostQueueByGroup.size > 0)drainCloudPostWorker();
}
}
async function resetCompletedJobsOnServer(opts ={}){
if(rawStorageGet('elec_app_logged_in')!== 'true' || isViewerRole()){
throw new Error('ไม่มีสิทธิ์ดำเนินการล้างยอดใบงาน');
}
const role =(rawStorageGet('elec_app_current_role')|| 'user').trim();
if(role !== 'admin' && role !== 'user'){
throw new Error('เฉพาะแอดมินหรือเจ้าหน้าที่ศูนย์สั่งการเท่านั้นที่ล้างยอดได้');
}
const targetGrp = normalizePeaGroupName(opts.group || getCurrentUserGroup()|| 'กฟส.บึง')|| 'กฟส.บึง';
const scope =['all','outage','fault'].includes(String(opts.scope || '').toLowerCase())
?String(opts.scope).toLowerCase()
:'all';
const now = new Date();
const defaultYm = `${now.getFullYear()+ 543}-${String(now.getMonth()+ 1).padStart(2,'0')}`;
const monthKey = String(opts.monthKey || defaultYm).trim();
unlockCloudWrite(30000);
const baseEndpoint = getApiUrlForGroup(targetGrp);
const reqUrl = buildScopedSheetUrl(baseEndpoint,targetGrp);
const{resText}= await enqueueSharedCloudWrite(()=> nativePostWithBackoff(reqUrl,{
action:'resetCompletedJobs',
group:targetGrp,
scope,
monthKey
},3));
let data = null;
try{
data = JSON.parse(resText || '{}');
}catch(parseErr){
throw new Error('เซิร์ฟเวอร์หนาแน่นหรือตอบกลับผิดรูปแบบ กรุณารอสักครู่แล้วลองใหม่อีกครั้ง');
}
handleServerUnauthorizedIfNeeded(data,targetGrp);
if(data?.status !== 'ok' || !data?.reset){
throw new Error(data?.message || 'ล้างยอดใบงานบนเซิร์ฟเวอร์ไม่สำเร็จ');
}
const resetNowMs = Number(data?.resetMeta?.lastResetAtMs || Date.now());
const closedReg = getClosedJobsRegistry();
const delReg = getDeletedJobsRegistry();
const st = getOrCreateScopeState(buildSyncScopeSig(targetGrp));
const purgeLocalDone =(sk,isFault)=>{
if(scope === 'outage' && isFault)return;
if(scope === 'fault' && !isFault)return;
const kf = isFault?'timestamp':'dateTimeSaved';
const arr = JSON.parse(rawStorageGet(sk)|| '[]');
const kept =[];
arr.forEach(it =>{
if(!it)return;
const itGrp = normalizePeaGroupName(getJobGroupName(it)|| 'กฟส.บึง')|| 'กฟส.บึง';
const chk = isFault?{...it,jobType:'fault'}:it;
if(itGrp === targetGrp && isJobCompletedShared(chk,closedReg)){
const rk = it[kf];
if(rk){
const scopedK = makeScopedJobSigKey(itGrp,isFault,rk);
delReg[rk]= resetNowMs;
delete closedReg[rk];
st.syncedJobHashes.delete(scopedK);
mqttSentJobSigMap.delete(scopedK);
st.syncedDeletedJobKeys.set(rk,resetNowMs);
}
return;
}
kept.push(it);
});
rawStorageSet(sk,JSON.stringify(kept));
};
purgeLocalDone('elecReportsComplete_all',false);
purgeLocalDone('fault_reports_all',true);
if(Array.isArray(data.clearedJobKeys)){
data.clearedJobKeys.forEach(rk =>{
if(rk){
delReg[rk]= Math.max(Number(delReg[rk]|| 0),resetNowMs);
delete closedReg[rk];
}
});
}
rawStorageSet('elec_deleted_jobs_registry',JSON.stringify(pruneDeletedJobsMap(delReg)));
rawStorageSet('elec_closed_jobs_registry',JSON.stringify(pruneClosedRegistryMap(closedReg)));
if(data.resetMeta){
const locMap = getTechLocationsMap();
const metaKey = JOB_RESET_META_PREFIX + targetGrp;
const mergedMeta = mergeJobResetMetaRecord(locMap[metaKey],data.resetMeta,targetGrp);
locMap[metaKey]= mergedMeta;
lastAppliedResetMsMap.set(metaKey,{
r:Number(mergedMeta.lastResetAtMs || resetNowMs),
o:getEffectiveResetCutoffForType(mergedMeta,false),
f:getEffectiveResetCutoffForType(mergedMeta,true)
});
rawStorageSet('elec_tech_locations_map',JSON.stringify(locMap));
broadcastJobResetOverMqtt({
...mergedMeta,
clearedKeys:Array.isArray(data.clearedJobKeys)?data.clearedJobKeys.slice(0,600):[]
});
}
invalidateSheetCaches();
notifyStorageUpdated(['elecReportsComplete_all','fault_reports_all','elec_closed_jobs_registry','elec_deleted_jobs_registry','elec_tech_locations_map']);
return data;
}
window.fetch = async function(input,init){
const rawUrl = typeof input === 'string'?input:(input instanceof URL?input.href:(input?.url || ''));
if(!rawUrl.includes('script.google.com'))return nativeFetch.apply(window,arguments);
const method =(init?.method || 'GET').toUpperCase();
let targetRawUrl = rawUrl;
let reqInit = init;
const masterBase = getMasterCloudApiUrl().split('?')[0];
const activeBase = getActiveCloudApiUrl(false).split('?')[0];
const isOurGasEndpoint = isKnownPeaGasBaseUrl(targetRawUrl);
const userModalEl = document.getElementById('userManageModal');
const isAdminUserModalSync = method === 'GET' &&
isOurGasEndpoint &&
!/[?&]action=/i.test(targetRawUrl)&&
isCurrentUserAdmin()&&
Boolean(userModalEl && !userModalEl.classList.contains('hidden'));
const isMasterOnlyGet = method === 'GET' && isOurGasEndpoint &&(/[?&]action=(?:getUsers|listDriveBackups)\b/i.test(targetRawUrl)|| isAdminUserModalSync);
const isPublicCrossBranchGet = method === 'GET' && /[?&]action=(?:getJob|getPublicOutages)\b/i.test(targetRawUrl);
let isMasterOnlyPost = false;
let isPublicCrossBranchPost = false;
let isPinnedNodePost = false;
let hasExplicitBodyGroup = false;
let explicitBodyGroup = '';
if(method === 'POST' && typeof reqInit?.body === 'string'){
try{
if(/"(?:__proto__|constructor|prototype)"\s*:/.test(reqInit.body)){
const blockedBody = JSON.stringify({status:'error',securityBlocked:true,message:'Blocked unsafe payload keys'});
return typeof Response === 'function'?new Response(blockedBody,{status:400,headers:{'Content-Type':'application/json'}}):{status:400,ok:false,text:async()=>blockedBody,json:async()=>JSON.parse(blockedBody)};
}
const preBody = JSON.parse(reqInit.body);
if(hasDangerousProtoKeys(preBody)){
const blockedBody = JSON.stringify({status:'error',securityBlocked:true,message:'Blocked unsafe payload keys'});
return typeof Response === 'function'?new Response(blockedBody,{status:400,headers:{'Content-Type':'application/json'}}):{status:400,ok:false,text:async()=>blockedBody,json:async()=>JSON.parse(blockedBody)};
}
if(['saveUsers','saveGroupNodes','verifyLogin','verifyPassword','verifyUserPassword','changeOwnPassword','login','runDriveBackupNow','setupWeeklyBackup','invalidateAuthCache'].includes(preBody?.action)){
isMasterOnlyPost = true;
const qPart = rawUrl.includes('?')?rawUrl.slice(rawUrl.indexOf('?')):'';
targetRawUrl = masterBase + qPart;
if(preBody.action === 'saveUsers' && Array.isArray(preBody.users)){
const packedUsers = preBody.users.map(u =>{
if(!u || typeof u !== 'object')return u;
const parts = String(u.role || 'user').split('::');
const baseR =(parts[0]|| 'user').trim();
const tok = u.sessionToken !== undefined?String(u.sessionToken):(parts[1]|| '');
const disp = u.displayName !== undefined?String(u.displayName).trim():(parts[2]|| '').trim();
const rawPwdField = String(u.password || '').trim();
const safeOutPwd =(!rawPwdField || /^sha256:[0-9a-f]{64}$/i.test(rawPwdField))?'UNCHANGED':rawPwdField;
return{...u,username:normalizeUsernameFormat(u.username || ''),password:safeOutPwd,role:`${baseR}::${tok}::${disp}`};
});
reqInit = Object.assign({},reqInit,{body:JSON.stringify({...preBody,users:packedUsers})});
}
}else if(preBody?.action === 'saveMeterState'){
isPublicCrossBranchPost = true;
}else if(preBody?.localNodeOnly === true){
isPinnedNodePost = true;
hasExplicitBodyGroup = Boolean(preBody?.group);
explicitBodyGroup = normalizePeaGroupName(preBody?.group || '');
}else{
const rawBodyGrp = preBody?.group??preBody?.ownerGroup??preBody?.record?.ownerGroup;
if(rawBodyGrp !== undefined){
hasExplicitBodyGroup = true;
explicitBodyGroup = normalizePeaGroupName(rawBodyGrp);
}
}
}catch(e){}
}
const urlGrpMatch = targetRawUrl.match(/[?&]group=([^&#]*)/i);
const hasExplicitUrlGroup = Boolean(urlGrpMatch);
const explicitUrlGroup = urlGrpMatch?normalizePeaGroupName(decodeUrlQueryParam(urlGrpMatch[1]|| '')):'';
if(isAdminUserModalSync && !/[?&]action=getUsers\b/i.test(targetRawUrl)){
targetRawUrl +=(targetRawUrl.includes('?')?'&':'?')+ 'action=getUsers';
}
if(isMasterOnlyGet){
const qPart = targetRawUrl.includes('?')?targetRawUrl.slice(targetRawUrl.indexOf('?')):'';
targetRawUrl = masterBase + qPart;
}else if(!isMasterOnlyPost && !isPublicCrossBranchGet && !isPublicCrossBranchPost && !isPinnedNodePost && isOurGasEndpoint){
let desiredBase = activeBase;
if(hasExplicitBodyGroup){
desiredBase = explicitBodyGroup?getApiUrlForGroup(explicitBodyGroup).split('?')[0]:(isCurrentUserAdmin()?masterBase:activeBase);
}else if(hasExplicitUrlGroup){
desiredBase = explicitUrlGroup?getApiUrlForGroup(explicitUrlGroup).split('?')[0]:(isCurrentUserAdmin()?masterBase:activeBase);
}
const curBase = targetRawUrl.split('?')[0];
if(desiredBase && desiredBase !== curBase){
targetRawUrl = desiredBase + targetRawUrl.slice(curBase.length);
}
}
const omitAutoGroup = Boolean(
isPublicCrossBranchGet ||
isPublicCrossBranchPost ||
isMasterOnlyGet ||
isMasterOnlyPost ||
(isPinnedNodePost && !hasExplicitBodyGroup)
);
const scopedUrl = buildScopedSheetUrl(targetRawUrl,hasExplicitBodyGroup?explicitBodyGroup:undefined,omitAutoGroup);
const effectiveCacheGrp = hasExplicitUrlGroup?explicitUrlGroup:getCurrentUserGroup();
const cacheKey = `${effectiveCacheGrp || '__ADMIN__'}::${rawStorageGet('elec_app_current_role')|| 'user'}::${scopedUrl.split('?')[0]}`;
if(method === 'GET'){
const isSpecialGetAction = /[?&]action=(?!getJobs\b)[^&#]+/i.test(targetRawUrl);
const etagScopeKey = `${cacheKey}::${(rawStorageGet('elec_app_current_user')|| '').trim()}`;
let prevEtagSnap = null;
if(!isSpecialGetAction){
const mem = sheetMemoryCacheMap.get(cacheKey);
if(!forceManualGet && mem &&(Date.now()- mem.ts < 3500)){
return new Response(mem.text,{status:200,headers:{'Content-Type':'application/json'}});
}
const wasForceManual = forceManualGet;
forceManualGet = false;
if(!wasForceManual){
const snap = sheetEtagSnapshotMap.get(etagScopeKey);
if(snap && snap.etag && snap.text &&(Date.now()- snap.ts < 180000)){
prevEtagSnap = snap;
}
}
}
const attachEtagParam =(u)=>{
if(!prevEtagSnap?.etag || /[?&]etag=/i.test(u))return u;
return u +(u.includes('?')?'&':'?')+ 'etag=' + encodeURIComponent(prevEtagSnap.etag);
};
inFlightCloudGetCount++;
try{
let res = await nativeFetch.call(window,attachEtagParam(scopedUrl),reqInit);
let text = await res.text();
try{
const firstCheck = JSON.parse(text);
if(firstCheck?.wrongNode === true && !isPublicCrossBranchGet){
syncServerNodeRoutingMeta(firstCheck,false,effectiveCacheGrp);
const healedGetBase =(effectiveCacheGrp?getApiUrlForGroup(effectiveCacheGrp):getActiveCloudApiUrl(false)).split('?')[0];
const origQuery = targetRawUrl.includes('?')?targetRawUrl.slice(targetRawUrl.indexOf('?')):'';
const healedGetUrl = buildScopedSheetUrl(healedGetBase + origQuery,hasExplicitUrlGroup?explicitUrlGroup:undefined,omitAutoGroup);
res = await nativeFetch.call(window,attachEtagParam(healedGetUrl),reqInit);
text = await res.text();
}
}catch(e){}
let sanitizedCacheText = text;
try{
const data = JSON.parse(text);
if(data?.status === 'ok' && scopedUrl.split('?')[0]=== masterBase){
rememberWorkingMasterCloudApiUrl(masterBase);
}
handleServerUnauthorizedIfNeeded(data,effectiveCacheGrp,extractUrlAuthParams(scopedUrl));
if(!isSpecialGetAction && data?.status === 'ok' && data?.notModified === true && prevEtagSnap?.text){
const nowTs = Date.now();
prevEtagSnap.ts = nowTs;
sheetMemoryCacheMap.set(cacheKey,{ts:nowTs,text:prevEtagSnap.text});
return new Response(prevEtagSnap.text,{status:200,headers:{'Content-Type':'application/json'}});
}
if(data?.mqttKey){
applyServerMqttKey(data.mqttKey);
const memCopy ={...data};
delete memCopy.mqttKey;
sanitizedCacheText = JSON.stringify(memCopy);
}
if(!isSpecialGetAction && data?.status === 'ok' && Array.isArray(data.jobs)){
const st = getOrCreateScopeState(buildSyncScopeSig(effectiveCacheGrp));
const gQueueKey = effectiveCacheGrp || '__ADMIN_ALL__';
data.jobs.forEach(j =>{
if(!j || j.jobType === 'tech_loc')return;
const isF =(j.jobType === 'fault');
const rk = isF?j.timestamp:j.dateTimeSaved;
if(rk){
const jGrp = normalizePeaGroupName(getJobGroupName(j)|| effectiveCacheGrp || 'กฟส.บึง')|| 'กฟส.บึง';
st.syncedJobHashes.set(makeScopedJobSigKey(jGrp,isF,rk),computeCanonicalJobHash(j));
}
});
const locReg = data.jobs.find(j => j && j.jobType === 'tech_loc');
if(locReg){
st.lastCloudTechLocSnapshot = locReg;
if(simSandbox.active)simSandbox.deferredCloudLocReg = locReg;
const hasPendingForGrp = pendingPostQueueByGroup.has(gQueueKey)||(isPostWorkerRunning && inFlightPostGroupKey === gQueueKey);
const canSyncClean = !st.hasLocalEquipMutation && !hasPendingForGrp && rawStorageGet('elec_tech_has_pending_push')!== 'true';
if(Array.isArray(locReg.electricEquipmentPins)){
let normPinsStr = sanitizePinsBeforeWrite(JSON.stringify(locReg.electricEquipmentPins),false,false,effectiveCacheGrp);
if(effectiveCacheGrp){
try{
normPinsStr = JSON.stringify(JSON.parse(normPinsStr || '[]').filter(p => p && normalizePeaGroupName(p.ownerGroup || 'กฟส.บึง')=== effectiveCacheGrp));
}catch(e){}
}
st.lastPinsHash = `${hashString(normPinsStr)}_${normPinsStr.length}`;
if(canSyncClean)st.lastSyncedLocalPinsStr = normPinsStr;
}
if(locReg.deletedElectricEquipmentMap){
const s = JSON.stringify(locReg.deletedElectricEquipmentMap);
st.lastDelPinsHash = `${hashString(s)}_${s.length}`;
if(canSyncClean)st.lastSyncedLocalDelPinsStr = s;
}
if(Array.isArray(locReg.deletedEquipAuditLogs)){
let normLogs = locReg.deletedEquipAuditLogs;
if(effectiveCacheGrp){
normLogs = normLogs.filter(l => l && normalizePeaGroupName(l.ownerGroup || 'กฟส.บึง')=== effectiveCacheGrp);
}
const s = JSON.stringify(trimAuditLogsForSheetQuota(normLogs));
st.lastAuditLogsHash = `${hashString(s)}_${s.length}`;
if(canSyncClean)st.lastSyncedLocalAuditStr = s;
}
if(locReg.cloudGroupBackups){
const rawCloudBkStr = JSON.stringify(locReg.cloudGroupBackups);
const s = effectiveCacheGrp?
filterBackupsJsonForGroup(rawCloudBkStr,effectiveCacheGrp):
slimGroupBackupsJson(rawCloudBkStr);
st.lastBackupsHash = `${hashString(s)}_${s.length}`;
if(!hasPendingForGrp)st.lastSyncedLocalBackupsStr = s;
}
st.hasFirstBaseline = true;
}
const nowCacheTs = Date.now();
sheetMemoryCacheMap.set(cacheKey,{ts:nowCacheTs,text:sanitizedCacheText});
if(data.etag && typeof data.etag === 'string'){
sheetEtagSnapshotMap.set(etagScopeKey,{etag:data.etag,text:sanitizedCacheText,ts:nowCacheTs});
}else{
sheetEtagSnapshotMap.delete(etagScopeKey);
}
}
}catch(e){}
return new Response(text,{status:res.status || 200,headers:{'Content-Type':'application/json'}});
}finally{
inFlightCloudGetCount = Math.max(0,inFlightCloudGetCount - 1);
}
}
if(method === 'POST' && typeof reqInit?.body === 'string'){
try{
const bodyObj = JSON.parse(reqInit.body);
if(['verifyLogin','verifyPassword','verifyUserPassword','changeOwnPassword','login','saveUsers','saveGroupNodes','resolveShortUrl'].includes(bodyObj?.action)){
if(bodyObj.action === 'saveUsers' || bodyObj.action === 'saveGroupNodes' || bodyObj.action === 'changeOwnPassword')invalidateSheetCaches();
const reqAuthMeta = extractUrlAuthParams(scopedUrl);
let authRes = await nativeFetch.call(window,scopedUrl,reqInit);
try{
const aJson = await authRes.clone().json();
if(aJson?.status === 'ok' && scopedUrl.split('?')[0]=== masterBase){
rememberWorkingMasterCloudApiUrl(masterBase);
}
if(aJson?.wrongNode === true && bodyObj?.action === 'resolveShortUrl'){
syncServerNodeRoutingMeta(aJson,false,getCurrentUserGroup());
authRes = await nativeFetch.call(window,buildScopedSheetUrl(getActiveCloudApiUrl(false)),reqInit);
}
handleServerUnauthorizedIfNeeded(await authRes.clone().json(),getCurrentUserGroup(),reqAuthMeta);
}catch(e){}
return authRes;
}
if(isViewerRole()&& bodyObj?.action !== 'listTxLoads' && bodyObj?.action !== 'getJobPhotoBase64' && bodyObj?.action !== 'pmPushUnregister'){
return new Response(JSON.stringify({status:'ok',skippedViewer:true}),{status:200,headers:{'Content-Type':'application/json'}});
}
if(bodyObj?.action === 'patchDelta' || bodyObj?.action === 'resetCompletedJobs'){
const reqAuthMeta = extractUrlAuthParams(scopedUrl);
let res = await nativeFetch.call(window,scopedUrl,reqInit);
const retryGrp = hasExplicitBodyGroup?explicitBodyGroup:getCurrentUserGroup();
try{
const j = await res.clone().json();
if(j?.status === 'ok' && scopedUrl.split('?')[0]=== masterBase){
rememberWorkingMasterCloudApiUrl(masterBase);
}
if(j?.wrongNode === true){
syncServerNodeRoutingMeta(j,false,retryGrp);
const retryBase = retryGrp?getApiUrlForGroup(retryGrp):getActiveCloudApiUrl(false);
res = await nativeFetch.call(window,buildScopedSheetUrl(retryBase,retryGrp),reqInit);
}
handleServerUnauthorizedIfNeeded(await res.clone().json(),retryGrp,reqAuthMeta);
}catch(e){}
invalidateSheetCaches();
return res;
}
if(bodyObj?.action === 'saveJobs'){
const snap = captureSaveJobsSnapshot(bodyObj);
const groupQueueKey = snap.group || '__ADMIN_ALL__';
return new Promise((resolve,reject)=>{
const existingEntry = pendingPostQueueByGroup.get(groupQueueKey);
if(existingEntry){
const mergedRestored = new Map([...existingEntry.snap.restoredMap,...snap.restoredMap]);
snap.restoredMap = mergedRestored;
snap.writeUnlocked = Boolean(existingEntry.snap.writeUnlocked || snap.writeUnlocked);
const mergedDelReg ={...(existingEntry.snap.delRegSnap ||{}),...(snap.delRegSnap ||{})};
mergedRestored.forEach((restMs,scopedKey)=>{
const rk = extractRawJobKeyFromScopedKey(scopedKey);
if(rk && mergedDelReg[rk]&& restMs > Number(mergedDelReg[rk]|| 0)){
delete mergedDelReg[rk];
}
});
snap.delRegSnap = mergedDelReg;
const mergedJobsMap = new Map();
[...(existingEntry.bodyObj.jobs ||[]),...(bodyObj.jobs ||[])].forEach(j =>{
if(!j)return;
if(j.jobType === 'tech_loc'){
const prevLoc = mergedJobsMap.get('__TECH_LOC__')||{};
mergedJobsMap.set('__TECH_LOC__',{...prevLoc,...j});
return;
}
const jGrp = normalizePeaGroupName(getJobGroupName(j)|| 'กฟส.บึง')|| 'กฟส.บึง';
if(snap.group && jGrp !== snap.group)return;
const isF =(j.jobType === 'fault');
const rk = isF?j.timestamp:j.dateTimeSaved;
if(!rk || mergedDelReg[rk])return;
mergedJobsMap.set(makeScopedJobSigKey(jGrp,isF,rk),j);
});
pendingPostQueueByGroup.set(groupQueueKey,{
bodyObj:{...bodyObj,group:snap.group,jobs:Array.from(mergedJobsMap.values())},
snap,
waiters:[...existingEntry.waiters,{resolve,reject}]
});
}else{
pendingPostQueueByGroup.set(groupQueueKey,{
bodyObj:{...bodyObj,group:snap.group},
snap,
waiters:[{resolve,reject}]
});
}
drainCloudPostWorker();
});
}
}catch(e){}
}
let fallbackRes = await nativeFetch.call(window,scopedUrl,reqInit);
const fGrp = hasExplicitBodyGroup?explicitBodyGroup:getCurrentUserGroup();
try{
const fJson = await fallbackRes.clone().json();
if(fJson?.wrongNode === true && !isPublicCrossBranchPost && !isPinnedNodePost){
syncServerNodeRoutingMeta(fJson,false,fGrp);
const fBase = fGrp?getApiUrlForGroup(fGrp):getActiveCloudApiUrl(false);
fallbackRes = await nativeFetch.call(window,buildScopedSheetUrl(fBase,fGrp,omitAutoGroup),reqInit);
handleServerUnauthorizedIfNeeded(await fallbackRes.clone().json(),fGrp);
}else if(!isPinnedNodePost){
handleServerUnauthorizedIfNeeded(fJson,fGrp);
}
}catch(e){}
return fallbackRes;
};
async function computeSha256Hex(str){
if(!window.crypto?.subtle)return computeSha256HexSync(str);
try{
const buf = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(String(str??'')));
return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
}catch(_e){
return computeSha256HexSync(str);
}
}
async function matchAccountLocally(uInput,pwdPlain,accountsList){
const pwdHash = await computeSha256Hex(pwdPlain);
return(accountsList ||[]).find(acc =>{
if(!isUsernameMatchingAccount(uInput,acc.username))return false;
const stored = String(acc.password || '').trim(),cleanStored = stored.replace(/^sha256[:$]/i,'').toLowerCase();
return(stored !== '' && stored === pwdPlain)|| Boolean(pwdHash && cleanStored === pwdHash);
})|| null;
}
async function verifyLoginOnServer(username,password){
const normU = normalizeUsernameFormat(username),pwd = String(password || '').trim();
if(!normU || !pwd || normU.length > 120 || pwd.length > 128){
return{status:'ok',authenticated:false,message:'❌ รหัสพนักงาน หรือ รหัสผ่านไม่ถูกต้อง'};
}
const lockState = getAuthLockoutState('login');
if(lockState.locked && lockState.waitSec > 0){
syncLoginSecurityLockoutBanner();
return{
status:'ok',
authenticated:false,
rateLimited:true,
waitSec:lockState.waitSec,
message:`🛡️ ระบบป้องกันการโจมตีรหัสผ่านทำงานชั่วคราว กรุณารออีก ${lockState.waitSec} วินาทีแล้วลองใหม่`
};
}
const floodCheck = checkOutboundAuthFloodLimit('verifyLogin');
if(!floodCheck.allowed){
return{
status:'ok',
authenticated:false,
rateLimited:true,
waitSec:floodCheck.waitSec,
message:`🛡️ มีการส่งคำขอเข้าสู่ระบบถี่ผิดปกติ กรุณารอ ${floodCheck.waitSec} วินาทีแล้วลองใหม่อีกครั้ง`
};
}
const sessToken = `sess_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;
const loginPayloadStr = JSON.stringify({
action:'verifyLogin',
username:normU,
rawUsername:String(username || '').trim(),
password:pwd,
sessionToken:sessToken
});
const candidates = getCandidateLoginApiUrls(username);
let data = null;
let winningCandidate = null;
let wasServerBusy = false;
let wasNodeAuthRequired = false;
let wasEndpointUnreachable = false;
let lastServerErrorData = null;
let fallbackWorkerDeniedData = null;
let fallbackWorkerDeniedCand = null;
for(let cIdx = 0;cIdx < candidates.length;cIdx++){
const cand = candidates[cIdx];
let retrySameNode = false;
for(let attempt = 0;attempt < 2;attempt++){
retrySameNode = false;
try{
const res = await fetchWithTimeout(cand.url,{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:loginPayloadStr
},14000,nativeFetch.bind(window));
const rawTxt =(await res.text()).trim();
const isAuthBlocked = res.status === 401 || res.status === 403 ||
(rawTxt.startsWith('<')&& /Access Denied|存取遭拒|ต้องมีสิทธิ์เข้าถึง|Authorization is required|权限|Sign in|Google Accounts/i.test(rawTxt));
if(isAuthBlocked){
wasNodeAuthRequired = true;
if(cand.isMasterCandidate)markMasterTemporarilyDead(cand.url);
break;
}
if(res.status === 404 ||(rawTxt.startsWith('<')&& /Page Not Found|ไม่พบไฟล์|Unable to open the file|Sorry, unable to open/i.test(rawTxt))){
wasEndpointUnreachable = true;
if(cand.isMasterCandidate)markMasterTemporarilyDead(cand.url);
break;
}
const isHttpBusy =[408,429,500,502,503,504].includes(res.status);
if(!isHttpBusy && rawTxt && !rawTxt.startsWith('<')){
const parsed = JSON.parse(rawTxt);
if(parsed?.busy === true || parsed?.code === 'SERVER_BUSY'){
wasServerBusy = true;
data = parsed;
retrySameNode = attempt === 0 && cIdx === candidates.length - 1;
}else if(parsed?.status === 'error' && !parsed?.rateLimited && (typeof parsed?.authenticated !== 'boolean' || parsed?.usersDbMissing === true || parsed?.nodeConfigError === true)){
lastServerErrorData = parsed;
break;
}else if(!cand.isMasterCandidate && parsed?.authenticated === false && !parsed?.rateLimited && cIdx < candidates.length - 1){
fallbackWorkerDeniedData = parsed;
fallbackWorkerDeniedCand = cand;
break;
}else{
if(cand.isMasterCandidate)clearMasterTemporarilyDead(cand.url);
wasServerBusy = false;
wasNodeAuthRequired = false;
wasEndpointUnreachable = false;
lastServerErrorData = null;
fallbackWorkerDeniedData = null;
fallbackWorkerDeniedCand = null;
data = parsed;
winningCandidate = cand;
break;
}
}else if(isHttpBusy){
wasServerBusy = true;
retrySameNode = attempt === 0 && cIdx === candidates.length - 1;
}else{
wasEndpointUnreachable = true;
if(cand.isMasterCandidate)markMasterTemporarilyDead(cand.url);
break;
}
}catch(_netOrParseErr){
if(navigator.onLine === false)break;
wasEndpointUnreachable = true;
if(cand.isMasterCandidate)markMasterTemporarilyDead(cand.url);
break;
}
if(retrySameNode){
await new Promise(r => setTimeout(r,900 + Math.floor(Math.random()* 350)));
}else{
break;
}
}
if(winningCandidate || navigator.onLine === false)break;
}
if(!winningCandidate && fallbackWorkerDeniedData && fallbackWorkerDeniedCand && !lastServerErrorData){
data = fallbackWorkerDeniedData;
winningCandidate = fallbackWorkerDeniedCand;
}
let usedCachedFallback = false;
if(!data || !winningCandidate){
if(lastServerErrorData && navigator.onLine !== false){
return{
status:'error',
serverError:true,
usersDbMissing:Boolean(lastServerErrorData.usersDbMissing),
busy:false,
endpointBlocked:false,
authenticated:false,
message:lastServerErrorData.message || '⚠️ เซิร์ฟเวอร์ขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง'
};
}
const isOfflineNow = navigator.onLine === false;
const canUseCachedAuthFallback = isOfflineNow || wasNodeAuthRequired || wasEndpointUnreachable || wasServerBusy;
const localFallback = canUseCachedAuthFallback?await matchAccountLocally(normU,pwd,getParsedUserAccounts()):null;
if(!localFallback){
let failMsg = '⚠️ ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ตรวจสอบรหัสผ่านได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง';
if(isOfflineNow){
failMsg = '📡 ขณะนี้อุปกรณ์ออฟไลน์ และยังไม่มีข้อมูลรหัสผ่านที่แคชไว้ในเครื่อง กรุณาเชื่อมต่ออินเทอร์เน็ตเพื่อเข้าสู่ระบบครั้งแรก';
}else if(wasServerBusy && !wasEndpointUnreachable && !wasNodeAuthRequired){
failMsg = '⏳ ขณะนี้มีผู้เข้าสู่ระบบพร้อมกันจำนวนมาก กรุณารอสักครู่แล้วกดเข้าสู่ระบบอีกครั้ง';
}else if(wasNodeAuthRequired || wasEndpointUnreachable){
failMsg = '⚠️ ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ฐานข้อมูลระบบได้ในขณะนี้ กรุณาตรวจสอบอินเทอร์เน็ต หรือติดต่อผู้ดูแลระบบ (Admin)';
}
return{
status:'error',
busy:Boolean(wasServerBusy && !wasEndpointUnreachable && !wasNodeAuthRequired),
endpointBlocked:Boolean(wasNodeAuthRequired || wasEndpointUnreachable),
authenticated:false,
message:failMsg
};
}
data ={authenticated:true,user:localFallback};
usedCachedFallback = true;
}
if(winningCandidate && winningCandidate.isMasterCandidate){
rememberWorkingMasterCloudApiUrl(winningCandidate.url);
}
const rawIncomingUsers = Array.isArray(data?.users)?data.users:null;
let authedUser =(data?.authenticated && data?.user)?parseAccountRecord(data.user):null;
if(data?.authenticated === undefined && data?.status !== 'error'){
const candidatesForMatch = rawIncomingUsers?rawIncomingUsers.map(parseAccountRecord):getParsedUserAccounts();
authedUser = await matchAccountLocally(normU,pwd,candidatesForMatch);
}
if(!authedUser){
if((data?.status === 'error' || data?.usersDbMissing === true || data?.nodeConfigError === true)&& !data?.rateLimited){
return{
status:'error',
serverError:true,
usersDbMissing:Boolean(data?.usersDbMissing),
authenticated:false,
rateLimited:false,
waitSec:0,
message:data?.message || '⚠️ เซิร์ฟเวอร์ขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง'
};
}
const nextLock = recordAuthAttemptFailure('login',Boolean(data?.rateLimited));
const lockNotice = nextLock.locked && nextLock.waitSec > 0
?` (ระบบล็อกชั่วคราว ${nextLock.waitSec} วินาที เพื่อป้องกันการสุ่มรหัสผ่าน)`
:'';
return{
status:'ok',
authenticated:false,
rateLimited:Boolean(data?.rateLimited || nextLock.locked),
waitSec:nextLock.waitSec || 0,
message:(data?.message || '❌ รหัสพนักงาน หรือ รหัสผ่านไม่ถูกต้อง')+ lockNotice
};
}
clearAuthAttemptFailures('login');
const canonUser = normalizeUsernameFormat(authedUser.username);
const role =(authedUser.role || 'user').split('::')[0]|| 'user';
const grp = role === 'admin'
?''
:(normalizePeaGroupName(data?.user?.group || getUserGroupName(canonUser))|| 'กฟส.บึง');
const finalToken = data?.user?.sessionToken || sessToken;
const ownPwdHash = await computeSha256Hex(pwd);
scopeSyncStateMap.clear();
rawStorageSet('elec_app_logged_in','true');
rawStorageSet('elec_app_current_user',canonUser);
rawStorageSet('elec_app_current_role',role);
rawStorageSet('elec_app_current_group',grp);
rawStorageSet(LAST_GROUP_SESSION_KEY,grp || '__ADMIN_ALL__');
rawStorageSet('elec_app_session_token',finalToken);
rawStorageSet('elec_app_last_active',String(Date.now()));
sealCurrentClientSession(canonUser,role,finalToken);
if(rawIncomingUsers && rawIncomingUsers.length > 0){
cachedAccountsStr = '';
const sanitizedForLocal = sanitizeUserAccountsForStorage(rawIncomingUsers,role,ownPwdHash).map(acc =>{
if(ownPwdHash && isUsernameMatchingAccount(canonUser,acc.username)&& !acc.password){
return{...acc,password:`sha256:${ownPwdHash}`};
}
return acc;
});
rawStorageSet('elec_user_accounts',JSON.stringify(sanitizedForLocal));
}else if(ownPwdHash){
cachedAccountsStr = '';
let existingAccs =[];
try{
const parsed = JSON.parse(rawStorageGet('elec_user_accounts')|| '[]');
if(Array.isArray(parsed))existingAccs = parsed;
}catch(_e){}
let updatedSelf = false;
const dispNameSelf = String(authedUser.displayName || '').trim();
const nextAccs = existingAccs.map(acc =>{
if(!acc || !isUsernameMatchingAccount(canonUser,acc.username))return acc;
updatedSelf = true;
const hadPacked = String(acc.role || '').includes('::');
return{
...acc,
username:canonUser,
password:`sha256:${ownPwdHash}`,
role:hadPacked?`${role}::${finalToken}::${dispNameSelf}`:role,
sessionToken:finalToken,
displayName:dispNameSelf || String(acc.displayName || '').trim()
};
});
if(!updatedSelf){
nextAccs.push({
username:canonUser,
password:`sha256:${ownPwdHash}`,
role:dispNameSelf?`${role}::${finalToken}::${dispNameSelf}`:role,
sessionToken:finalToken,
displayName:dispNameSelf
});
}
rawStorageSet('elec_user_accounts',JSON.stringify(nextAccs));
}
if(role !== 'admin'){
isApplyingRemotePacket = true;
try{
const cleanedPinsStr = sanitizePinsBeforeWrite(rawStorageGet('elec_labeled_places_list')|| '[]',true,true,grp);
rawStorageSet('elec_labeled_places_list',cleanedPinsStr);
seedMqttPinBaseline(ramIndex.pinsList);
const cleanedOut = JSON.parse(rawStorageGet('elecReportsComplete_all')|| '[]').filter(canCurrentUserSeeJob);
const cleanedFlt = JSON.parse(rawStorageGet('fault_reports_all')|| '[]').filter(canCurrentUserSeeJob);
rawStorageSet('elecReportsComplete_all',JSON.stringify(cleanedOut));
rawStorageSet('fault_reports_all',JSON.stringify(cleanedFlt));
seedMqttJobBaseline();
}catch(e){}finally{
isApplyingRemotePacket = false;
}
scheduleRealtimeRefresh('elec_labeled_places_list');
}
if(winningCandidate && !winningCandidate.isMasterCandidate && role !== 'admin' && !data?.targetApiUrl){
const mappedBranchUrl = extractGroupNodeExecUrl(data?.groupNodes?.[grp]);
if(mappedBranchUrl){
data ={...data,targetApiUrl:mappedBranchUrl};
}else if(winningCandidate.source === `branch_worker:${grp}` || winningCandidate.source === `cached_group_worker:${grp}`){
data ={...data,targetApiUrl:winningCandidate.url};
}
}
syncServerNodeRoutingMeta(data,true,grp);
if(data?.mqttKey)applyServerMqttKey(data.mqttKey);
invalidateSheetCaches();
refreshLoginApiBadgeIndicators();
ensureSyncScopeFresh(grp);
connectMqttLiveBus(true);
return{
status:'ok',
authenticated:true,
cachedFallback:usedCachedFallback,
usedApiUrl:winningCandidate?winningCandidate.url:'',
targetApiUrl:getActiveCloudApiUrl(false),
groupNodes:data?.groupNodes,
user:{username:canonUser,role,group:grp,sessionToken:finalToken,displayName:authedUser.displayName || ''}
};
}
async function verifyPasswordOnServer(typedPassword){
const pwd = String(typedPassword || '').trim();
if(!pwd || pwd.length > 128)return false;
const lockSt = getAuthLockoutState('chpw');
if(lockSt.locked && lockSt.waitSec > 0){
showToast(`🛡️ กรอกรหัสผ่านผิดเกินกำหนด กรุณารอ ${lockSt.waitSec} วินาที`);
return false;
}
const floodCheck = checkOutboundAuthFloodLimit('verifyUserPassword');
if(!floodCheck.allowed){
showToast(`🛡️ ส่งคำขอตรวจสอบรหัสถี่เกินไป กรุณารอ ${floodCheck.waitSec} วินาที`);
return false;
}
const curUser = normalizeUsernameFormat(rawStorageGet('elec_app_current_user')|| '');
const rawCandidates = getCandidateLoginApiUrls(curUser);
const candidates =[
...rawCandidates.filter(c => c.isMasterCandidate),
...rawCandidates.filter(c => !c.isMasterCandidate)
];
if(rawStorageGet('elec_app_logged_in')=== 'true' && rawStorageGet('elec_app_session_token')){
let sawExplicitUnverified = false;
for(let i = 0;i < candidates.length;i++){
const cand = candidates[i];
try{
const scopedVerifyUrl = buildScopedSheetUrl(cand.url,'',true);
const reqAuthMeta = extractUrlAuthParams(scopedVerifyUrl);
const res = await fetchWithTimeout(scopedVerifyUrl,{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:JSON.stringify({action:'verifyUserPassword',username:curUser,password:pwd})
},12000,nativeFetch.bind(window));
const d = await res.json();
if(d?.unauthorized === true){
if(!cand.isMasterCandidate && i < candidates.length - 1)continue;
handleServerUnauthorizedIfNeeded(d,'',reqAuthMeta);
return false;
}
if(d?.rateLimited === true){
recordAuthAttemptFailure('chpw',true);
showToast('⚠️ กรอกรหัสผ่านผิดเกินกำหนด กรุณารอ 5 นาที');
return false;
}
if(d?.verified === true || d?.authenticated === true){
if(cand.isMasterCandidate)rememberWorkingMasterCloudApiUrl(cand.url);
clearAuthAttemptFailures('chpw');
return true;
}
if(d?.status === 'ok' && d?.verified === false){
sawExplicitUnverified = true;
if(!cand.isMasterCandidate && i < candidates.length - 1)continue;
recordAuthAttemptFailure('chpw',false);
return false;
}
}catch(_e){
if(navigator.onLine === false)break;
}
}
if(sawExplicitUnverified){
recordAuthAttemptFailure('chpw',false);
return false;
}
const localCands = curUser && curUser.toLowerCase()!== 'admin'?[curUser,'admin']:['admin'];
for(const u of localCands){
if(await matchAccountLocally(u,pwd,getParsedUserAccounts()))return true;
}
return false;
}
const targetUser = curUser || 'admin';
let sawExplicitUnauth = false;
let sawExplicitRateLimit = false;
for(let i = 0;i < candidates.length;i++){
const cand = candidates[i];
try{
const res = await fetchWithTimeout(cand.url,{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:JSON.stringify({action:'verifyLogin',username:targetUser,rawUsername:targetUser,password:pwd,checkOnly:true})
},12000,nativeFetch.bind(window));
const d = await res.json();
if(d?.mqttKey)applyServerMqttKey(d.mqttKey);
if(d?.authenticated === true){
if(cand.isMasterCandidate)rememberWorkingMasterCloudApiUrl(cand.url);
clearAuthAttemptFailures('chpw');
return true;
}
if(d?.usersDbMissing === true || d?.nodeConfigError === true){
continue;
}
if(d?.status === 'ok' && d?.authenticated === false){
sawExplicitUnauth = true;
if(d?.rateLimited)sawExplicitRateLimit = true;
if(!cand.isMasterCandidate && i < candidates.length - 1 && !d?.rateLimited)continue;
recordAuthAttemptFailure('chpw',Boolean(d?.rateLimited));
return false;
}
}catch(_e){
if(navigator.onLine === false)break;
}
}
if(sawExplicitUnauth){
recordAuthAttemptFailure('chpw',sawExplicitRateLimit);
return false;
}
return Boolean(await matchAccountLocally(targetUser,pwd,getParsedUserAccounts()));
}
function evaluatePasswordStrength(pwdRaw,usernameHint = ''){
const pwd = String(pwdRaw || '');
if(!pwd)return{score:0,label:'ยังไม่ระบุ',barWidthPct:0,tone:'neutral'};
if(pwd.length < 6)return{score:1,label:'สั้นเกินไป (ต้องอย่างน้อย 6 ตัวอักษร)',barWidthPct:20,tone:'weak'};
const low = pwd.toLowerCase();
const baseU = String(getUserBaseId(usernameHint || '')|| '').toLowerCase();
if(WEAK_PASSWORD_BLOCKLIST.has(low)||(baseU && baseU.length >= 3 && low === baseU)){
return{score:1,label:'คาดเดาง่ายเกินไป',barWidthPct:25,tone:'weak'};
}
let variety = 0;
if(/[a-z]/.test(pwd))variety++;
if(/[A-Z]/.test(pwd))variety++;
if(/[0-9]/.test(pwd))variety++;
if(/[^A-Za-z0-9]/.test(pwd))variety++;
let score = 2;
if(pwd.length >= 8 && variety >= 2)score = 3;
if(pwd.length >= 10 && variety >= 3)score = 4;
if(score === 2)return{score:2,label:'ปานกลาง',barWidthPct:55,tone:'fair'};
if(score === 3)return{score:3,label:'แข็งแรง',barWidthPct:80,tone:'good'};
return{score:4,label:'แข็งแรงมาก',barWidthPct:100,tone:'strong'};
}
function validateNewPasswordPolicy(oldPwdRaw,newPwdRaw,confirmPwdRaw,usernameHint = ''){
const oldPwd = String(oldPwdRaw || '').trim();
const newPwd = String(newPwdRaw || '').trim();
const confirmPwd = confirmPwdRaw !== undefined?String(confirmPwdRaw || '').trim():newPwd;
if(!oldPwd)return{ok:false,code:'EMPTY_OLD',message:'กรุณากรอกรหัสผ่านเดิมเพื่อยืนยันตัวตน'};
if(!newPwd)return{ok:false,code:'EMPTY_NEW',message:'กรุณากรอกรหัสผ่านใหม่'};
if(newPwd.length < 6)return{ok:false,code:'TOO_SHORT',message:'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 6 ตัวอักษร'};
if(newPwd.length > 128 || oldPwd.length > 128)return{ok:false,code:'TOO_LONG',message:'รหัสผ่านยาวเกินกำหนด (สูงสุด 128 ตัวอักษร)'};
if(newPwd !== confirmPwd)return{ok:false,code:'MISMATCH',message:'รหัสผ่านใหม่และช่องยืนยันรหัสผ่านใหม่ไม่ตรงกัน'};
if(newPwd === oldPwd)return{ok:false,code:'SAME_AS_OLD',message:'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม'};
const lowNew = newPwd.toLowerCase();
const cleanU = String(usernameHint || '').trim().toLowerCase();
const baseU = String(getUserBaseId(usernameHint || '')|| '').trim().toLowerCase();
if((cleanU && lowNew === cleanU)||(baseU && baseU.length >= 3 && lowNew === baseU)){
return{ok:false,code:'SAME_AS_USER',message:'รหัสผ่านใหม่ต้องไม่ซ้ำกับชื่อผู้ใช้หรือรหัสพนักงาน'};
}
if(WEAK_PASSWORD_BLOCKLIST.has(lowNew)|| /^(.)\1{5,}$/.test(newPwd)){
return{ok:false,code:'WEAK_COMMON',message:'รหัสผ่านใหม่คาดเดาง่ายเกินไป กรุณาผสมตัวเลขหรือตัวอักษรให้ปลอดภัยยิ่งขึ้น'};
}
return{ok:true};
}
async function changeOwnPasswordOnServer(oldPasswordRaw,newPasswordRaw,confirmPasswordOpt){
if(!verifyClientSessionIntegrity()|| rawStorageGet('elec_app_logged_in')!== 'true'){
return{ok:false,status:'error',unauthorized:true,message:'กรุณาเข้าสู่ระบบก่อนเปลี่ยนรหัสผ่าน'};
}
if(isViewerRole()){
return{ok:false,status:'error',forbidden:true,message:'⛔ บัญชีผู้สำรวจ (ดูอย่างเดียว) ไม่อนุญาตให้เปลี่ยนรหัสผ่าน'};
}
const curUser = normalizeUsernameFormat(rawStorageGet('elec_app_current_user')|| '');
const curToken = String(rawStorageGet('elec_app_session_token')|| '').trim();
if(!curUser || !curToken){
return{ok:false,status:'error',unauthorized:true,message:'เซสชันไม่สมบูรณ์ กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่'};
}
const lockSt = getAuthLockoutState('chpw');
if(lockSt.locked && lockSt.waitSec > 0){
return{
ok:false,
status:'error',
rateLimited:true,
waitSec:lockSt.waitSec,
message:`🛡️ กรอกรหัสผ่านเดิมผิดเกินกำหนด ระบบล็อกการเปลี่ยนรหัสชั่วคราว กรุณารอ ${lockSt.waitSec} วินาที`
};
}
const oldPwd = String(oldPasswordRaw || '').trim();
const newPwd = String(newPasswordRaw || '').trim();
const confirmPwd = confirmPasswordOpt !== undefined?String(confirmPasswordOpt || '').trim():newPwd;
const policy = validateNewPasswordPolicy(oldPwd,newPwd,confirmPwd,curUser);
if(!policy.ok){
return{ok:false,status:'error',policyError:true,code:policy.code,message:policy.message};
}
if(navigator.onLine === false){
return{ok:false,status:'error',offline:true,message:'📡 ไม่สามารถเปลี่ยนรหัสผ่านขณะออฟไลน์ได้ กรุณาเชื่อมต่ออินเทอร์เน็ต'};
}
const floodCheck = checkOutboundAuthFloodLimit('changeOwnPassword');
if(!floodCheck.allowed){
return{
ok:false,
status:'error',
rateLimited:true,
waitSec:floodCheck.waitSec,
message:`🛡️ ส่งคำขอถี่เกินกำหนด กรุณารอ ${floodCheck.waitSec} วินาทีแล้วลองใหม่`
};
}
const allCands = getCandidateLoginApiUrls(curUser);
const orderedCands =[
...allCands.filter(c => c.isMasterCandidate && !isPlaceholderDefaultGasUrl(c.url)),
...allCands.filter(c => c.isMasterCandidate && isPlaceholderDefaultGasUrl(c.url)),
...allCands.filter(c => !c.isMasterCandidate)
];
let sawLegacyUnsupported = false;
let sawServerBusy = false;
let lastConnFailed = false;
let lastServerErrorMsg = '';
for(let i = 0;i < orderedCands.length;i++){
const cand = orderedCands[i];
const hasRemainingMaster = orderedCands.slice(i + 1).some(c => c.isMasterCandidate);
try{
const scopedChpwUrl = buildScopedSheetUrl(cand.url,'',true);
const reqAuthMeta = extractUrlAuthParams(scopedChpwUrl);
const res = await fetchWithTimeout(scopedChpwUrl,{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:JSON.stringify({
action:'changeOwnPassword',
authUser:curUser,
authToken:curToken,
username:curUser,
oldPassword:oldPwd,
newPassword:newPwd
})
},14000,nativeFetch.bind(window));
const txt =(await res.text()).trim();
if(!txt || txt.startsWith('<')){
lastConnFailed = true;
continue;
}
const d = JSON.parse(txt);
if(d?.requireMasterNode === true || d?.wrongNode === true || d?.usersDbMissing === true || d?.nodeConfigError === true){
continue;
}
if(d?.busy === true || d?.code === 'SERVER_BUSY'){
sawServerBusy = true;
continue;
}
if(d?.forbidden === true){
return{ok:false,status:'error',forbidden:true,message:d?.message || '⛔ บัญชีนี้ไม่อนุญาตให้เปลี่ยนรหัสผ่าน'};
}
if(d?.policyError === true || d?.policyRejected === true){
return{ok:false,status:'error',policyError:true,message:d?.message || 'รหัสผ่านใหม่ไม่ผ่านเกณฑ์ความปลอดภัย'};
}
if(d?.unauthorized === true){
if(!cand.isMasterCandidate && i < orderedCands.length - 1){
continue;
}
handleServerUnauthorizedIfNeeded(d,'',reqAuthMeta);
return{ok:false,status:'error',unauthorized:true,message:'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง'};
}
if(d?.rateLimited === true){
const lockAfter = recordAuthAttemptFailure('chpw',true);
return{
ok:false,
status:'error',
rateLimited:true,
waitSec:lockAfter.waitSec || 300,
message:d?.message || '🛡️ กรอกรหัสผ่านเดิมผิดเกินกำหนด ระบบระงับการเปลี่ยนรหัสชั่วคราว 5 นาที'
};
}
if(d?.wrongOldPassword === true ||(d?.status === 'ok' && d?.passwordChanged === false)){
if(!cand.isMasterCandidate && hasRemainingMaster){
continue;
}
const lockAfter = recordAuthAttemptFailure('chpw',false);
const suffix = lockAfter.locked && lockAfter.waitSec > 0
?` (ระบบล็อกชั่วคราว ${lockAfter.waitSec} วินาที)`
:'';
return{
ok:false,
status:'error',
wrongOldPassword:true,
rateLimited:lockAfter.locked,
waitSec:lockAfter.waitSec || 0,
message:(d?.message || '❌ รหัสผ่านเดิมไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง')+ suffix
};
}
if(d?.status === 'ok' && d?.passwordChanged === true){
clearAuthAttemptFailures('chpw');
clearAuthAttemptFailures('login');
if(cand.isMasterCandidate)rememberWorkingMasterCloudApiUrl(cand.url);
const nextToken = String(d?.sessionToken || curToken).trim()|| curToken;
const roleNow =(rawStorageGet('elec_app_current_role')|| 'user').split('::')[0].trim();
rawStorageSet('elec_app_session_token',nextToken);
rawStorageSet('elec_app_last_active',String(Date.now()));
sealCurrentClientSession(curUser,roleNow,nextToken);
const newHashHex = await computeSha256Hex(newPwd);
try{
const existingAccs = JSON.parse(rawStorageGet('elec_user_accounts')|| '[]');
if(Array.isArray(existingAccs)&& existingAccs.length > 0){
const updatedAccs = existingAccs.map(acc =>{
if(acc && isUsernameMatchingAccount(curUser,acc.username)){
return{...acc,password:`sha256:${newHashHex}`};
}
return acc;
});
cachedAccountsStr = '';
rawStorageSet('elec_user_accounts',JSON.stringify(updatedAccs));
}
}catch(_e){}
invalidateSheetCaches();
return{
ok:true,
status:'ok',
passwordChanged:true,
sessionToken:nextToken,
message:d?.message || '🟢 เปลี่ยนรหัสผ่านสำเร็จ และเพิกถอนเซสชันเก่าบนอุปกรณ์อื่นเรียบร้อยแล้ว'
};
}
const rawErrMsg = String(d?.message || d?.error || '').trim();
if(/Unknown action|ไม่รู้จักคำสั่ง/i.test(rawErrMsg)){
sawLegacyUnsupported = true;
if(hasRemainingMaster)continue;
break;
}
if(d?.status === 'error' && rawErrMsg){
if(!/สิทธิ์|Permission|Viewer|Read-only|Master/i.test(rawErrMsg)){
lastServerErrorMsg = rawErrMsg;
}
continue;
}
if(d?.status === 'ok' && d?.passwordChanged === undefined){
sawLegacyUnsupported = true;
if(hasRemainingMaster)continue;
break;
}
}catch(_err){
lastConnFailed = true;
}
}
if(sawServerBusy){
return{
ok:false,
status:'error',
busy:true,
message:'⏳ คิวเซิร์ฟเวอร์หนาแน่นชั่วคราว กรุณารอสักครู่แล้วกดบันทึกรหัสผ่านใหม่อีกครั้ง'
};
}
if(sawLegacyUnsupported){
let verifiedOldOnLegacy = null;
for(let i = 0;i < orderedCands.length;i++){
const cand = orderedCands[i];
try{
const vr = await fetchWithTimeout(buildScopedSheetUrl(cand.url,'',true),{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:JSON.stringify({action:'verifyUserPassword',username:curUser,password:oldPwd})
},12000,nativeFetch.bind(window));
const vd = await vr.json();
if(vd?.rateLimited === true){
const lockAfter = recordAuthAttemptFailure('chpw',true);
return{ok:false,status:'error',rateLimited:true,waitSec:lockAfter.waitSec || 300,message:'🛡️ กรอกรหัสผ่านเดิมผิดเกินกำหนด กรุณารอ 5 นาที'};
}
if(typeof vd?.verified === 'boolean'){verifiedOldOnLegacy = vd.verified;break;}
if(typeof vd?.authenticated === 'boolean'){verifiedOldOnLegacy = vd.authenticated;break;}
}catch(_e){}
}
if(verifiedOldOnLegacy === false){
const lockAfter = recordAuthAttemptFailure('chpw',false);
const suffix = lockAfter.locked && lockAfter.waitSec > 0?` (ระบบล็อกชั่วคราว ${lockAfter.waitSec} วินาที)`:'';
return{ok:false,status:'error',wrongOldPassword:true,message:'❌ รหัสผ่านเดิมไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง' + suffix};
}
if(verifiedOldOnLegacy === true && isCurrentUserAdmin()){
try{
const curAccounts = getParsedUserAccounts();
if(Array.isArray(curAccounts)&& curAccounts.length > 0){
const payloadUsers = curAccounts.map(acc =>{
const isMe = isUsernameMatchingAccount(curUser,acc.username);
const baseR = String(acc.role || 'user').split('::')[0].trim();
const disp = String(acc.displayName || '').trim();
return{
username:normalizeUsernameFormat(acc.username || ''),
password:isMe?newPwd:'UNCHANGED',
role:`${baseR}::::${disp}`
};
});
const masterUrl = orderedCands[0]?.url || getMasterCloudApiUrl();
const sr = await fetchWithTimeout(buildScopedSheetUrl(masterUrl,'',true),{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:JSON.stringify({action:'saveUsers',users:payloadUsers})
},14000,nativeFetch.bind(window));
const sd = await sr.json();
if(sd?.status === 'ok'){
clearAuthAttemptFailures('chpw');
await verifyLoginOnServer(curUser,newPwd);
return{
ok:true,
status:'ok',
passwordChanged:true,
sessionToken:rawStorageGet('elec_app_session_token')|| curToken,
message:'🟢 เปลี่ยนรหัสผ่านผู้ดูแลระบบสำเร็จ'
};
}
}
}catch(_e){}
}
return{
ok:false,
status:'error',
legacyServer:true,
message:'ℹ️ โหนดหลัก (Master Google Apps Script) ยังเป็นเวอร์ชันเก่า กรุณาให้ผู้ดูแลระบบ (Admin) อัปเดตโค้ด Apps Script (v340) เพื่อเปิดใช้งานการเปลี่ยนรหัสผ่านด้วยตนเอง'
};
}
if(lastServerErrorMsg){
return{
ok:false,
status:'error',
message:'⚠️ ' + lastServerErrorMsg
};
}
return{
ok:false,
status:'error',
networkError:Boolean(lastConnFailed),
message:'⚠️ ไม่สามารถเชื่อมต่อโหนดหลัก (Master) เพื่อเปลี่ยนรหัสผ่านได้ในขณะนี้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่'
};
}
function closePeaLoginApiConfigModal(){
document.getElementById('peaLoginApiConfigModal')?.classList.add('hidden');
}
function refreshLoginApiBadgeIndicators(){
if(typeof document === 'undefined')return;
const adminActive = isCurrentUserAdmin();
document.querySelectorAll('[data-pea-admin-only-api-wrap]').forEach(wrap =>{
if(adminActive){
wrap.classList.remove('hidden');
if(!wrap.classList.contains('inline-flex'))wrap.classList.add('flex');
}else{
wrap.classList.add('hidden');
wrap.classList.remove('flex','inline-flex');
}
});
if(!adminActive){
document.querySelectorAll('[data-pea-login-api-badge]').forEach(el =>{
el.textContent = '';
el.classList.add('hidden');
});
closePeaLoginApiConfigModal();
return;
}
const customSet = Boolean(normalizeGasExecUrl(rawStorageGet('elec_cloud_user_api_url')|| rawStorageGet('elec_master_cloud_api_url')));
const activeUrl = getMasterCloudApiUrl();
const isDefaultPlaceholder = isPlaceholderDefaultGasUrl(activeUrl);
const masterTemporarilyDead = isMasterTemporarilyMarkedDead(activeUrl);
const isConfirmedLiveMaster = Boolean(activeUrl && normalizeGasExecUrl(rawStorageGet(CONFIRMED_LIVE_MASTER_URL_KEY))=== activeUrl && !masterTemporarilyDead);
const workerFallbacks = getCandidateLoginApiUrls('').filter(c => !c.isMasterCandidate && !isPlaceholderDefaultGasUrl(c.url));
document.querySelectorAll('[data-pea-login-api-badge]').forEach(el =>{
el.classList.remove('hidden');
if(customSet && !masterTemporarilyDead){
el.textContent = '🟢 กำหนดเอง';
el.className = 'text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-300';
}else if((!isDefaultPlaceholder && !masterTemporarilyDead)|| isConfirmedLiveMaster){
el.textContent = '🟢 พร้อมเชื่อมต่อ';
el.className = 'text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200';
}else if(workerFallbacks.length > 0){
el.textContent = `🟡 สำรองโหนดสาขา (${workerFallbacks.length})`;
el.className = 'text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300';
}else{
el.textContent = '⚙️ ค่าเริ่มต้น';
el.className = 'text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 border border-slate-300';
}
});
}
function openPeaLoginApiConfigModal(){
if(typeof document === 'undefined')return false;
if(!isCurrentUserAdmin()){
showCustomAlert('⛔ เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถตั้งค่าลิงก์ Web App (/exec) ได้','🔒 จำกัดสิทธิ์ผู้ดูแลระบบ');
return false;
}
let modal = document.getElementById('peaLoginApiConfigModal');
if(!modal){
modal = document.createElement('div');
modal.id = 'peaLoginApiConfigModal';
modal.setAttribute('role','dialog');
modal.setAttribute('aria-modal','true');
modal.setAttribute('aria-labelledby','peaLoginApiConfigTitle');
modal.className = 'fixed inset-0 z-[1475] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4';
modal.innerHTML = `
<div class="bg-white text-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-5 sm:p-6 space-y-4 border border-slate-200">
  <div class="flex items-start justify-between gap-2">
    <div>
      <h3 id="peaLoginApiConfigTitle" class="text-base sm:text-lg font-bold text-slate-800">🔗 ตั้งค่าลิงก์ Web App (/exec) (Admin)</h3>
      <p class="text-[11px] text-slate-500 mt-0.5">เฉพาะผู้ดูแลระบบ (Admin) สำหรับกำหนดหรือทดสอบลิงก์ Master Google Apps Script Web App (/exec)</p>
    </div>
    <button type="button" id="peaLoginApiCloseTopBtn" aria-label="ปิดหน้าต่างตั้งค่าลิงก์ Web App" class="text-slate-400 hover:text-slate-700 text-lg font-bold px-2 py-0.5 rounded-lg">✕</button>
  </div>
  <div class="space-y-2">
    <label for="peaLoginApiUrlInput" class="block text-xs font-bold text-slate-700">ลิงก์ Google Apps Script Web App (ลงท้ายด้วย /exec)</label>
    <input type="url" id="peaLoginApiUrlInput" placeholder="https://script.google.com/macros/s/.../exec" class="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-xl focus:outline-none">
    <div id="peaLoginApiCurrentHint" class="text-[11px] text-slate-500 break-all bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"></div>
    <div id="peaLoginApiStatusMsg" class="hidden text-xs font-semibold rounded-xl px-3 py-2"></div>
  </div>
  <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
    <button type="button" id="peaLoginApiResetBtn" class="text-xs font-semibold text-rose-600 hover:text-rose-700 px-3 py-2 rounded-xl hover:bg-rose-50">ล้างค่ากำหนดเอง</button>
    <div class="flex items-center gap-2">
      <button type="button" id="peaLoginApiTestBtn" class="text-xs font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-3.5 py-2 rounded-xl">🔍 ทดสอบลิงก์</button>
      <button type="button" id="peaLoginApiSaveBtn" class="text-xs font-bold text-white bg-[#9b4dca] hover:bg-[#833ab4] px-4 py-2 rounded-xl shadow">💾 บันทึกลิงก์</button>
    </div>
  </div>
</div>`;
document.body.appendChild(modal);
const closeFn =()=> closePeaLoginApiConfigModal();
modal.querySelector('#peaLoginApiCloseTopBtn').onclick = closeFn;
modal.addEventListener('click',(ev)=>{if(ev.target === modal)closeFn();});
const setStatus =(msg,tone)=>{
const box = modal.querySelector('#peaLoginApiStatusMsg');
if(!msg){box.classList.add('hidden');box.textContent = '';return;}
box.classList.remove('hidden');
box.className = tone === 'ok'
?'text-xs font-semibold rounded-xl px-3 py-2 bg-emerald-50 text-emerald-800 border border-emerald-200'
:(tone === 'warn'
?'text-xs font-semibold rounded-xl px-3 py-2 bg-amber-50 text-amber-800 border border-amber-200'
:'text-xs font-semibold rounded-xl px-3 py-2 bg-rose-50 text-rose-700 border border-rose-200');
box.textContent = msg;
};
modal.querySelector('#peaLoginApiTestBtn').onclick = async()=>{
if(!isCurrentUserAdmin()){closeFn();return;}
const rawVal = modal.querySelector('#peaLoginApiUrlInput').value.trim();
const check = normalizeGasExecUrl(rawVal);
if(!check){
setStatus(/\/dev(?:[?#]|$)/i.test(rawVal)
?'⚠️ กรุณาใช้ลิงก์ที่ลงท้ายด้วย /exec ไม่ใช่ /dev'
:'⚠️ กรุณาวางลิงก์ https://script.google.com/macros/s/.../exec ให้ครบถ้วน','err');
return;
}
setStatus('⏳ กำลังทดสอบการเชื่อมต่อกับ Google Apps Script...','warn');
try{
const res = await fetchWithTimeout(check,{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:JSON.stringify({action:'verifyLogin',username:'__ping_check__',rawUsername:'__ping_check__',password:'',checkOnly:true})
},12000,nativeFetch.bind(window));
const txt =(await res.text()).trim();
if(res.status === 401 || res.status === 403 ||(txt.startsWith('<')&& /Access Denied|存取遭拒|การเข้าถึงถูกปฏิเสธ|ต้องมีสิทธิ์เข้าถึง|Authorization is required|权限|Sign in|Google Accounts/i.test(txt))){
setStatus('🔐 ลิงก์นี้ติดสิทธิ์ HTTP 403 (ต้องมีสิทธิ์เข้าถึง) — ให้เปิด Google Apps Script > Deploy (ทำให้ใช้งานได้) > Manage deployments > แก้ไข Web app > ตั้งค่า "ผู้ที่มีสิทธิ์เข้าถึง (Who has access)" เป็น "ทุกคน (Anyone)" (ห้ามเลือก "เฉพาะฉัน" หรือ "ทุกคนที่มีบัญชี Google")','err');
return;
}
if(!txt.startsWith('<')){
JSON.parse(txt);
setStatus('🟢 เชื่อมต่อสำเร็จ! กดปุ่ม "💾 บันทึกลิงก์" เพื่อบันทึกใช้งานได้เลย','ok');
return;
}
setStatus('⚠️ ลิงก์ตอบกลับเป็นหน้า HTML (ตรวจสอบว่าเป็นลิงก์ Web App /exec ที่ Deploy ล่าสุดแล้ว)','warn');
}catch(_err){
setStatus('❌ เชื่อมต่อลิงก์นี้ไม่ได้ (อาจติดสิทธิ์ 403 "เฉพาะฉัน / ทุกคนที่มีบัญชี Google" หรือลิงก์ไม่ถูกต้อง — ตรวจสอบใน Apps Script > Deploy > Who has access: Anyone)','err');
}
};
modal.querySelector('#peaLoginApiSaveBtn').onclick =()=>{
if(!isCurrentUserAdmin()){closeFn();return;}
const rawVal = modal.querySelector('#peaLoginApiUrlInput').value.trim();
const saved = setCustomMasterCloudApiUrl(rawVal);
if(!saved.ok){
setStatus('⚠️ ' + saved.message,'err');
return;
}
refreshLoginApiBadgeIndicators();
closeFn();
showToast(saved.cleared?'🔄 รีเซ็ตกลับไปใช้ลิงก์เริ่มต้นแล้ว':'🟢 บันทึกลิงก์ Web App (/exec) สำเร็จ');
};
modal.querySelector('#peaLoginApiResetBtn').onclick =()=>{
if(!isCurrentUserAdmin()){closeFn();return;}
setCustomMasterCloudApiUrl('');
modal.querySelector('#peaLoginApiUrlInput').value = '';
refreshLoginApiBadgeIndicators();
setStatus('🔄 ล้างลิงก์กำหนดเองแล้ว (ใช้ลิงก์จากระบบ/โหนดสำรองอัตโนมัติ)','warn');
};
}
refreshLoginApiBadgeIndicators();
const curCustom = normalizeGasExecUrl(rawStorageGet('elec_cloud_user_api_url')|| rawStorageGet('elec_master_cloud_api_url'));
const activeNow = getMasterCloudApiUrl();
const inputEl = modal.querySelector('#peaLoginApiUrlInput');
const hintEl = modal.querySelector('#peaLoginApiCurrentHint');
const statusEl = modal.querySelector('#peaLoginApiStatusMsg');
inputEl.value = curCustom ||(!isPlaceholderDefaultGasUrl(activeNow)?activeNow:'');
const fallbackCandidates = getCandidateLoginApiUrls('').filter(c => !isPlaceholderDefaultGasUrl(c.url));
hintEl.textContent = curCustom
?`ใช้อยู่ปัจจุบัน (กำหนดเอง): ${curCustom}`
:(!isPlaceholderDefaultGasUrl(activeNow)
?`ใช้อยู่ปัจจุบัน: ${activeNow}`
:(fallbackCandidates.length > 0
?`ลิงก์หลักเป็นค่าเริ่มต้นของไฟล์ แต่ระบบพบโหนดสาขาสำรองในเครื่อง ${fallbackCandidates.length} โหนดสำหรับสลับล็อกอินอัตโนมัติ`
:'ปัจจุบันยังใช้ลิงก์เริ่มต้นจากไฟล์ pea-config.js — วางลิงก์ /exec ของโปรเจกต์คุณด้านบนแล้วกดบันทึกได้เลย'));
statusEl.classList.add('hidden');
statusEl.textContent = '';
modal.classList.remove('hidden');
setTimeout(()=>{try{inputEl.focus();inputEl.select();}catch(_e){}},40);
return true;
}
const RECOVERY_MASTER_KEY_SHA256 = 'd05b098dbfec253de3c3380d40b50f73c15af043e8dde35fc002a7081936f575';
function closePeaLoginEndpointRecoveryModal(){
const modal = typeof document !== 'undefined'?document.getElementById('peaLoginEndpointRecoveryModal'):null;
if(!modal)return;
modal.classList.add('hidden');
const secInp = modal.querySelector('#peaLoginRecoverySecretInput');
if(secInp)secInp.value = '';
}
async function verifyRecoveryAdminAuthorization(targetExecUrl,adminUserRaw,secretRaw){
const secret = String(secretRaw || '').trim();
if(!secret)return{ok:false,message:'กรุณากรอกรหัสผ่านผู้ดูแลระบบ (Admin) หรือรหัสกู้คืนระบบก่อนบันทึก'};
const lockSt = getAuthLockoutState('api_recovery');
if(lockSt.locked && lockSt.waitSec > 0){
return{ok:false,message:`🛡️ ระบบล็อกการยืนยันชั่วคราว กรุณารออีก ${lockSt.waitSec} วินาที`};
}
if(computeSha256HexSync(secret)=== RECOVERY_MASTER_KEY_SHA256){
clearAuthAttemptFailures('api_recovery');
return{ok:true,via:'recovery_key'};
}
const adminUser = normalizeUsernameFormat(adminUserRaw || 'admin')|| 'admin';
const cachedAdmins = getParsedUserAccounts().filter(a => String(a.role || '').split('::')[0].trim()=== 'admin');
const localAdminHit = await matchAccountLocally(adminUser,secret,cachedAdmins);
if(localAdminHit){
clearAuthAttemptFailures('api_recovery');
return{ok:true,via:'cached_admin'};
}
const cleanTarget = normalizeGasExecUrl(targetExecUrl || getMasterCloudApiUrl());
if(cleanTarget){
try{
const res = await fetchWithTimeout(cleanTarget,{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:JSON.stringify({action:'verifyLogin',username:adminUser,rawUsername:String(adminUserRaw || 'admin').trim()|| 'admin',password:secret,checkOnly:true})
},12000,nativeFetch.bind(window));
const txt =(await res.text()).trim();
if(txt && !txt.startsWith('<')){
const parsed = JSON.parse(txt);
const srvRole = String(parsed?.user?.role || '').split('::')[0].trim();
if(parsed?.authenticated === true && srvRole === 'admin'){
clearAuthAttemptFailures('api_recovery');
return{ok:true,via:'remote_admin'};
}
}
}catch(_e){}
}
const nextLock = recordAuthAttemptFailure('api_recovery',false);
const lockSuffix = nextLock.locked && nextLock.waitSec > 0?` (ล็อกชั่วคราว ${nextLock.waitSec} วินาที)`:'';
return{ok:false,message:'❌ รหัสยืนยันผู้ดูแลระบบไม่ถูกต้อง หรือบัญชีนี้ไม่ใช่สิทธิ์ Admin' + lockSuffix};
}
function openPeaLoginEndpointRecoveryModal(){
if(typeof document === 'undefined')return false;
if(isCurrentUserAdmin())return openPeaLoginApiConfigModal();
let modal = document.getElementById('peaLoginEndpointRecoveryModal');
if(!modal){
modal = document.createElement('div');
modal.id = 'peaLoginEndpointRecoveryModal';
modal.setAttribute('role','dialog');
modal.setAttribute('aria-modal','true');
modal.setAttribute('aria-labelledby','peaLoginRecoveryTitle');
modal.className = 'fixed inset-0 z-[1475] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4';
modal.innerHTML = `
<div class="bg-white text-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-5 sm:p-6 space-y-4 border border-slate-200">
  <div class="flex items-start justify-between gap-2">
    <div>
      <h3 id="peaLoginRecoveryTitle" class="text-base sm:text-lg font-bold text-slate-800">🔗 ตรวจสอบ / ตั้งค่าลิงก์เซิร์ฟเวอร์ (/exec)</h3>
      <p class="text-[11px] text-slate-500 mt-0.5">ทดสอบสถานะการเชื่อมต่อ Google Apps Script Web App หรืออัปเดตลิงก์ /exec ใหม่โดยผู้ดูแลระบบ</p>
    </div>
    <button type="button" id="peaLoginRecoveryCloseBtn" aria-label="ปิดหน้าต่างตรวจสอบลิงก์เซิร์ฟเวอร์" class="text-slate-400 hover:text-slate-700 text-lg font-bold px-2 py-0.5 rounded-lg">✕</button>
  </div>
  <div class="space-y-2">
    <label for="peaLoginRecoveryUrlInput" class="block text-xs font-bold text-slate-700">ลิงก์ Google Apps Script Web App (ลงท้ายด้วย /exec)</label>
    <input type="url" id="peaLoginRecoveryUrlInput" placeholder="https://script.google.com/macros/s/.../exec" class="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-xl focus:outline-none">
    <div id="peaLoginRecoveryCurrentHint" class="text-[11px] text-slate-500 break-all bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"></div>
    <div id="peaLoginRecoveryStatusMsg" class="hidden text-xs font-semibold rounded-xl px-3 py-2"></div>
  </div>
  <div class="space-y-2 pt-1 border-t border-slate-200">
    <label for="peaLoginRecoverySecretInput" class="block text-xs font-bold text-slate-700">ยืนยันสิทธิ์ผู้ดูแลระบบ (เฉพาะกรณีบันทึก / ล้างลิงก์)</label>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
      <input type="text" id="peaLoginRecoveryAdminUser" placeholder="ชื่อผู้ใช้ Admin (เช่น admin)" value="admin" class="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-none">
      <input type="password" id="peaLoginRecoverySecretInput" placeholder="รหัสผ่าน Admin หรือรหัสกู้คืน" class="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:outline-none">
    </div>
  </div>
  <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
    <button type="button" id="peaLoginRecoveryResetBtn" class="text-xs font-semibold text-rose-600 hover:text-rose-700 px-3 py-2 rounded-xl hover:bg-rose-50">ล้างค่ากำหนดเอง</button>
    <div class="flex items-center gap-2">
      <button type="button" id="peaLoginRecoveryTestBtn" class="text-xs font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-3.5 py-2 rounded-xl">🔍 ทดสอบลิงก์</button>
      <button type="button" id="peaLoginRecoverySaveBtn" class="text-xs font-bold text-white bg-[#9b4dca] hover:bg-[#833ab4] px-4 py-2 rounded-xl shadow">💾 บันทึกลิงก์</button>
    </div>
  </div>
</div>`;
document.body.appendChild(modal);
const closeRecFn =()=> closePeaLoginEndpointRecoveryModal();
modal.querySelector('#peaLoginRecoveryCloseBtn').onclick = closeRecFn;
modal.addEventListener('click',(ev)=>{if(ev.target === modal)closeRecFn();});
const setRecStatus =(msg,tone)=>{
const box = modal.querySelector('#peaLoginRecoveryStatusMsg');
if(!msg){box.classList.add('hidden');box.textContent = '';return;}
box.classList.remove('hidden');
box.className = tone === 'ok'
?'text-xs font-semibold rounded-xl px-3 py-2 bg-emerald-50 text-emerald-800 border border-emerald-200'
:(tone === 'warn'
?'text-xs font-semibold rounded-xl px-3 py-2 bg-amber-50 text-amber-800 border border-amber-200'
:'text-xs font-semibold rounded-xl px-3 py-2 bg-rose-50 text-rose-700 border border-rose-200');
box.textContent = msg;
};
modal.querySelector('#peaLoginRecoveryTestBtn').onclick = async()=>{
const rawVal = modal.querySelector('#peaLoginRecoveryUrlInput').value.trim();
const check = normalizeGasExecUrl(rawVal);
if(!check){
setRecStatus(/\/dev(?:[?#]|$)/i.test(rawVal)
?'⚠️ กรุณาใช้ลิงก์ที่ลงท้ายด้วย /exec ไม่ใช่ /dev'
:'⚠️ กรุณาวางลิงก์ https://script.google.com/macros/s/.../exec ให้ครบถ้วน','err');
return;
}
setRecStatus('⏳ กำลังทดสอบการเชื่อมต่อกับ Google Apps Script...','warn');
try{
const res = await fetchWithTimeout(check,{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:JSON.stringify({action:'verifyLogin',username:'__ping_check__',rawUsername:'__ping_check__',password:'',checkOnly:true})
},12000,nativeFetch.bind(window));
const txt =(await res.text()).trim();
if(res.status === 401 || res.status === 403 ||(txt.startsWith('<')&& /Access Denied|存取遭拒|การเข้าถึงถูกปฏิเสธ|ต้องมีสิทธิ์เข้าถึง|Authorization is required|权限|Sign in|Google Accounts/i.test(txt))){
setRecStatus('🔐 ลิงก์นี้ติดสิทธิ์ HTTP 403 (ต้องมีสิทธิ์เข้าถึง) — ให้เปิด Google Apps Script > Deploy (ทำให้ใช้งานได้) > Manage deployments > แก้ไข Web app > ตั้งค่า "ผู้ที่มีสิทธิ์เข้าถึง (Who has access)" เป็น "ทุกคน (Anyone)" (ห้ามเลือก "เฉพาะฉัน" หรือ "ทุกคนที่มีบัญชี Google")','err');
return;
}
if(!txt.startsWith('<')){
JSON.parse(txt);
setRecStatus('🟢 ลิงก์นี้เชื่อมต่อฐานข้อมูลได้ปกติ! กรอกรหัสผู้ดูแลด้านล่างแล้วกด "💾 บันทึกลิงก์" ได้เลย','ok');
return;
}
setRecStatus('⚠️ ลิงก์ตอบกลับเป็นหน้า HTML (ตรวจสอบว่าเป็นลิงก์ Web App /exec ที่ Deploy ล่าสุดแล้ว)','warn');
}catch(_err){
setRecStatus('❌ เชื่อมต่อลิงก์นี้ไม่ได้ (ติดสิทธิ์ 403 "ต้องมีสิทธิ์เข้าถึง" หรือบล็อก CORS — ใน Google Apps Script > Deploy > Manage deployments ต้องตั้ง Who has access เป็น "ทุกคน / Anyone" เท่านั้น)','err');
}
};
modal.querySelector('#peaLoginRecoverySaveBtn').onclick = async()=>{
const rawVal = modal.querySelector('#peaLoginRecoveryUrlInput').value.trim();
if(rawVal){
if(/\/dev(?:[?#]|$)/i.test(rawVal)){
setRecStatus('⚠️ กรุณาใช้ลิงก์ที่ลงท้ายด้วย /exec ไม่ใช่ /dev','err');
return;
}
if(!normalizeGasExecUrl(rawVal)){
setRecStatus('⚠️ รูปแบบลิงก์ไม่ถูกต้อง ต้องขึ้นต้นด้วย https://script.google.com/macros/s/... และลงท้ายด้วย /exec','err');
return;
}
}
const admUser = modal.querySelector('#peaLoginRecoveryAdminUser').value.trim();
const secret = modal.querySelector('#peaLoginRecoverySecretInput').value;
setRecStatus('⏳ กำลังยืนยันสิทธิ์ผู้ดูแลระบบ...','warn');
const authRes = await verifyRecoveryAdminAuthorization(rawVal,admUser,secret);
if(!authRes.ok){
setRecStatus(authRes.message,'err');
return;
}
const saved = setCustomMasterCloudApiUrl(rawVal);
if(!saved.ok){
setRecStatus('⚠️ ' + saved.message,'err');
return;
}
refreshLoginApiBadgeIndicators();
closeRecFn();
showToast(saved.cleared?'🔄 รีเซ็ตกลับไปใช้ลิงก์เริ่มต้นแล้ว':'🟢 บันทึกลิงก์เซิร์ฟเวอร์ (/exec) สำเร็จ พร้อมเข้าสู่ระบบ');
};
modal.querySelector('#peaLoginRecoveryResetBtn').onclick = async()=>{
const admUser = modal.querySelector('#peaLoginRecoveryAdminUser').value.trim();
const secret = modal.querySelector('#peaLoginRecoverySecretInput').value;
const authRes = await verifyRecoveryAdminAuthorization('',admUser,secret);
if(!authRes.ok){
setRecStatus(authRes.message,'err');
return;
}
setCustomMasterCloudApiUrl('');
modal.querySelector('#peaLoginRecoveryUrlInput').value = getMasterCloudApiUrl();
refreshLoginApiBadgeIndicators();
setRecStatus('🔄 ล้างลิงก์กำหนดเองกลับเป็นค่าเริ่มต้นแล้ว','warn');
};
}
const curCustom = normalizeGasExecUrl(rawStorageGet('elec_cloud_user_api_url')|| rawStorageGet('elec_master_cloud_api_url'));
const activeNow = getMasterCloudApiUrl();
const urlInp = modal.querySelector('#peaLoginRecoveryUrlInput');
const hintBox = modal.querySelector('#peaLoginRecoveryCurrentHint');
const statusBox = modal.querySelector('#peaLoginRecoveryStatusMsg');
const secInp = modal.querySelector('#peaLoginRecoverySecretInput');
urlInp.value = curCustom ||(!isPlaceholderDefaultGasUrl(activeNow)?activeNow:'');
if(secInp)secInp.value = '';
hintBox.textContent = curCustom
?`ลิงก์ที่ใช้อยู่ (กำหนดเอง): ${curCustom}`
:`ลิงก์เริ่มต้นของระบบ: ${activeNow} (กด "🔍 ทดสอบลิงก์" เพื่อเช็กสิทธิ์ 403 ได้ทันที)`;
statusBox.classList.add('hidden');
statusBox.textContent = '';
modal.classList.remove('hidden');
return true;
}
function closePeaChangePasswordModal(){
const modal = document.getElementById('peaChangePasswordModal');
if(!modal)return;
modal.classList.add('hidden');
['peaOldPasswordInput','peaNewPasswordInput','peaConfirmPasswordInput'].forEach(id =>{
const inp = modal.querySelector('#' + id);
if(inp){inp.value = '';inp.type = 'password';}
});
}
function openPeaChangePasswordModal(){
if(typeof document === 'undefined')return false;
if(!verifyClientSessionIntegrity()|| rawStorageGet('elec_app_logged_in')!== 'true'){
showCustomAlert('⚠️ กรุณาเข้าสู่ระบบก่อนใช้งานระบบเปลี่ยนรหัสผ่าน','🔑 เปลี่ยนรหัสผ่าน');
return false;
}
if(isViewerRole()){
showCustomAlert('⛔ บัญชีผู้สำรวจ (ดูอย่างเดียว) ไม่อนุญาตให้เปลี่ยนรหัสผ่าน','🔒 จำกัดสิทธิ์บัญชี');
return false;
}
let modal = document.getElementById('peaChangePasswordModal');
if(!modal){
modal = document.createElement('div');
modal.id = 'peaChangePasswordModal';
modal.setAttribute('role','dialog');
modal.setAttribute('aria-modal','true');
modal.setAttribute('aria-labelledby','peaChangePassTitle');
modal.className = 'fixed inset-0 z-[1475] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4';
modal.innerHTML = `
<div class="bg-white text-slate-800 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200">
  <div class="bg-indigo-700 border-b border-indigo-800 px-5 py-4 text-white flex items-start justify-between gap-2">
    <div>
      <h3 id="peaChangePassTitle" class="text-base sm:text-lg font-bold flex items-center gap-2">🔑 เปลี่ยนรหัสผ่านบัญชีผู้ใช้</h3>
      <p class="text-[11px] text-indigo-100 mt-0.5">ยืนยันด้วยรหัสผ่านเดิม และยกเลิกเซสชันเก่าบนอุปกรณ์อื่นอัตโนมัติ</p>
    </div>
    <button type="button" id="peaChangePassCloseTopBtn" aria-label="ปิดหน้าต่างเปลี่ยนรหัสผ่าน" class="bg-white/15 hover:bg-white/25 text-white text-base font-bold px-2.5 py-0.5 rounded-lg transition">✕</button>
  </div>
  <form id="peaChangePasswordForm" class="p-5 space-y-3.5" onsubmit="return false;">
    <div id="peaChangePassAccountBadge" class="text-xs font-bold text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-xl px-3.5 py-2 flex items-center justify-between gap-2"></div>
    <div>
      <label for="peaOldPasswordInput" class="block text-xs font-bold text-slate-700 mb-1">รหัสผ่านเดิม (อ้างอิงเพื่อยืนยันตัวตน)</label>
      <div class="relative">
        <input type="password" id="peaOldPasswordInput" autocomplete="current-password" placeholder="กรอกรหัสผ่านเดิมที่ใช้อยู่ปัจจุบัน" class="w-full px-3.5 py-2.5 pr-10 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none">
        <button type="button" data-toggle-pass="peaOldPasswordInput" aria-label="แสดงหรือซ่อนรหัสผ่านเดิม" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-sm px-1">👁️</button>
      </div>
    </div>
    <div>
      <label for="peaNewPasswordInput" class="block text-xs font-bold text-slate-700 mb-1">รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร และไม่ซ้ำรหัสเดิม)</label>
      <div class="relative">
        <input type="password" id="peaNewPasswordInput" autocomplete="new-password" placeholder="ตั้งรหัสผ่านใหม่ที่ปลอดภัย" class="w-full px-3.5 py-2.5 pr-10 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none">
        <button type="button" data-toggle-pass="peaNewPasswordInput" aria-label="แสดงหรือซ่อนรหัสผ่านใหม่" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-sm px-1">👁️</button>
      </div>
      <div class="mt-1.5 space-y-1">
        <div class="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
          <div id="peaPassStrengthBar" class="h-full bg-slate-400 transition-all duration-200" style="width: 0%;"></div>
        </div>
        <div id="peaPassStrengthLabel" class="text-[11px] font-semibold text-slate-500">ความแข็งแรงรหัสผ่าน: ยังไม่ระบุ</div>
      </div>
    </div>
    <div>
      <label for="peaConfirmPasswordInput" class="block text-xs font-bold text-slate-700 mb-1">ยืนยันรหัสผ่านใหม่อีกครั้ง</label>
      <div class="relative">
        <input type="password" id="peaConfirmPasswordInput" autocomplete="new-password" placeholder="กรอกรหัสผ่านใหม่อีกครั้งให้ตรงกัน" class="w-full px-3.5 py-2.5 pr-10 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none">
        <button type="button" data-toggle-pass="peaConfirmPasswordInput" aria-label="แสดงหรือซ่อนช่องยืนยันรหัสผ่านใหม่" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-sm px-1">👁️</button>
      </div>
    </div>
    <div id="peaChangePassStatusMsg" class="hidden text-xs font-semibold rounded-xl px-3.5 py-2.5"></div>
    <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
      <button type="button" id="peaChangePassCancelBtn" class="text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 px-4 py-2.5 rounded-xl transition">ยกเลิก</button>
      <button type="submit" id="peaChangePassSubmitBtn" class="text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 rounded-xl shadow transition">🔐 บันทึกรหัสผ่านใหม่</button>
    </div>
  </form>
</div>`;
document.body.appendChild(modal);
modal.querySelector('#peaChangePassCloseTopBtn').onclick = closePeaChangePasswordModal;
modal.querySelector('#peaChangePassCancelBtn').onclick = closePeaChangePasswordModal;
modal.addEventListener('click',(ev)=>{if(ev.target === modal)closePeaChangePasswordModal();});
modal.querySelectorAll('[data-toggle-pass]').forEach(btn =>{
btn.addEventListener('click',()=>{
const targetId = btn.getAttribute('data-toggle-pass');
const inp = modal.querySelector('#' + targetId);
if(!inp)return;
inp.type = inp.type === 'password'?'text':'password';
btn.textContent = inp.type === 'password'?'👁️':'🙈';
});
});
const setPassStatus =(msg,tone)=>{
const box = modal.querySelector('#peaChangePassStatusMsg');
if(!msg){box.classList.add('hidden');box.textContent = '';return;}
box.classList.remove('hidden');
box.className = tone === 'ok'
?'text-xs font-semibold rounded-xl px-3.5 py-2.5 bg-emerald-50 text-emerald-800 border border-emerald-200'
:(tone === 'warn'
?'text-xs font-semibold rounded-xl px-3.5 py-2.5 bg-amber-50 text-amber-800 border border-amber-200'
:'text-xs font-semibold rounded-xl px-3.5 py-2.5 bg-rose-50 text-rose-700 border border-rose-200');
box.textContent = msg;
};
const refreshStrengthUI =()=>{
const curU = rawStorageGet('elec_app_current_user')|| '';
const val = modal.querySelector('#peaNewPasswordInput').value;
const st = evaluatePasswordStrength(val,curU);
const bar = modal.querySelector('#peaPassStrengthBar');
const lbl = modal.querySelector('#peaPassStrengthLabel');
bar.style.width = `${st.barWidthPct}%`;
bar.className = 'h-full transition-all duration-200 ' +(
st.tone === 'strong'?'bg-emerald-500'
:(st.tone === 'good'?'bg-teal-500'
:(st.tone === 'fair'?'bg-amber-500'
:(st.tone === 'weak'?'bg-rose-500':'bg-slate-400')))
);
lbl.textContent = `ความแข็งแรงรหัสผ่าน: ${st.label}`;
};
modal.querySelector('#peaNewPasswordInput').addEventListener('input',refreshStrengthUI);
modal.querySelector('#peaChangePasswordForm').addEventListener('submit',async(ev)=>{
ev.preventDefault();
const oldVal = modal.querySelector('#peaOldPasswordInput').value;
const newVal = modal.querySelector('#peaNewPasswordInput').value;
const cfmVal = modal.querySelector('#peaConfirmPasswordInput').value;
const submitBtn = modal.querySelector('#peaChangePassSubmitBtn');
const origLabel = submitBtn.textContent;
submitBtn.disabled = true;
submitBtn.textContent = '⏳ กำลังตรวจสอบรหัสเดิม...';
setPassStatus('⏳ กำลังยืนยันรหัสผ่านเดิมและเข้ารหัสรหัสผ่านใหม่กับเซิร์ฟเวอร์...','warn');
try{
const res = await changeOwnPasswordOnServer(oldVal,newVal,cfmVal);
if(res?.status === 'ok' && res?.passwordChanged){
setPassStatus(res.message || '🟢 เปลี่ยนรหัสผ่านสำเร็จ','ok');
showToast('🟢 เปลี่ยนรหัสผ่านสำเร็จเรียบร้อยแล้ว');
setTimeout(()=> closePeaChangePasswordModal(),850);
}else{
setPassStatus(res?.message || '❌ ไม่สามารถเปลี่ยนรหัสผ่านได้','err');
}
}finally{
submitBtn.disabled = false;
submitBtn.textContent = origLabel;
}
});
}
const curU = normalizeUsernameFormat(rawStorageGet('elec_app_current_user')|| '');
const curR =(rawStorageGet('elec_app_current_role')|| 'user').split('::')[0].trim();
const curG = normalizePeaGroupName(getCurrentUserGroup()|| '');
const roleLabel = curR === 'admin'?'👑 แอดมิน':(curR === 'tech'?'🛠️ ช่างหน้างาน':'👷 ผู้ใช้งาน');
const badgeEl = modal.querySelector('#peaChangePassAccountBadge');
badgeEl.innerHTML = `<span class="truncate">${escapeHtmlStr(roleLabel)}: ${escapeHtmlStr(formatTechDisplayName(curU)|| curU)}</span>${curR !== 'admin' && curG?`<span class="shrink-0 text-[10px] bg-white border border-indigo-200 text-indigo-700 px-2 py-0.5 rounded-md">🏢 ${escapeHtmlStr(curG)}</span>`:''}`;
['peaOldPasswordInput','peaNewPasswordInput','peaConfirmPasswordInput'].forEach(id =>{
const inp = modal.querySelector('#' + id);
if(inp){inp.value = '';inp.type = 'password';}
});
modal.querySelectorAll('[data-toggle-pass]').forEach(btn =>{btn.textContent = '👁️';});
modal.querySelector('#peaPassStrengthBar').style.width = '0%';
modal.querySelector('#peaPassStrengthLabel').textContent = 'ความแข็งแรงรหัสผ่าน: ยังไม่ระบุ';
const lockSt = getAuthLockoutState('chpw');
const statusBox = modal.querySelector('#peaChangePassStatusMsg');
if(lockSt.locked && lockSt.waitSec > 0){
statusBox.className = 'text-xs font-semibold rounded-xl px-3.5 py-2.5 bg-rose-50 text-rose-700 border border-rose-200';
statusBox.textContent = `🛡️ ระบบล็อกการเปลี่ยนรหัสชั่วคราว กรุณารอ ${lockSt.waitSec} วินาที`;
statusBox.classList.remove('hidden');
}else{
statusBox.classList.add('hidden');
statusBox.textContent = '';
}
modal.classList.remove('hidden');
setTimeout(()=>{try{modal.querySelector('#peaOldPasswordInput')?.focus();}catch(_e){}},40);
return true;
}
function updateUserOnlineHeartbeat(currentPageLabel = '💻 หน้าหลัก',coordsObj = null,gpsEnabled = false){
if(rawStorageGet('elec_app_logged_in')!== 'true')return;
const curUser = normalizeUsernameFormat(rawStorageGet('elec_app_current_user')|| '');
if(!curUser)return;
const role =(rawStorageGet('elec_app_current_role')|| 'user').trim();
const grp = role === 'admin'?normalizePeaGroupName(getUserGroupName(curUser)):normalizePeaGroupName(getCurrentUserGroup());
const nowIso = new Date().toISOString();
const locMap = getTechLocationsMap();
const prev = locMap[curUser]||{};
const allowGps = Boolean(gpsEnabled && coordsObj && !isEmbeddedIframe && role !== 'viewer' && !isNaN(parseFloat(coordsObj.lat))&& !isNaN(parseFloat(coordsObj.lon)));
locMap[curUser]={
...prev,username:curUser,role,group:grp,isOnline:true,
currentPage:isEmbeddedIframe?'💻 หน้าหลัก (เปิดคู่หน้าช่าง)':currentPageLabel,
gpsDisabled:!allowGps,
lat:allowGps?Number(parseFloat(coordsObj.lat).toFixed(6)):null,
lon:allowGps?Number(parseFloat(coordsObj.lon).toFixed(6)):null,
lastSeenAt:nowIso,updatedAt:nowIso
};
localStorage.setItem('elec_tech_locations_map',JSON.stringify(locMap));
}
function getAccountsOnlineStatusList(myPageLabel = '💻 หน้าหลัก',myHasGps = false){
const accounts = getParsedUserAccounts(),locMap = getTechLocationsMap();
const curUser = rawStorageGet('elec_app_current_user')|| '',isLogged = rawStorageGet('elec_app_logged_in')=== 'true',now = Date.now();
return accounts.map(acc =>{
const isMe = Boolean(isLogged && curUser && isUsernameMatchingAccount(curUser,acc.username));
const locEntry = Object.entries(locMap).find(([k,v])=> !isSystemLocRegistryKey(k,v)&&(isUsernameMatchingAccount(k,acc.username)|| isUsernameMatchingAccount(v?.username,acc.username)))?.[1]|| null;
const lastSeenMs = isMe?now:(locEntry?parseThaiOrIsoDateMs(locEntry.lastSeenAt || locEntry.updatedAt):0);
const diffMs = lastSeenMs?Math.max(0,now - lastSeenMs):Infinity;
const isOnline = isMe || Boolean(locEntry && locEntry.isOnline !== false && lastSeenMs > 0 && diffMs <= ONLINE_THRESHOLD_MS);
return{
username:acc.username,displayName:formatTechDisplayName(acc.username),role:acc.role || 'user',
group:getUserGroupName(acc.username),isOnline,isMe,
currentPage:isMe?myPageLabel:(locEntry?.currentPage || '📱 ระบบงานไฟฟ้า'),
hasGps:isMe?Boolean(myHasGps):Boolean(locEntry && !locEntry.gpsDisabled && !isNaN(parseFloat(locEntry.lat))&& !isNaN(parseFloat(locEntry.lon))),
lastSeenMs,diffMs
};
}).sort((a,b)=>(Number(b.isOnline)- Number(a.isOnline))||(a.diffMs - b.diffMs));
}
function calcHaversineKm(lat1,lon1,lat2,lon2){
const R = 6371.0088,toRad = Math.PI / 180;
const dLat =(parseFloat(lat2)- parseFloat(lat1))* toRad,dLon =(parseFloat(lon2)- parseFloat(lon1))* toRad;
const a = Math.sin(dLat / 2)** 2 + Math.cos(parseFloat(lat1)* toRad)* Math.cos(parseFloat(lat2)* toRad)* Math.sin(dLon / 2)** 2;
return 2 * R * Math.asin(Math.min(1,Math.sqrt(a)));
}
function deepParseCoords(rawStr,allowPlainPair = true){
if(!rawStr)return null;
const kit = typeof window !== 'undefined'?window.PeaCoordsKit:globalThis.PeaCoordsKit;
if(kit && typeof kit.parseAnyCoordSync === 'function'){
const parsed = kit.parseAnyCoordSync(rawStr,{allowPlainPair:allowPlainPair !== false});
if(parsed)return{lat:Number(parsed.lat.toFixed(6)),lon:Number(parsed.lon.toFixed(6))};
if(allowPlainPair === false && !kit.extractMapUrlFromText(rawStr)){
const sSafe = kit.safePercentDecode(String(rawStr));
const commaPair = sSafe.match(/(?:^|[^\d.-])(-?\d{1,3}\.\d{3,})\s*,\s*\+?(-?\d{1,3}\.\d{3,})(?=$|[^\d.])/);
if(commaPair){
const norm = kit.normalizeLatLonCandidate(commaPair[1],commaPair[2]);
if(norm)return{lat:norm.lat,lon:norm.lon};
}
}
return null;
}
let s = String(rawStr).trim();
try{s = decodeURIComponent(s);}catch(e){}
const dms = s.match(/(\d{1,2})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)["″]?\s*([NSns])\s*[,+\s]+\s*(\d{1,3})°\s*(\d{1,2})['′]\s*(\d{1,2}(?:\.\d+)?)["″]?\s*([EWew])/);
if(dms){
const la =(Number(dms[1])+ Number(dms[2])/ 60 + Number(dms[3])/ 3600)*(/s/i.test(dms[4])?-1:1);
const lo =(Number(dms[5])+ Number(dms[6])/ 60 + Number(dms[7])/ 3600)*(/w/i.test(dms[8])?-1:1);
return{lat:Number(la.toFixed(6)),lon:Number(lo.toFixed(6))};
}
const m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/i)||
s.match(/[?&](?:q|ll|destination|query|center|daddr)=(-?\d+\.\d+)\s*(?:,|%2C|\s)\s*\+?(-?\d+\.\d+)/i)||
s.match(/@(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/)||
s.match(/(?:lat(?:itude)?|ละติจูด)\s*[:：=]?\s*(-?\d{1,3}\.\d{3,})[\s,;\/|]*(?:long(?:itude)?|lon|lng|ลองจิจูด)\s*[:：=]?\s*\+?(-?\d{1,3}\.\d{3,})/i)||
s.match(/(-?\d{1,3}\.\d{3,})\s*,\s*\+?(-?\d{1,3}\.\d{3,})/);
if(!m)return null;
let la = parseFloat(m[1]),lo = parseFloat(m[2]);
if(isNaN(la)|| isNaN(lo))return null;
if(la >= 95 && la <= 108 && lo >= 4 && lo <= 23){const t = la;la = lo;lo = t;}
return(Math.abs(la)<= 90 && Math.abs(lo)<= 180)?{lat:Number(la.toFixed(6)),lon:Number(lo.toFixed(6))}:null;
}
async function resolveGoogleShortLinkUniversal(rawInput){
const sRaw = String(rawInput || '').trim();
if(!sRaw)return null;
const kit = typeof window !== 'undefined'?window.PeaCoordsKit:globalThis.PeaCoordsKit;
const hasLink = kit?Boolean(kit.extractMapUrlFromText(sRaw)):SHORT_URL_REGEX.test(sRaw);
const direct = deepParseCoords(sRaw,!hasLink);
if(direct)return direct;
const m = sRaw.match(SHORT_URL_REGEX);
if(!m && kit && typeof kit.resolveAnyCoordInputAsync === 'function'){
const special = await kit.resolveAnyCoordInputAsync(sRaw,{
fetchFn:nativeFetch.bind(window),
group:getCurrentUserGroup()
});
return special?{lat:Number(special.lat.toFixed(6)),lon:Number(special.lon.toFixed(6))}:null;
}
if(!m)return null;
const shortUrl =(kit?kit.extractMapUrlFromText(sRaw):'')||(/^https?:\/\//i.test(m[0])?m[0]:'https://' + m[0]).replace(/[.,;!?)'"\]]+$/,'').trim();
const cacheKey = shortUrl.split('#')[0];
let cache ={};
try{cache = JSON.parse(rawStorageGet(SHORT_LINK_CACHE_KEY)|| '{}')||{};}catch(e){}
if(cache[cacheKey]?.lat && cache[cacheKey]?.lon)return cache[cacheKey];
let found = null;
let expandedUrl = '';
try{
const localRes = await nativeFetch.call(window,`./api/resolve-map-url?url=${encodeURIComponent(shortUrl)}`,{
method:'GET',
headers:{'Accept':'application/json'}
});
if(localRes && localRes.ok){
const ld = await localRes.json().catch(()=> null);
if(ld){
expandedUrl = String(ld.resolvedUrl || ld.url || '').trim();
found =(ld.lat != null && ld.lon != null)?deepParseCoords(`${ld.lat},${ld.lon}`):deepParseCoords(expandedUrl || ld.html || '',false);
}
}
}catch(e){}
if(!found){
try{
const curGrp = getCurrentUserGroup();
const reqBody = JSON.stringify({action:'resolveShortUrl',group:curGrp || 'กฟส.บึง',url:shortUrl});
let res = await nativeFetch.call(window,buildScopedSheetUrl(getActiveCloudApiUrl(false),undefined,true),{
method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},
body:reqBody
});
let d = await res.json();
if(d?.wrongNode === true){
syncServerNodeRoutingMeta(d,false,curGrp);
res = await nativeFetch.call(window,buildScopedSheetUrl(getActiveCloudApiUrl(false),undefined,true),{
method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},
body:reqBody
});
d = await res.json();
}
handleServerUnauthorizedIfNeeded(d,curGrp);
if(d?.resolvedUrl && !expandedUrl)expandedUrl = String(d.resolvedUrl).trim();
found =(d?.lat != null && d?.lon != null)?deepParseCoords(`${d.lat},${d.lon}`):deepParseCoords(d?.resolvedUrl || d?.url || d?.html || '',false);
}catch(e){}
}
if(!found){
try{
const r2 = await nativeFetch.call(window,`https://unshorten.me/json/${encodeURIComponent(shortUrl)}`);
const d2 = await r2.json();
if(d2?.resolved_url && !expandedUrl)expandedUrl = String(d2.resolved_url).trim();
found = deepParseCoords(d2?.resolved_url || '',false);
}catch(e){}
}
if(!found && kit && typeof kit.resolveAnyCoordInputAsync === 'function' && expandedUrl){
try{
const placeFallback = await kit.resolveAnyCoordInputAsync(expandedUrl,{
fetchFn:nativeFetch.bind(window),
group:getCurrentUserGroup()
});
if(placeFallback?.lat != null && placeFallback?.lon != null){
found ={lat:Number(placeFallback.lat.toFixed(6)),lon:Number(placeFallback.lon.toFixed(6))};
}
}catch(e){}
}
if(found){
cache[cacheKey]= found;
rawStorageSet(SHORT_LINK_CACHE_KEY,JSON.stringify(Object.fromEntries(Object.entries(cache).slice(-250))));
}
return found;
}
['pointerdown','keydown','touchstart'].forEach(ev => window.addEventListener(ev,()=>{
if(rawStorageGet('elec_app_logged_in')=== 'true')rawStorageSet('elec_app_last_active',String(Date.now()));
},{passive:true}));
setInterval(()=>{
if(rawStorageGet('elec_app_logged_in')!== 'true')return;
const lastAct = parseInt(rawStorageGet('elec_app_last_active')|| '0',10);
if(lastAct > 0 &&(Date.now()- lastAct > INACTIVITY_TIMEOUT_MS)){
if(typeof window.triggerAutoLogout === 'function')window.triggerAutoLogout();
else if(typeof window.triggerTechAutoLogout === 'function')window.triggerTechAutoLogout();
else if(typeof window.handleTechLogout === 'function')window.handleTechLogout(true);
}
},30000);
function fetchWithTimeout(input,init ={},timeoutMs = 22000,fetchImplOpt = null){
const activeFetch = typeof fetchImplOpt === 'function'?fetchImplOpt:window.fetch.bind(window);
const urlStr = typeof input === 'string'?input:String(input?.url || input || '');
const bodyStr = typeof init?.body === 'string'?init.body:'';
const isPmPushReq = /pmPush/i.test(urlStr)|| /pmPush/i.test(bodyStr);
const baseMs = Number(timeoutMs)> 0?Number(timeoutMs):22000;
const effectiveMs = isPmPushReq?Math.max(baseMs,35000):baseMs;
if(typeof AbortController !== 'function'){
return activeFetch(input,init);
}
const callerSignal = init && init.signal;
if(callerSignal && callerSignal.aborted){
return activeFetch(input,init);
}
const ctrl = new AbortController();
let onCallerAbort = null;
if(callerSignal && typeof callerSignal.addEventListener === 'function'){
onCallerAbort =()=> ctrl.abort(callerSignal.reason);
callerSignal.addEventListener('abort',onCallerAbort,{once:true});
}
const timer = setTimeout(()=> ctrl.abort(new Error(`FetchTimeout:${effectiveMs}ms`)),effectiveMs);
const mergedInit = Object.assign({},init ||{},{signal:ctrl.signal});
return activeFetch(input,mergedInit).finally(()=>{
clearTimeout(timer);
if(callerSignal && onCallerAbort && typeof callerSignal.removeEventListener === 'function'){
try{callerSignal.removeEventListener('abort',onCallerAbort);}catch(e){}
}
});
}
window.PeaCore ={
REGISTRY_LOC_KEY,JOB_RESET_META_PREFIX,METER_LINK_LOC_PREFIX,MAX_JOBS_PER_TYPE,isSystemLocRegistryKey,
isEmbeddedIframe,simSandbox,ramIndex,
rawStorageGet,rawStorageSet,readJsonCached,refreshRamPinsIndex,refreshRamDelPinsIndex,
fetchWithTimeout,escapeHtml:escapeHtmlStr,resolveCloudUrlForGroup:getApiUrlForGroup,
unlockCloudWrite,isCloudWriteUnlocked,enqueueCloudWrite:enqueueSharedCloudWrite,
forceCloudRead,invalidateSheetCaches,onRealtimeChange,notifyStorageUpdated,
createTrailingAsyncQueue,enterSimSandbox,exitSimSandbox,
verifyLoginOnServer,verifyPasswordOnServer,changeOwnPasswordOnServer,validateNewPasswordPolicy,evaluatePasswordStrength,
openPeaChangePasswordModal,closePeaChangePasswordModal,
sealCurrentClientSession,clearClientSessionSeal,verifyClientSessionIntegrity,
checkUnauthorizedResponse:handleServerUnauthorizedIfNeeded,
getAuthLockoutState,recordAuthAttemptFailure,clearAuthAttemptFailures,hasDangerousProtoKeys,
updateUserOnlineHeartbeat,getAccountsOnlineStatusList,
cleanReopenedAndCancelledJobsInStorage,runWithGroupViewFilter,getStorageUsageStats,cleanTemporaryCacheSafe,
ensureXlsxLoaded:ensureXlsxLibraryLoaded,downloadCsvFallback,sanitizeCsvFormulaText,escapeCsvCellSafe,
calcHaversineKm,deepParseCoords,resolveGoogleShortLinkUniversal,
getMqttSecurityStatus,mqttBus:sharedMqttMux,reconnectMqttWithLatestConfig,pushAdminPrivateMqttPolicyToCloud,
isJobCompletedShared,capJobsListPreservePending,getBranchJobResetMeta,
getEffectiveResetCutoffForType,mergeJobResetMetaRecord,
applyJobResetMetaToLocalStorage,resetCompletedJobsOnServer,
getMasterCloudApiUrl,setCustomMasterCloudApiUrl,normalizeGasExecUrl,isPlaceholderDefaultGasUrl,getCandidateLoginApiUrls,
openPeaLoginApiConfigModal,closePeaLoginApiConfigModal,openPeaLoginEndpointRecoveryModal,closePeaLoginEndpointRecoveryModal,refreshLoginApiBadgeIndicators,
getActiveCloudApiUrl,getWorkerUrlForGroupFromCache,getApiUrlForGroup,updateGroupNodesCache,readCachedGroupNodesMap,
normalizePeaGroupName,stripPeaGroupSuffix,formatTechDisplayName,getUserGroupName,
getCurrentUserGroup,isCurrentUserAdmin,isViewerRole,canCurrentUserEditScada,
sanitizeUserAccountsForStorage,computeSha256HexSync,hashAccountPasswordIfPlainSync,parseThaiOrIsoDateMs,
isPublicMqttBrokerUrl:isPublicMqttBrokerUrlSync,
sealPublicMqttPayload:sealPublicMqttPayloadInternal,
openPublicMqttPayload:openPublicMqttPayloadInternal
};
Object.assign(window,{
CLOUD_USER_API_URL,MAX_JOBS_PER_TYPE,fetchWithTimeout,
getActiveCloudApiUrl,getMasterCloudApiUrl,setCustomMasterCloudApiUrl,normalizeGasExecUrl,getCandidateLoginApiUrls,
openPeaLoginApiConfigModal,closePeaLoginApiConfigModal,openPeaLoginEndpointRecoveryModal,closePeaLoginEndpointRecoveryModal,refreshLoginApiBadgeIndicators,
changeOwnPasswordOnServer,validateNewPasswordPolicy,evaluatePasswordStrength,
openPeaChangePasswordModal,closePeaChangePasswordModal,
getApiUrlForGroup,updateGroupNodesCache,
normalizePeaGroupName,stripPeaGroupSuffix,
getUserGroupName,getUserBaseId,normalizeUsernameFormat,isUsernameMatchingAccount,
parseAccountRecord,getParsedUserAccounts,formatTechDisplayName,isSameTechPerson,
getValidSystemGroupsSet,getCurrentUserGroup,getJobGroupName,
isCurrentUserAdmin,isViewerRole,canCurrentUserEditScada,canCurrentUserSeeJob,
escapeHtmlStr,hexToClosestPinColorKey,showToast,showCustomAlert,showCustomConfirm,showCustomPrompt,
copyTextToClipboard,copyTechText:copyTextToClipboard,
ensureXlsxLibraryLoaded,ensureXlsxLoaded:ensureXlsxLibraryLoaded,ensureTechXlsxLoaded:ensureXlsxLibraryLoaded,
downloadCsvFallback,sanitizeCsvFormulaText,escapeCsvCellSafe,isAutoGeneratedFakeClosure,isJobCompletedShared,capJobsListPreservePending,
getClosedJobsRegistry,getClosedReportsRegistry:getClosedJobsRegistry,
syncClosedRegistryObject,saveClosedReportsRegistry:syncClosedRegistryObject,saveClosedJobToRegistry,
getDeletedJobsRegistry,recordDeletedJobToRegistry,syncDeletedRegistryObject,
getTechLocationsMap,mergeTechLocationsMap,calcHaversineKm,deepParseCoords,resolveGoogleShortLinkUniversal
});
if(typeof document !== 'undefined'){
const initSecUi =()=>{
refreshLoginApiBadgeIndicators();
syncLoginSecurityLockoutBanner();
};
if(document.readyState === 'loading')document.addEventListener('DOMContentLoaded',initSecUi);
else setTimeout(initSecUi,0);
}
refreshRamDelPinsIndex();
refreshRamPinsIndex();
seedMqttDelPinBaseline(ramIndex.delPinsObj);
seedMqttPinBaseline(ramIndex.pinsList);
seedMqttJobBaseline();
connectMqttLiveBus(false);
})();
(function(){
'use strict';
if(typeof window === 'undefined' || window.__peaConcurrencyShieldInstalled)return;
window.__peaConcurrencyShieldInstalled = true;
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 1300;
const BUTTON_COOLDOWN_MS = 3500;
const QUEUED_DIRECT_WRITE_ACTIONS = new Set([
'patchDelta','resetCompletedJobs','saveTxLoad','deleteTxLoad','deleteTxPdf','saveMeterState','saveUsers','saveGroupNodes','uploadJobPhoto','uploadTxPdf'
]);
const DIRECT_RETRY_POST_ACTIONS = new Set([
'patchDelta','resetCompletedJobs','saveTxLoad','deleteTxLoad','deleteTxPdf','saveMeterState','saveUsers','saveGroupNodes','uploadJobPhoto','uploadTxPdf'
]);
const SUBMIT_BTN_SELECTOR =[
'#saveTxRecordBtn',
'#deleteActivePdfBtn',
'#saveEquipPinSubmitBtn',
'#confirmClearEquipSubmitBtn',
'#confirmMonthlyResetExportBtn',
'#techLoginBtn',
'button[onclick*="saveAndCopyFault"]',
'button[onclick*="generateOutageMessage"]',
'button[onclick*="submitTechReport"]',
'button[onclick*="saveScadaNodeModal"]',
'button[onclick*="applySimulatedStateToRealGrid"]',
'button[onclick*="handleLogin("]'
].join(', ');
const origFetch = window.fetch.bind(window);
let fallbackQueueChain = Promise.resolve();
let recentClickedBtn = null;
let recentClickAtMs = 0;
let recentClickWasEnabled = true;
function enqueueUnifiedWrite(taskFn){
if(typeof window.PeaCore?.enqueueCloudWrite === 'function'){
return window.PeaCore.enqueueCloudWrite(taskFn);
}
const nextInQueue = fallbackQueueChain.then(taskFn,taskFn);
fallbackQueueChain = nextInQueue.catch(()=>{});
return nextInQueue;
}
function sleepMs(ms){
return new Promise(resolve => setTimeout(resolve,ms));
}
function decodeShieldParam(rawStr){
const s = String(rawStr || '').replace(/\+/g,' ');
try{return decodeURIComponent(s);}catch(e){return s;}
}
function isGasEndpoint(urlStr){
return typeof urlStr === 'string' && /script\.google\.com|script\.googleusercontent\.com/i.test(urlStr);
}
function inspectRequestMeta(input,init){
const urlStr = typeof input === 'string'
?input
:(input instanceof URL?input.href:(input && input.url?input.url:String(input || '')));
const method = String((init && init.method)|| 'GET').toUpperCase();
if(!isGasEndpoint(urlStr))return{isGas:false};
let action = '';
let isRamOnly = false;
if(method === 'POST' && init && typeof init.body === 'string'){
try{
const parsed = JSON.parse(init.body);
action = String(parsed.action || '').trim();
isRamOnly = Boolean(parsed.ramOnly);
}catch(e){}
}else if(method === 'GET'){
const mAct = urlStr.match(/[?&]action=([^&#]+)/i);
if(mAct)action = decodeShieldParam(mAct[1]).trim();
}
const isSpecialOneShotGet = method === 'GET' &&(action === 'listTxLoads' || action === 'getJob' || action === 'getUsers');
const maxRetries =(method === 'POST' && !isRamOnly && DIRECT_RETRY_POST_ACTIONS.has(action))
?((action === 'uploadJobPhoto' || action === 'uploadTxPdf')?2:MAX_RETRIES)
:(isSpecialOneShotGet?2:0);
return{
isGas:true,
method,
action,
isRamOnly,
maxRetries,
shouldQueue:method === 'POST' && !isRamOnly && QUEUED_DIRECT_WRITE_ACTIONS.has(action),
shouldRetry:maxRetries > 0
};
}
async function isRetryableServerResponse(res){
if(!res)return true;
if([408,429,500,502,503,504].includes(res.status))return true;
if(res.status === 200){
try{
const rawTxt =(await res.clone().text()).trim();
if(!rawTxt || rawTxt.startsWith('<')){
return /too many|service invoked|temporarily unavailable|server error|exceeded/i.test(rawTxt);
}
const data = JSON.parse(rawTxt);
if(data &&(data.busy === true || data.retryable === true || data.code === 'SERVER_BUSY')){
return true;
}
if(data && data.status === 'error' && /server busy|lock timeout|too many|service invoked/i.test(String(data.message || ''))){
return true;
}
}catch(e){}
}
return false;
}
async function executeFetchWithBackoff(input,init,meta){
let attempt = 0;
const limitRetries = Number(meta.maxRetries)|| 0;
while(true){
const reqInit = init?Object.assign({},init):undefined;
if(meta.method === 'POST' && !meta.isRamOnly &&(attempt > 0 || DIRECT_RETRY_POST_ACTIONS.has(meta.action))){
window.PeaCore?.unlockCloudWrite?.(20000);
}
try{
const res = await origFetch(input,reqInit);
if(!meta.shouldRetry || attempt >= limitRetries || !(await isRetryableServerResponse(res))){
return res;
}
}catch(netErr){
if(!meta.shouldRetry || attempt >= limitRetries || navigator.onLine === false){
throw netErr;
}
}
attempt++;
const jitterMs = Math.floor(Math.random()* 650);
const waitMs =(BASE_DELAY_MS * Math.pow(2,attempt - 1))+ jitterMs;
if(meta.method === 'POST' && typeof window.showToast === 'function'){
window.showToast(`⏳ คิวเซิร์ฟเวอร์หนาแน่น ระบบกำลังส่งซ้ำอัตโนมัติ (รอบที่ ${attempt}/${limitRetries})...`);
}
await sleepMs(waitMs);
}
}
function lockButtonWithCooldown(btn,promiseToWait,wasEnabledBeforeClick){
if(!btn || btn.dataset.peaLockedFlight === '1')return;
btn.dataset.peaLockedFlight = '1';
btn.dataset.peaTapGuard = '1';
const prevOpacity = btn.style.opacity;
const prevPointer = btn.style.pointerEvents;
btn.disabled = true;
btn.style.opacity = '0.65';
btn.style.pointerEvents = 'none';
Promise.resolve(promiseToWait).finally(()=>{
setTimeout(()=>{
if(wasEnabledBeforeClick)btn.disabled = false;
btn.style.opacity = prevOpacity;
btn.style.pointerEvents = prevPointer;
delete btn.dataset.peaLockedFlight;
delete btn.dataset.peaTapGuard;
},BUTTON_COOLDOWN_MS);
});
}
window.fetch = function(input,init){
const meta = inspectRequestMeta(input,init);
if(!meta.isGas)return origFetch(input,init);
const runTask =()=> executeFetchWithBackoff(input,init,meta);
const taskPromise = meta.shouldQueue?enqueueUnifiedWrite(runTask):runTask();
if(meta.method === 'POST' && !meta.isRamOnly && recentClickedBtn &&(Date.now()- recentClickAtMs < 1500)){
lockButtonWithCooldown(recentClickedBtn,taskPromise,recentClickWasEnabled);
recentClickedBtn = null;
}
return taskPromise;
};
document.addEventListener('click',function(e){
const btn = e.target && e.target.closest?e.target.closest(SUBMIT_BTN_SELECTOR):null;
if(!btn)return;
if(btn.dataset.peaTapGuard === '1' || btn.dataset.peaLockedFlight === '1'){
e.preventDefault();
e.stopImmediatePropagation();
window.showToast?.('⏳ ระบบกำลังบันทึกข้อมูล กรุณารอสักครู่...');
return;
}
btn.dataset.peaTapGuard = '1';
recentClickedBtn = btn;
recentClickAtMs = Date.now();
recentClickWasEnabled = !btn.disabled;
setTimeout(()=>{
if(btn.dataset.peaLockedFlight !== '1'){
delete btn.dataset.peaTapGuard;
}
},850);
},true);
})();
(function initPeaGlobalModalBackAndEscapeGuard(){
if(typeof window === 'undefined' || typeof document === 'undefined')return;
if(window.__peaModalBackGuardMounted)return;
window.__peaModalBackGuardMounted = true;
const EXCLUDED_OVERLAY_IDS = new Set([
'loginScreen','techLoginScreen','txAuthScreen','meterAuthScreen',
'globalLoadingOverlay','mapLoadingOverlay','savingOverlay'
]);
const KNOWN_MODAL_CLOSER_MAP ={
inspectModal:'closeInspectModal',
photoLightboxModal:'closePhotoLightbox',
pmCalendarModal:'closePmCalendarModal',
pmPlanFormModal:'closePmPlanFormModal',
pmPhotoLightboxModal:'closePmPhotoLightbox',
pmLineSummaryModal:'closePmLineSummaryModal',
pmLiveRadarStatusModal:'closePmLiveRadarStatusModal',
pmPublicAnnounceModal:'closePmPublicAnnounceModal',
pmLineShareReadyModal:'closePmLineShareReadyModal',
pmAiKeyConfigModal:'closePmAiKeyModal',
diagramZoomModal:'closeDiagramZoom',
sigModal:'closeSignatureModal',
scadaTrModal:'closeScadaTrModal',
stationModal:'closeStationModal',
issueModal:'closeIssueModal',
tambonModal:'closeTambonModal',
apiKeyModal:'closeApiKeyModal',
meterLinkModal:'closeMeterLinkModal',
backupModal:'closeBackupModal',
caModal:'closeCaModal',
scadaCadImportModal:'closeScadaCadImportModal',
peaLoginApiConfigModal:'closePeaLoginApiConfigModal',
peaChangePasswordModal:'closePeaChangePasswordModal',
peaGlobalOmniboxModal:'closePeaGlobalOmnibox'
};
function isElementActuallyVisible(el){
if(!el || !el.isConnected || el.classList.contains('hidden'))return false;
const st = window.getComputedStyle(el);
return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
}
function findModalSafeCloseButton(modalEl){
const btns = modalEl.querySelectorAll('button');
for(let i = 0;i < btns.length;i++){
const b = btns[i];
if(b.disabled)continue;
const oc = String(b.getAttribute('onclick')|| '');
const aria = String(b.getAttribute('aria-label')|| '');
const txt = String(b.textContent || '').trim();
if(/delete|remove|reset|clear|discard|ลบ|ล้าง/i.test(oc + ' ' + txt))continue;
if(/\bclose[A-Z_a-z0-9]*\s*\(/.test(oc)|| /classList\.add\(['"]hidden['"]\)/.test(oc))return b;
if(/^(✕|✖|×|ปิด|ปิดหน้าต่าง|ยกเลิก)$/.test(txt)|| /ปิดหน้าต่าง|close/i.test(aria))return b;
}
return null;
}
function isDismissibleModalElement(el){
if(!el || el.nodeType !== 1)return false;
const id = el.id || '';
if(id && EXCLUDED_OVERLAY_IDS.has(id))return false;
if(!el.classList.contains('fixed')|| !el.classList.contains('inset-0'))return false;
if(id && KNOWN_MODAL_CLOSER_MAP[id])return true;
const looksLikeModalId = /(?:Modal|Lightbox|Dialog)$/i.test(id)|| el.getAttribute('role')=== 'dialog';
const backdropOnClick = String(el.getAttribute('onclick')|| '');
if(/\bclose[A-Z_a-z0-9]*\s*\(/.test(backdropOnClick)|| /classList\.add\(['"]hidden['"]\)/.test(backdropOnClick)){
return true;
}
return Boolean(looksLikeModalId && findModalSafeCloseButton(el));
}
function getVisibleDismissibleModals(){
const candidates = document.querySelectorAll('div.fixed.inset-0, dialog.fixed.inset-0, [role="dialog"].fixed.inset-0');
const list =[];
for(let i = 0;i < candidates.length;i++){
const el = candidates[i];
if(isElementActuallyVisible(el)&& isDismissibleModalElement(el)){
const z = parseInt(window.getComputedStyle(el).zIndex,10);
list.push({el,z:Number.isFinite(z)?z:0,domOrder:i});
}
}
list.sort((a,b)=>(b.z - a.z)||(b.domOrder - a.domOrder));
return list.map(item => item.el);
}
function closeSpecificDismissibleModal(modalEl){
if(!modalEl)return false;
const id = modalEl.id || '';
const mappedFnName = id?KNOWN_MODAL_CLOSER_MAP[id]:'';
if(mappedFnName && typeof window[mappedFnName]=== 'function'){
window[mappedFnName]();
if(!isElementActuallyVisible(modalEl))return true;
}
const backdropOnClick = String(modalEl.getAttribute('onclick')|| '');
if(/\bclose[A-Z_a-z0-9]*\s*\(/.test(backdropOnClick)|| /classList\.add\(['"]hidden['"]\)/.test(backdropOnClick)){
modalEl.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window}));
if(!isElementActuallyVisible(modalEl))return true;
}
const closeBtn = findModalSafeCloseButton(modalEl);
if(closeBtn){
closeBtn.click();
if(!isElementActuallyVisible(modalEl))return true;
}
modalEl.classList.add('hidden');
modalEl.classList.remove('flex');
return true;
}
function closeTopMostModal(){
const visibleModals = getVisibleDismissibleModals();
if(!visibleModals.length)return false;
return closeSpecificDismissibleModal(visibleModals[0]);
}
const isTopLevelWindow =(()=>{
try{return window.self === window.top;}catch(e){return false;}
})();
let hasModalHistoryGuard = false;
function ensureHistorySentinelForOpenModals(){
if(!isTopLevelWindow)return;
const openCount = getVisibleDismissibleModals().length;
if(openCount === 0)return;
try{
if(window.history.state && window.history.state.__peaModalGuard === true){
hasModalHistoryGuard = true;
return;
}
if(!hasModalHistoryGuard){
const baseState =(window.history.state && typeof window.history.state === 'object')?window.history.state:{};
window.history.pushState(Object.assign({},baseState,{__peaModalGuard:true}),'');
hasModalHistoryGuard = true;
}
}catch(e){}
}
if(isTopLevelWindow){
window.addEventListener('popstate',function(){
hasModalHistoryGuard = Boolean(window.history.state && window.history.state.__peaModalGuard === true);
const openModals = getVisibleDismissibleModals();
if(openModals.length > 0){
closeSpecificDismissibleModal(openModals[0]);
setTimeout(()=>{
if(getVisibleDismissibleModals().length > 0){
hasModalHistoryGuard = false;
ensureHistorySentinelForOpenModals();
}
},0);
}
});
let syncTimer = null;
const scheduleModalHistoryCheck =()=>{
if(syncTimer)return;
syncTimer = setTimeout(()=>{
syncTimer = null;
ensureHistorySentinelForOpenModals();
},60);
};
const mountObserver =()=>{
if(!document.body)return;
ensureHistorySentinelForOpenModals();
const obs = new MutationObserver(scheduleModalHistoryCheck);
obs.observe(document.body,{
subtree:true,
childList:true,
attributes:true,
attributeFilter:['class','style']
});
};
if(document.body)mountObserver();
else document.addEventListener('DOMContentLoaded',mountObserver,{once:true});
}
document.addEventListener('keydown',function(e){
if(e.key !== 'Escape' || e.defaultPrevented)return;
if(getVisibleDismissibleModals().length > 0){
const closed = closeTopMostModal();
if(closed){
e.preventDefault();
e.stopPropagation();
}
}
});
if(window.PeaCore && typeof window.PeaCore === 'object'){
window.PeaCore.closeTopMostModal = closeTopMostModal;
window.PeaCore.getOpenDismissibleModalIds =()=> getVisibleDismissibleModals().map(el => el.id || el.tagName);
}
})();
(function initPeaGlobalOmniboxSearch(){
if(typeof window === 'undefined' || typeof document === 'undefined')return;
if(window.__peaGlobalOmniboxMounted)return;
window.__peaGlobalOmniboxMounted = true;
let currentResults =[];
let activeFilter = 'all';
function sortOmniboxPmCandidates(pmItems){
if(!Array.isArray(pmItems))return[];
return pmItems.slice().sort((a,b)=>{
const doneA = Boolean(a && a.isPmDone);
const doneB = Boolean(b && b.isPmDone);
if(doneA !== doneB)return doneA?1:-1;
const dateA = String(a?.pmDate || '').trim();
const dateB = String(b?.pmDate || '').trim();
if(Boolean(dateA)!== Boolean(dateB))return dateA?-1:1;
if(!doneA){
const cmpAsc = dateA.localeCompare(dateB);
if(cmpAsc !== 0)return cmpAsc;
}else{
const cmpDesc = dateB.localeCompare(dateA);
if(cmpDesc !== 0)return cmpDesc;
}
return String(a?.pmTimeSlot || '').localeCompare(String(b?.pmTimeSlot || ''));
});
}
function escOmniHtml(val){
return String(val??'')
.replace(/&/g,'&amp;')
.replace(/</g,'&lt;')
.replace(/>/g,'&gt;')
.replace(/"/g,'&quot;')
.replace(/'/g,'&#39;');
}
function getActiveBranchContext(){
const Core = window.PeaCore;
const role =(localStorage.getItem('elec_app_current_role')|| 'user').trim();
const isAdmin = role === 'admin';
if(isAdmin){
const domSelEl = document.getElementById('adminBranchFilterSelect')||
document.getElementById('techAdminBranchSelect')||
document.querySelector('#adminBranchScopeBar select');
const rawSel = domSelEl
?String(domSelEl.value || '').trim()
:String((Core?.rawStorageGet?Core.rawStorageGet('elec_app_current_group'):localStorage.getItem('elec_app_current_group'))|| '').trim();
if(!rawSel || rawSel === 'ALL' || rawSel === '__ADMIN_ALL__'){
return{isAdminAll:true,branch:''};
}
return{
isAdminAll:false,
branch:Core?.normalizePeaGroupName?(Core.normalizePeaGroupName(rawSel)|| rawSel):rawSel
};
}
const grp =(Core?.getCurrentUserGroup && Core.getCurrentUserGroup())|| localStorage.getItem('elec_last_logged_group_name')|| 'กฟส.บึง';
return{
isAdminAll:false,
branch:Core?.normalizePeaGroupName?(Core.normalizePeaGroupName(grp)|| 'กฟส.บึง'):grp
};
}
function matchesBranch(recOwnerGroup,ctx){
if(ctx.isAdminAll || !ctx.branch)return true;
const Core = window.PeaCore;
const g = Core?.normalizePeaGroupName?Core.normalizePeaGroupName(recOwnerGroup || ''):String(recOwnerGroup || '').trim();
return !g || g === ctx.branch;
}
function ensureOmniboxCriticalStyles(){
if(document.getElementById('peaOmniboxCriticalCss'))return;
const st = document.createElement('style');
st.id = 'peaOmniboxCriticalCss';
st.textContent = `
            #peaGlobalOmniboxModal {
                position: fixed !important;
                inset: 0 !important;
                z-index: 10060 !important;
                background: rgba(2, 6, 23, 0.72) !important;
                -webkit-backdrop-filter: blur(4px);
                backdrop-filter: blur(4px);
                align-items: flex-start;
                justify-content: center;
                padding: max(0.75rem, env(safe-area-inset-top)) 0.75rem max(0.75rem, env(safe-area-inset-bottom));
                overflow-y: auto;
            }
            #peaGlobalOmniboxModal.hidden { display: none !important; }
            #peaGlobalOmniboxModal:not(.hidden) { display: flex !important; }
            #peaGlobalOmniboxModal .pea-omni-panel {
                width: 100%;
                max-width: 42rem;
                max-height: calc(100dvh - 1.75rem);
                display: flex;
                flex-direction: column;
                margin-top: 0.5rem;
            }
            @media (min-width: 640px) {
                #peaGlobalOmniboxModal { padding: 1.5rem; }
                #peaGlobalOmniboxModal .pea-omni-panel { margin-top: 2.25rem; max-height: calc(100dvh - 4rem); }
            }
            #peaGlobalOmniboxModal #peaOmniboxResultsBox {
                flex: 1 1 auto;
                min-height: 0;
                max-height: 60vh;
                overflow-y: auto;
                -webkit-overflow-scrolling: touch;
            }
            #peaGlobalOmniboxModal #peaOmniboxResultsBox > * + * {
                border-top: 1px solid #f1f5f9;
            }
        `;
document.head.appendChild(st);
}
function ensureOmniboxModalDom(){
ensureOmniboxCriticalStyles();
let modal = document.getElementById('peaGlobalOmniboxModal');
if(modal)return modal;
modal = document.createElement('div');
modal.id = 'peaGlobalOmniboxModal';
modal.setAttribute('role','dialog');
modal.setAttribute('aria-modal','true');
modal.setAttribute('aria-label','ค้นหารวมทั้งระบบ');
modal.className = 'hidden fixed inset-0 z-[10060] bg-slate-950/70 backdrop-blur-sm items-start justify-center p-2.5 sm:p-6 overflow-y-auto';
modal.addEventListener('click',(ev)=>{
if(ev.target === modal)closePeaGlobalOmnibox();
});
modal.innerHTML = `
            <div class="pea-omni-panel w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden mt-2 sm:mt-10 flex flex-col">
                <div class="bg-gradient-to-r from-indigo-900 via-purple-900 to-slate-900 px-3.5 py-3 text-white flex items-center justify-between gap-2 shrink-0">
                    <div class="flex items-center gap-2 min-w-0">
                        <span class="text-base shrink-0">🔍</span>
                        <div class="min-w-0">
                            <div class="text-xs sm:text-sm font-extrabold truncate">ค้นหารวมทุกโมดูล (Quick Search Omnibox)</div>
                            <div class="text-[10px] text-indigo-200 truncate">ค้นหาเลขงาน, เบอร์โทร, CA, พื้นที่, หมุดอุปกรณ์ SCADA, รหัสหม้อแปลง 54-xxxxxx, แผนงาน PM</div>
                        </div>
                    </div>
                    <button type="button" onclick="closePeaGlobalOmnibox()" aria-label="ปิดหน้าต่างค้นหารวม" class="shrink-0 bg-white/15 hover:bg-white/25 text-white font-extrabold px-2.5 py-1.5 rounded-lg text-xs transition cursor-pointer">✕ ปิด</button>
                </div>
                <div class="p-3 bg-slate-50 border-b border-slate-200 flex flex-col gap-2 shrink-0">
                    <div class="flex items-center gap-2 rounded-xl border-2 border-indigo-200 focus-within:border-indigo-500 bg-white px-3 py-2 shadow-sm">
                        <span class="text-slate-400 text-sm shrink-0 select-none pointer-events-none" aria-hidden="true">🔎</span>
                        <input id="peaOmniboxSearchInput" type="search" autocomplete="off" placeholder="พิมพ์คำค้น เช่น 3009, 54-012345, เบอร์โทร, ชื่อหมู่บ้าน, รีโคลสเซอร์..." class="flex-1 min-w-0 bg-transparent text-slate-900 text-xs sm:text-sm font-semibold focus:outline-none" />
                        <span class="hidden sm:inline-block shrink-0 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 text-[10px] font-bold text-slate-500 pointer-events-none">Ctrl+K</span>
                    </div>
                    <div id="peaOmniboxFilterBar" class="flex items-center gap-1.5 flex-wrap text-[11px] font-bold">
                        <button type="button" data-omni-cat="all" class="px-2.5 py-1 rounded-lg bg-indigo-600 text-white cursor-pointer">ทั้งหมด</button>
                        <button type="button" data-omni-cat="job" class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer">📋 ใบงาน</button>
                        <button type="button" data-omni-cat="pin" class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer">📍 หมุดอุปกรณ์</button>
                        <button type="button" data-omni-cat="tx" class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer">⚡ โหลดหม้อแปลง</button>
                        <button type="button" data-omni-cat="pm" class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer">🗓️ แผนงาน PM</button>
                    </div>
                </div>
                <div id="peaOmniboxResultsBox" class="max-h-[60vh] overflow-y-auto divide-y divide-slate-100 bg-white"></div>
            </div>
        `;
document.body.appendChild(modal);
const inp = modal.querySelector('#peaOmniboxSearchInput');
inp.addEventListener('input',()=> renderOmniboxResults());
inp.addEventListener('keydown',(ev)=>{
if(ev.key === 'Enter' && currentResults.length > 0){
ev.preventDefault();
triggerOmniboxResult(0);
}
});
modal.querySelectorAll('[data-omni-cat]').forEach((btn)=>{
btn.addEventListener('click',()=>{
activeFilter = btn.getAttribute('data-omni-cat')|| 'all';
modal.querySelectorAll('[data-omni-cat]').forEach((b)=>{
const isAct =(b.getAttribute('data-omni-cat')=== activeFilter);
b.className = isAct
?'px-2.5 py-1 rounded-lg bg-indigo-600 text-white cursor-pointer'
:'px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer';
});
renderOmniboxResults();
});
});
modal.querySelector('#peaOmniboxResultsBox').addEventListener('click',(ev)=>{
const row = ev.target.closest('[data-omni-idx]');
if(!row)return;
const idx = Number(row.getAttribute('data-omni-idx'));
if(Number.isFinite(idx))triggerOmniboxResult(idx);
});
return modal;
}
function collectOmniboxCandidates(queryStr){
const q = String(queryStr || '').toLowerCase().replace(/เเ/g,'แ').trim();
const tokens = q?q.split(/\s+/).filter(Boolean):[];
const ctx = getActiveBranchContext();
const results =[];
const matchTokens =(hay)=>{
if(!tokens.length)return true;
const norm = String(hay || '').toLowerCase().replace(/เเ/g,'แ');
return tokens.every(t => norm.includes(t));
};
if(activeFilter === 'all' || activeFilter === 'job'){
try{
const delReg = JSON.parse(localStorage.getItem('elec_deleted_jobs_registry')|| '{}');
const closedReg = JSON.parse(localStorage.getItem('elec_closed_jobs_registry')|| '{}');
const outages = JSON.parse(localStorage.getItem('elecReportsComplete_all')|| '[]');
const faults = JSON.parse(localStorage.getItem('fault_reports_all')|| '[]');
outages.forEach((j)=>{
if(!j || typeof j !== 'object' || j.jobType === 'tech_loc')return;
const rk = j.dateTimeSaved;
if(!rk || delReg[rk])return;
if(!matchesBranch(j.ownerGroup,ctx))return;
const rep = j.techReport || closedReg[rk]|| null;
const hay = `${j.jobNo || ''} ${j.area || ''} ${j.issueType || ''} ${j.address || ''} ${j.phone || ''} ${j.ca || j.caNumber || ''} ${j.reportDate || ''} ${rep?.inspector || ''} ${rep?.realCause || ''}`;
if(!matchTokens(hay))return;
const isDone = Boolean(rep && String(rep.status || '').includes('เสร็จสิ้น'));
results.push({
cat:'job',
badge:isDone?'✅ ไฟขัดข้อง (เสร็จแล้ว)':'🚨 ไฟขัดข้อง (รอดำเนินการ)',
badgeCls:isDone?'bg-emerald-100 text-emerald-800':'bg-rose-100 text-rose-800',
title:`งานที่ ${j.jobNo || '-'} • ${j.area || 'ไม่ระบุบริเวณ'}`,
sub:`${j.issueType || '-'} | 📅 ${j.reportDate || '-'} กะ ${j.shift || '-'}${j.phone?` | ☎️ ${j.phone}`:''}`,
jobType:'outage',
rawKey:rk,
searchSeed:String(j.jobNo || j.phone || j.area || '').trim()
});
});
faults.forEach((f)=>{
if(!f || typeof f !== 'object')return;
const rk = f.timestamp;
if(!rk || delReg[rk])return;
if(!matchesBranch(f.ownerGroup,ctx))return;
const rep = f.techReport || closedReg[rk]|| null;
const hay = `${f.station || ''} ${f.circuit || ''} ${f.cause || ''} ${f.system || ''} ${f.time || ''} ${rep?.inspector || ''}`;
if(!matchTokens(hay))return;
const isDone = Boolean(rep && String(rep.status || '').includes('เสร็จสิ้น'));
results.push({
cat:'job',
badge:isDone?'✅ TR/TL (เสร็จแล้ว)':'⚡ TR/TL (กำลังแก้ไข)',
badgeCls:isDone?'bg-emerald-100 text-emerald-800':'bg-amber-100 text-amber-900',
title:`${f.station || 'สถานี'} • วงจร ${f.circuit || '-'}`,
sub:`${f.cause || '-'} | 🕒 ${f.time || '-'}`,
jobType:'fault',
rawKey:rk,
searchSeed:String(f.circuit || f.station || '').trim()
});
});
}catch(e){}
}
if(activeFilter === 'all' || activeFilter === 'pin'){
try{
const pins = JSON.parse(localStorage.getItem('elec_labeled_places_list')|| '[]');
const delPins = JSON.parse(localStorage.getItem('elec_deleted_labeled_places_map')|| '{}');
pins.forEach((p)=>{
if(!p || !p.id || delPins[p.id])return;
if(!matchesBranch(p.ownerGroup,ctx))return;
const eqType = p.scadaNode?.t || p.type || 'PIN';
const fd = p.scadaNode?.fd || p.circuit || '';
const eqId = p.scadaNode?.id || p.peaNo || '';
const hay = `${p.name || ''} ${eqType} ${fd} ${p.station || ''} ${p.note || ''} ${eqId}`;
if(!matchTokens(hay))return;
results.push({
cat:'pin',
badge:`📍 หมุด SCADA (${eqType})`,
badgeCls:'bg-indigo-100 text-indigo-800',
title:`${p.name || 'อุปกรณ์ไม่มีชื่อ'}${eqId?` [${eqId}]`:''}`,
sub:`${fd?`วงจร: ${fd} • `:''}พิกัด ${Number(p.lat || 0).toFixed(5)}, ${Number(p.lon??p.lng??0).toFixed(5)}`,
pinId:p.id,
lat:Number(p.lat),
lon:Number(p.lon??p.lng)
});
});
}catch(e){}
}
if(activeFilter === 'all' || activeFilter === 'tx'){
try{
const txPrimary = JSON.parse(localStorage.getItem('elec_tx_load_records_v1')|| '[]');
const txLegacy = JSON.parse(localStorage.getItem('pea_tx_load_records_v1')|| '[]');
const txList =[].concat(Array.isArray(txPrimary)?txPrimary:[],Array.isArray(txLegacy)?txLegacy:[]);
txList.forEach((tx)=>{
if(!tx || tx.deleted || tx._deleted)return;
if(!matchesBranch(tx.ownerGroup || tx.office,ctx))return;
const peaNo = tx.peaNo || tx.trPeaNo || '';
const loc = tx.locationNote || tx.location || tx.place || '';
const tot = tx.totals ||{};
const rawPct = Number(tot.maxPct??tx.maxLoadPct??tx.loadPercent??tx.pctMax??Math.max(Number(tot.pctA || 0),Number(tot.pctB || 0),Number(tot.pctC || 0)));
const pct = Number.isFinite(rawPct)?rawPct:0;
const hay = `${peaNo} ${loc} ${tx.kva || ''} ${tx.inspector || ''} ${tx.measureDate || ''}`;
if(!matchTokens(hay))return;
results.push({
cat:'tx',
badge:pct >= 100?`🔴 โหลด ${pct.toFixed(0)}%`:(pct > 80?`🟠 โหลด ${pct.toFixed(0)}%`:`⚡ หม้อแปลง ${tx.kva || ''} kVA`),
badgeCls:pct >= 100?'bg-red-100 text-red-800':(pct > 80?'bg-amber-100 text-amber-900':'bg-sky-100 text-sky-800'),
title:`PEA No. ${peaNo || '-'} • ${loc || 'ไม่ระบุสถานที่'}`,
sub:`โหลดสูงสุด ${Number.isFinite(pct)?pct.toFixed(1):'-'}% | วันที่วัด ${tx.measureDate || tx.savedAt || '-'}`,
txId:String(tx.id || '').trim(),
peaNo:String(peaNo || '').trim()
});
});
}catch(e){}
}
if(activeFilter === 'all' || activeFilter === 'pm'){
try{
const pmRaw = JSON.parse(localStorage.getItem('elec_pm_calendar_plans_v1')|| '[]');
const pmArr = Array.isArray(pmRaw)?pmRaw:Object.values(pmRaw?.pmPlansMap ||{});
const pmCandidates =[];
pmArr.forEach((pm)=>{
if(!pm || pm.pmDeleted)return;
if(!matchesBranch(pm.ownerGroup || pm.group,ctx))return;
const hay = `${pm.title || ''} ${pm.detail || ''} ${pm.date || ''} ${pm.inspector || ''} ${pm.category || ''}`;
if(!matchTokens(hay))return;
const isDone = String(pm.status || '').trim().toLowerCase()=== 'done' || Boolean(pm.done);
const timeSlotStr = String(pm.timeSlot || '09.00-16.00').trim()|| '09.00-16.00';
pmCandidates.push({
cat:'pm',
isPmDone:isDone,
badge:isDone?'✅ แผน PM (เสร็จแล้ว)':'🗓️ แผนงาน PM',
badgeCls:isDone?'bg-emerald-100 text-emerald-800':'bg-purple-100 text-purple-800',
title:pm.title || 'แผนงานบำรุงรักษา',
sub:`📅 ${pm.date || '-'} (${timeSlotStr}) ${pm.detail?`• ${String(pm.detail).slice(0,70)}`:''}`,
pmDate:String(pm.date || '').trim(),
pmTimeSlot:timeSlotStr,
pmId:pm.id || ''
});
});
results.push(...sortOmniboxPmCandidates(pmCandidates));
}catch(e){}
}
results.sort((a,b)=>((a?.cat === 'pm' && a?.isPmDone)?1:0)-((b?.cat === 'pm' && b?.isPmDone)?1:0));
const maxItems = activeFilter === 'pm'?300:45;
return results.slice(0,maxItems);
}
function renderOmniboxResults(){
const modal = document.getElementById('peaGlobalOmniboxModal');
if(!modal)return;
const q = modal.querySelector('#peaOmniboxSearchInput')?.value || '';
const box = modal.querySelector('#peaOmniboxResultsBox');
currentResults = collectOmniboxCandidates(q);
if(!currentResults.length){
box.innerHTML = `<div class="p-8 text-center text-xs text-slate-400 font-semibold">ไม่พบข้อมูลที่ตรงกับคำค้นในสาขาที่เลือก</div>`;
return;
}
box.innerHTML = currentResults.map((r,idx)=> `
            <button type="button" data-omni-idx="${idx}" class="w-full text-left px-3.5 py-2.5 hover:bg-indigo-50/70 focus:bg-indigo-50 transition flex items-start justify-between gap-2 cursor-pointer">
                <div class="min-w-0 space-y-0.5">
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold ${r.badgeCls}">${escOmniHtml(r.badge)}</span>
                        <span class="text-xs sm:text-sm font-extrabold text-slate-900 truncate">${escOmniHtml(r.title)}</span>
                    </div>
                    <div class="text-[11px] text-slate-500 truncate">${escOmniHtml(r.sub)}</div>
                </div>
                <span class="shrink-0 text-[11px] font-extrabold text-indigo-600 pt-1">เปิดดู ➔</span>
            </button>
        `).join('');
}
function triggerOmniboxResult(idx){
const item = currentResults[idx];
if(!item)return;
closePeaGlobalOmnibox();
const isTechPage = /page2\.html/i.test(window.location.pathname)|| Boolean(document.getElementById('jobCardsContainer'));
if(item.cat === 'job'){
if(isTechPage){
if(typeof window.switchJobTab === 'function')window.switchJobTab(item.jobType);
setTimeout(()=>{
if(typeof window.openInspectModalByRawKey === 'function'){
window.openInspectModalByRawKey(item.jobType,item.rawKey);
}else{
const sInp = document.getElementById('searchJobKeyword')|| document.getElementById('searchJobInput');
if(sInp){
sInp.value = item.searchSeed || '';
sInp.dispatchEvent(new Event('input',{bubbles:true}));
}
}
},80);
}else{
const targetTab = item.jobType === 'fault'?'tab1':'tab2';
if(typeof window.switchTab === 'function')window.switchTab(targetTab);
setTimeout(()=>{
const inpId = item.jobType === 'fault'?'searchFaultInput':'searchOutageInput';
const inp = document.getElementById(inpId);
if(inp){
inp.value = item.searchSeed || '';
inp.dispatchEvent(new Event('input',{bubbles:true}));
if(item.jobType === 'fault' && typeof window.loadFaultHistory === 'function'){
window.loadFaultHistory();
}else if(item.jobType !== 'fault' && typeof window.loadOutageHistory === 'function'){
window.loadOutageHistory();
}
inp.scrollIntoView({behavior:'smooth',block:'center'});
}
},90);
}
return;
}
if(item.cat === 'pin'){
if(isTechPage && typeof window.focusScadaPinById === 'function'){
window.focusScadaPinById(item.pinId);
}else{
window.location.href = `./page2.html?tab=map&focusPin=${encodeURIComponent(item.pinId || '')}`;
}
return;
}
if(item.cat === 'tx'){
const txParams = new URLSearchParams();
if(item.txId)txParams.set('openTx',item.txId);
if(item.peaNo)txParams.set('pea',item.peaNo);
const qs = txParams.toString();
window.location.href = `./tx-load-form.html${qs?`?${qs}`:''}`;
return;
}
if(item.cat === 'pm'){
if(typeof window.openPmCalendarModal === 'function'){
const targetDate = item.pmDate || null;
Promise.resolve(window.openPmCalendarModal(targetDate)).then(()=>{
if(!targetDate)return;
let tries = 0;
const ensureSelected =()=>{
if(typeof window.selectPmCalendarDate === 'function' && !window.selectPmCalendarDate.__isPeaPmLazyStub){
window.selectPmCalendarDate(targetDate);
return;
}
if(++tries < 30)setTimeout(ensureSelected,120);
};
ensureSelected();
}).catch(()=>{});
}else{
const pmQs = new URLSearchParams({openPm:'1'});
if(item.pmDate)pmQs.set('pmDate',item.pmDate);
window.location.href = `./index.html?${pmQs.toString()}`;
}
}
}
function openPeaGlobalOmnibox(initialCategory = 'all'){
const modal = ensureOmniboxModalDom();
activeFilter = initialCategory || 'all';
modal.querySelectorAll('[data-omni-cat]').forEach((b)=>{
const isAct =(b.getAttribute('data-omni-cat')=== activeFilter);
b.className = isAct
?'px-2.5 py-1 rounded-lg bg-indigo-600 text-white cursor-pointer'
:'px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer';
});
modal.classList.remove('hidden');
modal.classList.add('flex');
modal.scrollTop = 0;
renderOmniboxResults();
setTimeout(()=>{
const inp = modal.querySelector('#peaOmniboxSearchInput');
if(inp){
try{inp.focus({preventScroll:true});}catch(e){inp.focus();}
if(window.innerWidth >= 640 && typeof inp.select === 'function'){
inp.select();
}
}
},40);
}
function closePeaGlobalOmnibox(){
const modal = document.getElementById('peaGlobalOmniboxModal');
if(!modal)return;
modal.classList.add('hidden');
modal.classList.remove('flex');
}
document.addEventListener('keydown',(ev)=>{
if((ev.ctrlKey || ev.metaKey)&& String(ev.key || '').toLowerCase()=== 'k'){
const loginOpen =['loginScreen','techLoginScreen'].some((id)=>{
const el = document.getElementById(id);
return el && !el.classList.contains('hidden')&& window.getComputedStyle(el).display !== 'none';
});
if(loginOpen)return;
ev.preventDefault();
const modal = document.getElementById('peaGlobalOmniboxModal');
if(modal && !modal.classList.contains('hidden'))closePeaGlobalOmnibox();
else openPeaGlobalOmnibox('all');
}
});
window.openPeaGlobalOmnibox = openPeaGlobalOmnibox;
window.closePeaGlobalOmnibox = closePeaGlobalOmnibox;
window.__peaOmniboxTestHooks ={
sortOmniboxPmCandidates,
collectOmniboxCandidates:(queryStr,filterCat)=>{
const prevFilter = activeFilter;
if(filterCat)activeFilter = filterCat;
try{
return collectOmniboxCandidates(queryStr);
}finally{
activeFilter = prevFilter;
}
}
};
})();

(function initPeaDesktopPcLineShareBridge(){
function isPeaDesktopPcLineEnv(){
if(typeof navigator === 'undefined')return false;
const ua = String(navigator.userAgent || '');
if(!ua)return false;
if(/Android|iPhone|iPad|iPod|Mobile|Windows Phone|IEMobile|Opera Mini/i.test(ua))return false;
if(/Macintosh/i.test(ua)&& Number(navigator.maxTouchPoints || 0)> 1)return false;
return /Windows NT|Macintosh|Mac OS X|CrOS|X11|Linux x86_64|Linux aarch64/i.test(ua);
}
function copyTextForPcLineSafe(rawText){
const txt = String(rawText ?? '');
if(!txt)return false;
const fallbackExec =()=>{
try{
if(typeof document === 'undefined' || !document.body)return false;
const ta = document.createElement('textarea');
ta.value = txt;
ta.setAttribute('readonly','readonly');
ta.style.position = 'fixed';
ta.style.top = '-9999px';
ta.style.left = '-9999px';
ta.style.opacity = '0';
document.body.appendChild(ta);
ta.focus();
ta.select();
const ok = Boolean(document.execCommand && document.execCommand('copy'));
ta.remove();
return ok;
}catch(_e){
return false;
}
};
const syncCopied = fallbackExec();
try{
if(typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function'){
navigator.clipboard.writeText(txt).catch(()=>{});
return true;
}
}catch(_e){}
return syncCopied;
}
function buildPeaDesktopLineWebShareUrl(rawText,fallbackUrlOpt = ''){
const txt = String(rawText ?? '').trim();
const matches = txt.match(/https?:\/\/[^\s<>"')]+/gi);
const defaultPageUrl = String(
fallbackUrlOpt
||((typeof window !== 'undefined' && window.location && /^https?:/i.test(window.location.href))
?(window.location.origin + window.location.pathname)
:'https://www.pea.co.th')
).trim();
const targetUrl =(matches && matches.length > 0)?matches[matches.length - 1]:defaultPageUrl;
return 'https://social-plugins.line.me/lineit/share?url=' + encodeURIComponent(targetUrl)+ '&text=' + encodeURIComponent(txt);
}
function openPeaDesktopLineWebSharePopup(rawText,fallbackUrlOpt = ''){
const modalTa = typeof document !== 'undefined'?document.getElementById('peaPcLineShareTextarea'):null;
const txt = String((rawText !== undefined && rawText !== null)?rawText:(modalTa?modalTa.value:'')).trim();
if(txt)copyTextForPcLineSafe(txt);
const shareUrl = buildPeaDesktopLineWebShareUrl(txt,fallbackUrlOpt);
const w = 580,h = 720;
const dualLeft =(typeof window.screenLeft === 'number'?window.screenLeft:window.screenX)|| 0;
const dualTop =(typeof window.screenTop === 'number'?window.screenTop:window.screenY)|| 0;
const vw = window.innerWidth || document.documentElement?.clientWidth || 1280;
const vh = window.innerHeight || document.documentElement?.clientHeight || 800;
const left = Math.max(0,Math.round(dualLeft +(vw - w)/ 2));
const top = Math.max(0,Math.round(dualTop +(vh - h)/ 2));
let win = null;
try{
win = window.open(shareUrl,'pea_line_web_share',`width=${w},height=${h},left=${left},top=${top},resizable=yes,scrollbars=yes,noopener,noreferrer`);
}catch(_e){win = null;}
if(win){
try{win.opener = null;}catch(_e){}
}else{
try{
const w2 = window.open(shareUrl,'_blank','noopener,noreferrer');
if(w2){try{w2.opener = null;}catch(_e){}}
}catch(_e){}
}
return shareUrl;
}
function ensurePeaPcLineShareModalDom(){
if(typeof document === 'undefined' || !document.body)return null;
let modal = document.getElementById('peaPcLineShareHelperModal');
if(modal)return modal;
modal = document.createElement('div');
modal.id = 'peaPcLineShareHelperModal';
modal.setAttribute('role','dialog');
modal.setAttribute('aria-modal','true');
modal.setAttribute('aria-labelledby','peaPcLineShareModalTitle');
modal.className = 'fixed inset-0 bg-slate-950/80 hidden z-[10060] items-center justify-center p-3 sm:p-4 backdrop-blur-sm';
modal.addEventListener('click',(ev)=>{
if(ev.target === modal)closePeaPcLineShareModal();
});
modal.innerHTML = `
<div class="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border-2 border-[#00B900] flex flex-col max-h-[92dvh] text-left font-sans">
  <div class="px-4 py-3 bg-gradient-to-r from-[#00A000] via-emerald-700 to-teal-800 text-white flex items-center justify-between gap-2 shrink-0">
    <div class="min-w-0">
      <h3 id="peaPcLineShareModalTitle" class="font-extrabold text-sm flex items-center gap-1.5 flex-wrap m-0">
        <span>💻 ส่งข้อความเข้าโปรแกรม LINE บนคอมพิวเตอร์</span>
      </h3>
      <p class="text-[11px] text-emerald-100 m-0 mt-0.5">พร้อมวางส่งในโปรแกรม LINE PC ทันที ไม่เด้งไปหน้าเว็บ Life on LINE</p>
    </div>
    <button type="button" id="peaPcLineShareCloseTopBtn" aria-label="ปิดหน้าต่างส่ง LINE PC" class="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 text-white font-extrabold text-lg leading-none flex items-center justify-center cursor-pointer">&times;</button>
  </div>
  <div class="p-3.5 space-y-2.5 overflow-y-auto flex-1 bg-slate-50 text-xs">
    <div id="peaPcLineShareStatusBanner" class="bg-emerald-50 border-2 border-emerald-300 rounded-2xl px-3.5 py-2.5 flex items-start gap-2.5">
      <span class="text-lg leading-none shrink-0">✅</span>
      <div class="space-y-1 min-w-0">
        <div id="peaPcLineShareStatusHeading" class="font-extrabold text-emerald-900 text-xs sm:text-sm">คัดลอกข้อความไว้ในคลิปบอร์ดอัตโนมัติแล้ว!</div>
        <div class="text-[11.5px] text-emerald-800 leading-relaxed">
          <b>1.</b> คลิกเปิดโปรแกรม <b>LINE</b> สีเขียวที่แถบด้านล่างจอคอม (Taskbar) แล้วเลือกห้องแชท<br>
          <b>2.</b> กดปุ่ม <kbd class="px-1.5 py-0.5 bg-white border border-emerald-300 rounded font-extrabold text-emerald-900 shadow-sm">Ctrl</kbd> + <kbd class="px-1.5 py-0.5 bg-white border border-emerald-300 rounded font-extrabold text-emerald-900 shadow-sm">V</kbd> เพื่อวางข้อความ แล้วกด <kbd class="px-1.5 py-0.5 bg-white border border-emerald-300 rounded font-extrabold text-emerald-900 shadow-sm">Enter</kbd> ส่งได้ทันทีครับ
        </div>
      </div>
    </div>
    <div class="space-y-1">
      <div class="flex items-center justify-between gap-2">
        <label for="peaPcLineShareTextarea" class="font-extrabold text-slate-700 text-[11px]">📝 ข้อความที่คัดลอกไว้ (แก้ไขเพิ่มเติมก่อนคัดลอกซ้ำได้)</label>
        <span id="peaPcLineShareCharBadge" class="text-[10.5px] font-bold text-slate-600 bg-slate-200 px-2 py-0.5 rounded-md">0 ตัวอักษร</span>
      </div>
      <textarea id="peaPcLineShareTextarea" rows="9" class="w-full p-3 rounded-2xl bg-white border-2 border-slate-300 focus:border-emerald-600 focus:outline-none text-xs font-medium text-slate-800 leading-relaxed"></textarea>
    </div>
    <div class="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-[11px] text-amber-900 leading-relaxed">
      💡 <b>ทำไมกดบนคอมแล้วต้องวาง Ctrl+V?</b> โปรแกรม LINE บน Windows/Mac ไม่รองรับการส่งข้อความอัตโนมัติผ่านลิงก์เหมือนแอปมือถือ (ลิงก์มือถือจะเด้งไปหน้าเว็บดาวน์โหลด <i>Life on LINE</i>) ระบบจึงคัดลอกข้อความทั้งหมดไว้ให้พร้อมกด <b>Ctrl + V</b> ส่งในโปรแกรม LINE PC ได้ทันทีครับ
    </div>
  </div>
  <div class="p-3 bg-white border-t border-slate-200 space-y-2 shrink-0">
    <button type="button" id="peaPcLineShareCopyBtn" class="w-full bg-[#00B900] hover:bg-[#009900] text-white font-extrabold py-2.5 px-4 rounded-xl text-xs shadow-md transition cursor-pointer">
      📋 คัดลอกข้อความอีกครั้ง (พร้อมกด Ctrl + V ใน LINE PC)
    </button>
    <div class="flex flex-wrap items-center gap-2">
      <button type="button" id="peaPcLineShareWebPopupBtn" class="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 font-bold py-2 px-3 rounded-xl text-[11px] transition cursor-pointer">
        🌐 ส่งผ่านหน้าเว็บ LINE Share (ล็อกอินผ่านเบราว์เซอร์)
      </button>
      <button type="button" id="peaPcLineShareCloseBtn" class="px-4 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold py-2 rounded-xl text-[11px] transition cursor-pointer">
        ปิดหน้าต่าง
      </button>
    </div>
  </div>
</div>`;
document.body.appendChild(modal);
modal.querySelector('#peaPcLineShareCloseTopBtn')?.addEventListener('click',closePeaPcLineShareModal);
modal.querySelector('#peaPcLineShareCloseBtn')?.addEventListener('click',closePeaPcLineShareModal);
const taEl = modal.querySelector('#peaPcLineShareTextarea');
const badgeEl = modal.querySelector('#peaPcLineShareCharBadge');
taEl?.addEventListener('input',()=>{
if(badgeEl)badgeEl.textContent = `${String(taEl.value || '').length.toLocaleString()} ตัวอักษร`;
});
modal.querySelector('#peaPcLineShareCopyBtn')?.addEventListener('click',()=>{
const curTxt = String(taEl?.value || '');
copyTextForPcLineSafe(curTxt);
const copyBtn = modal.querySelector('#peaPcLineShareCopyBtn');
const headingEl = modal.querySelector('#peaPcLineShareStatusHeading');
if(copyBtn){
copyBtn.textContent = '✅ คัดลอกแล้ว! สลับไปกด Ctrl + V ในห้องแชท LINE PC ได้เลย';
copyBtn.className = 'w-full bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold py-2.5 px-4 rounded-xl text-xs shadow-md ring-2 ring-emerald-300 transition cursor-pointer';
}
if(headingEl)headingEl.textContent = 'คัดลอกข้อความล่าสุดไว้ในคลิปบอร์ดแล้ว! พร้อมกด Ctrl + V ใน LINE PC';
if(typeof window.showToast === 'function'){
window.showToast('📋 คัดลอกข้อความแล้ว! สลับไปกด Ctrl+V ในโปรแกรม LINE PC ได้เลยครับ');
}
});
modal.querySelector('#peaPcLineShareWebPopupBtn')?.addEventListener('click',()=>{
const curTxt = String(taEl?.value || '');
openPeaDesktopLineWebSharePopup(curTxt);
});
return modal;
}
function closePeaPcLineShareModal(){
if(typeof document === 'undefined')return;
const modal = document.getElementById('peaPcLineShareHelperModal');
if(!modal)return;
modal.classList.add('hidden');
modal.classList.remove('flex');
}
function openPeaPcLineShareModal(rawText,opts ={}){
const txt = String(rawText ?? '');
copyTextForPcLineSafe(txt);
const modal = ensurePeaPcLineShareModalDom();
if(!modal)return false;
const taEl = modal.querySelector('#peaPcLineShareTextarea');
const badgeEl = modal.querySelector('#peaPcLineShareCharBadge');
const copyBtn = modal.querySelector('#peaPcLineShareCopyBtn');
const headingEl = modal.querySelector('#peaPcLineShareStatusHeading');
if(taEl)taEl.value = txt;
if(badgeEl)badgeEl.textContent = `${txt.length.toLocaleString()} ตัวอักษร`;
if(headingEl){
headingEl.textContent = opts?.title
?`คัดลอก "${String(opts.title)}" ไว้ในคลิปบอร์ดอัตโนมัติแล้ว!`
:'คัดลอกข้อความไว้ในคลิปบอร์ดอัตโนมัติแล้ว!';
}
if(copyBtn){
copyBtn.textContent = '📋 คัดลอกข้อความอีกครั้ง (พร้อมกด Ctrl + V ใน LINE PC)';
copyBtn.className = 'w-full bg-[#00B900] hover:bg-[#009900] text-white font-extrabold py-2.5 px-4 rounded-xl text-xs shadow-md transition cursor-pointer';
}
modal.classList.remove('hidden');
modal.classList.add('flex');
return true;
}
function openPeaLineShareSmart(rawText,opts ={}){
if(!isPeaDesktopPcLineEnv())return false;
return openPeaPcLineShareModal(rawText,opts);
}
function extractTextFromLineShareHref(rawHref){
const href = String(rawHref || '').trim();
if(!href)return '';
try{
const u = new URL(href,typeof window !== 'undefined' && window.location?window.location.href:'https://pea.example.com');
const qText = u.searchParams.get('text');
if(qText !== null)return qText;
const msgIdx = href.indexOf('/R/msg/text/?');
if(msgIdx >= 0)return decodeURIComponent(href.slice(msgIdx + '/R/msg/text/?'.length));
}catch(_e){}
return '';
}
if(typeof document !== 'undefined' && typeof document.addEventListener === 'function'){
document.addEventListener('click',(ev)=>{
if(!isPeaDesktopPcLineEnv())return;
const target = ev.target && typeof ev.target.closest === 'function'
?ev.target.closest('a[href*="line.me/R/share"], a[href*="line.me/R/msg/text"]')
:null;
if(!target)return;
const href = target.getAttribute('href')|| target.href || '';
if(!/line\.me\/R\/(?:share|msg\/text)/i.test(href))return;
ev.preventDefault();
const extracted = extractTextFromLineShareHref(href);
openPeaPcLineShareModal(extracted);
});
document.addEventListener('keydown',(ev)=>{
if(ev.key !== 'Escape')return;
const modal = document.getElementById('peaPcLineShareHelperModal');
if(modal && !modal.classList.contains('hidden')){
ev.preventDefault();
ev.stopImmediatePropagation();
closePeaPcLineShareModal();
}
},true);
}
const gRoot = typeof window !== 'undefined'?window:(typeof globalThis !== 'undefined'?globalThis:null);
if(gRoot){
gRoot.isPeaDesktopPcLineEnv = isPeaDesktopPcLineEnv;
gRoot.buildPeaDesktopLineWebShareUrl = buildPeaDesktopLineWebShareUrl;
gRoot.openPeaDesktopLineWebSharePopup = openPeaDesktopLineWebSharePopup;
gRoot.openPeaPcLineShareModal = openPeaPcLineShareModal;
gRoot.closePeaPcLineShareModal = closePeaPcLineShareModal;
gRoot.openPeaLineShareSmart = openPeaLineShareSmart;
}
})();

