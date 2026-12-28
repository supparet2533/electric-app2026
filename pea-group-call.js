(function(){
'use strict';
const MQTT_SECRET_STORAGE_KEY = 'elec_mqtt_secret_key';
const SAFE_PEER_ID_RE = /^[A-Za-z0-9_-]{3,64}$/;
const SAFE_ROOM_TOKEN_RE = /^rk_[A-Za-z0-9_-]{20,80}$/;
const GAS_EXEC_URL_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[^/]+\/|macros\/)s\/[A-Za-z0-9_-]{20,}\/exec$/i;
const SIG_MAX_SKEW_MS = 300000;
const AUD_MAX_SKEW_MS = 18000;
const REPLAY_WINDOW_SIZE = 64;
const AUDIO_RELAY_SAMPLE_RATE = 12000;
const AUDIO_RELAY_FRAME_SAMPLES = 1440;
const AUDIO_RELAY_PREROLL_SAMPLES = 720;
const AUDIO_RELAY_VAD_HANGOVER_MS = 680;
const AUDIO_WORKLET_CHUNK_SAMPLES = 512;
const SCRIPT_PROCESSOR_FALLBACK_SAMPLES = 1024;
const RELAY_MIN_LEAD_SEC = 0.035;
const RELAY_INITIAL_JITTER_SEC = 0.140;
const RELAY_SOFT_CATCHUP_SEC = 0.420;
const RELAY_MAX_QUEUE_SEC = 0.720;
const WEBRTC_PLAYOUT_DELAY_HINT_SEC = 0;
const OPUS_TARGET_PTIME_MS = 20;
const ICE_RESTART_DELAY_MS = 1600;
const DEFAULT_IDLE_CALL_TIMEOUT_MIN = 15;
const SILENT_UNLOCK_WAV_URI = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();
function getWebCrypto(){
const c = typeof globalThis !== 'undefined'?globalThis.crypto:null;
return c && c.subtle && typeof c.getRandomValues === 'function'?c:null;
}
function uint8ToBase64(u8){
let bin = '';
const chunk = 0x8000;
for(let i = 0;i < u8.length;i += chunk){
bin += String.fromCharCode.apply(null,u8.subarray(i,i + chunk));
}
return globalThis.btoa(bin);
}
function base64ToUint8(b64){
const clean = String(b64 || '').trim();
if(!clean)return new Uint8Array(0);
try{
const bin = globalThis.atob(clean);
const out = new Uint8Array(bin.length);
for(let i = 0;i < bin.length;i++)out[i]= bin.charCodeAt(i);
return out;
}catch(e){
return new Uint8Array(0);
}
}
function uint8ToBase64Url(u8){
return uint8ToBase64(u8).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
}
function generateSecureRandomId(prefix = 'u_',byteLen = 9){
const c = getWebCrypto();
if(c){
const buf = new Uint8Array(byteLen);
c.getRandomValues(buf);
return prefix + uint8ToBase64Url(buf);
}
throw new Error('WebCrypto CSPRNG unavailable');
}
function isValidMqttSecretKey(rawKey){
return typeof rawKey === 'string' && rawKey.trim().length >= 32;
}
function normalizeMasterScope(rawUrl){
const cleaned = String(rawUrl || '').trim().split('?')[0].replace(/\/+$/,'').toLowerCase();
return cleaned || 'pea-smartgrid-default-org';
}
async function deriveGroupCallCryptoBundle(secretKeyStr,masterScopeUrl){
const c = getWebCrypto();
if(!c)throw new Error('WebCrypto API unavailable');
const cleanSecret = String(secretKeyStr || '').trim();
if(!isValidMqttSecretKey(cleanSecret)){
throw new Error('Invalid elec_mqtt_secret_key');
}
const normScope = normalizeMasterScope(masterScopeUrl);
const[fpDigest,hmacDigest,aeadDigest]= await Promise.all([
c.subtle.digest('SHA-256',utf8Encoder.encode('PEA_GC_KEY_FP_V2|' + cleanSecret)),
c.subtle.digest('SHA-256',utf8Encoder.encode('PEA_GC_HMAC_TOPIC_V2|' + cleanSecret)),
c.subtle.digest('SHA-256',utf8Encoder.encode('PEA_GC_AEAD_AES256GCM_V2|' + cleanSecret))
]);
const[hmacKey,aeadKey]= await Promise.all([
c.subtle.importKey('raw',hmacDigest,{name:'HMAC',hash:'SHA-256'},false,['sign']),
c.subtle.importKey('raw',aeadDigest,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
]);
const orgMac = await c.subtle.sign('HMAC',hmacKey,utf8Encoder.encode('ORG_V2|' + normScope));
const orgTag = 'og_' + uint8ToBase64Url(new Uint8Array(orgMac)).slice(0,22);
const keyFingerprint = uint8ToBase64Url(new Uint8Array(fpDigest)).slice(0,10);
return{
hmacKey,
aeadKey,
orgTag,
masterScope:normScope,
keyFingerprint,
directTagCache:new Map()
};
}
async function getPeerDirectTag(bundle,roomToken,peerId){
const cleanPeer = String(peerId || '').trim();
const cacheKey = roomToken + '|' + cleanPeer;
if(bundle.directTagCache.has(cacheKey)){
return bundle.directTagCache.get(cacheKey);
}
const c = getWebCrypto();
const mac = await c.subtle.sign('HMAC',bundle.hmacKey,utf8Encoder.encode('DIR_V2|' + roomToken + '|' + cleanPeer));
const tag = 'dt_' + uint8ToBase64Url(new Uint8Array(mac)).slice(0,22);
if(bundle.directTagCache.size >= 512){
const oldest = bundle.directTagCache.keys().next().value;
if(oldest !== undefined)bundle.directTagCache.delete(oldest);
}
bundle.directTagCache.set(cacheKey,tag);
return tag;
}
async function deriveSecretRoomTopics(bundle,logicalRoomId,selfPeerId){
const c = getWebCrypto();
const cleanLogical = String(logicalRoomId || 'default');
const roomMac = await c.subtle.sign(
'HMAC',
bundle.hmacKey,
utf8Encoder.encode('ROOM_V2|' + bundle.masterScope + '|' + cleanLogical)
);
const roomToken = 'rk_' + uint8ToBase64Url(new Uint8Array(roomMac)).slice(0,28);
const myDirectTag = await getPeerDirectTag(bundle,roomToken,selfPeerId);
const baseTopic = `pgc2/${bundle.orgTag}/${roomToken}`;
return{
roomToken,
baseTopic,
signalTopic:`${baseTopic}/s`,
directTopic:`${baseTopic}/d/${myDirectTag}`,
audioTopic:`${baseTopic}/a`,
myDirectTag
};
}
function buildPacketAadBytes(kind,roomToken,fromPeerId,toPeerId,ts,seq,byeFlag){
const aadStr = `PGC_V2|${kind}|${roomToken}|${fromPeerId}|${toPeerId || '*'}|${ts}|${seq}|${byeFlag?1:0}`;
return utf8Encoder.encode(aadStr);
}
function createAntiReplayGuard(opts ={}){
const sigMaxSkewMs = Number(opts.sigMaxSkewMs)|| SIG_MAX_SKEW_MS;
const audMaxSkewMs = Number(opts.audMaxSkewMs)|| AUD_MAX_SKEW_MS;
const calibratePeerClock = opts.calibratePeerClock !== false;
const windowSize = Number(opts.windowSize)|| REPLAY_WINDOW_SIZE;
const maxNonces = Number(opts.maxNonces)|| 4096;
const maxStreams = Number(opts.maxStreams)|| 512;
const fullWindowMask =(1n << BigInt(windowSize))- 1n;
const seenNonces = new Set();
const streams = new Map();
const peerClockOffsets = new Map();
function preCheck(roomToken,peerId,kind,seq,ivBytes,ts,nowMs = Date.now()){
if(!Number.isSafeInteger(ts)){
return{ok:false,reason:'stale_timestamp'};
}
const peerClockKey = `${roomToken}|${peerId}`;
const knownOffset = calibratePeerClock?peerClockOffsets.get(peerClockKey):undefined;
if(kind === 'aud'){
if(knownOffset !== undefined){
const calibratedSkew = Math.abs((nowMs - knownOffset)- ts);
if(calibratedSkew > audMaxSkewMs || Math.abs(nowMs - ts)> sigMaxSkewMs){
return{ok:false,reason:'stale_timestamp'};
}
}else{
const initialLimit = calibratePeerClock?sigMaxSkewMs:audMaxSkewMs;
if(Math.abs(nowMs - ts)> initialLimit){
return{ok:false,reason:'stale_timestamp'};
}
}
}else if(Math.abs(nowMs - ts)> sigMaxSkewMs){
return{ok:false,reason:'stale_timestamp'};
}
if(!Number.isSafeInteger(seq)|| seq < 1 || seq > 0x7fffffff){
return{ok:false,reason:'invalid_seq'};
}
if(!ivBytes || ivBytes.length !== 12){
return{ok:false,reason:'invalid_iv'};
}
const nonceKey = `${roomToken}|${uint8ToBase64(ivBytes)}`;
if(seenNonces.has(nonceKey)){
return{ok:false,reason:'replayed_nonce'};
}
const streamKey = `${roomToken}|${peerId}|${kind}`;
const st = streams.get(streamKey);
if(st && seq <= st.maxSeq){
const diff = st.maxSeq - seq;
if(diff >= windowSize){
return{ok:false,reason:'seq_outside_window'};
}
const bit = 1n << BigInt(diff);
if((st.mask & bit)!== 0n){
return{ok:false,reason:'replayed_seq'};
}
}
return{ok:true,nonceKey,streamKey,peerClockKey};
}
function commit(roomToken,peerId,kind,seq,ivBytes,ts,nowMs = Date.now()){
const check = preCheck(roomToken,peerId,kind,seq,ivBytes,ts,nowMs);
if(!check.ok)return check;
seenNonces.add(check.nonceKey);
if(seenNonces.size > maxNonces){
const oldestNonce = seenNonces.values().next().value;
if(oldestNonce !== undefined)seenNonces.delete(oldestNonce);
}
let st = streams.get(check.streamKey);
const isNewestPacket = !st || seq > st.maxSeq;
if(!st){
if(streams.size >= maxStreams){
const oldestStream = streams.keys().next().value;
if(oldestStream !== undefined)streams.delete(oldestStream);
}
streams.set(check.streamKey,{maxSeq:seq,mask:1n});
}else if(seq > st.maxSeq){
const shift = seq - st.maxSeq;
st.mask = shift >= windowSize
?1n
:(((st.mask << BigInt(shift))| 1n)& fullWindowMask);
st.maxSeq = seq;
}else{
const diff = st.maxSeq - seq;
st.mask |=(1n << BigInt(diff));
}
if(calibratePeerClock &&(kind === 'sig' || isNewestPacket || !peerClockOffsets.has(check.peerClockKey))){
const sampleOffset = nowMs - ts;
const prevOffset = peerClockOffsets.get(check.peerClockKey);
if(prevOffset === undefined){
if(peerClockOffsets.size >= maxStreams){
const oldestPeer = peerClockOffsets.keys().next().value;
if(oldestPeer !== undefined)peerClockOffsets.delete(oldestPeer);
}
peerClockOffsets.set(check.peerClockKey,sampleOffset);
}else{
peerClockOffsets.set(check.peerClockKey,Math.round(prevOffset * 0.8 + sampleOffset * 0.2));
}
}
return{ok:true};
}
function clear(){
seenNonces.clear();
streams.clear();
peerClockOffsets.clear();
}
return{preCheck,commit,clear};
}
async function encryptGroupCallPacket(bundle,params){
const c = getWebCrypto();
if(!c || !bundle || !bundle.aeadKey){
throw new Error('Encryption key unavailable');
}
const kind = params.kind === 'aud'?'aud':'sig';
const roomToken = String(params.roomToken || '');
const fromPeerId = String(params.fromPeerId || '');
const toPeerId = params.toPeerId?String(params.toPeerId):'';
const seq = Number(params.seq);
const ts = Number.isSafeInteger(params.ts)?params.ts:Date.now();
const byeFlag = Boolean(params.bye);
const iv = new Uint8Array(12);
c.getRandomValues(iv);
const aad = buildPacketAadBytes(kind,roomToken,fromPeerId,toPeerId,ts,seq,byeFlag);
const plaintextBytes = utf8Encoder.encode(JSON.stringify(params.payload ||{}));
const cipherBuf = await c.subtle.encrypt(
{name:'AES-GCM',iv,additionalData:aad,tagLength:128},
bundle.aeadKey,
plaintextBytes
);
const packed = new Uint8Array(12 + cipherBuf.byteLength);
packed.set(iv,0);
packed.set(new Uint8Array(cipherBuf),12);
const wire ={
v:2,
k:kind,
rk:roomToken,
p:fromPeerId,
t:ts,
s:seq,
d:'GC2_' + uint8ToBase64(packed)
};
if(toPeerId)wire.to = toPeerId;
if(byeFlag)wire.b = 1;
return wire;
}
async function decryptGroupCallPacket(bundle,rawWire,expectedRoomToken,replayGuard,nowMs = Date.now()){
const c = getWebCrypto();
if(!c || !bundle || !bundle.aeadKey){
return{ok:false,reason:'missing_crypto_bundle'};
}
if(!rawWire || typeof rawWire !== 'object' || rawWire.v !== 2){
return{ok:false,reason:'unsupported_version'};
}
const kind = String(rawWire.k || '');
if(kind !== 'sig' && kind !== 'aud'){
return{ok:false,reason:'invalid_kind'};
}
const roomToken = String(rawWire.rk || '');
if(!SAFE_ROOM_TOKEN_RE.test(roomToken)){
return{ok:false,reason:'invalid_room_token'};
}
if(expectedRoomToken && roomToken !== expectedRoomToken){
return{ok:false,reason:'wrong_room'};
}
const fromPeerId = String(rawWire.p || '');
if(!SAFE_PEER_ID_RE.test(fromPeerId)){
return{ok:false,reason:'invalid_sender'};
}
const toPeerId = rawWire.to !== undefined && rawWire.to !== null?String(rawWire.to):'';
if(toPeerId && !SAFE_PEER_ID_RE.test(toPeerId)){
return{ok:false,reason:'invalid_target'};
}
const ts = rawWire.t;
const seq = rawWire.s;
const byeFlag = rawWire.b === 1;
const rawData = rawWire.d;
if(typeof rawData !== 'string' || !rawData.startsWith('GC2_')|| rawData.length < 44 || rawData.length > 28672){
return{ok:false,reason:'invalid_ciphertext_envelope'};
}
const packed = base64ToUint8(rawData.slice(4));
if(packed.length < 29){
return{ok:false,reason:'ciphertext_too_short'};
}
const iv = packed.subarray(0,12);
const cipherAndTag = packed.subarray(12);
if(replayGuard){
const pre = replayGuard.preCheck(roomToken,fromPeerId,kind,seq,iv,ts,nowMs);
if(!pre.ok)return pre;
}
const aad = buildPacketAadBytes(kind,roomToken,fromPeerId,toPeerId,ts,seq,byeFlag);
let plainBuf;
try{
plainBuf = await c.subtle.decrypt(
{name:'AES-GCM',iv,additionalData:aad,tagLength:128},
bundle.aeadKey,
cipherAndTag
);
}catch(e){
return{ok:false,reason:'auth_tag_failed'};
}
let payload;
try{
payload = JSON.parse(utf8Decoder.decode(plainBuf));
}catch(e){
return{ok:false,reason:'invalid_inner_json'};
}
if(!payload || typeof payload !== 'object'){
return{ok:false,reason:'invalid_inner_payload'};
}
if(payload.from !== undefined && String(payload.from)!== fromPeerId){
return{ok:false,reason:'inner_sender_mismatch'};
}
if(replayGuard){
const committed = replayGuard.commit(roomToken,fromPeerId,kind,seq,iv,ts,nowMs);
if(!committed.ok)return committed;
}
return{
ok:true,
kind,
roomToken,
fromPeerId,
toPeerId,
ts,
seq,
bye:byeFlag,
payload
};
}
function computeRelayPlayheadStart(prevHeadSec,nowSec,frameDurationSec){
const now = Number(nowSec)|| 0;
const prev = Number(prevHeadSec)|| 0;
const dur = Math.max(0,Number(frameDurationSec)|| 0);
const underrun = prev < now + RELAY_MIN_LEAD_SEC;
const overflow = prev > now + RELAY_MAX_QUEUE_SEC;
const softCatchup = !underrun && !overflow &&(prev > now + RELAY_SOFT_CATCHUP_SEC);
const playbackRate = softCatchup?1.06:1.0;
const effectiveDur = dur / playbackRate;
const startAt =(underrun || overflow)?(now + RELAY_INITIAL_JITTER_SEC):prev;
return{
startAt,
nextHead:startAt + effectiveDur,
playbackRate,
underrun,
softCatchup,
trimmed:overflow
};
}
function sanitizeTurnIceServers(rawServers){
if(!Array.isArray(rawServers))return[];
const out =[];
for(let i = 0;i < rawServers.length;i++){
const entry = rawServers[i];
if(!entry || typeof entry !== 'object')continue;
const rawUrls = Array.isArray(entry.urls)
?entry.urls
:String(entry.urls || entry.url || '').split(/[\s,;]+/);
const seenUrl = new Set();
const cleanUrls =[];
for(let j = 0;j < rawUrls.length;j++){
const u = String(rawUrls[j]|| '').trim();
if(!u || u.length > 220)continue;
if(!/^(?:stuns?|turns?):[A-Za-z0-9._-]+(?::\d{1,5})?(?:\?transport=(?:udp|tcp))?$/i.test(u))continue;
if(/:53(?:\?|$)/i.test(u))continue;
const lk = u.toLowerCase();
if(!seenUrl.has(lk)){
seenUrl.add(lk);
cleanUrls.push(u);
}
}
if(!cleanUrls.length)continue;
const normalized ={urls:cleanUrls.length === 1?cleanUrls[0]:cleanUrls};
if(entry.username !== undefined && entry.username !== null && String(entry.username).trim()){
normalized.username = String(entry.username).trim();
}
if(entry.credential !== undefined && entry.credential !== null && String(entry.credential).trim()){
normalized.credential = String(entry.credential).trim();
}
out.push(normalized);
}
return out;
}
function computeTurnEgressBytesForCandidatePair(localCandType,remoteCandType,bytesSent,bytesReceived){
const lRelay = String(localCandType || '').toLowerCase()=== 'relay';
const rRelay = String(remoteCandType || '').toLowerCase()=== 'relay';
if(!lRelay && !rRelay)return 0;
const rx = Math.max(0,Math.floor(Number(bytesReceived)|| 0));
const tx = Math.max(0,Math.floor(Number(bytesSent)|| 0));
return(lRelay && rRelay)?(rx + tx):rx;
}
function tuneOpusLowLatencySdp(rawSdp){
if(typeof rawSdp !== 'string' || !rawSdp)return rawSdp || '';
const eol = rawSdp.includes('\r\n')?'\r\n':'\n';
const lines = rawSdp.split(/\r?\n/);
const opusPts = new Set();
let hasAudioPtimeLine = false;
let inAudioMedia = false;
for(let i = 0;i < lines.length;i++){
const trimmed = lines[i].trim();
if(/^m=audio\b/i.test(trimmed)){
inAudioMedia = true;
}else if(/^m=/i.test(trimmed)){
inAudioMedia = false;
}else if(inAudioMedia && /^a=ptime:\d+/i.test(trimmed)){
hasAudioPtimeLine = true;
}
const m = /^a=rtpmap:(\d+)\s+opus\/48000\/2/i.exec(trimmed);
if(m)opusPts.add(m[1]);
}
if(!opusPts.size)return rawSdp;
const desiredParams =[
['minptime','10'],
['useinbandfec','1'],
['usedtx','1'],
['stereo','0'],
['sprop-stereo','0'],
['cbr','0'],
['maxaveragebitrate','28000']
];
const updatedFmtpPts = new Set();
const out =[];
let injectedAudioPtime = hasAudioPtimeLine;
inAudioMedia = false;
for(let i = 0;i < lines.length;i++){
const line = lines[i];
const trimmed = line.trim();
if(inAudioMedia && /^a=ptime:\d+/i.test(trimmed)){
out.push(`a=ptime:${OPUS_TARGET_PTIME_MS}`);
injectedAudioPtime = true;
continue;
}
if(/^m=audio\b/i.test(trimmed)){
inAudioMedia = true;
}else if(/^m=/i.test(trimmed)){
inAudioMedia = false;
}
const fmtpMatch = /^a=fmtp:(\d+)\s+(.*)$/i.exec(trimmed);
if(fmtpMatch && opusPts.has(fmtpMatch[1])){
const pt = fmtpMatch[1];
updatedFmtpPts.add(pt);
const paramOrder =[];
const paramMap = new Map();
fmtpMatch[2].split(';').forEach((part)=>{
const clean = part.trim();
if(!clean)return;
const eqIdx = clean.indexOf('=');
if(eqIdx > 0){
const k = clean.slice(0,eqIdx).trim().toLowerCase();
const v = clean.slice(eqIdx + 1).trim();
if(k === 'ptime')return;
if(!paramMap.has(k))paramOrder.push(k);
paramMap.set(k,v);
}else{
const k = clean.toLowerCase();
if(!paramMap.has(k))paramOrder.push(k);
paramMap.set(k,'');
}
});
for(const[dk,dv]of desiredParams){
if(!paramMap.has(dk))paramOrder.push(dk);
paramMap.set(dk,dv);
}
const merged = paramOrder
.map((k)=>{
const v = paramMap.get(k);
return v === ''?k:`${k}=${v}`;
})
.join(';');
out.push(`a=fmtp:${pt} ${merged}`);
if(!injectedAudioPtime){
out.push(`a=ptime:${OPUS_TARGET_PTIME_MS}`);
injectedAudioPtime = true;
}
continue;
}
out.push(line);
}
if(updatedFmtpPts.size < opusPts.size){
const finalLines =[];
const defaultFmtpSuffix = desiredParams.map(([k,v])=> `${k}=${v}`).join(';');
for(let i = 0;i < out.length;i++){
finalLines.push(out[i]);
const rtpmapMatch = /^a=rtpmap:(\d+)\s+opus\/48000\/2/i.exec(out[i].trim());
if(rtpmapMatch && !updatedFmtpPts.has(rtpmapMatch[1])){
finalLines.push(`a=fmtp:${rtpmapMatch[1]} ${defaultFmtpSuffix}`);
if(!injectedAudioPtime){
finalLines.push(`a=ptime:${OPUS_TARGET_PTIME_MS}`);
injectedAudioPtime = true;
}
updatedFmtpPts.add(rtpmapMatch[1]);
}
}
return finalLines.join(eol);
}
return out.join(eol);
}
const IMA_INDEX_TABLE =[-1,-1,-1,-1,2,4,6,8,-1,-1,-1,-1,2,4,6,8];
const IMA_STEP_TABLE =[
7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,
50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,
253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,
1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,
3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,
11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,
32767
];
function downsampleFloat32ToInt16(input,inRate,outRate){
if(!input || !input.length)return new Int16Array(0);
const ratio = inRate > outRate?inRate / outRate:1;
const outLen = Math.max(1,Math.floor(input.length / ratio));
const out = new Int16Array(outLen);
let pos = 0;
for(let i = 0;i < outLen;i++){
const nextPos =(i + 1)* ratio;
let sum = 0;
let cnt = 0;
const sIdx = Math.floor(pos);
const eIdx = Math.min(input.length,Math.max(sIdx + 1,Math.floor(nextPos)));
for(let j = sIdx;j < eIdx;j++){
sum += input[j];
cnt++;
}
const avg = cnt > 0?sum / cnt:0;
const c = Math.max(-1,Math.min(1,avg));
out[i]= c < 0?Math.round(c * 32768):Math.round(c * 32767);
pos = nextPos;
}
return out;
}
function encodeImaAdpcmBytes(samples,state){
const len = samples.length;
if(!len)return new Uint8Array(0);
let predictor = Math.max(-32768,Math.min(32767,state.predictor | 0));
let stepIndex = Math.max(0,Math.min(88,state.stepIndex | 0));
const packedBytes = Math.ceil(len / 2);
const out = new Uint8Array(4 + packedBytes);
const predU = predictor < 0?predictor + 65536:predictor;
out[0]= predU & 0xff;
out[1]=(predU >> 8)& 0xff;
out[2]= stepIndex & 0xff;
out[3]= len & 1;
for(let i = 0;i < len;i++){
const sample = samples[i];
const step = IMA_STEP_TABLE[stepIndex];
let diff = sample - predictor;
let nibble = 0;
if(diff < 0){
nibble = 8;
diff = -diff;
}
let vpdiff = step >> 3;
if(diff >= step){
nibble |= 4;
diff -= step;
vpdiff += step;
}
if(diff >=(step >> 1)){
nibble |= 2;
diff -= step >> 1;
vpdiff += step >> 1;
}
if(diff >=(step >> 2)){
nibble |= 1;
vpdiff += step >> 2;
}
if(nibble & 8)predictor -= vpdiff;
else predictor += vpdiff;
if(predictor > 32767)predictor = 32767;
else if(predictor < -32768)predictor = -32768;
stepIndex += IMA_INDEX_TABLE[nibble];
if(stepIndex < 0)stepIndex = 0;
else if(stepIndex > 88)stepIndex = 88;
const bIdx = 4 +(i >> 1);
if((i & 1)=== 0)out[bIdx]= nibble & 0x0f;
else out[bIdx]|=(nibble & 0x0f)<< 4;
}
state.predictor = predictor;
state.stepIndex = stepIndex;
return out;
}
function decodeImaAdpcmBytes(bytes){
if(!bytes || bytes.length <= 4)return new Float32Array(0);
const rawPred = bytes[0]|(bytes[1]<< 8);
let predictor = rawPred >= 32768?rawPred - 65536:rawPred;
let stepIndex = Math.max(0,Math.min(88,bytes[2]));
const oddFlag = bytes[3]& 1;
const totalNibbles =(bytes.length - 4)* 2 -(oddFlag?1:0);
if(totalNibbles <= 0)return new Float32Array(0);
const out = new Float32Array(totalNibbles);
for(let i = 0;i < totalNibbles;i++){
const b = bytes[4 +(i >> 1)];
const nibble =(i & 1)=== 0?(b & 0x0f):((b >> 4)& 0x0f);
const step = IMA_STEP_TABLE[stepIndex];
let vpdiff = step >> 3;
if(nibble & 4)vpdiff += step;
if(nibble & 2)vpdiff += step >> 1;
if(nibble & 1)vpdiff += step >> 2;
if(nibble & 8)predictor -= vpdiff;
else predictor += vpdiff;
if(predictor > 32767)predictor = 32767;
else if(predictor < -32768)predictor = -32768;
stepIndex += IMA_INDEX_TABLE[nibble];
if(stepIndex < 0)stepIndex = 0;
else if(stepIndex > 88)stepIndex = 88;
out[i]= predictor / 32768;
}
return out;
}
if(typeof window === 'undefined'){
globalThis.__PeaGroupCallCryptoTestApi ={
isValidMqttSecretKey,
generateSecureRandomId,
deriveGroupCallCryptoBundle,
deriveSecretRoomTopics,
getPeerDirectTag,
createAntiReplayGuard,
encryptGroupCallPacket,
decryptGroupCallPacket,
computeRelayPlayheadStart,
computeTurnEgressBytesForCandidatePair,
sanitizeTurnIceServers,
tuneOpusLowLatencySdp,
downsampleFloat32ToInt16,
encodeImaAdpcmBytes,
decodeImaAdpcmBytes,
constants:{
SIG_MAX_SKEW_MS,
AUD_MAX_SKEW_MS,
AUDIO_RELAY_SAMPLE_RATE,
AUDIO_RELAY_FRAME_SAMPLES,
AUDIO_RELAY_PREROLL_SAMPLES,
AUDIO_RELAY_VAD_HANGOVER_MS,
SCRIPT_PROCESSOR_FALLBACK_SAMPLES,
RELAY_MIN_LEAD_SEC,
RELAY_INITIAL_JITTER_SEC,
RELAY_SOFT_CATCHUP_SEC,
RELAY_MAX_QUEUE_SEC,
WEBRTC_PLAYOUT_DELAY_HINT_SEC,
OPUS_TARGET_PTIME_MS,
ICE_RESTART_DELAY_MS,
DEFAULT_IDLE_CALL_TIMEOUT_MIN
}
};
return;
}
const pathLower = String(window.location?.pathname || '').toLowerCase();
if(/(?:outage-map|meter-form|tx-load-form)\.html$/i.test(pathLower))return;
function isNestedAppSubframe(){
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
if(pDoc &&(pDoc.getElementById('mainAppContent')|| pDoc.getElementById('leftBrowserIframe'))){
return true;
}
}catch(e){
return false;
}
return false;
}
function formatDurationClock(sec){
const total = Math.max(0,Math.floor(Number(sec)|| 0));
const hrs = Math.floor(total / 3600);
const mins = Math.floor((total % 3600)/ 60);
const secs = total % 60;
if(hrs > 0){
return `${String(hrs).padStart(2,'0')}:${String(mins).padStart(2,'0')}:${String(secs).padStart(2,'0')}`;
}
return `${String(mins).padStart(2,'0')}:${String(secs).padStart(2,'0')}`;
}
function applyTriggerButtonVisual(btn,compact,st){
if(!btn)return;
const state = st && typeof st === 'object'?st:{};
const clockTxt = state.clockTxt || '00:00';
const activeCount = Number(state.activeInCallCount || 0);
const totalCount = Number(state.totalOnline || 0);
let nextClass = '';
let nextHtml = '';
if(state.inCall){
nextClass = compact
?'bg-emerald-500 hover:bg-emerald-600 text-slate-950 px-2.5 py-1 rounded-lg text-[11px] font-extrabold shadow-sm transition flex items-center gap-1 whitespace-nowrap shrink-0 tabular-nums'
:'bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-2.5 py-1.5 rounded-xl text-xs font-extrabold transition shadow-md flex items-center gap-1.5 border border-emerald-200 whitespace-nowrap shrink-0 tabular-nums';
nextHtml = `${state.isMuted?'🔇':'🔊'} <span>ในสาย (${activeCount}) · ${clockTxt}</span>`;
}else if(state.isRinging){
nextClass = compact
?'bg-amber-400 hover:bg-amber-300 text-slate-950 px-2.5 py-1 rounded-lg text-[11px] font-extrabold shadow-md transition flex items-center gap-1 whitespace-nowrap shrink-0'
:'bg-amber-400 hover:bg-amber-300 text-slate-950 px-2.5 py-1.5 rounded-xl text-xs font-extrabold transition shadow-md flex items-center gap-1.5 border border-white whitespace-nowrap shrink-0';
nextHtml = `🔔 <span>สายเข้ากลุ่ม!</span>`;
}else if(state.isOnline){
const subText = activeCount > 0?`คุยอยู่ ${activeCount}`:`ออนไลน์ ${totalCount}`;
nextClass = compact
?'bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-sm transition flex items-center gap-1 whitespace-nowrap shrink-0 tabular-nums'
:'bg-emerald-600/95 hover:bg-emerald-500 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1.5 border border-emerald-300/60 whitespace-nowrap shrink-0 tabular-nums';
nextHtml = `🟢 <span>โทรกลุ่ม (${subText})</span>`;
}else{
nextClass = compact
?'bg-slate-700 hover:bg-slate-600 text-slate-100 border border-slate-500 px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-sm transition flex items-center gap-1 whitespace-nowrap shrink-0'
:'bg-sky-600/95 hover:bg-sky-500 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-sky-300/45 whitespace-nowrap shrink-0';
nextHtml = `📞 <span>โทรกลุ่ม</span>`;
}
if(btn.className !== nextClass)btn.className = nextClass;
if(btn.innerHTML !== nextHtml)btn.innerHTML = nextHtml;
}
if(isNestedAppSubframe()){
const delegateOpenToParent = function(){
try{
if(window.parent && typeof window.parent.openPeaGroupCallModal === 'function'){
window.parent.openPeaGroupCallModal();
}
}catch(e){}
};
window.openPeaGroupCallModal = delegateOpenToParent;
const isSubframeVisiblyHidden = function(){
if(document.hidden)return true;
try{
const fe = window.frameElement;
if(fe && fe.closest && fe.closest('.hidden'))return true;
}catch(e){}
return false;
};
const syncSubframeGroupCallButtons = function(forceRun){
if(!forceRun && isSubframeVisiblyHidden())return;
const scadaBar = document.getElementById('scadaControlToolbar');
const rightGroup = scadaBar?scadaBar.querySelector('.flex.items-center.gap-1\\.5.flex-wrap:last-child'):null;
if(rightGroup && !document.getElementById('btnScadaToolbarGroupCall')){
const btn = document.createElement('button');
btn.type = 'button';
btn.id = 'btnScadaToolbarGroupCall';
btn.onclick = delegateOpenToParent;
rightGroup.insertBefore(btn,rightGroup.firstChild);
}
let parentState = null;
try{
parentState = window.parent?window.parent.__peaGroupCallState:null;
}catch(e){}
applyTriggerButtonVisual(document.getElementById('peaGroupCallTechBtn'),false,parentState);
applyTriggerButtonVisual(document.getElementById('btnScadaToolbarGroupCall'),true,parentState);
};
syncSubframeGroupCallButtons(true);
setInterval(function(){
if(document.hidden)return;
try{if(window.frameElement && window.frameElement.closest && window.frameElement.closest('.hidden'))return;}catch(e){}
syncSubframeGroupCallButtons();
},1000);
document.addEventListener('visibilitychange',function(){
if(!document.hidden)syncSubframeGroupCallButtons(true);
});
return;
}
const MQTT_BROKERS =
(typeof window !== 'undefined' && window.PEA_SMART_GRID_CONFIG?.getPreferredMqttBrokers?.())||[
'wss://mqtt.eclipseprojects.io:443/mqtt',
'wss://broker.emqx.io:8084/mqtt',
'wss://broker.hivemq.com:8884/mqtt'
];
const RTC_CONFIG ={
iceCandidatePoolSize:4,
iceServers:[
{urls:'stun:stun.l.google.com:19302'},
{urls:'stun:stun1.l.google.com:19302'},
{urls:'stun:stun.cloudflare.com:3478'}
]
};
const TURN_CONFIG_STORAGE_KEY = 'pea_group_call_turn_config_v1';
let cachedServerTurnState ={
scopeKey:'',
fetchedAtMs:0,
statusFetchedAtMs:0,
expiresAtMs:0,
negativeExpiresAtMs:0,
sourceNodeUrl:'',
isBranchNodeSpecific:false,
turnEnabled:false,
quotaGuardTripped:false,
turnMintError:'',
provider:'',
iceServers:[],
turnStatus:null
};
let serverTurnFetchPromise = null;
let serverTurnFetchIsStatusOnly = false;
let pendingTurnRelayBytesDelta = 0;
let lastTurnUsageFlushAtMs = 0;
let workletVerifiedHealthy = false;
function readCustomTurnConfig(){
try{
const raw = localStorage.getItem(TURN_CONFIG_STORAGE_KEY);
if(!raw)return null;
const parsed = JSON.parse(raw);
const urlsRaw = String(parsed?.urls || '').trim();
if(!urlsRaw || !/^turns?:/i.test(urlsRaw))return null;
const candidate ={urls:urlsRaw};
if(parsed.username)candidate.username = String(parsed.username).trim();
if(parsed.credential)candidate.credential = String(parsed.credential).trim();
const sanitized = sanitizeTurnIceServers([candidate]);
return sanitized[0]|| null;
}catch(e){
return null;
}
}
function getEffectiveRtcConfig(){
const mergedServers =[...RTC_CONFIG.iceServers];
if(cachedServerTurnState && cachedServerTurnState.turnEnabled && !cachedServerTurnState.quotaGuardTripped &&
Array.isArray(cachedServerTurnState.iceServers)&& cachedServerTurnState.iceServers.length){
mergedServers.push(...cachedServerTurnState.iceServers);
}
const customTurn = readCustomTurnConfig();
if(customTurn){
mergedServers.push(customTurn);
}
const cleanList = sanitizeTurnIceServers(mergedServers);
return{
...RTC_CONFIG,
iceServers:cleanList.length?cleanList:RTC_CONFIG.iceServers
};
}
const HEARTBEAT_INTERVAL_MS = 4000;
const STALE_TIMEOUT_MS = 14000;
const DISCONNECT_GRACE_MS = 7500;
const HANDSHAKE_WATCHDOG_MS = 7500;
const RING_AUTO_STOP_MS = 35000;
const NICK_SESSION_KEY = 'pea_group_call_nick_v1';
const AUTO_ONLINE_SESSION_KEY = 'pea_group_call_auto_online_v1';
const ROOM_STORAGE_KEY = 'pea_group_call_room_code_v1';
const LOCAL_BC_NAME = 'pea_group_call_local_bus_v1';
const AUDIO_WORKLET_PROCESSOR_NAME = 'pea-gc-relay-capture-v1';
const AUDIO_WORKLET_SOURCE =[
'class PeaGcRelayCaptureProcessor extends AudioWorkletProcessor {',
'  constructor() {',
'    super();',
`    this._buf = new Float32Array(${AUDIO_WORKLET_CHUNK_SAMPLES});`,
'    this._idx = 0;',
'    this._active = true;',
'    this._paused = false;',
'    this.port.onmessage = (e) => {',
'      const cmd = e && e.data && e.data.cmd;',
'      if (cmd === "stop") this._active = false;',
'      else if (cmd === "pause") { this._paused = true; this._idx = 0; }',
'      else if (cmd === "resume") this._paused = false;',
'    };',
'  }',
'  process(inputs) {',
'    if (!this._active) return false;',
'    if (this._paused) return true;',
'    const input = inputs && inputs[0];',
'    const ch = input && input[0];',
'    if (!ch || !ch.length) return true;',
'    let offset = 0;',
'    while (offset < ch.length) {',
'      const space = this._buf.length - this._idx;',
'      const copyLen = Math.min(space, ch.length - offset);',
'      this._buf.set(ch.subarray(offset, offset + copyLen), this._idx);',
'      this._idx += copyLen;',
'      offset += copyLen;',
'      if (this._idx >= this._buf.length) {',
'        const out = this._buf.slice(0);',
'        this.port.postMessage(out, [out.buffer]);',
'        this._idx = 0;',
'      }',
'    }',
'    return true;',
'  }',
'}',
`registerProcessor('${AUDIO_WORKLET_PROCESSOR_NAME}', PeaGcRelayCaptureProcessor);`
].join('\n');
const ROOM_PRESETS =[
{code:'MAIN',label:'ห้องรวมสาขา'},
{code:'FAULT',label:'ชุดแก้ไฟขัดข้อง'},
{code:'SCADA',label:'ชุดสับเปลี่ยนไฟ'}
];
const myId = generateSecureRandomId('u_',9);
const isTechPage = /page2(?:\.html)?$/i.test(pathLower)|| Boolean(document.getElementById('techMainApp'));
let mqttClient = null;
let mqttBrokerIdx = 0;
let mqttConsecutiveErrors = 0;
let mqttFailoverTimer = null;
let wsClient = null;
let wsReconnectTimer = null;
let localBc = null;
let authSyncBc = null;
try{
if('BroadcastChannel' in window)localBc = new BroadcastChannel(LOCAL_BC_NAME);
}catch(e){}
try{
if('BroadcastChannel' in window)authSyncBc = new BroadcastChannel('pea_smart_grid_hyper_v4');
}catch(e){}
let isOnline = false;
let isConnectingOnline = false;
let onlineSessionEpoch = 0;
let pendingSilentOnlineToast = false;
let inCall = false;
let isJoiningCall = false;
let callJoinEpoch = 0;
let isMuted = false;
let isListenOnlyMode = false;
let isSelfSpeaking = false;
let activeConnectedBranch = '';
let activeLogicalRoomKey = '';
let activeRoomKey = '';
let activeMqttBaseTopic = '';
let activeMqttSignalTopic = '';
let activeMqttDirectTopic = '';
let activeMqttAudioTopic = '';
let activeCryptoBundle = null;
let cachedSecretKeyRaw = '';
let cachedSecretScope = '';
let cachedCryptoBundle = null;
let secretKeyFetchPromise = null;
let lastCryptoStatusError = '';
let txSigSeq = 0;
let txAudSeq = 0;
let inFlightAudioEncrypts = 0;
let txSignalChain = Promise.resolve();
let rxSignalChain = Promise.resolve();
let rejectedCryptoPacketCount = 0;
let callStartedAtMs = 0;
let callClockTimer = null;
let heartbeatTimer = null;
let ringTimer = null;
let ringAutoStopTimer = null;
let activeRingCallerName = '';
let wakeLockSentinel = null;
let sharedAudioCtx = null;
let sharedRelayOutputGain = null;
let localStream = null;
let micMonitorEpoch = 0;
let micAnalyserTimer = null;
let micAnalyserSource = null;
let audioRelayFilter = null;
let audioRelayWorkletNode = null;
let audioRelayProcessor = null;
let audioRelaySilentGain = null;
let activeCaptureEngine = 'idle';
let relayWorkletPaused = false;
let audioRelaySampleCarry =[];
let audioRelayPreRollSamples =[];
let audioRelayLastVoiceMs = 0;
let lastRoomVoiceActivityMs = 0;
let audioRelayEncState ={predictor:0,stepIndex:0};
const registeredWorkletContexts = typeof WeakSet !== 'undefined'?new WeakSet():null;
const pendingWorkletLoads = typeof WeakMap !== 'undefined'?new WeakMap():null;
let presenceSyncTimer = null;
let lastKnownLoggedIn = false;
let lastAutoSyncedUser = '';
const remoteUsers = new Map();
const peerSessions = new Map();
const peerRetryCounts = new Map();
const pendingIceQueues = new Map();
const peerTransportKind = new Map();
const peerLastRelayTotalBytes = new Map();
const remoteRelayPlayHeads = new Map();
const remoteRelayScheduledNodes = new Map();
const remoteSpeakingTimers = new Map();
const peerMaxPresenceSeq = new Map();
const antiReplayGuard = createAntiReplayGuard();
const seenMessageIds = new Set();
const seenAudioPacketIds = new Set();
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
function escHtml(str){
if(typeof window.escapeHtmlStr === 'function')return window.escapeHtmlStr(str);
return String(str??'')
.replace(/&/g,'&amp;')
.replace(/</g,'&lt;')
.replace(/>/g,'&gt;')
.replace(/"/g,'&quot;')
.replace(/'/g,'&#39;');
}
function sanitizeText(raw,maxLen = 48){
return String(raw??'')
.replace(/[\u0000-\u001F\u007F]+/g,' ')
.replace(/\s+/g,' ')
.trim()
.slice(0,maxLen);
}
function fnv1aSlug(str){
let h = 0x811c9dc5;
const s = String(str || '');
for(let i = 0;i < s.length;i++){
h ^= s.charCodeAt(i);
h = Math.imul(h,0x01000193);
}
return(h >>> 0).toString(36);
}
function isAppLoggedIn(){
return rawGet('elec_app_logged_in')=== 'true';
}
function getActiveBranchName(){
let raw = '';
if(typeof window.getCurrentUserGroup === 'function'){
raw = window.getCurrentUserGroup()|| '';
}
if(!raw)raw = rawGet('elec_app_current_group')|| rawGet('elec_last_logged_group_name')|| '';
if(typeof window.normalizePeaGroupName === 'function'){
raw = window.normalizePeaGroupName(raw)|| '';
}
const cleaned = sanitizeText(raw,40);
if(!cleaned || cleaned.toLowerCase()=== 'admin' || cleaned.toUpperCase()=== 'ALL' || cleaned === '__ADMIN_ALL__'){
return 'กฟส.บึง';
}
return cleaned
.replace(/^(กฟ[ก-ฮ]{1,2})\.\s+/,'$1.')
.replace(/^(กฟ[สฟจตอยภผกนฉ])\s+/,'$1.')
.replace(/^(กฟ[สฟจตอยภผกนฉ])(?![.\s]|[ก-ฮ]\.|$)/,'$1.')
.trim()|| 'กฟส.บึง';
}
function getCurrentRoleLabel(){
const role = String(rawGet('elec_app_current_role')|| 'user').trim().toLowerCase();
if(isTechPage)return role === 'admin'?'Admin หน้าช่าง':'ช่างหน้างาน';
return role === 'admin'?'Admin ศูนย์สั่งการ':'ศูนย์สั่งการ';
}
function getDefaultDisplayName(){
try{
const savedNick = sessionStorage.getItem(NICK_SESSION_KEY);
if(savedNick && savedNick.trim())return sanitizeText(savedNick,36);
}catch(e){}
const rawUser = sanitizeText(rawGet('elec_app_current_user')|| '',32);
if(rawUser){
const formatted = typeof window.formatTechDisplayName === 'function'
?sanitizeText(window.formatTechDisplayName(rawUser),36)
:rawUser;
if(formatted)return formatted;
}
return(isTechPage?'ช่าง-':'ศูนย์-')+ myId.slice(2,6).toUpperCase();
}
function normalizeRoomCode(rawCode){
const cleaned = sanitizeText(rawCode,28)
.replace(/[/+#?\\]+/g,'-')
.replace(/\s+/g,'-')
.toUpperCase();
return cleaned || 'MAIN';
}
function buildRoomKey(branch,roomCode){
const normBranch = sanitizeText(branch,40)|| 'กฟส.บึง';
const normCode = normalizeRoomCode(roomCode);
if(normCode.startsWith('GLOBAL:')|| normCode.startsWith('ALL-')){
const shared = normCode.replace(/^GLOBAL:/,'')|| 'HQ';
return `global__${fnv1aSlug(shared)}_${shared.replace(/[^A-Z0-9_-]/g,'').slice(0,16)}`;
}
const bSlug = fnv1aSlug(normBranch);
const rAscii = normCode.replace(/[^A-Z0-9_-]/g,'')|| fnv1aSlug(normCode);
return `b_${bSlug}__r_${rAscii.slice(0,18)}_${fnv1aSlug(normCode).slice(0,5)}`;
}
function getMasterScopeUrl(){
try{
if(typeof window.getMasterCloudApiUrl === 'function'){
const m = window.getMasterCloudApiUrl();
if(m)return normalizeMasterScope(m);
}
}catch(e){}
return normalizeMasterScope(rawGet('elec_cloud_api_url')|| '');
}
function readStoredMqttSecretKey(){
const val = String(rawGet(MQTT_SECRET_STORAGE_KEY)|| '').trim();
return isValidMqttSecretKey(val)?val:'';
}
function clearCachedCryptoState(){
activeCryptoBundle = null;
cachedCryptoBundle = null;
cachedSecretKeyRaw = '';
cachedSecretScope = '';
}
async function ensureMqttSecretKey(){
const stored = readStoredMqttSecretKey();
if(stored)return stored;
if(!isAppLoggedIn())return '';
const sessionToken = String(rawGet('elec_app_session_token')|| '').trim();
if(!sessionToken)return '';
if(secretKeyFetchPromise)return secretKeyFetchPromise;
secretKeyFetchPromise =(async()=>{
try{
let gasUrl = String(rawGet('elec_cloud_api_url')|| '').trim().split('?')[0];
if(!gasUrl && typeof window.getMasterCloudApiUrl === 'function'){
gasUrl = String(window.getMasterCloudApiUrl()|| '').trim().split('?')[0];
}
if(!gasUrl && typeof window.getActiveCloudApiUrl === 'function'){
gasUrl = String(window.getActiveCloudApiUrl()|| '').trim().split('?')[0];
}
if(!GAS_EXEC_URL_RE.test(gasUrl))return '';
const ctrl = typeof AbortController !== 'undefined'?new AbortController():null;
const timer = ctrl?setTimeout(()=> ctrl.abort(),6000):null;
try{
const resp = await fetch(`${gasUrl}?action=getUsers&_t=${Date.now()}`,{
method:'GET',
cache:'no-store',
signal:ctrl?ctrl.signal:undefined
});
if(!resp.ok)return '';
const data = await resp.json();
const fetchedKey = String(data?.mqttKey || '').trim();
if(isValidMqttSecretKey(fetchedKey)){
try{localStorage.setItem(MQTT_SECRET_STORAGE_KEY,fetchedKey);}catch(e){}
return fetchedKey;
}
}finally{
if(timer)clearTimeout(timer);
}
}catch(e){}
return '';
})().finally(()=>{
secretKeyFetchPromise = null;
});
return secretKeyFetchPromise;
}
function resolveTurnGasUrls(){
let masterUrl = '';
let activeUrl = '';
try{
if(typeof window.getMasterCloudApiUrl === 'function'){
masterUrl = String(window.getMasterCloudApiUrl()|| '').trim().split('?')[0];
}else if(window.PeaCore && typeof window.PeaCore.getMasterCloudApiUrl === 'function'){
masterUrl = String(window.PeaCore.getMasterCloudApiUrl()|| '').trim().split('?')[0];
}
}catch(e){}
try{
if(typeof window.getActiveCloudApiUrl === 'function'){
activeUrl = String(window.getActiveCloudApiUrl()|| '').trim().split('?')[0];
}else if(window.PeaCore && typeof window.PeaCore.getActiveCloudApiUrl === 'function'){
activeUrl = String(window.PeaCore.getActiveCloudApiUrl()|| '').trim().split('?')[0];
}
}catch(e){}
const fallbackStored = String(rawGet('elec_cloud_api_url')|| '').trim().split('?')[0];
if(!GAS_EXEC_URL_RE.test(masterUrl)){
masterUrl = GAS_EXEC_URL_RE.test(fallbackStored)?fallbackStored:'';
}
if(!GAS_EXEC_URL_RE.test(activeUrl)){
activeUrl = masterUrl ||(GAS_EXEC_URL_RE.test(fallbackStored)?fallbackStored:'');
}
if(!masterUrl && activeUrl)masterUrl = activeUrl;
if(!activeUrl || activeUrl === masterUrl){
try{
const branchName = getActiveBranchName();
let branchNodeUrl = '';
if(typeof window.getApiUrlForGroup === 'function'){
branchNodeUrl = String(window.getApiUrlForGroup(branchName)|| '').trim().split('?')[0];
}else if(window.PeaCore && typeof window.PeaCore.getApiUrlForGroup === 'function'){
branchNodeUrl = String(window.PeaCore.getApiUrlForGroup(branchName)|| '').trim().split('?')[0];
}
if(GAS_EXEC_URL_RE.test(branchNodeUrl))activeUrl = branchNodeUrl;
}catch(e){}
}
return{masterUrl,activeUrl};
}
function getCurrentTurnScopeKey(){
const{masterUrl,activeUrl}= resolveTurnGasUrls();
const branch = getActiveBranchName();
return `${masterUrl}|${activeUrl}|${branch}`;
}
function resetCachedServerTurnState(nextScopeKey = ''){
cachedServerTurnState ={
scopeKey:nextScopeKey,
fetchedAtMs:0,
statusFetchedAtMs:0,
expiresAtMs:0,
negativeExpiresAtMs:0,
sourceNodeUrl:'',
isBranchNodeSpecific:false,
turnEnabled:false,
quotaGuardTripped:false,
turnMintError:'',
provider:'',
iceServers:[],
turnStatus:null
};
const branchChk = typeof document !== 'undefined'?document.getElementById('peaGcTurnBranchNodeOnlyChk'):null;
if(branchChk)delete branchChk.dataset.userTouched;
const keyInp = typeof document !== 'undefined'?document.getElementById('peaGcCfTurnKeyIdInput'):null;
if(keyInp && typeof document !== 'undefined' && document.activeElement !== keyInp)keyInp.value = '';
}
async function postTurnGasAction(gasUrl,bodyPayload,timeoutMs = 5000,useKeepalive = false){
if(!GAS_EXEC_URL_RE.test(String(gasUrl || '')))return null;
const authUser = String(rawGet('elec_app_current_user')|| '').trim();
const authToken = String(rawGet('elec_app_session_token')|| '').trim();
if(!authUser || !authToken)return null;
const ctrl = typeof AbortController !== 'undefined'?new AbortController():null;
const timer = ctrl?setTimeout(()=> ctrl.abort(),timeoutMs):null;
try{
const resp = await fetch(gasUrl,{
method:'POST',
cache:'no-store',
keepalive:Boolean(useKeepalive),
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:JSON.stringify({
...bodyPayload,
authUser,
authToken,
group:getActiveBranchName()
}),
signal:ctrl?ctrl.signal:undefined
});
if(!resp.ok)return null;
return await resp.json();
}catch(e){
return null;
}finally{
if(timer)clearTimeout(timer);
}
}
function applyUpdatedRtcConfigToActivePeers(triggerRestartIfDisconnected = false){
if(!inCall || !peerSessions.size)return;
const effCfg = getEffectiveRtcConfig();
for(const[peerId,session]of peerSessions.entries()){
if(!session || !session.pc || session.pc.signalingState === 'closed')continue;
if(typeof session.pc.setConfiguration === 'function'){
try{session.pc.setConfiguration(effCfg);}catch(e){}
}
if(triggerRestartIfDisconnected && !isPeerWebRtcConnected(peerId)&& myId < peerId){
triggerPeerIceRestart(peerId).catch(()=>{});
}
}
}
async function ensureServerTurnIceServers(forceRefresh = false,statusOnly = false){
if(!isAppLoggedIn())return cachedServerTurnState;
const currentScopeKey = getCurrentTurnScopeKey();
if(cachedServerTurnState.scopeKey && cachedServerTurnState.scopeKey !== currentScopeKey){
resetCachedServerTurnState(currentScopeKey);
}
const now = Date.now();
if(!forceRefresh && cachedServerTurnState.scopeKey === currentScopeKey){
if(statusOnly){
if(cachedServerTurnState.statusFetchedAtMs > 0 &&(now - cachedServerTurnState.statusFetchedAtMs)< 25000){
return cachedServerTurnState;
}
}else{
if(cachedServerTurnState.iceServers.length > 0 && cachedServerTurnState.expiresAtMs > now){
return cachedServerTurnState;
}
if(!cachedServerTurnState.iceServers.length && cachedServerTurnState.negativeExpiresAtMs > now){
return cachedServerTurnState;
}
}
}
if(serverTurnFetchPromise && !forceRefresh && cachedServerTurnState.scopeKey === currentScopeKey){
if(statusOnly || !serverTurnFetchIsStatusOnly){
return serverTurnFetchPromise;
}
try{await serverTurnFetchPromise;}catch(e){}
if(cachedServerTurnState.scopeKey === currentScopeKey && cachedServerTurnState.iceServers.length > 0 && cachedServerTurnState.expiresAtMs > Date.now()){
return cachedServerTurnState;
}
}
serverTurnFetchIsStatusOnly = Boolean(statusOnly);
serverTurnFetchPromise =(async()=>{
const{masterUrl,activeUrl}= resolveTurnGasUrls();
const reqScopeKey = `${masterUrl}|${activeUrl}|${getActiveBranchName()}`;
if(!masterUrl && !activeUrl)return cachedServerTurnState;
let chosenRes = null;
let chosenUrl = masterUrl || activeUrl;
let isBranchSpecific = false;
if(activeUrl && masterUrl && activeUrl !== masterUrl){
const branchRes = await postTurnGasAction(activeUrl,{
action:'getGroupCallTurnIceServers',
statusOnly:Boolean(statusOnly),
forceRefresh:Boolean(forceRefresh)
},4500);
if(branchRes && branchRes.status === 'ok' && branchRes.turnStatus && branchRes.turnStatus.configured){
chosenRes = branchRes;
chosenUrl = activeUrl;
isBranchSpecific = true;
}
}
if(!chosenRes && masterUrl){
chosenRes = await postTurnGasAction(masterUrl,{
action:'getGroupCallTurnIceServers',
statusOnly:Boolean(statusOnly),
forceRefresh:Boolean(forceRefresh)
},4800);
chosenUrl = masterUrl;
}
if(chosenRes && chosenRes.status === 'ok'){
const nowDone = Date.now();
const cleanServers = sanitizeTurnIceServers(chosenRes.iceServers ||[]);
const rawTtl = Number(chosenRes.ttlSec);
const validTtlSec =(Number.isFinite(rawTtl)&& rawTtl > 0)?Math.max(300,Math.min(7200,rawTtl)):2400;
const sameScope = cachedServerTurnState.scopeKey === reqScopeKey;
const prevValidIce =(statusOnly && sameScope && cachedServerTurnState.iceServers.length > 0 && cachedServerTurnState.expiresAtMs > nowDone)
?cachedServerTurnState.iceServers
:[];
const nextIceServers = statusOnly?prevValidIce:cleanServers;
const hasUsableIce = nextIceServers.length > 0;
const guardTripped = Boolean(chosenRes.quotaGuardTripped || chosenRes.turnStatus?.quotaGuardTripped);
const mintErr = String(chosenRes.turnMintError || chosenRes.turnStatus?.turnMintError || '').trim();
const statusConfigured = Boolean(chosenRes.turnStatus?.configured && !guardTripped && !mintErr);
const hadTurnServersBefore = sameScope && cachedServerTurnState.iceServers.length > 0;
cachedServerTurnState ={
scopeKey:reqScopeKey,
fetchedAtMs:hasUsableIce?nowDone:(statusOnly && sameScope?cachedServerTurnState.fetchedAtMs:nowDone),
statusFetchedAtMs:nowDone,
expiresAtMs:hasUsableIce
?(statusOnly && sameScope?cachedServerTurnState.expiresAtMs:(nowDone + Math.min(validTtlSec,2400)* 1000))
:0,
negativeExpiresAtMs:(!statusOnly && !hasUsableIce)?(nowDone + 45000):0,
sourceNodeUrl:chosenUrl,
isBranchNodeSpecific:isBranchSpecific,
turnEnabled:statusOnly?Boolean(chosenRes.turnEnabled && statusConfigured):Boolean(chosenRes.turnEnabled && hasUsableIce && !guardTripped),
quotaGuardTripped:guardTripped,
turnMintError:mintErr,
provider:String(chosenRes.provider || chosenRes.turnStatus?.mode || ''),
iceServers:guardTripped?[]:nextIceServers,
turnStatus:chosenRes.turnStatus || null
};
if(!statusOnly && hasUsableIce && !hadTurnServersBefore && inCall){
applyUpdatedRtcConfigToActivePeers(true);
}
try{refreshPeaGcTurnUiBadge();}catch(e){}
}
return cachedServerTurnState;
})().finally(()=>{
serverTurnFetchPromise = null;
serverTurnFetchIsStatusOnly = false;
});
return serverTurnFetchPromise;
}
async function flushPendingTurnRelayUsage(forceNow = false){
const delta = Math.floor(pendingTurnRelayBytesDelta);
const minThreshold = forceNow?1024:262144;
if(delta < minThreshold)return;
if(!forceNow &&(Date.now()- lastTurnUsageFlushAtMs)< 22000)return;
const targetUrl = cachedServerTurnState.sourceNodeUrl || resolveTurnGasUrls().masterUrl;
if(!targetUrl)return;
pendingTurnRelayBytesDelta = Math.max(0,pendingTurnRelayBytesDelta - delta);
lastTurnUsageFlushAtMs = Date.now();
const res = await postTurnGasAction(targetUrl,{
action:'reportGroupCallTurnUsage',
relayBytesDelta:delta
},4000,Boolean(forceNow));
if(!res || res.status !== 'ok'){
pendingTurnRelayBytesDelta += delta;
return;
}
if(res.turnStatus){
cachedServerTurnState.turnStatus = res.turnStatus;
if(res.turnStatus.quotaGuardTripped){
cachedServerTurnState.quotaGuardTripped = true;
cachedServerTurnState.turnEnabled = false;
cachedServerTurnState.iceServers =[];
cachedServerTurnState.expiresAtMs = 0;
}
try{refreshPeaGcTurnUiBadge();}catch(e){}
}
}
async function getOrDeriveCryptoBundle(secretKey){
const cleanSecret = String(secretKey || '').trim();
const scope = getMasterScopeUrl();
if(cachedCryptoBundle && cachedSecretKeyRaw === cleanSecret && cachedSecretScope === scope){
return cachedCryptoBundle;
}
const bundle = await deriveGroupCallCryptoBundle(cleanSecret,scope);
cachedSecretKeyRaw = cleanSecret;
cachedSecretScope = scope;
cachedCryptoBundle = bundle;
return bundle;
}
function markAndCheckDuplicateMsgId(mid){
const clean = String(mid || '').trim();
if(!clean)return false;
if(seenMessageIds.has(clean))return true;
seenMessageIds.add(clean);
if(seenMessageIds.size > 600){
const first = seenMessageIds.values().next().value;
if(first !== undefined)seenMessageIds.delete(first);
}
return false;
}
function markAndCheckDuplicateAudioId(mid){
const clean = String(mid || '').trim();
if(!clean)return false;
if(seenAudioPacketIds.has(clean))return true;
seenAudioPacketIds.add(clean);
if(seenAudioPacketIds.size > 360){
const first = seenAudioPacketIds.values().next().value;
if(first !== undefined)seenAudioPacketIds.delete(first);
}
return false;
}
function makeMessageId(){
return generateSecureRandomId('m_',7);
}
function notifyToast(msg){
if(typeof window.showToast === 'function'){
window.showToast(msg);
}
}
function ensureRemoteAudioContainer(){
if(typeof document === 'undefined' || !document.body)return null;
let audWrap = document.getElementById('peaGroupCallRemoteAudios');
if(!audWrap){
audWrap = document.createElement('div');
audWrap.id = 'peaGroupCallRemoteAudios';
audWrap.className = 'fixed left-0 top-0 w-0 h-0 opacity-0 pointer-events-none overflow-hidden';
audWrap.setAttribute?.('aria-hidden','true');
document.body.appendChild(audWrap);
}
return audWrap;
}
function configureRemoteAudioElement(aud){
if(!aud)return aud;
aud.autoplay = true;
aud.playsInline = true;
aud.muted = false;
aud.volume = 1.0;
try{
if('preservesPitch' in aud)aud.preservesPitch = false;
else if('webkitPreservesPitch' in aud)aud.webkitPreservesPitch = false;
}catch(e){}
aud.setAttribute?.('playsinline','');
aud.setAttribute?.('webkit-playsinline','');
aud.setAttribute?.('autoplay','');
return aud;
}
function blessIdleAudioElementWithGesture(aud){
if(!aud || aud.__peaBlessed || aud.__peaBlessing || aud.srcObject)return;
aud.__peaBlessing = true;
try{
aud.muted = false;
aud.volume = 0.001;
aud.src = SILENT_UNLOCK_WAV_URI;
const p = aud.play?.();
if(p && typeof p.then === 'function'){
p.then(()=>{
aud.__peaBlessed = true;
aud.__peaBlessing = false;
if(!aud.srcObject){
try{aud.pause?.();}catch(e){}
try{aud.removeAttribute?.('src');aud.load?.();}catch(e){}
}
aud.volume = 1.0;
}).catch(()=>{
aud.__peaBlessing = false;
if(!aud.srcObject){
try{aud.removeAttribute?.('src');}catch(e){}
}
aud.volume = 1.0;
});
}else{
aud.__peaBlessing = false;
aud.volume = 1.0;
}
}catch(e){
aud.__peaBlessing = false;
aud.volume = 1.0;
}
}
function ensureRemoteAudioPool(poolSize = 4,blessNow = false){
const container = ensureRemoteAudioContainer();
if(!container || typeof document.createElement !== 'function')return container;
try{
const idleList = container.querySelectorAll
?Array.from(container.querySelectorAll('audio[data-pea-pool="1"]'))
:[];
while(idleList.length < poolSize){
const aud = configureRemoteAudioElement(document.createElement('audio'));
aud.setAttribute?.('data-pea-pool','1');
container.appendChild(aud);
idleList.push(aud);
}
if(blessNow){
idleList.forEach(blessIdleAudioElementWithGesture);
}
}catch(e){}
return container;
}
function acquireRemoteAudioElementForPeer(peerId){
const container = ensureRemoteAudioPool(4,false);
if(!container)return null;
const audioId = 'peaGcRemoteAudio_' + String(peerId).replace(/[^a-zA-Z0-9_-]/g,'_');
let audioEl = document.getElementById(audioId);
if(audioEl)return configureRemoteAudioElement(audioEl);
let pooled = null;
try{
const candidates = container.querySelectorAll
?Array.from(container.querySelectorAll('audio[data-pea-pool="1"]'))
:[];
pooled = candidates.find((el)=> el.__peaBlessed)|| candidates[0]|| null;
}catch(e){}
if(pooled){
pooled.removeAttribute?.('data-pea-pool');
try{
if(!pooled.srcObject && pooled.getAttribute?.('src')){
pooled.pause?.();
pooled.removeAttribute('src');
}
}catch(e){}
pooled.id = audioId;
audioEl = configureRemoteAudioElement(pooled);
ensureRemoteAudioPool(4,false);
return audioEl;
}
audioEl = configureRemoteAudioElement(document.createElement('audio'));
audioEl.id = audioId;
container.appendChild(audioEl);
return audioEl;
}
function getSharedOutputGainNode(ctx){
if(!ctx || typeof ctx.createGain !== 'function')return null;
if(!sharedRelayOutputGain || sharedRelayOutputGain.__peaCtx !== ctx){
sharedRelayOutputGain = ctx.createGain();
sharedRelayOutputGain.gain.value = 1.35;
sharedRelayOutputGain.__peaCtx = ctx;
sharedRelayOutputGain.connect(ctx.destination);
}
return sharedRelayOutputGain;
}
function primeAudioContextHardware(ctx){
if(!ctx || ctx.state !== 'running' || ctx.__peaHwPrimed)return;
try{
const buf = ctx.createBuffer(1,1,ctx.sampleRate || 48000);
const src = ctx.createBufferSource();
src.buffer = buf;
src.connect(ctx.destination);
src.start(0);
ctx.__peaHwPrimed = true;
}catch(e){}
}
function resumePausedRemoteAudios(fromUserGesture = false){
const container = ensureRemoteAudioPool(4,fromUserGesture);
if(!container)return;
try{
const list = container.querySelectorAll?container.querySelectorAll('audio'):container.children;
Array.from(list ||[]).forEach((aud)=>{
if(!aud || aud.getAttribute?.('data-pea-pool')=== '1')return;
if(!aud.srcObject || typeof aud.play !== 'function')return;
const peerAttr = aud.getAttribute?.('data-peer-id')|| '';
const session = peerAttr?peerSessions.get(peerAttr):null;
if(aud.muted && fromUserGesture){
aud.muted = false;
aud.volume = 1.0;
const p = aud.play();
if(p && typeof p.then === 'function'){
p.then(()=>{
if(session && !aud.muted && !aud.paused){
detachWebRtcWebAudioFallback(session);
schedulePresenceSync();
}
}).catch(()=>{
aud.muted = true;
aud.play().catch(()=>{});
if(session && session.remoteStream){
attachWebRtcWebAudioFallback(session,session.remoteStream);
}
});
}
}else if(aud.paused){
const p = aud.play();
if(p && typeof p.then === 'function'){
p.then(()=>{
if(session && !aud.muted && !aud.paused){
detachWebRtcWebAudioFallback(session);
schedulePresenceSync();
}
}).catch(()=>{
aud.muted = true;
aud.play().catch(()=>{});
if(session && session.remoteStream){
attachWebRtcWebAudioFallback(session,session.remoteStream);
}
});
}
}
});
}catch(e){}
}
function ensureCaptureWorkletModule(ctx){
if(
!ctx ||
!ctx.audioWorklet ||
typeof ctx.audioWorklet.addModule !== 'function' ||
typeof AudioWorkletNode === 'undefined' ||
typeof Blob === 'undefined' ||
typeof URL === 'undefined' ||
typeof URL.createObjectURL !== 'function'
){
return Promise.resolve(false);
}
if(registeredWorkletContexts && registeredWorkletContexts.has(ctx)){
return Promise.resolve(true);
}
if(pendingWorkletLoads && pendingWorkletLoads.has(ctx)){
return pendingWorkletLoads.get(ctx);
}
const loadPromise =(async()=>{
let blobUrl = '';
try{
const blob = new Blob([AUDIO_WORKLET_SOURCE],{type:'application/javascript'});
blobUrl = URL.createObjectURL(blob);
await ctx.audioWorklet.addModule(blobUrl);
if(registeredWorkletContexts)registeredWorkletContexts.add(ctx);
return true;
}catch(e){
return false;
}finally{
if(blobUrl && typeof URL.revokeObjectURL === 'function'){
try{URL.revokeObjectURL(blobUrl);}catch(e){}
}
if(pendingWorkletLoads)pendingWorkletLoads.delete(ctx);
}
})();
if(pendingWorkletLoads)pendingWorkletLoads.set(ctx,loadPromise);
return loadPromise;
}
function ensureAudioContextUnlocked(fromUserGesture = false){
resumePausedRemoteAudios(fromUserGesture);
try{
const Ctx = window.AudioContext || window.webkitAudioContext;
if(!Ctx)return null;
if(!sharedAudioCtx || sharedAudioCtx.state === 'closed'){
try{
sharedAudioCtx = new Ctx({latencyHint:'interactive'});
}catch(e){
sharedAudioCtx = new Ctx();
}
sharedRelayOutputGain = null;
try{
sharedAudioCtx.onstatechange =()=>{
if(
sharedAudioCtx &&
sharedAudioCtx.state !== 'running' &&
sharedAudioCtx.state !== 'closed' &&
(inCall || isJoiningCall || ringTimer)
){
sharedAudioCtx.resume?.().then(()=>{
primeAudioContextHardware(sharedAudioCtx);
}).catch(()=>{});
}
};
}catch(e){}
ensureCaptureWorkletModule(sharedAudioCtx).catch(()=>{});
}
if(sharedAudioCtx.state !== 'running'){
const p = sharedAudioCtx.resume?.();
if(p && typeof p.then === 'function'){
p.then(()=>{
primeAudioContextHardware(sharedAudioCtx);
}).catch(()=>{});
}
}else if(fromUserGesture){
primeAudioContextHardware(sharedAudioCtx);
}
return sharedAudioCtx;
}catch(e){
return null;
}
}
function playRingChime(){
const ctx = sharedAudioCtx;
if(!ctx || ctx.state !== 'running')return;
try{
const now = ctx.currentTime;
[659.25,880,1046.5].forEach((freq,idx)=>{
const osc = ctx.createOscillator();
const gain = ctx.createGain();
osc.type = 'sine';
osc.frequency.value = freq;
const t0 = now + idx * 0.14;
gain.gain.setValueAtTime(0.075,t0);
gain.gain.exponentialRampToValueAtTime(0.001,t0 + 0.28);
osc.connect(gain);
gain.connect(ctx.destination);
osc.start(t0);
osc.stop(t0 + 0.3);
});
}catch(e){}
try{
if(navigator.userActivation?.hasBeenActive && typeof navigator.vibrate === 'function'){
navigator.vibrate([160,90,160]);
}
}catch(e){}
}
function playSoftCallTone(isJoin){
const ctx = sharedAudioCtx;
if(!ctx || ctx.state !== 'running')return;
try{
const now = ctx.currentTime;
const freqs = isJoin?[523.25,783.99]:[659.25,440];
freqs.forEach((f,i)=>{
const osc = ctx.createOscillator();
const gain = ctx.createGain();
osc.type = 'triangle';
osc.frequency.value = f;
const t0 = now + i * 0.09;
gain.gain.setValueAtTime(0.05,t0);
gain.gain.exponentialRampToValueAtTime(0.001,t0 + 0.14);
osc.connect(gain);
gain.connect(ctx.destination);
osc.start(t0);
osc.stop(t0 + 0.16);
});
}catch(e){}
}
function startIncomingRing(callerName,callerRole){
if(!isOnline || inCall)return;
activeRingCallerName = sanitizeText(callerName || 'สมาชิกในกลุ่ม',36);
const roleSuffix = callerRole?` (${sanitizeText(callerRole,24)})`:'';
const label = `${activeRingCallerName}${roleSuffix} เรียกโทรกลุ่ม!`;
const modalRingTxt = document.getElementById('peaGcModalRingText');
const floatRingTxt = document.getElementById('peaGcGlobalRingText');
if(modalRingTxt)modalRingTxt.textContent = label;
if(floatRingTxt)floatRingTxt.textContent = label;
document.getElementById('peaGcModalRingBox')?.classList.remove('hidden');
const modalOpen = !document.getElementById('peaGroupCallModal')?.classList.contains('hidden');
if(!modalOpen){
document.getElementById('peaGroupCallRingBanner')?.classList.remove('hidden');
}
stopRingSoundOnly();
playRingChime();
ringTimer = setInterval(playRingChime,2300);
ringAutoStopTimer = setTimeout(stopIncomingRingAll,RING_AUTO_STOP_MS);
updateAllTriggerButtonsUI();
}
function stopRingSoundOnly(){
if(ringTimer){
clearInterval(ringTimer);
ringTimer = null;
}
if(ringAutoStopTimer){
clearTimeout(ringAutoStopTimer);
ringAutoStopTimer = null;
}
}
function stopIncomingRingAll(){
activeRingCallerName = '';
stopRingSoundOnly();
document.getElementById('peaGcModalRingBox')?.classList.add('hidden');
document.getElementById('peaGroupCallRingBanner')?.classList.add('hidden');
updateAllTriggerButtonsUI();
}
function getCurrentNameValue(){
const inp = document.getElementById('peaGcNameInput');
const val = sanitizeText(inp?inp.value:'',36);
return val || getDefaultDisplayName();
}
function getCurrentRoomInputValue(){
const inp = document.getElementById('peaGcRoomInput');
return normalizeRoomCode(inp?inp.value:(localStorage.getItem(ROOM_STORAGE_KEY)|| 'MAIN'));
}
function buildSelfPresenceFields(extra ={}){
return{
name:getCurrentNameValue(),
roleLabel:getCurrentRoleLabel(),
branch:activeConnectedBranch || getActiveBranchName(),
inCall,
muted:isMuted || isListenOnlyMode,
listenOnly:Boolean(inCall && isListenOnlyMode),
speaking:Boolean(inCall && !isMuted && !isListenOnlyMode && isSelfSpeaking),
rtcOk:inCall?getVerifiedPlayingWebRtcPeerIds():[],
...extra
};
}
const GROUP_CALL_MQTT_CONSUMER_ID = 'group-call';
function getSharedMqttBus(){
const bus = window.PeaCore && window.PeaCore.mqttBus;
if(bus && typeof bus.upsertConsumer === 'function' && typeof bus.removeConsumer === 'function' && typeof bus.publish === 'function'){
return bus;
}
return null;
}
function captureActiveTransportSnapshot(){
return{
sessionEpoch:onlineSessionEpoch,
ws:wsClient,
mqttBus:getSharedMqttBus(),
mqtt:mqttClient,
bc:localBc,
cryptoBundle:activeCryptoBundle,
roomToken:activeRoomKey,
mqttBaseTopic:activeMqttBaseTopic,
mqttSignalTopic:activeMqttSignalTopic,
mqttAudioTopic:activeMqttAudioTopic
};
}
function closeSnapshotSockets(snap){
if(!snap)return;
if(snap.ws){
try{snap.ws.close();}catch(e){}
}
if(snap.mqttBus && snap.sessionEpoch === onlineSessionEpoch && !isOnline && !isConnectingOnline){
try{snap.mqttBus.removeConsumer(GROUP_CALL_MQTT_CONSUMER_ID);}catch(e){}
}
if(snap.mqtt){
try{snap.mqtt.end(true);}catch(e){}
}
}
function transmitRawWirePacket(wirePkt,targetPeerId,directMqttTopic,snap){
if(!wirePkt || !snap || !snap.roomToken)return;
const rawJson = JSON.stringify(wirePkt);
if(snap.ws && snap.ws.readyState === WebSocket.OPEN){
try{
snap.ws.send(rawJson);
}catch(e){}
}
let destTopic = '';
if(wirePkt.k === 'aud'){
destTopic = snap.mqttAudioTopic || '';
}else if(targetPeerId && directMqttTopic){
destTopic = directMqttTopic;
}else{
destTopic = snap.mqttSignalTopic || '';
}
if(destTopic){
if(snap.mqttBus){
if(typeof snap.mqttBus.isConnected !== 'function' || snap.mqttBus.isConnected()){
try{snap.mqttBus.publish(destTopic,rawJson,{qos:0});}catch(e){}
}
}else if(snap.mqtt && snap.mqtt.connected){
try{snap.mqtt.publish(destTopic,rawJson,{qos:0});}catch(e){}
}
}
if(snap.bc){
try{
snap.bc.postMessage(wirePkt);
}catch(e){}
}
}
function queueEncryptedSignalSend(innerPayload,targetPeerId = '',isBye = false,transportSnapshot = null){
const snap = transportSnapshot || captureActiveTransportSnapshot();
if(!snap || !snap.roomToken || !snap.cryptoBundle){
return Promise.resolve(false);
}
if(innerPayload && innerPayload.mid){
markAndCheckDuplicateMsgId(innerPayload.mid);
}
const seq = ++txSigSeq;
const ts = Date.now();
txSignalChain = txSignalChain.then(async()=>{
const wirePkt = await encryptGroupCallPacket(snap.cryptoBundle,{
kind:'sig',
roomToken:snap.roomToken,
fromPeerId:myId,
toPeerId:targetPeerId,
seq,
ts,
bye:isBye,
payload:innerPayload
});
let directMqttTopic = '';
if(targetPeerId && snap.mqttBaseTopic){
const peerTag = await getPeerDirectTag(snap.cryptoBundle,snap.roomToken,targetPeerId);
directMqttTopic = `${snap.mqttBaseTopic}/d/${peerTag}`;
}
transmitRawWirePacket(wirePkt,targetPeerId,directMqttTopic,snap);
return true;
}).catch(()=> false);
return txSignalChain;
}
function publishRoomSignal(type,extra ={}){
if(!activeRoomKey || !activeCryptoBundle)return;
const inner ={
mid:makeMessageId(),
type,
from:myId,
...buildSelfPresenceFields(extra)
};
queueEncryptedSignalSend(inner,'',type === 'offline');
}
function schedulePresenceSync(){
if(presenceSyncTimer)return;
presenceSyncTimer = setTimeout(()=>{
presenceSyncTimer = null;
if(isOnline && activeRoomKey && activeCryptoBundle){
publishRoomSignal('presence');
}
},220);
}
function publishDirectPeerSignal(targetPeerId,type,extra ={}){
if(!activeRoomKey || !activeCryptoBundle || !targetPeerId)return;
const inner ={
mid:makeMessageId(),
type,
from:myId,
to:targetPeerId,
...extra
};
queueEncryptedSignalSend(inner,targetPeerId,false);
}
function connectSameOriginWsHub(){
if(window.PEA_ENABLE_SAME_ORIGIN_WS_HUB !== true)return;
if((!isOnline && !isConnectingOnline)|| !activeRoomKey || !activeCryptoBundle)return;
if(wsReconnectTimer){
clearTimeout(wsReconnectTimer);
wsReconnectTimer = null;
}
if(!/^https?:$/i.test(window.location.protocol))return;
try{
const wsProto = window.location.protocol === 'https:'?'wss:':'ws:';
const wsUrl = `${wsProto}//${window.location.host}/ws/group-call`;
const sock = new WebSocket(wsUrl);
wsClient = sock;
sock.onopen =()=>{
if(wsClient !== sock ||(!isOnline && !isConnectingOnline)|| !activeCryptoBundle){
try{sock.close();}catch(e){}
return;
}
if(isConnectingOnline){
finalizeOnlineConnectedState();
}else{
publishRoomSignal('hello');
}
};
sock.onmessage =(ev)=>{
if(wsClient !== sock ||(!isOnline && !isConnectingOnline))return;
try{
const parsed = JSON.parse(String(ev.data || '{}'));
handleRawIncomingPacket(parsed);
}catch(e){}
};
sock.onerror =()=>{};
sock.onclose =()=>{
if(wsClient === sock)wsClient = null;
if(isOnline && activeRoomKey && activeCryptoBundle){
wsReconnectTimer = setTimeout(()=>{
if(isOnline && activeCryptoBundle)connectSameOriginWsHub();
},5000);
}
};
}catch(e){}
}
function disconnectTransports(sendBye){
if(wsReconnectTimer){
clearTimeout(wsReconnectTimer);
wsReconnectTimer = null;
}
if(mqttFailoverTimer){
clearTimeout(mqttFailoverTimer);
mqttFailoverTimer = null;
}
const closingSnap = captureActiveTransportSnapshot();
wsClient = null;
mqttClient = null;
if(sendBye && closingSnap.roomToken && closingSnap.cryptoBundle){
let closed = false;
const safeCloseOnce =()=>{
if(closed)return;
closed = true;
closeSnapshotSockets(closingSnap);
};
const fallbackCloseTimer = setTimeout(safeCloseOnce,600);
queueEncryptedSignalSend(
{mid:makeMessageId(),type:'offline',from:myId},
'',
true,
closingSnap
).finally(()=>{
clearTimeout(fallbackCloseTimer);
safeCloseOnce();
});
}else{
closeSnapshotSockets(closingSnap);
}
}
if(localBc){
localBc.onmessage =(ev)=>{
if(!isOnline && !isConnectingOnline)return;
handleRawIncomingPacket(ev.data);
};
}
function upsertRemoteMember(raw){
if(!raw || !raw.id || raw.id === myId)return;
const prev = remoteUsers.get(raw.id);
const memberInCall = Boolean(raw.inCall);
let rtcOkList =[];
if(memberInCall){
if(Array.isArray(raw.rtcOk)){
rtcOkList = raw.rtcOk.slice(0,24).map((x)=> String(x || '')).filter(Boolean);
}else if(prev && Array.isArray(prev.rtcOk)){
rtcOkList = prev.rtcOk;
}
}
remoteUsers.set(raw.id,{
id:String(raw.id),
name:sanitizeText(raw.name || raw.id,36)|| 'ผู้ใช้งาน',
roleLabel:sanitizeText(raw.roleLabel || '',24),
branch:sanitizeText(raw.branch || '',32),
inCall:memberInCall,
muted:memberInCall?Boolean(raw.muted):false,
listenOnly:memberInCall?Boolean(raw.listenOnly):false,
speaking:Boolean(memberInCall && !raw.muted && !raw.listenOnly && raw.speaking),
rtcOk:rtcOkList,
lastSeen:Date.now()
});
}
function isPeerWebRtcConnected(peerId){
const session = peerSessions.get(peerId);
if(!session || !session.pc)return false;
const cs = session.pc.connectionState || '';
const ics = session.pc.iceConnectionState || '';
return cs === 'connected' || ics === 'connected' || ics === 'completed';
}
function isPeerWebRtcAudioPlaying(peerId){
if(!isPeerWebRtcConnected(peerId))return false;
const session = peerSessions.get(peerId);
if(!session || !session.rtcAudioVerified)return false;
const audioId = 'peaGcRemoteAudio_' + String(peerId).replace(/[^a-zA-Z0-9_-]/g,'_');
const audioEl = document.getElementById(audioId);
const nativeUnmutedPlaying = Boolean(audioEl && !audioEl.paused && !audioEl.muted);
const webAudioBridgePlaying = Boolean(
session.webRtcCtxSource &&
sharedAudioCtx &&
sharedAudioCtx.state === 'running' &&
(!audioEl || !audioEl.paused)
);
if(!nativeUnmutedPlaying && !webAudioBridgePlaying)return false;
const stream =(audioEl && audioEl.srcObject)|| session.remoteStream || null;
if(stream && typeof stream.getAudioTracks === 'function'){
const tracks = stream.getAudioTracks();
if(tracks.length > 0){
return tracks.some((t)=> t.readyState !== 'ended' && !t.muted);
}
}
return false;
}
function getVerifiedPlayingWebRtcPeerIds(){
if(!inCall || !isOnline)return[];
const readyIds =[];
for(const[peerId,member]of remoteUsers.entries()){
if(member.inCall && isPeerWebRtcAudioPlaying(peerId)){
readyIds.push(peerId);
}
}
return readyIds;
}
function doesAnyInCallPeerNeedRelay(){
if(!inCall || !isOnline || isMuted || isListenOnlyMode)return false;
let sawInCallPeer = false;
for(const[peerId,member]of remoteUsers.entries()){
if(!member.inCall)continue;
sawInCallPeer = true;
const peerConfirmedHearingMe = Array.isArray(member.rtcOk)&& member.rtcOk.includes(myId);
if(!isPeerWebRtcConnected(peerId)|| !peerConfirmedHearingMe){
return true;
}
}
if(!sawInCallPeer && remoteUsers.size > 0 && callStartedAtMs > 0 &&(Date.now()- callStartedAtMs)< 4500){
return true;
}
return false;
}
function stopScheduledRelayNodesForPeer(peerId){
const list = remoteRelayScheduledNodes.get(peerId);
if(list && list.length){
for(let i = 0;i < list.length;i++){
try{list[i].node.stop(0);}catch(e){}
try{list[i].node.disconnect();}catch(e){}
}
}
remoteRelayScheduledNodes.delete(peerId);
}
function clearAllScheduledRelayNodes(){
for(const peerId of Array.from(remoteRelayScheduledNodes.keys())){
stopScheduledRelayNodesForPeer(peerId);
}
remoteRelayPlayHeads.clear();
}
function syncRelayWorkletPauseState(){
const wantPause = !inCall || isMuted || isListenOnlyMode || !doesAnyInCallPeerNeedRelay();
const canPauseNow = Boolean(!audioRelayWorkletNode || workletVerifiedHealthy);
const shouldPause = Boolean(wantPause && canPauseNow);
if(shouldPause === relayWorkletPaused)return;
relayWorkletPaused = shouldPause;
if(audioRelayWorkletNode && audioRelayWorkletNode.port){
try{
audioRelayWorkletNode.port.postMessage({cmd:shouldPause?'pause':'resume'});
}catch(e){}
}
if(shouldPause){
if(audioRelaySampleCarry.length)audioRelaySampleCarry =[];
if(audioRelayPreRollSamples.length)audioRelayPreRollSamples =[];
}
}
function publishAudioRelayFrame(pcmBase64,sampleRate){
if(!inCall || !activeRoomKey || !activeCryptoBundle || !pcmBase64)return;
if(inFlightAudioEncrypts >= 10)return;
const snap = captureActiveTransportSnapshot();
if(!snap || !snap.roomToken || !snap.cryptoBundle)return;
const inner ={
mid:makeMessageId(),
type:'audio',
from:myId,
sr:sampleRate || AUDIO_RELAY_SAMPLE_RATE,
pcm:pcmBase64
};
markAndCheckDuplicateAudioId(inner.mid);
const seq = ++txAudSeq;
const ts = Date.now();
inFlightAudioEncrypts++;
encryptGroupCallPacket(snap.cryptoBundle,{
kind:'aud',
roomToken:snap.roomToken,
fromPeerId:myId,
toPeerId:'',
seq,
ts,
bye:false,
payload:inner
}).then((wirePkt)=>{
transmitRawWirePacket(wirePkt,'','',snap);
}).catch(()=>{}).finally(()=>{
inFlightAudioEncrypts = Math.max(0,inFlightAudioEncrypts - 1);
});
}
function playIncomingAudioRelayPacket(data){
if(!inCall || !isOnline || !data || data.from === myId)return;
if(typeof data.pcm !== 'string' || !data.pcm || data.pcm.length > 16384)return;
if(markAndCheckDuplicateAudioId(data.mid))return;
const peerId = String(data.from || '');
if(!peerId)return;
if(isPeerWebRtcAudioPlaying(peerId))return;
lastRoomVoiceActivityMs = Date.now();
let member = remoteUsers.get(peerId);
if(!member){
upsertRemoteMember({id:peerId,name:data.name || peerId,inCall:true});
member = remoteUsers.get(peerId);
}
if(member){
member.inCall = true;
member.lastSeen = Date.now();
if(!member.speaking && !member.muted && !member.listenOnly){
member.speaking = true;
renderGroupCallUI();
}
const prevTimer = remoteSpeakingTimers.get(peerId);
if(prevTimer)clearTimeout(prevTimer);
remoteSpeakingTimers.set(peerId,setTimeout(()=>{
remoteSpeakingTimers.delete(peerId);
const m = remoteUsers.get(peerId);
if(m && m.speaking){
m.speaking = false;
renderGroupCallUI();
}
},420));
}
const ctx = ensureAudioContextUnlocked(false);
if(!ctx || typeof ctx.createBuffer !== 'function' || typeof ctx.createBufferSource !== 'function')return;
try{
const bytes = base64ToUint8(data.pcm);
const samples = decodeImaAdpcmBytes(bytes);
if(!samples.length)return;
const sr = Math.max(8000,Math.min(24000,Number(data.sr)|| AUDIO_RELAY_SAMPLE_RATE));
const audioBuf = ctx.createBuffer(1,samples.length,sr);
audioBuf.getChannelData(0).set(samples);
const outGain = getSharedOutputGainNode(ctx);
const now = ctx.currentTime;
const prevHead = remoteRelayPlayHeads.get(peerId)|| 0;
const sched = computeRelayPlayheadStart(prevHead,now,audioBuf.duration);
let activeQueue = remoteRelayScheduledNodes.get(peerId);
if(!activeQueue){
activeQueue =[];
remoteRelayScheduledNodes.set(peerId,activeQueue);
}else if(activeQueue.length){
const kept =[];
for(let i = 0;i < activeQueue.length;i++){
const entry = activeQueue[i];
if(entry.endAt <= now)continue;
if(sched.trimmed && entry.endAt > sched.startAt + 0.005){
try{entry.node.stop(sched.startAt);}catch(e){
try{entry.node.disconnect();}catch(_){}
}
continue;
}
kept.push(entry);
}
activeQueue = kept;
remoteRelayScheduledNodes.set(peerId,activeQueue);
}
const srcNode = ctx.createBufferSource();
srcNode.buffer = audioBuf;
if(sched.playbackRate && sched.playbackRate !== 1 && srcNode.playbackRate){
try{srcNode.playbackRate.value = sched.playbackRate;}catch(e){}
}
srcNode.connect(outGain || ctx.destination);
srcNode.start(sched.startAt);
activeQueue.push({node:srcNode,endAt:sched.nextHead});
remoteRelayPlayHeads.set(peerId,sched.nextHead);
}catch(e){}
}
function reconcileActiveCallMesh(){
if(!inCall || !isOnline)return;
for(const[peerId,member]of remoteUsers.entries()){
if(!member.inCall)continue;
const existing = peerSessions.get(peerId);
const connState = existing?.pc?.connectionState || '';
const iceState = existing?.pc?.iceConnectionState || '';
const needsFreshSession = !existing || connState === 'closed' || connState === 'failed' || iceState === 'failed';
if(needsFreshSession && myId < peerId){
initiateOfferToPeer(peerId).catch(()=>{});
}
}
}
function handleRawIncomingPacket(rawWire){
if((!isOnline && !isConnectingOnline)|| !activeRoomKey || !activeCryptoBundle)return;
if(!rawWire || typeof rawWire !== 'object')return;
if(rawWire.v !== 2){
rejectedCryptoPacketCount++;
return;
}
if(rawWire.p === myId)return;
if(rawWire.rk !== activeRoomKey)return;
if(rawWire.to && rawWire.to !== myId)return;
const bundleSnap = activeCryptoBundle;
const roomSnap = activeRoomKey;
if(rawWire.k === 'aud'){
if(!inCall)return;
decryptGroupCallPacket(bundleSnap,rawWire,roomSnap,antiReplayGuard).then((res)=>{
if(!res.ok){
if(res.reason !== 'replayed_nonce' && res.reason !== 'replayed_seq'){
rejectedCryptoPacketCount++;
}
return;
}
if(!inCall || activeRoomKey !== roomSnap)return;
playIncomingAudioRelayPacket({
...res.payload,
from:res.fromPeerId
});
}).catch(()=>{});
return;
}
if(rawWire.k === 'sig'){
rxSignalChain = rxSignalChain.then(async()=>{
if((!isOnline && !isConnectingOnline)|| activeRoomKey !== roomSnap || activeCryptoBundle !== bundleSnap){
return;
}
const res = await decryptGroupCallPacket(bundleSnap,rawWire,roomSnap,antiReplayGuard);
if(!res.ok){
if(res.reason !== 'replayed_nonce' && res.reason !== 'replayed_seq'){
rejectedCryptoPacketCount++;
}
return;
}
await processVerifiedSignal({
...res.payload,
from:res.fromPeerId,
to:res.toPeerId || undefined,
_seq:res.seq,
_bye:res.bye
});
}).catch(()=>{});
}
}
function checkAndAdvancePresenceSeq(peerId,seq){
if(!Number.isSafeInteger(seq))return true;
const prev = peerMaxPresenceSeq.get(peerId)|| 0;
if(seq < prev)return false;
peerMaxPresenceSeq.set(peerId,seq);
return true;
}
async function processVerifiedSignal(data){
if(!data || typeof data !== 'object')return;
if(data.from === myId)return;
if(data.to && data.to !== myId)return;
if(markAndCheckDuplicateMsgId(data.mid))return;
const t = data._bye?'offline':String(data.type || '');
if(t === 'offline'){
if(!checkAndAdvancePresenceSeq(data.from,data._seq))return;
peerRetryCounts.delete(data.from);
closePeerSession(data.from);
remoteUsers.delete(data.from);
renderGroupCallUI();
return;
}
if(t === 'hello' || t === 'ping' || t === 'presence' || t === 'call-join' || t === 'call-leave'){
const isFreshState = checkAndAdvancePresenceSeq(data.from,data._seq);
if(isFreshState){
upsertRemoteMember({
id:data.from,
name:data.name,
roleLabel:data.roleLabel,
branch:data.branch,
inCall:t === 'call-leave'?false:data.inCall,
muted:data.muted,
listenOnly:data.listenOnly,
speaking:data.speaking,
rtcOk:Array.isArray(data.rtcOk)?data.rtcOk:undefined
});
}
if(t === 'hello'){
publishDirectPeerSignal(data.from,'presence',buildSelfPresenceFields());
}
if(t === 'call-leave' && isFreshState){
peerRetryCounts.delete(data.from);
closePeerSession(data.from);
}
renderGroupCallUI();
if(t === 'call-join' && inCall && isFreshState){
peerRetryCounts.set(data.from,0);
publishDirectPeerSignal(data.from,'presence',buildSelfPresenceFields({inCall:true}));
if(myId < data.from){
const existing = peerSessions.get(data.from);
if(!existing || existing.pc.connectionState === 'closed' || existing.pc.connectionState === 'failed'){
await initiateOfferToPeer(data.from);
}
}
}else if((t === 'presence' || t === 'ping')&& inCall && data.inCall){
reconcileActiveCallMesh();
}
return;
}
if(t === 'ring'){
if(checkAndAdvancePresenceSeq(data.from,data._seq)){
upsertRemoteMember({
id:data.from,
name:data.name,
roleLabel:data.roleLabel,
branch:data.branch,
inCall:true,
muted:Boolean(data.muted),
listenOnly:Boolean(data.listenOnly)
});
}
renderGroupCallUI();
if(!inCall && !isJoiningCall && isOnline){
startIncomingRing(data.name || 'เพื่อนร่วมงาน',data.roleLabel || '');
}
return;
}
if(t === 'ptt-clip'){
handleIncomingPttClipChunk(data);
return;
}
if(t === 'offer' || t === 'answer' || t === 'ice'){
await handleWebRtcDirectSignal(data);
}
}
function detachWebRtcWebAudioFallback(session){
if(session && session.webRtcCtxSource){
try{session.webRtcCtxSource.disconnect();}catch(e){}
session.webRtcCtxSource = null;
}
}
function stopPeerWebRtcAudioVerifier(session){
if(!session)return;
if(session.rtcVerifyTimer){
clearInterval(session.rtcVerifyTimer);
session.rtcVerifyTimer = null;
}
if(session.rtcVerifySource){
try{session.rtcVerifySource.disconnect();}catch(e){}
session.rtcVerifySource = null;
}
if(session.rtcVerifyAnalyser){
try{session.rtcVerifyAnalyser.disconnect();}catch(e){}
session.rtcVerifyAnalyser = null;
}
}
function markPeerWebRtcAudioVerified(peerId,session){
if(!session || peerSessions.get(peerId)!== session || session.rtcAudioVerified)return;
session.rtcAudioVerified = true;
stopScheduledRelayNodesForPeer(peerId);
remoteRelayPlayHeads.delete(peerId);
syncRelayWorkletPauseState();
schedulePresenceSync();
renderGroupCallUI();
}
function inspectPeerRtcTransportStats(peerId,session,stats){
if(!stats || typeof stats.forEach !== 'function')return;
const localCandTypes = new Map();
const remoteCandTypes = new Map();
let activePair = null;
stats.forEach((report)=>{
if(!report)return;
if(report.type === 'local-candidate' && report.id){
localCandTypes.set(report.id,String(report.candidateType || ''));
}else if(report.type === 'remote-candidate' && report.id){
remoteCandTypes.set(report.id,String(report.candidateType || ''));
}else if(report.type === 'candidate-pair' &&(report.nominated || report.selected || report.state === 'succeeded')){
if(!activePair || report.nominated || report.selected){
activePair = report;
}
}else if(report.type === 'inbound-rtp' &&(report.kind === 'audio' || report.mediaType === 'audio')){
const audioLvl = Number(report.audioLevel || 0);
if(audioLvl > 0.004){
lastRoomVoiceActivityMs = Date.now();
}
if(!session.rtcAudioVerified){
const bytesRx = Number(report.bytesReceived || 0);
const prevBytes = Number(session.lastInboundBytes || 0);
session.lastInboundBytes = bytesRx;
const audioEnergy = Number(report.totalAudioEnergy || 0);
const audioId = 'peaGcRemoteAudio_' + String(peerId).replace(/[^a-zA-Z0-9_-]/g,'_');
const audioEl = document.getElementById(audioId);
const sinkReady = Boolean(
(audioEl && !audioEl.paused && !audioEl.muted)||
(session.webRtcCtxSource && sharedAudioCtx && sharedAudioCtx.state === 'running' &&(!audioEl || !audioEl.paused))
);
if(sinkReady &&(audioLvl > 0.0008 || audioEnergy > 0 ||(prevBytes > 0 && bytesRx - prevBytes > 320))){
markPeerWebRtcAudioVerified(peerId,session);
}
}
}
});
if(activePair){
const lType = localCandTypes.get(activePair.localCandidateId)|| '';
const rType = remoteCandTypes.get(activePair.remoteCandidateId)|| '';
const isTurnRelay =(lType === 'relay' || rType === 'relay');
const nextKind = isTurnRelay?'turn':'direct';
const prevKind = peerTransportKind.get(peerId);
if(prevKind !== nextKind){
peerTransportKind.set(peerId,nextKind);
renderGroupCallUI();
}
if(isTurnRelay && cachedServerTurnState &&(cachedServerTurnState.turnEnabled || cachedServerTurnState.iceServers.length > 0)){
const billedEgressBytes = computeTurnEgressBytesForCandidatePair(
lType,
rType,
activePair.bytesSent,
activePair.bytesReceived
);
const prevPairBytes = Number(peerLastRelayTotalBytes.get(peerId)|| 0);
if(billedEgressBytes >= prevPairBytes){
const delta = billedEgressBytes - prevPairBytes;
if(prevPairBytes > 0 && delta > 0){
pendingTurnRelayBytesDelta += delta;
}
}
peerLastRelayTotalBytes.set(peerId,billedEgressBytes);
}
}
}
function startPeerWebRtcAudioVerifier(peerId,session,stream){
if(!session || !stream)return;
stopPeerWebRtcAudioVerifier(session);
const attachAnalyserIfPossible =()=>{
if(session.rtcVerifyAnalyser || !sharedAudioCtx || sharedAudioCtx.state === 'closed')return;
if(typeof sharedAudioCtx.createMediaStreamSource !== 'function' || typeof sharedAudioCtx.createAnalyser !== 'function')return;
try{
const src = sharedAudioCtx.createMediaStreamSource(stream);
const analyser = sharedAudioCtx.createAnalyser();
analyser.fftSize = 128;
src.connect(analyser);
session.rtcVerifySource = src;
session.rtcVerifyAnalyser = analyser;
}catch(e){}
};
attachAnalyserIfPossible();
const floatBuf = new Float32Array(128);
const byteBuf = new Uint8Array(128);
let tickCount = 0;
session.rtcVerifyTimer = setInterval(()=>{
if(peerSessions.get(peerId)!== session || !inCall){
stopPeerWebRtcAudioVerifier(session);
return;
}
if(!isPeerWebRtcConnected(peerId))return;
if(!session.rtcAudioVerified){
attachAnalyserIfPossible();
const analyser = session.rtcVerifyAnalyser;
if(analyser && sharedAudioCtx && sharedAudioCtx.state === 'running'){
let peak = 0;
if(typeof analyser.getFloatTimeDomainData === 'function'){
analyser.getFloatTimeDomainData(floatBuf);
for(let i = 0;i < floatBuf.length;i++){
const a = Math.abs(floatBuf[i]);
if(a > peak)peak = a;
}
}else if(typeof analyser.getByteTimeDomainData === 'function'){
analyser.getByteTimeDomainData(byteBuf);
for(let i = 0;i < byteBuf.length;i++){
const a = Math.abs(byteBuf[i]- 128)/ 128;
if(a > peak)peak = a;
}
}
if(peak > 0.0006){
lastRoomVoiceActivityMs = Date.now();
markPeerWebRtcAudioVerified(peerId,session);
}
}
}
tickCount++;
const pollMod = session.rtcAudioVerified?12:3;
if((tickCount % pollMod === 0)&& session.pc && typeof session.pc.getStats === 'function'){
session.pc.getStats().then((stats)=>{
if(peerSessions.get(peerId)!== session)return;
inspectPeerRtcTransportStats(peerId,session,stats);
}).catch(()=>{});
}
},260);
}
function attachWebRtcWebAudioFallback(session,stream){
if(!session || !stream)return;
const ctx = ensureAudioContextUnlocked(false);
if(!ctx || typeof ctx.createMediaStreamSource !== 'function')return;
if(session.webRtcCtxSource && session.webRtcCtxSource.__peaCtx === ctx && session.webRtcCtxSource.__peaStream === stream){
return;
}
detachWebRtcWebAudioFallback(session);
try{
const outGain = getSharedOutputGainNode(ctx);
const srcNode = ctx.createMediaStreamSource(stream);
srcNode.__peaCtx = ctx;
srcNode.__peaStream = stream;
srcNode.connect(outGain || ctx.destination);
session.webRtcCtxSource = srcNode;
}catch(e){}
}
function applyResilientAudioSenderParameters(pc){
if(!pc || typeof pc.getSenders !== 'function')return;
try{
const senders = pc.getSenders()||[];
for(let i = 0;i < senders.length;i++){
const sender = senders[i];
if(!sender || !sender.track || sender.track.kind !== 'audio')continue;
if(typeof sender.getParameters !== 'function' || typeof sender.setParameters !== 'function')continue;
const params = sender.getParameters()||{};
if(!Array.isArray(params.encodings)|| !params.encodings.length){
params.encodings =[{}];
}
params.encodings[0].maxBitrate = 32000;
params.encodings[0].priority = 'high';
params.encodings[0].networkPriority = 'high';
sender.setParameters(params).catch?.(()=>{});
}
}catch(e){}
}
function syncLocalTracksToPeerConnection(pc){
if(!pc || pc.signalingState === 'closed')return;
const audioTrack = localStream
?localStream.getAudioTracks().find((t)=> t && t.readyState !== 'ended')
:null;
if(!audioTrack)return;
try{
const senders = typeof pc.getSenders === 'function'?pc.getSenders():[];
const existingAudioSender = senders.find((s)=> s && s.track && s.track.kind === 'audio');
if(existingAudioSender){
if(existingAudioSender.track !== audioTrack && typeof existingAudioSender.replaceTrack === 'function'){
existingAudioSender.replaceTrack(audioTrack).catch(()=>{});
}
applyResilientAudioSenderParameters(pc);
return;
}
const transceivers = typeof pc.getTransceivers === 'function'?pc.getTransceivers():[];
const reusable = transceivers.find((tr)=>
tr && !tr.stopped && tr.sender && !tr.sender.track &&
(!tr.receiver || !tr.receiver.track || tr.receiver.track.kind === 'audio')
);
if(reusable && typeof reusable.sender.replaceTrack === 'function'){
reusable.sender.replaceTrack(audioTrack).catch(()=>{});
try{
if(reusable.direction === 'recvonly' || reusable.direction === 'inactive'){
reusable.direction = 'sendrecv';
}
}catch(e){}
applyResilientAudioSenderParameters(pc);
return;
}
pc.addTrack(audioTrack,localStream);
applyResilientAudioSenderParameters(pc);
}catch(e){}
}
function applyLowLatencyReceiverHints(receiver){
if(!receiver ||(receiver.track && receiver.track.kind && receiver.track.kind !== 'audio'))return;
if(!(WEBRTC_PLAYOUT_DELAY_HINT_SEC > 0))return;
try{
if('playoutDelayHint' in receiver){
receiver.playoutDelayHint = WEBRTC_PLAYOUT_DELAY_HINT_SEC;
}
}catch(e){}
try{
if('jitterBufferTarget' in receiver){
receiver.jitterBufferTarget = Math.round(WEBRTC_PLAYOUT_DELAY_HINT_SEC * 1000);
}
}catch(e){}
}
function applyAllPeerReceiversLowLatency(pc){
if(!pc || typeof pc.getReceivers !== 'function')return;
try{
const receivers = pc.getReceivers()||[];
for(let i = 0;i < receivers.length;i++){
applyLowLatencyReceiverHints(receivers[i]);
}
}catch(e){}
}
async function setLowLatencyLocalDescription(pc,desc){
await pc.setLocalDescription(desc);
const currentLocal = pc.localDescription || desc;
return{
type:currentLocal.type,
sdp:tuneOpusLowLatencySdp(currentLocal.sdp || '')
};
}
async function setLowLatencyRemoteDescription(pc,rawDesc){
if(rawDesc && typeof rawDesc.sdp === 'string' && rawDesc.sdp){
const tunedRemoteSdp = tuneOpusLowLatencySdp(rawDesc.sdp);
try{
await pc.setRemoteDescription(new RTCSessionDescription({
type:rawDesc.type,
sdp:tunedRemoteSdp
}));
applyAllPeerReceiversLowLatency(pc);
return;
}catch(e){}
}
await pc.setRemoteDescription(new RTCSessionDescription(rawDesc));
applyAllPeerReceiversLowLatency(pc);
}
async function triggerPeerIceRestart(peerId){
if(!inCall || !isOnline || !peerId || peerId === myId)return;
const session = peerSessions.get(peerId);
if(!session || !session.pc || session.pc.signalingState === 'closed')return;
const{pc}= session;
const now = Date.now();
if(now - Number(session.lastIceRestartAtMs || 0)< 2200)return;
session.lastIceRestartAtMs = now;
if(cachedServerTurnState.turnStatus?.configured && !cachedServerTurnState.quotaGuardTripped &&
(!cachedServerTurnState.iceServers.length || Date.now()>= cachedServerTurnState.expiresAtMs)){
await Promise.race([
ensureServerTurnIceServers(false,false).catch(()=> null),
new Promise((resolve)=> setTimeout(resolve,1200))
]);
}
if(typeof pc.setConfiguration === 'function'){
try{pc.setConfiguration(getEffectiveRtcConfig());}catch(e){}
}
try{
if(typeof pc.restartIce === 'function')pc.restartIce();
}catch(e){}
if(session.makingOffer || pc.signalingState !== 'stable')return;
try{
session.makingOffer = true;
session.ignoreOffer = false;
syncLocalTracksToPeerConnection(pc);
const restartOffer = await pc.createOffer({iceRestart:true});
if(pc.signalingState !== 'stable')return;
const localOfferDesc = await setLowLatencyLocalDescription(pc,restartOffer);
publishDirectPeerSignal(peerId,'offer',{sdp:localOfferDesc,iceRestart:true});
}catch(e){
}finally{
session.makingOffer = false;
}
}
function ensurePeerSession(peerId){
const existing = peerSessions.get(peerId);
if(existing && existing.pc.connectionState !== 'closed'){
syncLocalTracksToPeerConnection(existing.pc);
return existing;
}
const pc = new RTCPeerConnection(getEffectiveRtcConfig());
const session ={
pc,
makingOffer:false,
ignoreOffer:false,
iceRestartTimer:null,
lastIceRestartAtMs:0,
disconnectTimer:null,
connectWatchdogTimer:null,
remoteStream:null,
webRtcCtxSource:null,
rtcAudioVerified:false,
rtcVerifyTimer:null,
rtcVerifySource:null,
rtcVerifyAnalyser:null,
lastInboundBytes:0
};
peerSessions.set(peerId,session);
if(!pendingIceQueues.has(peerId))pendingIceQueues.set(peerId,[]);
syncLocalTracksToPeerConnection(pc);
session.connectWatchdogTimer = setTimeout(()=>{
session.connectWatchdogTimer = null;
if(peerSessions.get(peerId)!== session || !inCall || isPeerWebRtcConnected(peerId))return;
const tries = Number(peerRetryCounts.get(peerId)|| 0);
if(tries < 2){
peerRetryCounts.set(peerId,tries + 1);
closePeerSession(peerId);
if(myId < peerId && remoteUsers.get(peerId)?.inCall){
initiateOfferToPeer(peerId).catch(()=>{});
}
}
},HANDSHAKE_WATCHDOG_MS);
pc.onicecandidate =(ev)=>{
if(ev.candidate){
publishDirectPeerSignal(peerId,'ice',{
candidate:typeof ev.candidate.toJSON === 'function'?ev.candidate.toJSON():ev.candidate
});
}
};
pc.ontrack =(ev)=>{
if(ev.receiver)applyLowLatencyReceiverHints(ev.receiver);
applyAllPeerReceiversLowLatency(pc);
let stream =(ev.streams && ev.streams[0])?ev.streams[0]:session.remoteStream;
if(!stream){
stream = new MediaStream([ev.track]);
}else if(ev.track && typeof stream.getTracks === 'function' && !stream.getTracks().includes(ev.track)){
try{stream.addTrack(ev.track);}catch(e){}
}
session.remoteStream = stream;
const audioEl = acquireRemoteAudioElementForPeer(peerId);
if(!audioEl){
attachWebRtcWebAudioFallback(session,stream);
startPeerWebRtcAudioVerifier(peerId,session,stream);
return;
}
audioEl.setAttribute?.('data-peer-id',peerId);
audioEl.onplaying =()=>{
if(!audioEl.muted){
detachWebRtcWebAudioFallback(session);
}
schedulePresenceSync();
};
if(audioEl.srcObject !== stream){
audioEl.srcObject = stream;
}
const tryPlayRemoteAudio =()=>{
if(!audioEl || typeof audioEl.play !== 'function'){
attachWebRtcWebAudioFallback(session,stream);
return;
}
audioEl.muted = false;
audioEl.volume = 1.0;
const p = audioEl.play();
if(p && typeof p.then === 'function'){
p.then(()=>{
if(!audioEl.muted && !audioEl.paused){
detachWebRtcWebAudioFallback(session);
}
schedulePresenceSync();
}).catch(()=>{
audioEl.muted = true;
audioEl.play().catch(()=>{});
attachWebRtcWebAudioFallback(session,stream);
schedulePresenceSync();
});
}else{
schedulePresenceSync();
}
};
if(ev.track){
ev.track.onunmute =()=>{
tryPlayRemoteAudio();
schedulePresenceSync();
};
ev.track.onmute =()=>{
schedulePresenceSync();
};
}
tryPlayRemoteAudio();
startPeerWebRtcAudioVerifier(peerId,session,stream);
};
const handlePeerStateUpdate =()=>{
if(isPeerWebRtcConnected(peerId)){
applyAllPeerReceiversLowLatency(pc);
applyResilientAudioSenderParameters(pc);
peerRetryCounts.set(peerId,0);
if(session.connectWatchdogTimer){
clearTimeout(session.connectWatchdogTimer);
session.connectWatchdogTimer = null;
}
if(session.iceRestartTimer){
clearTimeout(session.iceRestartTimer);
session.iceRestartTimer = null;
}
if(session.disconnectTimer){
clearTimeout(session.disconnectTimer);
session.disconnectTimer = null;
}
resumePausedRemoteAudios(false);
syncRelayWorkletPauseState();
schedulePresenceSync();
renderGroupCallUI();
return;
}
const st = pc.connectionState || '';
const iceSt = pc.iceConnectionState || '';
if(st === 'disconnected' || iceSt === 'disconnected'){
session.rtcAudioVerified = false;
syncRelayWorkletPauseState();
schedulePresenceSync();
if(!session.iceRestartTimer){
const restartWaitMs = myId < peerId?ICE_RESTART_DELAY_MS:(ICE_RESTART_DELAY_MS + 900);
session.iceRestartTimer = setTimeout(()=>{
session.iceRestartTimer = null;
if(peerSessions.get(peerId)=== session && inCall && !isPeerWebRtcConnected(peerId)){
triggerPeerIceRestart(peerId).catch(()=>{});
}
},restartWaitMs);
}
if(!session.disconnectTimer){
session.disconnectTimer = setTimeout(()=>{
session.disconnectTimer = null;
if(!isPeerWebRtcConnected(peerId)){
closePeerSession(peerId);
reconcileActiveCallMesh();
renderGroupCallUI();
}
},DISCONNECT_GRACE_MS);
}
}else if(st === 'failed' || st === 'closed' || iceSt === 'failed'){
closePeerSession(peerId);
reconcileActiveCallMesh();
renderGroupCallUI();
}
};
pc.onconnectionstatechange = handlePeerStateUpdate;
pc.oniceconnectionstatechange = handlePeerStateUpdate;
return session;
}
async function flushPendingIce(peerId,pc){
const queue = pendingIceQueues.get(peerId);
if(!queue || !queue.length || !pc.remoteDescription)return;
while(queue.length > 0){
const cand = queue.shift();
if(!cand)continue;
try{
await pc.addIceCandidate(new RTCIceCandidate(cand));
}catch(e){}
}
}
async function initiateOfferToPeer(peerId){
if(!inCall || !peerId || peerId === myId)return;
const session = ensurePeerSession(peerId);
const{pc}= session;
if(session.makingOffer || pc.signalingState !== 'stable')return;
try{
session.makingOffer = true;
session.ignoreOffer = false;
syncLocalTracksToPeerConnection(pc);
if((!localStream || !localStream.getAudioTracks().length)&&
(typeof pc.getTransceivers !== 'function' || pc.getTransceivers().length === 0)){
try{
pc.addTransceiver('audio',{direction:'recvonly'});
}catch(e){}
}
applyAllPeerReceiversLowLatency(pc);
const offer = await pc.createOffer();
if(pc.signalingState !== 'stable')return;
const localOfferDesc = await setLowLatencyLocalDescription(pc,offer);
publishDirectPeerSignal(peerId,'offer',{sdp:localOfferDesc});
}catch(e){
}finally{
session.makingOffer = false;
}
}
async function handleWebRtcDirectSignal(data){
if(!inCall)return;
const peerId = String(data.from || '');
if(!peerId || peerId === myId)return;
const knownMember = remoteUsers.get(peerId);
if(knownMember){
knownMember.inCall = true;
knownMember.lastSeen = Date.now();
}else{
upsertRemoteMember({id:peerId,name:data.name || peerId,inCall:true});
}
const isPolite = myId > peerId;
const session = ensurePeerSession(peerId);
const{pc}= session;
try{
if(data.type === 'offer' && data.sdp){
const offerCollision = session.makingOffer || pc.signalingState !== 'stable';
session.ignoreOffer = !isPolite && offerCollision;
if(session.ignoreOffer)return;
if(offerCollision){
try{
await pc.setLocalDescription({type:'rollback'});
}catch(e){}
}
await setLowLatencyRemoteDescription(pc,data.sdp);
syncLocalTracksToPeerConnection(pc);
await flushPendingIce(peerId,pc);
const answer = await pc.createAnswer();
const localAnswerDesc = await setLowLatencyLocalDescription(pc,answer);
publishDirectPeerSignal(peerId,'answer',{sdp:localAnswerDesc});
renderGroupCallUI();
}else if(data.type === 'answer' && data.sdp){
session.ignoreOffer = false;
if(pc.signalingState === 'have-local-offer'){
await setLowLatencyRemoteDescription(pc,data.sdp);
await flushPendingIce(peerId,pc);
renderGroupCallUI();
}
}else if(data.type === 'ice' && data.candidate){
if(session.ignoreOffer)return;
if(pc.remoteDescription && pc.remoteDescription.type){
await pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(()=>{});
}else{
if(!pendingIceQueues.has(peerId))pendingIceQueues.set(peerId,[]);
pendingIceQueues.get(peerId).push(data.candidate);
}
}
}catch(e){}
}
function closePeerSession(peerId){
const session = peerSessions.get(peerId);
if(session){
if(session.iceRestartTimer)clearTimeout(session.iceRestartTimer);
if(session.disconnectTimer)clearTimeout(session.disconnectTimer);
if(session.connectWatchdogTimer)clearTimeout(session.connectWatchdogTimer);
stopPeerWebRtcAudioVerifier(session);
detachWebRtcWebAudioFallback(session);
session.remoteStream = null;
session.rtcAudioVerified = false;
try{
session.pc.onconnectionstatechange = null;
session.pc.oniceconnectionstatechange = null;
session.pc.ontrack = null;
session.pc.onicecandidate = null;
session.pc.close();
}catch(e){}
peerSessions.delete(peerId);
}
peerTransportKind.delete(peerId);
peerLastRelayTotalBytes.delete(peerId);
pendingIceQueues.delete(peerId);
stopScheduledRelayNodesForPeer(peerId);
remoteRelayPlayHeads.delete(peerId);
const spTimer = remoteSpeakingTimers.get(peerId);
if(spTimer){
clearTimeout(spTimer);
remoteSpeakingTimers.delete(peerId);
}
const audioId = 'peaGcRemoteAudio_' + String(peerId).replace(/[^a-zA-Z0-9_-]/g,'_');
const audioEl = document.getElementById(audioId);
if(audioEl){
try{audioEl.onplaying = null;}catch(e){}
try{audioEl.pause?.();}catch(e){}
try{audioEl.srcObject = null;}catch(e){}
audioEl.removeAttribute?.('data-peer-id');
if(audioEl.__peaBlessed){
audioEl.removeAttribute?.('id');
audioEl.muted = false;
audioEl.volume = 1.0;
audioEl.setAttribute?.('data-pea-pool','1');
}else{
audioEl.remove?.();
}
}
syncRelayWorkletPauseState();
}
function handleCapturedMicSamples(inputData,inputSampleRate){
if(!doesAnyInCallPeerNeedRelay()){
if(audioRelaySampleCarry.length)audioRelaySampleCarry =[];
if(audioRelayPreRollSamples.length)audioRelayPreRollSamples =[];
syncRelayWorkletPauseState();
return;
}
if(!inputData || !inputData.length)return;
let sqSum = 0;
const step = inputData.length >= 64?2:1;
let count = 0;
for(let i = 0;i < inputData.length;i += step){
const s = inputData[i];
sqSum += s * s;
count++;
}
const rms = Math.sqrt(sqSum / Math.max(1,count));
const nowMs = Date.now();
const downsampled = downsampleFloat32ToInt16(inputData,inputSampleRate || 48000,AUDIO_RELAY_SAMPLE_RATE);
const wasSilent =(nowMs - audioRelayLastVoiceMs)> AUDIO_RELAY_VAD_HANGOVER_MS;
if(rms > 0.0022 || isSelfSpeaking){
audioRelayLastVoiceMs = nowMs;
lastRoomVoiceActivityMs = nowMs;
if(wasSilent && audioRelayPreRollSamples.length){
for(let p = 0;p < audioRelayPreRollSamples.length;p++){
audioRelaySampleCarry.push(audioRelayPreRollSamples[p]);
}
audioRelayPreRollSamples =[];
}
}else if(wasSilent){
if(audioRelaySampleCarry.length)audioRelaySampleCarry =[];
for(let i = 0;i < downsampled.length;i++){
audioRelayPreRollSamples.push(downsampled[i]);
}
if(audioRelayPreRollSamples.length > AUDIO_RELAY_PREROLL_SAMPLES){
audioRelayPreRollSamples.splice(0,audioRelayPreRollSamples.length - AUDIO_RELAY_PREROLL_SAMPLES);
}
return;
}
for(let i = 0;i < downsampled.length;i++){
audioRelaySampleCarry.push(downsampled[i]);
}
while(audioRelaySampleCarry.length >= AUDIO_RELAY_FRAME_SAMPLES){
const chunkArr = Int16Array.from(audioRelaySampleCarry.splice(0,AUDIO_RELAY_FRAME_SAMPLES));
const adpcmBytes = encodeImaAdpcmBytes(chunkArr,audioRelayEncState);
if(adpcmBytes.length > 4){
publishAudioRelayFrame(uint8ToBase64(adpcmBytes),AUDIO_RELAY_SAMPLE_RATE);
}
}
}
function attachScriptProcessorCaptureFallback(ctx,feedNode){
if(typeof ctx.createScriptProcessor !== 'function')return false;
try{
const proc = ctx.createScriptProcessor(SCRIPT_PROCESSOR_FALLBACK_SAMPLES,1,1);
const zeroGain = ctx.createGain();
zeroGain.gain.value = 0;
feedNode.connect(proc);
proc.connect(zeroGain);
zeroGain.connect(ctx.destination);
audioRelayProcessor = proc;
audioRelaySilentGain = zeroGain;
activeCaptureEngine = 'scriptprocessor-1024';
proc.onaudioprocess =(ev)=>{
const inputData = ev.inputBuffer?ev.inputBuffer.getChannelData(0):null;
handleCapturedMicSamples(inputData,ctx.sampleRate || 48000);
};
return true;
}catch(e){
return false;
}
}
function startMicVoiceActivityMonitor(stream){
stopMicVoiceActivityMonitor();
const ctx = ensureAudioContextUnlocked(false);
if(!ctx || !stream || !stream.getAudioTracks().length)return;
const myMicEpoch = ++micMonitorEpoch;
try{
const src = ctx.createMediaStreamSource(stream);
const analyser = ctx.createAnalyser();
analyser.fftSize = 256;
src.connect(analyser);
micAnalyserSource = src;
audioRelaySampleCarry =[];
audioRelayPreRollSamples =[];
relayWorkletPaused = false;
workletVerifiedHealthy = false;
audioRelayLastVoiceMs = 0;
audioRelayEncState ={predictor:0,stepIndex:0};
let feedNode = src;
if(typeof ctx.createBiquadFilter === 'function'){
const hp = ctx.createBiquadFilter();
hp.type = 'highpass';
hp.frequency.value = 100;
src.connect(hp);
audioRelayFilter = hp;
feedNode = hp;
}
let workletChunksSeen = 0;
const switchWorkletToScriptProcessorIfSilent =()=>{
if(myMicEpoch !== micMonitorEpoch || !inCall || micAnalyserSource !== src)return;
if(workletChunksSeen > 0 || relayWorkletPaused || audioRelayProcessor || !audioRelayWorkletNode)return;
if(ctx.state !== 'running')return;
try{
audioRelayWorkletNode.port.onmessage = null;
audioRelayWorkletNode.port.postMessage({cmd:'stop'});
}catch(e){}
try{audioRelayWorkletNode.disconnect();}catch(e){}
audioRelayWorkletNode = null;
if(audioRelaySilentGain){
try{audioRelaySilentGain.disconnect();}catch(e){}
audioRelaySilentGain = null;
}
attachScriptProcessorCaptureFallback(ctx,feedNode);
};
const connectWorkletNodeSync =()=>{
const workletNode = new AudioWorkletNode(ctx,AUDIO_WORKLET_PROCESSOR_NAME,{
numberOfInputs:1,
numberOfOutputs:1,
outputChannelCount:[1],
channelCount:1
});
const zeroGain = ctx.createGain();
zeroGain.gain.value = 0;
workletNode.port.onmessage =(ev)=>{
if(myMicEpoch !== micMonitorEpoch)return;
const chunk = ev && ev.data;
if(chunk && chunk.length){
workletChunksSeen++;
if(!workletVerifiedHealthy){
workletVerifiedHealthy = true;
syncRelayWorkletPauseState();
if(relayWorkletPaused)return;
}
handleCapturedMicSamples(chunk,ctx.sampleRate || 48000);
}
};
feedNode.connect(workletNode);
workletNode.connect(zeroGain);
zeroGain.connect(ctx.destination);
audioRelayWorkletNode = workletNode;
audioRelaySilentGain = zeroGain;
activeCaptureEngine = 'audioworklet';
setTimeout(switchWorkletToScriptProcessorIfSilent,950);
};
if(registeredWorkletContexts && registeredWorkletContexts.has(ctx)&& typeof AudioWorkletNode !== 'undefined'){
try{
connectWorkletNodeSync();
}catch(e){
attachScriptProcessorCaptureFallback(ctx,feedNode);
}
}else{
ensureCaptureWorkletModule(ctx).then((ready)=>{
if(myMicEpoch !== micMonitorEpoch || !inCall || micAnalyserSource !== src)return;
if(ready){
try{
connectWorkletNodeSync();
return;
}catch(e){}
}
attachScriptProcessorCaptureFallback(ctx,feedNode);
}).catch(()=>{
if(myMicEpoch === micMonitorEpoch && inCall && micAnalyserSource === src){
attachScriptProcessorCaptureFallback(ctx,feedNode);
}
});
}
const timeDomainFloat = new Float32Array(analyser.fftSize);
const timeDomainByte = new Uint8Array(analyser.fftSize);
micAnalyserTimer = setInterval(()=>{
if(!inCall || isMuted || isListenOnlyMode){
if(isSelfSpeaking){
isSelfSpeaking = false;
renderGroupCallUI();
}
return;
}
if(ctx.state !== 'running' && ctx.state !== 'closed'){
ctx.resume?.().catch(()=>{});
}
let rms = 0;
if(typeof analyser.getFloatTimeDomainData === 'function'){
analyser.getFloatTimeDomainData(timeDomainFloat);
let sumSq = 0;
for(let i = 0;i < timeDomainFloat.length;i++){
sumSq += timeDomainFloat[i]* timeDomainFloat[i];
}
rms = Math.sqrt(sumSq /(timeDomainFloat.length || 1));
}else{
analyser.getByteTimeDomainData(timeDomainByte);
let sumSq = 0;
for(let i = 0;i < timeDomainByte.length;i++){
const norm =(timeDomainByte[i]- 128)/ 128;
sumSq += norm * norm;
}
rms = Math.sqrt(sumSq /(timeDomainByte.length || 1));
}
const nowSpeaking = rms > 0.0085;
if(nowSpeaking)lastRoomVoiceActivityMs = Date.now();
syncRelayWorkletPauseState();
if(nowSpeaking !== isSelfSpeaking){
isSelfSpeaking = nowSpeaking;
publishRoomSignal('presence');
renderGroupCallUI();
}
},300);
}catch(e){}
}
function stopMicVoiceActivityMonitor(){
micMonitorEpoch++;
activeCaptureEngine = 'idle';
relayWorkletPaused = false;
workletVerifiedHealthy = false;
if(micAnalyserTimer){
clearInterval(micAnalyserTimer);
micAnalyserTimer = null;
}
if(audioRelayWorkletNode){
try{
audioRelayWorkletNode.port.onmessage = null;
audioRelayWorkletNode.port.postMessage({cmd:'stop'});
}catch(e){}
try{audioRelayWorkletNode.disconnect();}catch(e){}
audioRelayWorkletNode = null;
}
if(audioRelayProcessor){
try{
audioRelayProcessor.onaudioprocess = null;
audioRelayProcessor.disconnect();
}catch(e){}
audioRelayProcessor = null;
}
if(audioRelayFilter){
try{audioRelayFilter.disconnect();}catch(e){}
audioRelayFilter = null;
}
if(audioRelaySilentGain){
try{audioRelaySilentGain.disconnect();}catch(e){}
audioRelaySilentGain = null;
}
audioRelaySampleCarry =[];
audioRelayPreRollSamples =[];
if(micAnalyserSource){
try{micAnalyserSource.disconnect();}catch(e){}
micAnalyserSource = null;
}
isSelfSpeaking = false;
}
function finalizeOnlineConnectedState(){
if(isOnline)return;
isConnectingOnline = false;
isOnline = true;
const suppressToast = pendingSilentOnlineToast;
pendingSilentOnlineToast = false;
publishRoomSignal('hello');
if(heartbeatTimer)clearInterval(heartbeatTimer);
heartbeatTimer = setInterval(()=>{
if(!isOnline)return;
publishRoomSignal('ping');
const now = Date.now();
let changed = false;
for(const[uid,member]of remoteUsers.entries()){
if(now - Number(member.lastSeen || 0)> STALE_TIMEOUT_MS){
closePeerSession(uid);
remoteUsers.delete(uid);
changed = true;
}
}
if(inCall)reconcileActiveCallMesh();
if(changed)renderGroupCallUI();
},HEARTBEAT_INTERVAL_MS);
renderGroupCallUI();
if(!suppressToast)notifyToast('🟢 ออนไลน์พร้อมรับสายโทรกลุ่มแล้ว');
}
async function goOnlinePeaGroupCall(silentToast = false){
if(isOnline)return true;
if(isConnectingOnline)return false;
if(!isAppLoggedIn()){
if(!silentToast)notifyToast('🔒 กรุณาเข้าสู่ระบบก่อนใช้งานโทรกลุ่มออนไลน์');
return false;
}
if(!silentToast)ensureAudioContextUnlocked(true);
if(!getWebCrypto()){
lastCryptoStatusError = 'unsupported_crypto';
renderGroupCallUI();
if(!silentToast)notifyToast('🔒 เบราว์เซอร์นี้ไม่รองรับการเข้ารหัสความปลอดภัย WebCrypto');
return false;
}
const nameInp = document.getElementById('peaGcNameInput');
const roomInp = document.getElementById('peaGcRoomInput');
const chosenName = sanitizeText(nameInp?nameInp.value:'',36)|| getDefaultDisplayName();
const chosenRoom = normalizeRoomCode(roomInp?roomInp.value:(localStorage.getItem(ROOM_STORAGE_KEY)|| 'MAIN'));
if(nameInp)nameInp.value = chosenName;
if(roomInp)roomInp.value = chosenRoom;
try{sessionStorage.setItem(NICK_SESSION_KEY,chosenName);}catch(e){}
try{localStorage.setItem(ROOM_STORAGE_KEY,chosenRoom);}catch(e){}
const myOnlineEpoch = ++onlineSessionEpoch;
lastCryptoStatusError = '';
pendingSilentOnlineToast = Boolean(silentToast);
isConnectingOnline = true;
renderGroupCallUI();
ensureServerTurnIceServers(false,false).catch(()=>{});
const secretKey = await ensureMqttSecretKey();
if(myOnlineEpoch !== onlineSessionEpoch)return false;
if(!isValidMqttSecretKey(secretKey)){
isConnectingOnline = false;
pendingSilentOnlineToast = false;
lastCryptoStatusError = 'missing_key';
renderGroupCallUI();
if(!silentToast){
notifyToast('🔒 ไม่พบกุญแจเข้ารหัสจากเซิร์ฟเวอร์ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
}
return false;
}
let bundle;
let topics;
const branch = getActiveBranchName();
const logicalRoomKey = buildRoomKey(branch,chosenRoom);
try{
bundle = await getOrDeriveCryptoBundle(secretKey);
topics = await deriveSecretRoomTopics(bundle,logicalRoomKey,myId);
}catch(e){
if(myOnlineEpoch !== onlineSessionEpoch)return false;
isConnectingOnline = false;
pendingSilentOnlineToast = false;
lastCryptoStatusError = 'missing_key';
renderGroupCallUI();
if(!silentToast)notifyToast('🔒 ไม่สามารถเตรียมกุญแจเข้ารหัสสายสนทนาได้');
return false;
}
if(myOnlineEpoch !== onlineSessionEpoch)return false;
try{sessionStorage.setItem(AUTO_ONLINE_SESSION_KEY,'1');}catch(e){}
activeConnectedBranch = branch;
activeLogicalRoomKey = logicalRoomKey;
activeCryptoBundle = bundle;
activeRoomKey = topics.roomToken;
activeMqttBaseTopic = topics.baseTopic;
activeMqttSignalTopic = topics.signalTopic;
activeMqttDirectTopic = topics.directTopic;
activeMqttAudioTopic = topics.audioTopic;
txSigSeq = 0;
txAudSeq = 0;
inFlightAudioEncrypts = 0;
remoteUsers.clear();
peerMaxPresenceSeq.clear();
seenMessageIds.clear();
seenAudioPacketIds.clear();
renderGroupCallUI();
connectSameOriginWsHub();
connectMqttSignalBus();
setTimeout(()=>{
if(myOnlineEpoch === onlineSessionEpoch && isConnectingOnline && activeRoomKey && activeCryptoBundle){
finalizeOnlineConnectedState();
}
},1800);
return true;
}
function decodeMqttPayloadToUtf8(payloadBuf){
if(typeof payloadBuf === 'string')return payloadBuf;
if(!payloadBuf)return '';
if(payloadBuf instanceof Uint8Array){
try{return utf8Decoder.decode(payloadBuf);}catch(e){}
}
if(typeof ArrayBuffer !== 'undefined' && payloadBuf instanceof ArrayBuffer){
try{return utf8Decoder.decode(new Uint8Array(payloadBuf));}catch(e){}
}
if(typeof payloadBuf.toString === 'function'){
return payloadBuf.toString();
}
return '';
}
function syncGroupCallMqttBusTopics(suppressExtraHello = false){
const sharedBus = getSharedMqttBus();
if(!sharedBus)return false;
if((!isOnline && !isConnectingOnline)|| !activeRoomKey || !activeCryptoBundle){
sharedBus.removeConsumer(GROUP_CALL_MQTT_CONSUMER_ID);
return true;
}
const subList =[activeMqttSignalTopic,activeMqttDirectTopic].filter(Boolean);
if(inCall && activeMqttAudioTopic){
subList.push(activeMqttAudioTopic);
}
let skipNextHelloOnce = Boolean(suppressExtraHello);
sharedBus.upsertConsumer(GROUP_CALL_MQTT_CONSUMER_ID,{
topics:subList,
onConnect:()=>{
if((!isOnline && !isConnectingOnline)|| !activeCryptoBundle)return;
if(isConnectingOnline){
skipNextHelloOnce = false;
finalizeOnlineConnectedState();
}else if(skipNextHelloOnce){
skipNextHelloOnce = false;
}else{
publishRoomSignal('hello');
}
},
onMessage:(_topic,payloadBuf)=>{
if(!isOnline && !isConnectingOnline)return;
try{
const rawText = decodeMqttPayloadToUtf8(payloadBuf);
if(!rawText)return;
handleRawIncomingPacket(JSON.parse(rawText));
}catch(e){}
}
});
return true;
}
function connectMqttSignalBus(){
if((!isOnline && !isConnectingOnline)|| !activeRoomKey || !activeCryptoBundle)return;
if(mqttFailoverTimer){
clearTimeout(mqttFailoverTimer);
mqttFailoverTimer = null;
}
if(mqttClient){
try{mqttClient.end(true);}catch(e){}
mqttClient = null;
}
if(syncGroupCallMqttBusTopics(false)){
return;
}
if(typeof window.mqtt === 'undefined' || typeof window.mqtt.connect !== 'function')return;
const liveBrokers =(window.PEA_SMART_GRID_CONFIG?.getPreferredMqttBrokers?.())|| MQTT_BROKERS;
const brokerUrl = liveBrokers[mqttBrokerIdx % liveBrokers.length];
try{
const baseOpts ={
clientId:generateSecureRandomId('pgc2_',8),
clean:true,
connectTimeout:7000,
reconnectPeriod:4000
};
const connectOpts = window.PEA_SMART_GRID_CONFIG?.getMqttConnectOptions
?window.PEA_SMART_GRID_CONFIG.getMqttConnectOptions(brokerUrl,baseOpts)
:baseOpts;
const client = window.mqtt.connect(brokerUrl,connectOpts);
mqttClient = client;
client.on('connect',()=>{
if(mqttClient !== client ||(!isOnline && !isConnectingOnline)|| !activeCryptoBundle)return;
mqttConsecutiveErrors = 0;
try{window.PEA_SMART_GRID_CONFIG?.rememberWorkingMqttBroker?.(brokerUrl);}catch(e){}
const subList =[activeMqttSignalTopic,activeMqttDirectTopic];
if(inCall && activeMqttAudioTopic)subList.push(activeMqttAudioTopic);
client.subscribe(subList,{qos:0},()=>{
if(mqttClient !== client)return;
if(isConnectingOnline){
finalizeOnlineConnectedState();
}else{
publishRoomSignal('hello');
}
});
});
client.on('message',(_topic,payloadBuf)=>{
if(mqttClient !== client)return;
try{
const rawText = decodeMqttPayloadToUtf8(payloadBuf);
if(!rawText)return;
handleRawIncomingPacket(JSON.parse(rawText));
}catch(e){}
});
const onSignalFail =()=>{
if(mqttClient !== client || client.connected)return;
mqttConsecutiveErrors++;
if(mqttConsecutiveErrors >= 2 && !mqttFailoverTimer &&(isOnline || isConnectingOnline)){
if(liveBrokers.length <= 1)return;
mqttFailoverTimer = setTimeout(()=>{
mqttFailoverTimer = null;
mqttConsecutiveErrors = 0;
mqttBrokerIdx =(mqttBrokerIdx + 1)% Math.max(1,liveBrokers.length);
if(isOnline || isConnectingOnline)connectMqttSignalBus();
},2500);
}
};
client.on('error',onSignalFail);
client.on('close',onSignalFail);
}catch(e){}
}
function goOfflinePeaGroupCall(silent = false,keepAutoOnlineSession = false){
onlineSessionEpoch++;
callJoinEpoch++;
isJoiningCall = false;
pendingSilentOnlineToast = false;
if(!keepAutoOnlineSession){
try{sessionStorage.removeItem(AUTO_ONLINE_SESSION_KEY);}catch(e){}
}
leavePeaGroupCall(true);
stopIncomingRingAll();
if(presenceSyncTimer){
clearTimeout(presenceSyncTimer);
presenceSyncTimer = null;
}
if(heartbeatTimer){
clearInterval(heartbeatTimer);
heartbeatTimer = null;
}
const wasOnline = isOnline;
isOnline = false;
isConnectingOnline = false;
disconnectTransports(wasOnline);
remoteUsers.clear();
peerRetryCounts.clear();
peerMaxPresenceSeq.clear();
seenMessageIds.clear();
seenAudioPacketIds.clear();
clearAllScheduledRelayNodes();
activeConnectedBranch = '';
activeLogicalRoomKey = '';
activeRoomKey = '';
activeMqttBaseTopic = '';
activeMqttSignalTopic = '';
activeMqttDirectTopic = '';
activeMqttAudioTopic = '';
activeCryptoBundle = null;
inFlightAudioEncrypts = 0;
renderGroupCallUI();
if(!silent)notifyToast('⚪ ปิดสถานะออนไลน์รับสายแล้ว');
}
async function joinPeaGroupCall(shouldRingOthers = false,forceListenOnly = false){
if(inCall || isJoiningCall)return;
ensureAudioContextUnlocked(true);
if(!isOnline){
if(!isConnectingOnline){
await goOnlinePeaGroupCall(false);
}
if(!isOnline && activeRoomKey && activeCryptoBundle){
finalizeOnlineConnectedState();
}
}
if(!isOnline || !activeCryptoBundle)return;
stopIncomingRingAll();
isJoiningCall = true;
const myJoinEpoch = ++callJoinEpoch;
renderGroupCallUI();
if(!cachedServerTurnState.iceServers.length || Date.now()>= cachedServerTurnState.expiresAtMs){
await Promise.race([
ensureServerTurnIceServers(false,false).catch(()=> null),
new Promise((resolve)=> setTimeout(resolve,1800))
]);
}
let nextListenOnly = false;
let acquiredStream = null;
try{
if(!forceListenOnly && navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function'){
try{
acquiredStream = await navigator.mediaDevices.getUserMedia({
audio:{
echoCancellation:true,
noiseSuppression:true,
autoGainControl:true,
channelCount:{ideal:1},
sampleRate:{ideal:48000},
latency:{ideal:0.02}
},
video:false
});
}catch(err){
if(myJoinEpoch !== callJoinEpoch || !isOnline || inCall){
renderGroupCallUI();
return;
}
const errName = String(err?.name || '');
if(errName === 'NotFoundError' || errName === 'DevicesNotFoundError'){
nextListenOnly = true;
notifyToast('🎧 ไม่พบไมโครโฟนในเครื่อง เข้าสู่โหมดรับฟังเสียงกลุ่มอัตโนมัติ');
}else{
const errBox = document.getElementById('peaGcMicErrorBox');
if(errBox)errBox.classList.remove('hidden');
notifyToast('⚠️ กรุณาอนุญาตสิทธิ์ไมโครโฟน หรือกดปุ่มเข้าร่วมแบบรับฟังอย่างเดียว');
return;
}
}
}else{
nextListenOnly = true;
}
if(myJoinEpoch !== callJoinEpoch || !isOnline || inCall){
if(acquiredStream){
acquiredStream.getTracks().forEach((t)=>{
try{t.stop();}catch(e){}
});
}
renderGroupCallUI();
return;
}
}finally{
if(myJoinEpoch === callJoinEpoch){
isJoiningCall = false;
}
}
localStream = acquiredStream;
isListenOnlyMode = nextListenOnly;
document.getElementById('peaGcMicErrorBox')?.classList.add('hidden');
inCall = true;
isMuted = isListenOnlyMode;
callStartedAtMs = Date.now();
lastRoomVoiceActivityMs = callStartedAtMs;
const activeCtx = ensureAudioContextUnlocked(false);
if(activeCtx && activeCtx.state !== 'running' && activeCtx.state !== 'closed'){
await activeCtx.resume?.().catch(()=>{});
}
if(activeCtx)primeAudioContextHardware(activeCtx);
if(!syncGroupCallMqttBusTopics(true)&& mqttClient && mqttClient.connected && activeMqttAudioTopic){
try{mqttClient.subscribe([activeMqttAudioTopic],{qos:0});}catch(e){}
}
if(localStream){
startMicVoiceActivityMonitor(localStream);
}
if('wakeLock' in navigator && navigator.wakeLock?.request){
navigator.wakeLock.request('screen').then((w)=>{wakeLockSentinel = w;}).catch(()=>{});
}
if(callClockTimer)clearInterval(callClockTimer);
callClockTimer = setInterval(()=>{
if(!inCall)return;
resumePausedRemoteAudios(false);
if(sharedAudioCtx && sharedAudioCtx.state !== 'running' && sharedAudioCtx.state !== 'closed'){
sharedAudioCtx.resume?.().then(()=>{
primeAudioContextHardware(sharedAudioCtx);
}).catch(()=>{});
}
for(const m of remoteUsers.values()){
if(m.inCall && m.speaking){
lastRoomVoiceActivityMs = Date.now();
break;
}
}
flushPendingTurnRelayUsage(false).catch(()=>{});
const configuredIdleMin = Number(cachedServerTurnState?.turnStatus?.idleTimeoutMin);
const idleMin = Number.isFinite(configuredIdleMin)&& configuredIdleMin >= 0
?configuredIdleMin
:DEFAULT_IDLE_CALL_TIMEOUT_MIN;
if(idleMin > 0 && lastRoomVoiceActivityMs > 0 &&(Date.now()- lastRoomVoiceActivityMs)>=(idleMin * 60000)){
leavePeaGroupCall(true);
notifyToast(`🛡️ พักสายอัตโนมัติเนื่องจากไม่มีเสียงพูดคุยเกิน ${idleMin} นาที (ยังออนไลน์พร้อมรับสาย)`);
return;
}
updateCallClockLabels();
},1000);
playSoftCallTone(true);
if(shouldRingOthers){
publishRoomSignal('ring',{inCall:true,muted:isMuted,listenOnly:isListenOnlyMode});
}
publishRoomSignal('call-join',{inCall:true,muted:isMuted,listenOnly:isListenOnlyMode});
for(const[peerId,member]of remoteUsers.entries()){
if(member.inCall){
peerRetryCounts.set(peerId,0);
if(myId < peerId){
initiateOfferToPeer(peerId).catch(()=>{});
}
}
}
renderGroupCallUI();
}
function leavePeaGroupCall(silent = false){
callJoinEpoch++;
isJoiningCall = false;
if(!inCall){
renderGroupCallUI();
return;
}
inCall = false;
isMuted = false;
isListenOnlyMode = false;
callStartedAtMs = 0;
lastRoomVoiceActivityMs = 0;
flushPendingTurnRelayUsage(true).catch(()=>{});
if(!syncGroupCallMqttBusTopics(true)&& mqttClient && mqttClient.connected && activeMqttAudioTopic && typeof mqttClient.unsubscribe === 'function'){
try{mqttClient.unsubscribe(activeMqttAudioTopic);}catch(e){}
}
if(callClockTimer){
clearInterval(callClockTimer);
callClockTimer = null;
}
stopMicVoiceActivityMonitor();
Array.from(peerSessions.keys()).forEach(closePeerSession);
peerTransportKind.clear();
peerLastRelayTotalBytes.clear();
peerRetryCounts.clear();
clearAllScheduledRelayNodes();
seenAudioPacketIds.clear();
for(const tm of remoteSpeakingTimers.values())clearTimeout(tm);
remoteSpeakingTimers.clear();
if(localStream){
localStream.getTracks().forEach((t)=>{
try{t.stop();}catch(e){}
});
localStream = null;
}
if(wakeLockSentinel){
try{wakeLockSentinel.release().catch(()=>{});}catch(e){}
wakeLockSentinel = null;
}
if(isOnline){
publishRoomSignal('call-leave',{inCall:false,muted:false,listenOnly:false,speaking:false});
}
if(!silent){
playSoftCallTone(false);
notifyToast('📴 วางสายโทรกลุ่มแล้ว (ยังออนไลน์รอรับสายต่อ)');
}
renderGroupCallUI();
}
function togglePeaGroupCallMute(){
if(!inCall)return;
if(isListenOnlyMode || !localStream || !localStream.getAudioTracks().length){
notifyToast('🎧 เครื่องนี้อยู่ในโหมดรับฟังอย่างเดียว (ไม่พบไมโครโฟน)');
return;
}
isMuted = !isMuted;
localStream.getAudioTracks().forEach((track)=>{
track.enabled = !isMuted;
});
if(isMuted)isSelfSpeaking = false;
publishRoomSignal('presence');
renderGroupCallUI();
}
function selectPeaGroupCallPresetRoom(code){
if(isOnline || isConnectingOnline){
notifyToast('ℹ️ กรุณากดออฟไลน์ก่อนเปลี่ยนรหัสห้องสนทนา');
return;
}
const inp = document.getElementById('peaGcRoomInput');
if(inp)inp.value = normalizeRoomCode(code);
renderPresetButtonsState();
}
function renderPresetButtonsState(){
const cur = getCurrentRoomInputValue();
ROOM_PRESETS.forEach((p)=>{
const btn = document.getElementById('peaGcPreset_' + p.code);
if(!btn)return;
const active = cur === p.code;
btn.className = active
?'px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-600 text-white shadow-sm transition whitespace-nowrap'
:'px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition whitespace-nowrap';
});
}
function updateCallClockLabels(){
const sec = inCall && callStartedAtMs > 0?Math.floor((Date.now()- callStartedAtMs)/ 1000):0;
const txt = formatDurationClock(sec);
const modalClock = document.getElementById('peaGcCallTimerText');
const floatClock = document.getElementById('peaGcFloatTimerText');
if(modalClock)modalClock.textContent = txt;
if(floatClock)floatClock.textContent = txt;
updateAllTriggerButtonsUI();
}
function getActiveCounts(){
const totalOnline = isOnline?(1 + remoteUsers.size):0;
let activeInCallCount = inCall?1:0;
for(const m of remoteUsers.values()){
if(m.inCall)activeInCallCount++;
}
return{totalOnline,activeInCallCount};
}
function updateAllTriggerButtonsUI(){
const{totalOnline,activeInCallCount}= getActiveCounts();
const sec = inCall && callStartedAtMs > 0?Math.floor((Date.now()- callStartedAtMs)/ 1000):0;
const clockTxt = formatDurationClock(sec);
const isRinging = Boolean(ringTimer);
const effectiveBranch =(isOnline || isConnectingOnline)&& activeConnectedBranch
?activeConnectedBranch
:getActiveBranchName();
const sharedState ={
isOnline,
inCall,
isJoiningCall,
isRinging,
isMuted:isMuted || isListenOnlyMode,
isListenOnly:isListenOnlyMode,
encrypted:Boolean(isOnline && activeCryptoBundle),
totalOnline,
activeInCallCount,
clockTxt,
roomCode:getCurrentRoomInputValue(),
branch:effectiveBranch
};
window.__peaGroupCallState = sharedState;
const btnConfigs =[
{id:'peaGroupCallMainBtn',compact:false},
{id:'peaGroupCallLeftHeroBtn',compact:false},
{id:'peaGroupCallTechBtn',compact:false},
{id:'btnScadaToolbarGroupCall',compact:true}
];
btnConfigs.forEach(({id,compact})=>{
applyTriggerButtonVisual(document.getElementById(id),compact,sharedState);
});
}
function renderGroupCallUI(){
const modal = document.getElementById('peaGroupCallModal');
const branchLabelEl = document.getElementById('peaGcBranchScopeText');
const cryptoBadgeEl = document.getElementById('peaGcCryptoBadge');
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
const effectiveBranch =(isOnline || isConnectingOnline)&& activeConnectedBranch
?activeConnectedBranch
:getActiveBranchName();
const roleLbl = getCurrentRoleLabel();
if(branchLabelEl){
branchLabelEl.textContent = `${effectiveBranch} · ${roleLbl}`;
}
if(cryptoBadgeEl){
const hasKey = Boolean(activeCryptoBundle || readStoredMqttSecretKey());
if(isOnline && activeCryptoBundle){
cryptoBadgeEl.textContent = '🔒 AES-256-GCM ทำงานอยู่';
cryptoBadgeEl.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-400/35 shrink-0';
}else if(hasKey){
cryptoBadgeEl.textContent = '🔒 พร้อมเข้ารหัส AES-256-GCM';
cryptoBadgeEl.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-800 text-emerald-300/90 border border-slate-700 shrink-0';
}else{
cryptoBadgeEl.textContent = '⚠️ รอซิงก์กุญแจเข้ารหัส';
cryptoBadgeEl.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-950/80 text-amber-300 border border-amber-500/40 shrink-0';
}
}
if(nameInp && !isOnline && !isConnectingOnline && !nameInp.value.trim()){
nameInp.value = getDefaultDisplayName();
}
if(roomInp && !isOnline && !isConnectingOnline && !roomInp.value.trim()){
roomInp.value = localStorage.getItem(ROOM_STORAGE_KEY)|| 'MAIN';
}
if(nameInp)nameInp.disabled = isOnline || isConnectingOnline;
if(roomInp)roomInp.disabled = isOnline || isConnectingOnline;
renderPresetButtonsState();
const{totalOnline,activeInCallCount}= getActiveCounts();
if(activeInCallCount === 0 && ringTimer){
stopIncomingRingAll();
}
if(onlineBtn){
if(isConnectingOnline){
onlineBtn.textContent = '⏳ กำลังเข้ารหัสและเชื่อมต่อห้องลับ...';
onlineBtn.className = 'w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-bold bg-slate-700 text-slate-200 cursor-wait transition';
}else if(isOnline){
onlineBtn.textContent = '⚪ ออฟไลน์ (กดเพื่อปิดรับสาย)';
onlineBtn.className = 'w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-bold bg-slate-700 hover:bg-slate-600 text-slate-100 border border-slate-600 transition';
}else{
onlineBtn.textContent = '🟢 กดเพื่อออนไลน์ (พร้อมรับสาย)';
onlineBtn.className = 'w-full min-h-[46px] px-4 py-2.5 rounded-xl text-sm font-bold bg-[#06c755] hover:bg-[#05b34c] text-white shadow-md transition';
}
}
if(!isOnline){
if(statusBar){
if(isConnectingOnline){
statusBar.textContent = '⏳ กำลังสร้างหัวข้อลับ HMAC และเชื่อมต่อแบบเข้ารหัส AES-256-GCM...';
statusBar.className = 'mt-3 px-3 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-300 text-center';
}else if(lastCryptoStatusError === 'missing_key'){
statusBar.textContent = '🔒 ไม่พบกุญแจเข้ารหัสจากเซิร์ฟเวอร์ · กรุณาออกจากระบบแล้วเข้าสู่ระบบใหม่เพื่อซิงก์กุญแจความปลอดภัย';
statusBar.className = 'mt-3 px-3 py-2.5 rounded-xl bg-amber-950/60 border border-amber-500/45 text-xs text-amber-200 text-center';
}else if(lastCryptoStatusError === 'unsupported_crypto'){
statusBar.textContent = '🔒 เบราว์เซอร์นี้ไม่รองรับ WebCrypto AES-256-GCM (ต้องเปิดผ่าน HTTPS หรือ Localhost)';
statusBar.className = 'mt-3 px-3 py-2.5 rounded-xl bg-amber-950/60 border border-amber-500/45 text-xs text-amber-200 text-center';
}else{
statusBar.textContent = 'สถานะ: ออฟไลน์ · เข้ารหัสสายและพรางหัวข้อด้วยกุญแจลับเมื่อออนไลน์';
statusBar.className = 'mt-3 px-3 py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-400 text-center';
}
}
if(userListEl)userListEl.innerHTML = '';
document.getElementById('peaGcMicErrorBox')?.classList.add('hidden');
document.getElementById('peaGcModalRingBox')?.classList.add('hidden');
onlinePanel?.classList.add('hidden');
floatBar?.classList.add('hidden');
updateAllTriggerButtonsUI();
return;
}
onlinePanel?.classList.remove('hidden');
if(userListEl){
const allMembers =[
{
id:myId,
name:getCurrentNameValue(),
roleLabel:roleLbl,
isSelf:true,
inCall,
muted:isMuted || isListenOnlyMode,
listenOnly:isListenOnlyMode,
speaking:inCall && !isMuted && !isListenOnlyMode && isSelfSpeaking
},
...Array.from(remoteUsers.values()).map((u)=>({...u,isSelf:false}))
];
userListEl.innerHTML = allMembers.map((u)=>{
let stateLabel = 'พร้อมรับสาย';
let stateColorCls = 'text-emerald-400';
if(u.inCall){
if(u.listenOnly){
stateLabel = '🎧 รับฟังในสาย';
stateColorCls = 'text-sky-300 font-semibold';
}else if(u.muted){
stateLabel = '🔇 ปิดไมค์';
stateColorCls = 'text-amber-300 font-semibold';
}else if(u.speaking){
stateLabel = '🔊 กำลังพูด...';
stateColorCls = 'text-emerald-300 font-bold';
}else{
stateLabel = '📞 อยู่ในสาย';
stateColorCls = 'text-emerald-300 font-semibold';
}
}
const selfTag = u.isSelf?' (คุณ)':'';
const subMeta = u.roleLabel?` · ${escHtml(u.roleLabel)}`:'';
const rowBorder = u.speaking?'border-emerald-400/70 bg-emerald-950/35':'border-slate-800 bg-slate-900/90';
return `<li class="px-3 py-2.5 rounded-xl border ${rowBorder} flex items-center justify-between gap-2 text-xs">
                    <div class="min-w-0 truncate">
                        <span class="font-semibold text-slate-100">${escHtml(u.name)}${selfTag}</span>
                        <span class="text-slate-400">${subMeta}</span>
                    </div>
                    <span class="shrink-0 whitespace-nowrap ${stateColorCls}">${stateLabel}</span>
                </li>`;
}).join('');
}
if(inCall){
callBtn?.classList.add('hidden');
inCallControls?.classList.remove('hidden');
inCallControls?.classList.add('grid');
if(statusBar){
const qualityBadge = getActiveCallTransportBadgeInfo();
statusBar.innerHTML = `🔊 คุยสายสด (${activeInCallCount} คน) · <span class="${qualityBadge.cls}">${escHtml(qualityBadge.label)}</span> · <span id="peaGcCallTimerText" class="font-mono font-bold text-emerald-300 tabular-nums">00:00</span>`;
statusBar.className = 'mt-3 px-3 py-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200 text-center tabular-nums';
updateCallClockLabels();
}
const muteLabel = isListenOnlyMode
?'🎧 โหมดรับฟัง'
:(isMuted?'🔇 เปิดไมค์พูด':'🎙️ ปิดไมค์ชั่วคราว');
const muteCls = isMuted
?'min-h-[46px] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-slate-700 hover:bg-slate-600 text-amber-300 border border-amber-400/40 transition'
:'min-h-[46px] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition';
if(muteBtn){
muteBtn.textContent = muteLabel;
muteBtn.className = muteCls;
}
if(floatMuteBtn){
floatMuteBtn.textContent = isListenOnlyMode?'🎧 รับฟัง':(isMuted?'🔇 เปิดไมค์':'🎙️ ปิดไมค์');
}
if(floatCountEl){
floatCountEl.textContent = `สายกลุ่ม (${activeInCallCount} คน)`;
}
const isModalHidden = !modal || modal.classList.contains('hidden');
if(floatBar)floatBar.classList.toggle('hidden',!isModalHidden);
}else{
callBtn?.classList.remove('hidden');
inCallControls?.classList.add('hidden');
inCallControls?.classList.remove('grid');
floatBar?.classList.add('hidden');
if(callBtn){
callBtn.disabled = isJoiningCall;
if(isJoiningCall){
callBtn.textContent = '⏳ กำลังเปิดไมโครโฟนเชื่อมต่อสาย...';
}else{
callBtn.textContent = activeInCallCount > 0
?`📞 เข้าร่วมสายกลุ่มทันที (คุยอยู่ ${activeInCallCount} คน)`
:'📞 โทรกลุ่ม (เรียกคนที่ออนไลน์ในห้อง)';
}
}
if(statusBar){
statusBar.textContent = `🟢 ออนไลน์พร้อมรับสาย · สมาชิกในห้อง ${totalOnline} คน · 🔒 เข้ารหัสปลายทาง`;
statusBar.className = 'mt-3 px-3 py-2.5 rounded-xl bg-slate-950/80 border border-emerald-500/30 text-xs text-emerald-300 text-center tabular-nums';
}
}
updateAllTriggerButtonsUI();
}
function getActiveCallTransportBadgeInfo(){
let inCallRemotePeers = 0;
let connectedRtcPeers = 0;
let turnRelayPeers = 0;
let fallbackRelayPeers = 0;
for(const[peerId,member]of remoteUsers.entries()){
if(!member.inCall)continue;
inCallRemotePeers++;
if(isPeerWebRtcConnected(peerId)){
connectedRtcPeers++;
if(peerTransportKind.get(peerId)=== 'turn'){
turnRelayPeers++;
}
}else{
fallbackRelayPeers++;
}
}
if(inCallRemotePeers === 0){
const hasAnyTurn = Boolean((cachedServerTurnState && cachedServerTurnState.turnEnabled)|| readCustomTurnConfig());
return{
label:hasAnyTurn?'🟢 เสียง HD พร้อมคุย (TURN 4G/5G)':'🟢 เสียง HD พร้อมคุย',
cls:'font-bold text-emerald-300'
};
}
if(fallbackRelayPeers > 0 && connectedRtcPeers === 0){
return{
label:'🟡 โหมดสำรองประหยัดคลื่น',
cls:'font-bold text-amber-300'
};
}
if(turnRelayPeers > 0){
return{
label:'🟢 เสียง HD (ทะลุ 4G/5G TURN)',
cls:'font-bold text-sky-300'
};
}
return{
label:'🟢 เสียง HD (ต่อตรง)',
cls:'font-bold text-emerald-300'
};
}
function openPeaGroupCallModal(){
if(!isAppLoggedIn()){
notifyToast('🔒 กรุณาเข้าสู่ระบบก่อนใช้งานโทรกลุ่มออนไลน์');
return;
}
ensureAudioContextUnlocked(true);
injectPeaGroupCallDOM();
const modal = document.getElementById('peaGroupCallModal');
if(!modal)return;
modal.classList.remove('hidden');
document.getElementById('peaGroupCallRingBanner')?.classList.add('hidden');
document.getElementById('peaGroupCallFloatingBar')?.classList.add('hidden');
refreshPeaGcTurnUiBadge();
ensureServerTurnIceServers(false,true).catch(()=>{});
renderGroupCallUI();
}
function closePeaGroupCallModal(){
document.getElementById('peaGroupCallModal')?.classList.add('hidden');
if(ringTimer){
document.getElementById('peaGroupCallRingBanner')?.classList.remove('hidden');
}
renderGroupCallUI();
}
function injectPeaGroupCallDOM(){
ensureRemoteAudioPool(4,false);
if(!document.getElementById('peaGroupCallCustomStyles')){
const styleEl = document.createElement('style');
styleEl.id = 'peaGroupCallCustomStyles';
styleEl.textContent = '.pea-gc-masked-secret{-webkit-text-security:disc;text-security:disc;}';
(document.head || document.body)?.appendChild(styleEl);
}
if(!document.getElementById('peaGroupCallRingBanner')){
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
if(!document.getElementById('peaGroupCallFloatingBar')){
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
if(!document.getElementById('peaGroupCallModal')){
const modal = document.createElement('div');
modal.id = 'peaGroupCallModal';
modal.className = 'hidden fixed inset-0 z-[1450] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4';
modal.addEventListener('click',(ev)=>{
if(ev.target === modal)closePeaGroupCallModal();
});
const presetButtonsHtml = ROOM_PRESETS.map((p)=>
`<button type="button" id="peaGcPreset_${p.code}" onclick="selectPeaGroupCallPresetRoom('${p.code}')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-800 text-slate-300 border border-slate-700 transition whitespace-nowrap">${escHtml(p.label)}</button>`
).join('');
modal.innerHTML = `
                <div role="dialog" aria-modal="true" aria-labelledby="peaGcDialogTitle" class="w-full max-w-md bg-[#161c26] text-slate-100 rounded-2xl border border-slate-700/80 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
                    <div class="px-4 py-3.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2">
                        <div class="min-w-0">
                            <h3 id="peaGcDialogTitle" class="text-base font-bold text-[#06c755] flex items-center gap-2 truncate">📞 โทรกลุ่มออนไลน์ (ศูนย์สั่งการ ↔ ช่าง)</h3>
                            <div class="flex items-center gap-2 flex-wrap mt-0.5">
                                <p id="peaGcBranchScopeText" class="text-[11px] text-slate-400 truncate">กฟส.บึง</p>
                                <span id="peaGcCryptoBadge" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-800 text-emerald-300/90 border border-slate-700 shrink-0">🔒 พร้อมเข้ารหัส AES-256-GCM</span>
                            </div>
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

                            <div class="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2">
                                <div class="flex items-center justify-between gap-2 text-[11px]">
                                    <span class="font-bold text-teal-300">📻 วอเสียงสั้น Push-to-Talk (ทะลุ 4G/5G ทุกค่าย)</span>
                                    <span id="peaGcPttStatusLabel" class="text-[10.5px] text-slate-400 tabular-nums">พร้อมส่ง</span>
                                </div>
                                <button type="button" id="peaGcPttHoldBtn"
                                    onmousedown="startPeaGroupCallPtt(event)"
                                    onmouseup="stopPeaGroupCallPtt(event)"
                                    onmouseleave="stopPeaGroupCallPtt(event)"
                                    ontouchstart="startPeaGroupCallPtt(event)"
                                    ontouchend="stopPeaGroupCallPtt(event)"
                                    ontouchcancel="stopPeaGroupCallPtt(event)"
                                    class="w-full min-h-[44px] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold bg-teal-600 hover:bg-teal-500 active:bg-amber-500 active:text-slate-950 text-white select-none transition">
                                    📻 กดค้างเพื่อพูดวอเสียงสั้น (ปล่อยเพื่อส่ง)
                                </button>
                            </div>

                            <p class="text-[11px] text-slate-400 leading-relaxed text-center">
                                ย่อหน้าต่างนี้เพื่อเปิดดูแผนที่ SCADA หรือใบงานซ่อมไปพร้อมกับคุยสายได้ทันที · กดวางสายเพื่อปิดไมค์แต่ยังคงออนไลน์รอรับสายรอบถัดไป
                            </p>
                        </div>

                        <div class="pt-2 border-t border-slate-800/80">
                            <div class="flex items-center justify-between gap-2">
                                <button type="button" id="peaGcTurnToggleBtn" aria-expanded="false" onclick="togglePeaGcTurnConfigBox()" class="text-[11px] font-bold text-slate-400 hover:text-sky-300 transition text-left">
                                    🌐 ตั้งค่า TURN Relay ทะลุเครือข่ายมือถือ 4G/5G ▾
                                </button>
                                <span id="peaGcTurnActiveBadge" class="text-[10px] font-semibold text-slate-500 text-right">ใช้ STUN+WSS สมูทโหมด</span>
                            </div>
                            <div id="peaGcTurnConfigBox" class="hidden mt-2 p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-3 text-xs">
                                <div id="peaGcServerTurnStatusBox" class="p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1.5">
                                    <div class="flex items-center justify-between gap-2">
                                        <span class="font-bold text-sky-300 text-[11px] min-w-0">☁️ TURN ศูนย์กลางอัตโนมัติ (แจกทุกเครื่อง 40 กลุ่ม)</span>
                                        <button type="button" onclick="syncPeaGcServerTurnNow()" class="shrink-0 whitespace-nowrap px-2.5 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold text-[10px] border border-slate-700">🔄 ซิงก์</button>
                                    </div>
                                    <div id="peaGcServerTurnQuotaSummary" class="text-[11px] text-slate-300 leading-snug">ยังไม่ได้ผูก Cloudflare TURN ศูนย์กลาง · ทำงานในโหมด STUN + Smooth WSS 120ms</div>
                                    <div id="peaGcServerTurnQuotaBarWrap" class="hidden w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                                        <div id="peaGcServerTurnQuotaBarFill" class="h-full bg-emerald-400 transition-all" style="width:0%"></div>
                                    </div>
                                </div>

                                <div id="peaGcServerTurnAdminSection" class="hidden p-2.5 rounded-xl bg-sky-950/25 border border-sky-500/30 space-y-2">
                                    <div class="flex items-center justify-between gap-2">
                                        <span class="font-extrabold text-emerald-300 text-[11px]">🛡️ ตั้งค่าแอดมิน: Cloudflare TURN ฟรี 1,000 GB + ล็อก 0 บาท</span>
                                    </div>
                                    <div>
                                        <label for="peaGcCfTurnKeyIdInput" class="block text-[10.5px] font-semibold text-slate-300 mb-0.5">Cloudflare TURN Key ID (Token ID)</label>
                                        <input type="text" id="peaGcCfTurnKeyIdInput" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" placeholder="วางค่า TURN Key ID จากหน้า Cloudflare Realtime > TURN" class="w-full px-2.5 py-1.5 rounded-lg !bg-slate-900 !text-slate-100 !border-slate-700 font-mono text-[11px]">
                                    </div>
                                    <div>
                                        <label for="peaGcCfTurnApiTokenInput" class="block text-[10.5px] font-semibold text-slate-300 mb-0.5">Cloudflare API Token (Secret · เข้ารหัสเก็บเฉพาะบนเซิร์ฟเวอร์)</label>
                                        <input type="text" id="peaGcCfTurnApiTokenInput" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" placeholder="วางค่า API Token / Secret (เว้นว่างหากใช้ค่าเดิม)" class="pea-gc-masked-secret w-full px-2.5 py-1.5 rounded-lg !bg-slate-900 !text-slate-100 !border-slate-700 font-mono text-[11px]">
                                    </div>
                                    <div class="grid grid-cols-2 gap-2">
                                        <div>
                                            <label for="peaGcTurnHardCapInput" class="block text-[10.5px] font-semibold text-slate-300 mb-0.5">เพดานตัดฟรี (GB/เดือน)</label>
                                            <input type="number" id="peaGcTurnHardCapInput" min="10" max="950" value="900" class="w-full px-2.5 py-1.5 rounded-lg !bg-slate-900 !text-emerald-300 !border-slate-700 font-bold text-[11px]">
                                        </div>
                                        <div>
                                            <label for="peaGcTurnIdleMinInput" class="block text-[10.5px] font-semibold text-slate-300 mb-0.5">พักสายเงียบ (นาที)</label>
                                            <input type="number" id="peaGcTurnIdleMinInput" min="0" max="180" value="15" class="w-full px-2.5 py-1.5 rounded-lg !bg-slate-900 !text-slate-100 !border-slate-700 font-bold text-[11px]">
                                        </div>
                                    </div>
                                    <label for="peaGcTurnBranchNodeOnlyChk" class="flex items-center gap-2 text-[10.5px] text-slate-300 cursor-pointer select-none pt-0.5">
                                        <input type="checkbox" id="peaGcTurnBranchNodeOnlyChk" class="rounded border-slate-600">
                                        <span>ผูกแยกเฉพาะโหนดชีตสาขานี้ (ได้โควตาแยก 1,000 GB ต่อโหนด)</span>
                                    </label>
                                    <div class="flex items-center justify-between gap-1.5 pt-1">
                                        <button type="button" id="peaGcDisableServerTurnBtn" onclick="disablePeaGcServerTurnConfig()" class="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-rose-300 font-bold text-[11px]">ปิด TURN ศูนย์กลาง</button>
                                        <button type="button" id="peaGcSaveServerTurnBtn" onclick="savePeaGcServerTurnConfig()" class="px-3 py-1.5 rounded-lg bg-[#06c755] hover:bg-[#05b34c] text-white font-extrabold text-[11px] shadow">☁️ บันทึกแจกทุกเครื่อง</button>
                                    </div>
                                </div>

                                <details class="group pt-1 border-t border-slate-800/80">
                                    <summary class="cursor-pointer text-[10.5px] font-semibold text-slate-400 hover:text-slate-200 select-none">📱 ตั้งค่า TURN เฉพาะเครื่องนี้ (สำรองรายเครื่อง)</summary>
                                    <div class="mt-2 space-y-2">
                                        <div>
                                            <label for="peaGcTurnUrlInput" class="block text-[10.5px] font-semibold text-slate-400 mb-0.5">TURN / TURNS URL</label>
                                            <input type="text" id="peaGcTurnUrlInput" placeholder="เช่น turn:turn.example.com:3478 หรือ turns:turn.example.com:443" class="w-full px-2.5 py-1.5 rounded-lg !bg-slate-900 !text-slate-100 !border-slate-700 font-mono text-[11px]">
                                        </div>
                                        <div class="grid grid-cols-2 gap-2">
                                            <div>
                                                <label for="peaGcTurnUserInput" class="block text-[10.5px] font-semibold text-slate-400 mb-0.5">Username</label>
                                                <input type="text" id="peaGcTurnUserInput" placeholder="username" class="w-full px-2.5 py-1.5 rounded-lg !bg-slate-900 !text-slate-100 !border-slate-700 text-[11px]">
                                            </div>
                                            <div>
                                                <label for="peaGcTurnPassInput" class="block text-[10.5px] font-semibold text-slate-400 mb-0.5">Credential</label>
                                                <input type="text" id="peaGcTurnPassInput" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" placeholder="password / token" class="pea-gc-masked-secret w-full px-2.5 py-1.5 rounded-lg !bg-slate-900 !text-slate-100 !border-slate-700 text-[11px]">
                                            </div>
                                        </div>
                                        <div class="flex items-center justify-end gap-1.5 pt-1">
                                            <button type="button" onclick="clearPeaGcTurnConfig()" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[11px]">ล้างค่าเครื่องนี้</button>
                                            <button type="button" onclick="savePeaGcTurnConfig()" class="px-3 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-[11px]">บันทึกเฉพาะเครื่องนี้</button>
                                        </div>
                                    </div>
                                </details>
                            </div>
                        </div>
                    </div>
                </div>
            `;
document.body.appendChild(modal);
refreshPeaGcTurnUiBadge();
}
}
function injectGroupCallTriggerButtons(){
const mainHeaderBar = document.getElementById('mainHeaderActionBtns');
if(mainHeaderBar && !document.getElementById('peaGroupCallMainBtn')){
const btn = document.createElement('button');
btn.type = 'button';
btn.id = 'peaGroupCallMainBtn';
btn.onclick = openPeaGroupCallModal;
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
heroBtn.onclick = openPeaGroupCallModal;
leftHeroQuickWrap.appendChild(heroBtn);
}
const gpsBtn = document.getElementById('gpsToggleBtn');
const techHeaderBar = gpsBtn?gpsBtn.parentElement:null;
if(techHeaderBar && !document.getElementById('peaGroupCallTechBtn')){
const tBtn = document.createElement('button');
tBtn.type = 'button';
tBtn.id = 'peaGroupCallTechBtn';
tBtn.onclick = openPeaGroupCallModal;
techHeaderBar.insertBefore(tBtn,gpsBtn);
}
const scadaBar = document.getElementById('scadaControlToolbar');
const scadaRightGroup = scadaBar?scadaBar.querySelector('.flex.items-center.gap-1\\.5.flex-wrap:last-child'):null;
if(scadaRightGroup && !document.getElementById('btnScadaToolbarGroupCall')){
const sBtn = document.createElement('button');
sBtn.type = 'button';
sBtn.id = 'btnScadaToolbarGroupCall';
sBtn.onclick = openPeaGroupCallModal;
scadaRightGroup.insertBefore(sBtn,scadaRightGroup.firstChild);
}
updateAllTriggerButtonsUI();
}
function togglePeaGroupCallOnline(){
if(isOnline || isConnectingOnline){
goOfflinePeaGroupCall(false);
}else{
goOnlinePeaGroupCall();
}
}
function startOrJoinPeaGroupCall(){
let someoneAlreadyInCall = false;
for(const m of remoteUsers.values()){
if(m.inCall){
someoneAlreadyInCall = true;
break;
}
}
joinPeaGroupCall(!someoneAlreadyInCall,false);
}
function getPeaGroupCallSecurityStatus(){
const sharedBus = getSharedMqttBus();
const sharedStats = sharedBus && typeof sharedBus.getStats === 'function'?sharedBus.getStats():null;
return{
protocolVersion:2,
cipher:'AES-256-GCM',
topicDerivation:'HMAC-SHA-256',
antiReplayWindow:REPLAY_WINDOW_SIZE,
hasSecretKey:Boolean(readStoredMqttSecretKey()),
isOnline,
inCall,
encryptedActive:Boolean(isOnline && activeCryptoBundle),
keyFingerprint:activeCryptoBundle?activeCryptoBundle.keyFingerprint:'',
roomToken:activeRoomKey || '',
sharedMqttBusActive:Boolean(sharedBus),
sharedMqttBusStats:sharedStats,
mqttTopics:{
signalTopic:activeMqttSignalTopic || '',
directTopic:activeMqttDirectTopic || '',
audioTopic:activeMqttAudioTopic || ''
},
audioLatencyProfile:{
contextLatencyHint:'interactive',
contextBaseLatencyMs:sharedAudioCtx && typeof sharedAudioCtx.baseLatency === 'number'
?Math.round(sharedAudioCtx.baseLatency * 10000)/ 10
:null,
workletReady:Boolean(sharedAudioCtx && registeredWorkletContexts && registeredWorkletContexts.has(sharedAudioCtx)),
captureEngine:activeCaptureEngine,
scriptProcessorFallbackSamples:SCRIPT_PROCESSOR_FALLBACK_SAMPLES,
relayFrameSamples:AUDIO_RELAY_FRAME_SAMPLES,
relayFrameMs:Math.round((AUDIO_RELAY_FRAME_SAMPLES / AUDIO_RELAY_SAMPLE_RATE)* 1000),
relayPreRollSamples:AUDIO_RELAY_PREROLL_SAMPLES,
relayInitialLeadMs:Math.round(RELAY_INITIAL_JITTER_SEC * 1000),
relaySoftCatchupMs:Math.round(RELAY_SOFT_CATCHUP_SEC * 1000),
relayMaxQueueMs:Math.round(RELAY_MAX_QUEUE_SEC * 1000),
webrtcPlayoutDelayHintMs:Math.round(WEBRTC_PLAYOUT_DELAY_HINT_SEC * 1000),
adaptiveWebRtcJitterBuffer:WEBRTC_PLAYOUT_DELAY_HINT_SEC <= 0,
opusPtimeMs:OPUS_TARGET_PTIME_MS,
workletPaused:relayWorkletPaused,
audioContextState:sharedAudioCtx?sharedAudioCtx.state:'none',
peerAudioStates:Array.from(peerSessions.entries()).map(([pid,sess])=>{
const aid = 'peaGcRemoteAudio_' + String(pid).replace(/[^a-zA-Z0-9_-]/g,'_');
const ael = document.getElementById(aid);
return{
peerId:pid,
rtcConnected:isPeerWebRtcConnected(pid),
rtcAudioVerified:Boolean(sess.rtcAudioVerified),
transportKind:peerTransportKind.get(pid)|| 'unknown',
isPlaying:isPeerWebRtcAudioPlaying(pid),
webAudioBridge:Boolean(sess.webRtcCtxSource),
elemPaused:ael?Boolean(ael.paused):null,
elemMuted:ael?Boolean(ael.muted):null
};
})
},
turnRelayStatus:{
serverTurnEnabled:Boolean(cachedServerTurnState.turnEnabled),
quotaGuardTripped:Boolean(cachedServerTurnState.quotaGuardTripped),
provider:cachedServerTurnState.provider || '',
turnStatus:cachedServerTurnState.turnStatus || null,
hasLocalDeviceOverride:Boolean(readCustomTurnConfig())
},
rejectedPackets:rejectedCryptoPacketCount,
lastError:lastCryptoStatusError || ''
};
}
Object.assign(window,{
openPeaGroupCallModal,
closePeaGroupCallModal,
togglePeaGroupCallOnline,
goOnlinePeaGroupCall,
goOfflinePeaGroupCall,
startOrJoinPeaGroupCall,
joinPeaGroupCall,
leavePeaGroupCall,
togglePeaGroupCallMute,
stopPeaGroupCallRinging:stopIncomingRingAll,
selectPeaGroupCallPresetRoom,
getPeaGroupCallSecurityStatus
});
if(authSyncBc){
authSyncBc.onmessage =(ev)=>{
const msg = ev && ev.data;
if(!msg || typeof msg !== 'object')return;
if(msg.type === 'PEA_MQTT_KEY_SYNC'){
const syncedKey = isValidMqttSecretKey(msg.key)?msg.key.trim():readStoredMqttSecretKey();
if(!syncedKey)return;
lastCryptoStatusError = '';
if(isOnline && !inCall && !isJoiningCall && cachedSecretKeyRaw && syncedKey !== cachedSecretKeyRaw){
clearCachedCryptoState();
goOfflinePeaGroupCall(true,true);
goOnlinePeaGroupCall(true);
}else{
renderGroupCallUI();
}
}
};
}
function bootstrapPeaGroupCall(){
injectPeaGroupCallDOM();
injectGroupCallTriggerButtons();
lastKnownLoggedIn = isAppLoggedIn();
lastAutoSyncedUser = String(rawGet('elec_app_current_user')|| '').trim();
const onUserGestureUnlockAudio =()=>{
if(isOnline || isConnectingOnline || inCall || isJoiningCall || ringTimer){
ensureAudioContextUnlocked(true);
}
};
try{
window.addEventListener('pointerdown',onUserGestureUnlockAudio,{passive:true});
window.addEventListener('touchend',onUserGestureUnlockAudio,{passive:true});
window.addEventListener('click',onUserGestureUnlockAudio,{passive:true});
window.addEventListener('keydown',onUserGestureUnlockAudio,{passive:true});
}catch(e){}
try{
if(lastKnownLoggedIn && sessionStorage.getItem(AUTO_ONLINE_SESSION_KEY)=== '1'){
goOnlinePeaGroupCall(true);
}
}catch(e){}
let lastKnownTurnScopeKey = getCurrentTurnScopeKey();
setInterval(()=>{
injectGroupCallTriggerButtons();
const nowLogged = isAppLoggedIn();
const curUser = String(rawGet('elec_app_current_user')|| '').trim();
const curTurnScope = getCurrentTurnScopeKey();
if(lastKnownLoggedIn && !nowLogged){
if(isOnline || isConnectingOnline || inCall || isJoiningCall){
goOfflinePeaGroupCall(true,false);
}else{
try{sessionStorage.removeItem(AUTO_ONLINE_SESSION_KEY);}catch(e){}
}
clearCachedCryptoState();
resetCachedServerTurnState('');
antiReplayGuard.clear();
closePeaGroupCallModal();
}else if(nowLogged){
if(curTurnScope !== lastKnownTurnScopeKey){
resetCachedServerTurnState(curTurnScope);
refreshPeaGcTurnUiBadge();
const modalEl = document.getElementById('peaGroupCallModal');
if(inCall ||(modalEl && !modalEl.classList.contains('hidden'))){
ensureServerTurnIceServers(true,!inCall).catch(()=>{});
}
}
if(curUser !== lastAutoSyncedUser && !isOnline && !isConnectingOnline){
const nameInp = document.getElementById('peaGcNameInput');
if(nameInp)nameInp.value = getDefaultDisplayName();
}else if(isOnline && activeCryptoBundle){
const curSecret = readStoredMqttSecretKey();
if(!curSecret){
clearCachedCryptoState();
goOfflinePeaGroupCall(true,false);
}else if(!inCall && !isJoiningCall){
const curRoom = getCurrentRoomInputValue();
const isGlobalShared = curRoom.startsWith('GLOBAL:')|| curRoom.startsWith('ALL-');
const currentBranch = getActiveBranchName();
const keyRotated = Boolean(cachedSecretKeyRaw && curSecret !== cachedSecretKeyRaw);
if(keyRotated ||(!isGlobalShared && activeConnectedBranch && currentBranch !== activeConnectedBranch)){
if(keyRotated)clearCachedCryptoState();
goOfflinePeaGroupCall(true,true);
goOnlinePeaGroupCall(true);
}
}
}
}
lastKnownLoggedIn = nowLogged;
lastAutoSyncedUser = curUser;
lastKnownTurnScopeKey = curTurnScope;
},1200);
let lastNetworkHandoverAtMs = 0;
function handleNetworkHandoverDuringCall(){
if(!isOnline && !isConnectingOnline)return;
const now = Date.now();
if(now - lastNetworkHandoverAtMs < 2500)return;
lastNetworkHandoverAtMs = now;
if(!getSharedMqttBus()&& mqttClient && !mqttClient.connected){
connectMqttSignalBus();
}
if(inCall){
for(const peerId of peerSessions.keys()){
triggerPeerIceRestart(peerId).catch(()=>{});
}
}
}
try{
window.addEventListener('online',handleNetworkHandoverDuringCall);
if(navigator.connection && typeof navigator.connection.addEventListener === 'function'){
navigator.connection.addEventListener('change',handleNetworkHandoverDuringCall);
}
}catch(e){}
window.addEventListener('pagehide',()=>{
if(isOnline || inCall || isJoiningCall)goOfflinePeaGroupCall(true,true);
});
window.addEventListener('beforeunload',()=>{
if(isOnline || inCall || isJoiningCall)goOfflinePeaGroupCall(true,true);
});
}
const inboundPttClips = new Map();
let activePttRecorder = null;
let activePttStream = null;
let activePttChunks =[];
let activePttMaxTimer = null;
let isPttHolding = false;
function isCurrentUserAdminRole(){
if(!isAppLoggedIn())return false;
try{
if(typeof window.isCurrentUserAdmin === 'function')return Boolean(window.isCurrentUserAdmin());
if(window.PeaCore && typeof window.PeaCore.isCurrentUserAdmin === 'function')return Boolean(window.PeaCore.isCurrentUserAdmin());
}catch(e){}
const baseRole = String(rawGet('elec_app_current_role')|| '').split('::')[0].trim().toLowerCase();
return baseRole === 'admin';
}
function refreshPeaGcTurnUiBadge(){
const badge = document.getElementById('peaGcTurnActiveBadge');
const localCfg = readCustomTurnConfig();
const st = cachedServerTurnState?.turnStatus || null;
const serverEnabled = Boolean(cachedServerTurnState?.turnEnabled);
const guardTripped = Boolean(cachedServerTurnState?.quotaGuardTripped || st?.quotaGuardTripped);
const mintError = String(cachedServerTurnState?.turnMintError || st?.turnMintError || '').trim();
if(badge){
if(guardTripped){
badge.textContent = `🛡️ ล็อกเพดานฟรี ${st?.hardCapGb || 900} GB (โหมดสำรอง 0฿)`;
badge.className = 'text-[10px] font-bold text-amber-300 text-right';
}else if(mintError){
badge.textContent = '⚠️ TURN ขัดข้องชั่วคราว (ใช้โหมดสำรอง)';
badge.className = 'text-[10px] font-bold text-amber-300 text-right';
}else if(serverEnabled){
const usedTxt = st && Number.isFinite(Number(st.usedGb))?`${Number(st.usedGb).toFixed(2)}/${st.hardCapGb || 900} GB`:'พร้อมใช้';
badge.textContent = `🟢 TURN ศูนย์กลาง 4G/5G (${usedTxt})`;
badge.className = 'text-[10px] font-bold text-emerald-400 text-right';
}else if(localCfg){
badge.textContent = '🟢 เปิดใช้ TURN เฉพาะเครื่องนี้';
badge.className = 'text-[10px] font-bold text-emerald-400 text-right';
}else{
badge.textContent = 'ใช้ STUN+WSS สมูทโหมด';
badge.className = 'text-[10px] font-semibold text-slate-500 text-right';
}
}
const isAdmin = isCurrentUserAdminRole();
const toggleBtn = document.getElementById('peaGcTurnToggleBtn');
if(toggleBtn){
const isExpanded = toggleBtn.getAttribute('aria-expanded')=== 'true';
const arrow = isExpanded?'▴':'▾';
toggleBtn.textContent = isAdmin
?`🌐 ตั้งค่า TURN Relay ทะลุเครือข่ายมือถือ 4G/5G ${arrow}`
:`🌐 สถานะโครงข่ายเสียง 4G/5G (อัตโนมัติ) ${arrow}`;
}
const adminBox = document.getElementById('peaGcServerTurnAdminSection');
if(adminBox){
adminBox.classList.toggle('hidden',!isAdmin);
}
if(isAdmin){
const{masterUrl,activeUrl}= resolveTurnGasUrls();
const hasSeparateWorkerNode = Boolean(activeUrl && masterUrl && activeUrl !== masterUrl);
const branchChk = document.getElementById('peaGcTurnBranchNodeOnlyChk');
const branchChkLbl = branchChk?.parentElement?.querySelector('span');
if(branchChk){
branchChk.disabled = !hasSeparateWorkerNode;
if(!hasSeparateWorkerNode){
branchChk.checked = false;
}else if(!branchChk.dataset.userTouched){
branchChk.checked = Boolean(cachedServerTurnState.isBranchNodeSpecific);
}
if(!branchChk.dataset.listenerBound){
branchChk.dataset.listenerBound = '1';
branchChk.addEventListener('change',()=>{branchChk.dataset.userTouched = '1';});
}
}
if(branchChkLbl){
branchChkLbl.textContent = hasSeparateWorkerNode
?'ผูกแยกเฉพาะโหนดชีตสาขานี้ (ได้โควตาแยก 1,000 GB ต่อโหนด)'
:'ผูกที่โหนดหลักรวมทุกกลุ่ม (สาขานี้ไม่ได้แยกโหนดชีตย่อย)';
}
}
const summaryEl = document.getElementById('peaGcServerTurnQuotaSummary');
const barWrap = document.getElementById('peaGcServerTurnQuotaBarWrap');
const barFill = document.getElementById('peaGcServerTurnQuotaBarFill');
if(summaryEl){
if(st && st.configured){
const usedGb = Number(st.usedGb || 0);
const capGb = Math.max(1,Number(st.hardCapGb || 900));
const pct = Math.min(100,Math.max(0,(usedGb / capGb)* 100));
const scopeTag = cachedServerTurnState.isBranchNodeSpecific?'โหนดสาขานี้':'โหนดหลักรวมทุกกลุ่ม';
if(guardTripped){
summaryEl.textContent = `🛡️ แตะเพดานล็อกโควตาฟรี ${usedGb.toFixed(2)} / ${capGb} GB (เดือน ${st.usageMonth || '-'}) · ตัดเป็นโหมดสำรองอัตโนมัติ ไม่เสียเงิน 100%`;
}else if(mintError){
summaryEl.textContent = `⚠️ ${mintError} · ระบบใช้โหมดสำรอง STUN + Smooth WSS ชั่วคราว`;
}else{
const autoHint = isAdmin?'':' · รับสิทธิ์อัตโนมัติ ไม่ต้องตั้งค่าเพิ่ม';
summaryEl.textContent = `🟢 เปิดใช้งาน (${scopeTag}) · ใช้ไป ${usedGb.toFixed(2)} / ${capGb} GB (เดือน ${st.usageMonth || '-'}) · พักสายเงียบ ${st.idleTimeoutMin ?? 15} นาที${autoHint}`;
}
if(barWrap && barFill){
barWrap.classList.remove('hidden');
barFill.style.width = `${pct.toFixed(1)}%`;
barFill.className = guardTripped || mintError || pct >= 90
?'h-full bg-amber-400 transition-all'
:'h-full bg-emerald-400 transition-all';
}
}else{
summaryEl.textContent = isAdmin
?'ยังไม่ได้ผูก Cloudflare TURN ศูนย์กลาง · ทำงานในโหมด STUN + Smooth WSS 120ms'
:'ทำงานในโหมด STUN + Smooth WSS 120ms อัตโนมัติ (ผู้ดูแลระบบยังไม่ได้ผูก TURN ศูนย์กลาง)';
if(barWrap)barWrap.classList.add('hidden');
}
}
if(st && isAdmin){
const keyInp = document.getElementById('peaGcCfTurnKeyIdInput');
const tokInp = document.getElementById('peaGcCfTurnApiTokenInput');
const capInp = document.getElementById('peaGcTurnHardCapInput');
const idleInp = document.getElementById('peaGcTurnIdleMinInput');
if(keyInp && !keyInp.value && st.cfTurnKeyId)keyInp.value = st.cfTurnKeyId;
if(tokInp && st.hasCfApiToken){
tokInp.placeholder = '🔒 บันทึกเข้ารหัสบนเซิร์ฟเวอร์แล้ว (เว้นว่างหากไม่เปลี่ยน)';
}
if(capInp && document.activeElement !== capInp && st.hardCapGb)capInp.value = String(st.hardCapGb);
if(idleInp && document.activeElement !== idleInp && st.idleTimeoutMin !== undefined)idleInp.value = String(st.idleTimeoutMin);
}
if(localCfg){
const uEl = document.getElementById('peaGcTurnUrlInput');
const usrEl = document.getElementById('peaGcTurnUserInput');
if(uEl && !uEl.value)uEl.value = Array.isArray(localCfg.urls)?localCfg.urls.join(', '):String(localCfg.urls || '');
if(usrEl && !usrEl.value && localCfg.username)usrEl.value = localCfg.username;
}
}
function togglePeaGcTurnConfigBox(){
const box = document.getElementById('peaGcTurnConfigBox');
const btn = document.getElementById('peaGcTurnToggleBtn');
if(!box)return;
const isNowHidden = box.classList.toggle('hidden');
if(btn)btn.setAttribute('aria-expanded',isNowHidden?'false':'true');
refreshPeaGcTurnUiBadge();
if(!isNowHidden && isAppLoggedIn()){
ensureServerTurnIceServers(false,true).catch(()=>{});
}
}
async function syncPeaGcServerTurnNow(){
if(!isAppLoggedIn()){
notifyToast('🔒 กรุณาเข้าสู่ระบบก่อนซิงก์กุญแจ TURN');
return;
}
const state = await ensureServerTurnIceServers(true,false);
refreshPeaGcTurnUiBadge();
if(state && state.quotaGuardTripped){
notifyToast('🛡️ เดือนนี้แตะเพดานล็อกฟรีแล้ว ระบบทำงานในโหมดสำรอง 0 บาท');
}else if(state && state.turnMintError){
notifyToast(`⚠️ ${state.turnMintError}`);
}else if(state && state.turnEnabled){
notifyToast('✅ ซิงก์กุญแจ TURN ศูนย์กลาง 4G/5G เรียบร้อยแล้ว');
}else{
notifyToast('ℹ️ เซิร์ฟเวอร์ยังไม่ได้เปิด TURN ศูนย์กลาง (ใช้ STUN+Smooth WSS)');
}
}
async function savePeaGcServerTurnConfig(){
if(!isCurrentUserAdminRole()){
notifyToast('🔒 เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่ตั้งค่า TURN ศูนย์กลางได้');
return;
}
const cfTurnKeyId = String(document.getElementById('peaGcCfTurnKeyIdInput')?.value || '').trim();
const cfTurnApiToken = String(document.getElementById('peaGcCfTurnApiTokenInput')?.value || '').trim();
const hardCapGb = Math.max(10,Math.min(950,parseInt(document.getElementById('peaGcTurnHardCapInput')?.value || '900',10)|| 900));
const idleRaw = parseInt(document.getElementById('peaGcTurnIdleMinInput')?.value ?? '15',10);
const idleTimeoutMin = Math.max(0,Math.min(180,Number.isFinite(idleRaw)?idleRaw:15));
const branchOnly = Boolean(document.getElementById('peaGcTurnBranchNodeOnlyChk')?.checked);
if(!cfTurnKeyId || !/^[a-fA-F0-9_-]{16,80}$/.test(cfTurnKeyId)){
notifyToast('⚠️ กรุณาระบุ Cloudflare TURN Key ID (Token ID) ให้ถูกต้อง');
return;
}
const hasExistingToken = Boolean(cachedServerTurnState?.turnStatus?.hasCfApiToken && cachedServerTurnState?.turnStatus?.cfTurnKeyId === cfTurnKeyId);
if(!cfTurnApiToken && !hasExistingToken){
notifyToast('⚠️ กรุณาระบุ Cloudflare API Token (Secret)');
return;
}
const{masterUrl,activeUrl}= resolveTurnGasUrls();
if(branchOnly &&(!activeUrl || activeUrl === masterUrl)){
notifyToast('⚠️ สาขาที่เลือกใช้โหนดชีตหลักร่วมกัน (ไม่มีโหนดย่อยแยก) กรุณานำติ๊กแยกโหนดออกเพื่อบันทึกที่โหนดหลัก');
return;
}
const targetUrl = branchOnly?activeUrl:(masterUrl || activeUrl);
if(!targetUrl){
notifyToast('⚠️ ไม่พบ URL ของ Google Apps Script เซิร์ฟเวอร์');
return;
}
const saveBtn = document.getElementById('peaGcSaveServerTurnBtn');
if(saveBtn){
saveBtn.disabled = true;
saveBtn.textContent = '⏳ กำลังตรวจสอบ...';
}
try{
const res = await postTurnGasAction(targetUrl,{
action:'saveGroupCallTurnConfig',
mode:'cloudflare',
cfTurnKeyId,
cfTurnApiToken,
freeTierHardLock:true,
hardCapGb,
idleTimeoutMin
},9000);
if(!res || res.status !== 'ok'){
notifyToast('⚠️ ' +(res?.message || 'บันทึก Cloudflare TURN ไม่สำเร็จ'));
return;
}
const tokInp = document.getElementById('peaGcCfTurnApiTokenInput');
if(tokInp)tokInp.value = '';
await ensureServerTurnIceServers(true,false);
refreshPeaGcTurnUiBadge();
notifyToast(`✅ ${res.message || 'บันทึก Cloudflare TURN ศูนย์กลางเรียบร้อย'}`);
}finally{
if(saveBtn){
saveBtn.disabled = false;
saveBtn.textContent = '☁️ บันทึกแจกทุกเครื่อง';
}
}
}
async function disablePeaGcServerTurnConfig(){
if(!isCurrentUserAdminRole()){
notifyToast('🔒 เฉพาะผู้ดูแลระบบ (Admin) เท่านั้น');
return;
}
const branchOnly = Boolean(document.getElementById('peaGcTurnBranchNodeOnlyChk')?.checked);
const{masterUrl,activeUrl}= resolveTurnGasUrls();
if(branchOnly &&(!activeUrl || activeUrl === masterUrl)){
notifyToast('⚠️ สาขาที่เลือกไม่มีโหนดชีตย่อยแยกต่างหาก');
return;
}
const targetUrl = branchOnly?activeUrl:(cachedServerTurnState.sourceNodeUrl || masterUrl || activeUrl);
if(!targetUrl)return;
const res = await postTurnGasAction(targetUrl,{
action:'saveGroupCallTurnConfig',
mode:'disabled',
clearConfig:true
},6000);
if(res && res.status === 'ok'){
cachedServerTurnState ={
scopeKey:getCurrentTurnScopeKey(),
fetchedAtMs:0,
statusFetchedAtMs:Date.now(),
expiresAtMs:0,
negativeExpiresAtMs:Date.now()+ 45000,
sourceNodeUrl:targetUrl,
isBranchNodeSpecific:false,
turnEnabled:false,
quotaGuardTripped:false,
turnMintError:'',
provider:'',
iceServers:[],
turnStatus:res.turnStatus || null
};
const keyInp = document.getElementById('peaGcCfTurnKeyIdInput');
const tokInp = document.getElementById('peaGcCfTurnApiTokenInput');
if(keyInp)keyInp.value = '';
if(tokInp){
tokInp.value = '';
tokInp.placeholder = 'วางค่า API Token / Secret (เว้นว่างหากใช้ค่าเดิม)';
}
await ensureServerTurnIceServers(true,false);
refreshPeaGcTurnUiBadge();
notifyToast('🧹 ปิดใช้งาน TURN ศูนย์กลางเรียบร้อยแล้ว');
}else{
notifyToast('⚠️ ' +(res?.message || 'ไม่สามารถปิด TURN ศูนย์กลางได้'));
}
}
function savePeaGcTurnConfig(){
const urls = String(document.getElementById('peaGcTurnUrlInput')?.value || '').trim();
const username = String(document.getElementById('peaGcTurnUserInput')?.value || '').trim();
const credential = String(document.getElementById('peaGcTurnPassInput')?.value || '').trim();
if(!urls || !/^turns?:/i.test(urls)){
notifyToast('⚠️ กรุณาระบุ TURN URL ที่ขึ้นต้นด้วย turn: หรือ turns:');
return;
}
const sanitized = sanitizeTurnIceServers([{urls,username,credential}]);
if(!sanitized.length){
notifyToast('⚠️ รูปแบบ TURN URL ไม่ถูกต้อง (ห้ามใช้พอร์ต 53)');
return;
}
try{
localStorage.setItem(TURN_CONFIG_STORAGE_KEY,JSON.stringify({urls,username,credential}));
refreshPeaGcTurnUiBadge();
document.getElementById('peaGcTurnConfigBox')?.classList.add('hidden');
notifyToast('✅ บันทึกเซิร์ฟเวอร์ TURN เฉพาะเครื่องนี้เรียบร้อยแล้ว');
}catch(e){}
}
function clearPeaGcTurnConfig(){
try{localStorage.removeItem(TURN_CONFIG_STORAGE_KEY);}catch(e){}
const uEl = document.getElementById('peaGcTurnUrlInput');
const usrEl = document.getElementById('peaGcTurnUserInput');
const pEl = document.getElementById('peaGcTurnPassInput');
if(uEl)uEl.value = '';
if(usrEl)usrEl.value = '';
if(pEl)pEl.value = '';
refreshPeaGcTurnUiBadge();
notifyToast('🧹 ล้างค่า TURN เฉพาะเครื่องนี้เรียบร้อยแล้ว');
}
async function startPeaGroupCallPtt(ev){
if(ev && ev.cancelable && ev.type === 'touchstart')ev.preventDefault();
if(isPttHolding)return;
if(!isOnline || !activeRoomKey || !activeCryptoBundle){
notifyToast('🟢 กรุณากดออนไลน์เข้าห้องก่อนส่งวอเสียงสั้น');
return;
}
if(!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined'){
notifyToast('⚠️ เบราว์เซอร์นี้ไม่รองรับการอัดเสียง PTT');
return;
}
isPttHolding = true;
const lbl = document.getElementById('peaGcPttStatusLabel');
const btn = document.getElementById('peaGcPttHoldBtn');
try{
ensureAudioContextUnlocked(true);
const stream = await navigator.mediaDevices.getUserMedia({
audio:{echoCancellation:true,noiseSuppression:true,channelCount:1}
});
if(!isPttHolding){
stream.getTracks().forEach((t)=> t.stop());
return;
}
activePttStream = stream;
activePttChunks =[];
const mimeCandidates =['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus'];
const chosenMime = mimeCandidates.find((m)=> MediaRecorder.isTypeSupported?.(m))|| '';
const rec = chosenMime
?new MediaRecorder(stream,{mimeType:chosenMime,audioBitsPerSecond:16000})
:new MediaRecorder(stream,{audioBitsPerSecond:16000});
activePttRecorder = rec;
rec.ondataavailable =(e)=>{
if(e.data && e.data.size > 0)activePttChunks.push(e.data);
};
rec.onstop = async()=>{
const chunks = activePttChunks.slice();
activePttChunks =[];
if(activePttStream){
activePttStream.getTracks().forEach((t)=> t.stop());
activePttStream = null;
}
if(!chunks.length || !isOnline)return;
const blob = new Blob(chunks,{type:rec.mimeType || chosenMime || 'audio/webm'});
if(blob.size < 250)return;
const ab = await blob.arrayBuffer();
const b64All = uint8ToBase64(new Uint8Array(ab));
const sliceLen = 22000;
const total = Math.ceil(b64All.length / sliceLen);
if(total > 12){
notifyToast('⚠️ คลิปเสียงยาวเกินกำหนด (สูงสุด 12 วินาที)');
return;
}
const clipId = generateSecureRandomId('ptt_',8);
const senderName = getCurrentDisplayName();
for(let idx = 0;idx < total;idx++){
publishRoomSignal('ptt-clip',{
clipId,
idx,
total,
mime:blob.type || 'audio/webm',
b64:b64All.slice(idx * sliceLen,(idx + 1)* sliceLen),
senderName
});
}
if(lbl)lbl.textContent = `ส่งวอแล้ว (${total} ท่อน)`;
};
rec.start(200);
if(lbl)lbl.textContent = '🔴 กำลังบันทึกเสียง...';
if(btn)btn.textContent = '🔴 กำลังพูด... (ปล่อยปุ่มเพื่อส่งเสียง)';
activePttMaxTimer = setTimeout(()=> stopPeaGroupCallPtt(),11000);
}catch(err){
isPttHolding = false;
if(lbl)lbl.textContent = 'ไมค์ไม่พร้อม';
notifyToast('⚠️ ไม่สามารถเปิดไมโครโฟนสำหรับส่งวอได้');
}
}
function stopPeaGroupCallPtt(ev){
if(ev && ev.cancelable && ev.type === 'touchend')ev.preventDefault();
if(!isPttHolding)return;
isPttHolding = false;
if(activePttMaxTimer){
clearTimeout(activePttMaxTimer);
activePttMaxTimer = null;
}
const btn = document.getElementById('peaGcPttHoldBtn');
if(btn)btn.textContent = '📻 กดค้างเพื่อพูดวอเสียงสั้น (ปล่อยเพื่อส่ง)';
if(activePttRecorder && activePttRecorder.state !== 'inactive'){
try{activePttRecorder.stop();}catch(e){}
}else if(activePttStream){
activePttStream.getTracks().forEach((t)=> t.stop());
activePttStream = null;
}
activePttRecorder = null;
}
function handleIncomingPttClipChunk(data){
if(!data || data.from === myId || !data.clipId)return;
const total = Math.max(1,Math.min(16,parseInt(data.total,10)|| 1));
const idx = Math.max(0,parseInt(data.idx,10)|| 0);
if(idx >= total || typeof data.b64 !== 'string')return;
let entry = inboundPttClips.get(data.clipId);
if(!entry){
entry ={
parts:new Array(total).fill(''),
got:0,
total,
mime:String(data.mime || 'audio/webm'),
senderName:String(data.senderName || data.name || 'ทีมงาน'),
ts:Date.now()
};
inboundPttClips.set(data.clipId,entry);
}
if(!entry.parts[idx]){
entry.parts[idx]= data.b64;
entry.got++;
}
if(entry.got >= entry.total){
inboundPttClips.delete(data.clipId);
const u8 = base64ToUint8(entry.parts.join(''));
if(u8.length > 100){
const blob = new Blob([u8],{type:entry.mime});
const url = URL.createObjectURL(blob);
const audio = new Audio(url);
const lbl = document.getElementById('peaGcPttStatusLabel');
if(lbl)lbl.textContent = `🔊 ${entry.senderName}`;
notifyToast(`📻 เสียงวอเข้าจาก ${entry.senderName}`);
audio.onended =()=>{
URL.revokeObjectURL(url);
if(lbl)lbl.textContent = 'พร้อมส่ง';
};
audio.onerror =()=> URL.revokeObjectURL(url);
audio.play().catch(()=> URL.revokeObjectURL(url));
}
}
const now = Date.now();
for(const[k,v]of inboundPttClips.entries()){
if(now - v.ts > 30000)inboundPttClips.delete(k);
}
}
Object.assign(globalThis,{
togglePeaGcTurnConfigBox,
savePeaGcTurnConfig,
clearPeaGcTurnConfig,
savePeaGcServerTurnConfig,
disablePeaGcServerTurnConfig,
syncPeaGcServerTurnNow,
ensurePeaGroupCallServerTurn:ensureServerTurnIceServers,
startPeaGroupCallPtt,
stopPeaGroupCallPtt,
getPeaGroupCallEffectiveRtcConfig:getEffectiveRtcConfig
});
if(document.readyState === 'loading'){
window.addEventListener('DOMContentLoaded',bootstrapPeaGroupCall);
}else{
bootstrapPeaGroupCall();
}
})();
