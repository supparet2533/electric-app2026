(function(root,factory){
if(typeof module === 'object' && module.exports){
module.exports = factory(root);
}else{
root.PeaV282Core = factory(root);
}
})(typeof globalThis !== 'undefined'?globalThis:(typeof window !== 'undefined'?window:this),function(root){
'use strict';
const OFFLINE_QUEUE_STORAGE_KEY = 'elec_offline_pending_sync_queue_v1';
const TX_ALERTS_MAP_KEY = 'elec_tx_load_alerts_map';
const PM_STORAGE_KEY = 'elec_pm_calendar_plans_v1';
const THEME_PREF_STORAGE_KEY = 'pea_field_theme_mode_v1';
const QUOTA_DISMISS_SESSION_KEY = 'pea_quota_banner_dismissed_v1';
const AUDIT_TRAIL_STORAGE_KEY = 'elec_system_audit_trail_v1';
const AUDIT_TRAIL_SHARD_PREFIX = '__SYS_AUDIT_TRAIL__';
const TILE_CACHE_NAME = 'pea-map-tiles-v2';
const EXPORT_LOCK_SHA256 = 'd05b098dbfec253de3c3380d40b50f73c15af043e8dde35fc002a7081936f575';
const SHA256_K = new Uint32Array([
0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
]);
function utf8ToBytes(str){
const s = String(str??'');
if(typeof TextEncoder !== 'undefined'){
return new TextEncoder().encode(s);
}
const out =[];
for(let i = 0;i < s.length;i++){
let c = s.charCodeAt(i);
if(c < 0x80)out.push(c);
else if(c < 0x800)out.push(0xc0 |(c >> 6),0x80 |(c & 0x3f));
else if(c >= 0xd800 && c <= 0xdbff && i + 1 < s.length){
const c2 = s.charCodeAt(++i);
const cp = 0x10000 +(((c & 0x3ff)<< 10)|(c2 & 0x3ff));
out.push(0xf0 |(cp >> 18),0x80 |((cp >> 12)& 0x3f),0x80 |((cp >> 6)& 0x3f),0x80 |(cp & 0x3f));
}else{
out.push(0xe0 |(c >> 12),0x80 |((c >> 6)& 0x3f),0x80 |(c & 0x3f));
}
}
return new Uint8Array(out);
}
function rotr32(x,n){
return(x >>> n)|(x <<(32 - n));
}
function sha256HexSync(input){
const msg = utf8ToBytes(input);
const bitLenHi = Math.floor((msg.length * 8)/ 0x100000000);
const bitLenLo =(msg.length * 8)>>> 0;
const padLen =((msg.length + 9 + 63)& ~63);
const buf = new Uint8Array(padLen);
buf.set(msg);
buf[msg.length]= 0x80;
const dv = new DataView(buf.buffer);
dv.setUint32(padLen - 8,bitLenHi,false);
dv.setUint32(padLen - 4,bitLenLo,false);
let h0 = 0x6a09e667,h1 = 0xbb67ae85,h2 = 0x3c6ef372,h3 = 0xa54ff53a;
let h4 = 0x510e527f,h5 = 0x9b05688c,h6 = 0x1f83d9ab,h7 = 0x5be0cd19;
const w = new Uint32Array(64);
for(let off = 0;off < padLen;off += 64){
for(let i = 0;i < 16;i++)w[i]= dv.getUint32(off + i * 4,false);
for(let i = 16;i < 64;i++){
const s0 = rotr32(w[i - 15],7)^ rotr32(w[i - 15],18)^(w[i - 15]>>> 3);
const s1 = rotr32(w[i - 2],17)^ rotr32(w[i - 2],19)^(w[i - 2]>>> 10);
w[i]=(w[i - 16]+ s0 + w[i - 7]+ s1)>>> 0;
}
let a = h0,b = h1,c = h2,d = h3,e = h4,f = h5,g = h6,h = h7;
for(let i = 0;i < 64;i++){
const S1 = rotr32(e,6)^ rotr32(e,11)^ rotr32(e,25);
const ch =(e & f)^(~e & g);
const t1 =(h + S1 + ch + SHA256_K[i]+ w[i])>>> 0;
const S0 = rotr32(a,2)^ rotr32(a,13)^ rotr32(a,22);
const maj =(a & b)^(a & c)^(b & c);
const t2 =(S0 + maj)>>> 0;
h = g;g = f;f = e;e =(d + t1)>>> 0;
d = c;c = b;b = a;a =(t1 + t2)>>> 0;
}
h0 =(h0 + a)>>> 0;h1 =(h1 + b)>>> 0;h2 =(h2 + c)>>> 0;h3 =(h3 + d)>>> 0;
h4 =(h4 + e)>>> 0;h5 =(h5 + f)>>> 0;h6 =(h6 + g)>>> 0;h7 =(h7 + h)>>> 0;
}
return[h0,h1,h2,h3,h4,h5,h6,h7]
.map((v)=>('00000000' +(v >>> 0).toString(16)).slice(-8))
.join('');
}
function isAlreadyHashedOrPlaceholderPassword(pwd){
const s = String(pwd??'').trim();
if(!s)return true;
if(/^sha256[:$]/i.test(s))return true;
if(s === 'UNCHANGED' || /^[•*]{4,}$/.test(s))return true;
return false;
}
function migrateAccountsToSha256(rawAccounts){
if(!Array.isArray(rawAccounts))return{accounts:[],migratedCount:0};
let migratedCount = 0;
const accounts = rawAccounts.map((acc)=>{
if(!acc)return acc;
if(typeof acc === 'string'){
if(/:sha256[:$]/i.test(acc))return acc;
const parts = acc.split(':');
if(parts.length >= 2 && !isAlreadyHashedOrPlaceholderPassword(parts[1])){
migratedCount++;
const nextParts =[...parts];
nextParts[1]= 'sha256:' + sha256HexSync(parts[1].trim());
return nextParts.join(':');
}
return acc;
}
if(typeof acc === 'object'){
const pwdField = typeof acc.password === 'string'?'password':(typeof acc.p === 'string'?'p':null);
if(!pwdField)return acc;
const rawPwd = String(acc[pwdField]|| '').trim();
if(isAlreadyHashedOrPlaceholderPassword(rawPwd))return acc;
migratedCount++;
return{
...acc,
[pwdField]:'sha256:' + sha256HexSync(rawPwd)
};
}
return acc;
});
return{accounts,migratedCount};
}
function extractCleanSerialFromBarcodeText(rawText){
const s = String(rawText || '').replace(/[\r\n\t]+/g,' ').trim();
if(!s)return '';
if(/^https?:\/\//i.test(s)|| /[?&](?:pea|peaNo|meter|serial|code|sn|id)=/i.test(s)){
const mParam = s.match(/[?&](?:pea|peaNo|meter|serial|code|sn|id)=([^&#\s]+)/i);
if(mParam){
try{
return extractCleanSerialFromBarcodeText(decodeURIComponent(mParam[1]));
}catch(e){
return extractCleanSerialFromBarcodeText(mParam[1]);
}
}
}
const mPeaTx = s.match(/\b(\d{2,3})\s*[-/]\s*(\d{5,7})\b/);
if(mPeaTx)return `${mPeaTx[1]}-${mPeaTx[2]}`;
const mLabeled = s.match(/(?:PEA|SN|S\/N|METER|NO\.?|เลขที่|รหัส)\s*[:#-]?\s*([A-Z0-9][A-Z0-9-/]{4,24})/i);
if(mLabeled)return mLabeled[1].trim();
const mToken = s.match(/\b([A-Z0-9]{2,4}[-/][A-Z0-9]{4,16}|\d{5,18}|[A-Z]{1,4}\d{5,16})\b/i);
if(mToken)return mToken[1].toUpperCase();
return s.slice(0,32);
}
function evaluateTxLoadHealth(state){
const st = state ||{};
const sysType = String(st.sysType || '3P').toUpperCase();
const totals = st.totals ||{};
const sumA = Math.max(0,Number(totals.sumA)|| 0);
const sumB = sysType === '1P2W'?0:Math.max(0,Number(totals.sumB)|| 0);
const sumC = sysType === '3P'?Math.max(0,Number(totals.sumC)|| 0):0;
const pctA = Math.max(0,Number(totals.pctA)|| 0);
const pctB = sysType === '1P2W'?0:Math.max(0,Number(totals.pctB)|| 0);
const pctC = sysType === '3P'?Math.max(0,Number(totals.pctC)|| 0):0;
const phaseEntries =[{phase:'A',amp:sumA,pct:pctA}];
if(sysType !== '1P2W')phaseEntries.push({phase:'B',amp:sumB,pct:pctB});
if(sysType === '3P')phaseEntries.push({phase:'C',amp:sumC,pct:pctC});
let heavyPhase = 'A';
let maxLoadPct = 0;
for(const p of phaseEntries){
if(p.pct >= maxLoadPct){
maxLoadPct = p.pct;
heavyPhase = p.phase;
}
}
maxLoadPct = Number(maxLoadPct.toFixed(1));
let unbalancePct = 0;
if(phaseEntries.length >= 2){
const avgAmp = phaseEntries.reduce((acc,p)=> acc + p.amp,0)/ phaseEntries.length;
if(avgAmp >= 5){
const maxDev = Math.max(...phaseEntries.map((p)=> Math.abs(p.amp - avgAmp)));
unbalancePct = Number(((maxDev / avgAmp)* 100).toFixed(1));
}
}
const hasMeasurement = phaseEntries.some((p)=> p.amp > 0);
const isOverload = hasMeasurement && maxLoadPct >= 80;
const isUnbalanced = hasMeasurement && unbalancePct >= 20;
const hasAlert = isOverload || isUnbalanced;
let severity = 'normal';
if(maxLoadPct >= 100 || unbalancePct >= 35)severity = 'critical';
else if(hasAlert)severity = 'warning';
const reasons =[];
const actions =[];
if(isOverload){
reasons.push(`โหลดสูงสุด ${maxLoadPct}% (เฟส ${heavyPhase} เกินเกณฑ์ 80%)`);
actions.push(maxLoadPct >= 100?'ขยายเขต/อัพขนาดหม้อแปลงเร่งด่วน':'วางแผนแบ่งโหลดหรืออัพขนาดหม้อแปลง');
}
if(isUnbalanced){
reasons.push(`เฟสไม่สมดุล ${unbalancePct}% (เกินเกณฑ์ 20%)`);
actions.push(`สลับสาย/บาลานซ์โหลดออกจากเฟส ${heavyPhase}`);
}
return{
hasMeasurement,
hasAlert,
isOverload,
isUnbalanced,
severity,
maxLoadPct,
unbalancePct,
heavyPhase,
reasonTh:reasons.join(' • '),
recommendedActionTh:actions.join(' และ ')
};
}
function parseLatLonPair(rawStr){
const s = String(rawStr || '');
if(!s)return null;
if(root.PeaCoordsKit && typeof root.PeaCoordsKit.parseAnyCoordSync === 'function'){
const hasUrl = Boolean(root.PeaCoordsKit.extractMapUrlFromText(s));
const kc = root.PeaCoordsKit.parseAnyCoordSync(s,{allowPlainPair:!hasUrl});
if(kc && Number.isFinite(kc.lat)&& Number.isFinite(kc.lon)){
return{lat:Number(kc.lat.toFixed(6)),lon:Number(kc.lon.toFixed(6))};
}
if(hasUrl)return null;
}
if(root.PeaCore && typeof root.PeaCore.deepParseCoords === 'function'){
const c = root.PeaCore.deepParseCoords(s);
if(c && Number.isFinite(c.lat)&& Number.isFinite(c.lon))return{lat:Number(c.lat.toFixed(6)),lon:Number(c.lon.toFixed(6))};
}
const m = s.match(/(-?\d{1,2}\.\d{3,10})\s*,\s*(-?\d{2,3}\.\d{3,10})/);
if(!m)return null;
const lat = parseFloat(m[1]);
const lon = parseFloat(m[2]);
if(Math.abs(lat)<= 90 && Math.abs(lon)<= 180){
return{lat:Number(lat.toFixed(6)),lon:Number(lon.toFixed(6))};
}
return null;
}
function getTodayIsoBkk(nowMsOpt){
const baseMs = Number.isFinite(nowMsOpt)?nowMsOpt:Date.now();
const bkkNow = new Date(baseMs + 7 * 3600 * 1000);
const y = bkkNow.getUTCFullYear();
const m = String(bkkNow.getUTCMonth()+ 1).padStart(2,'0');
const d = String(bkkNow.getUTCDate()).padStart(2,'0');
return `${y}-${m}-${d}`;
}
function normalizeCleanBranchGroupName(rawGroup){
const rawStr = String(rawGroup || '').trim();
if(!rawStr || rawStr === '__ALL__' || /^(ทั้งหมด|ทุกสาขา)/.test(rawStr)){
return 'กฟส.บึง';
}
if(root.PeaCore && typeof root.PeaCore.normalizePeaGroupName === 'function'){
const viaCore = root.PeaCore.normalizePeaGroupName(rawStr);
if(viaCore && viaCore !== '__ALL__' && !/^(ทั้งหมด|ทุกสาขา)/.test(viaCore))return viaCore;
}
const stripped = rawStr
.replace(/^[^\u0E00-\u0E7FA-Za-z0-9]+/g,'')
.replace(/\s+/g,' ')
.trim();
if(!stripped || stripped === '__ALL__' || /^(ทั้งหมด|ทุกสาขา)/.test(stripped)){
return 'กฟส.บึง';
}
const peaMatch = stripped.match(/(กฟ[ก-ฮ]{1,3}\.?\s*[^\s()]+)/);
if(peaMatch && peaMatch[1]){
return peaMatch[1].replace(/\s+/g,'').trim();
}
return stripped || 'กฟส.บึง';
}
function getTomorrowIsoBkk(nowMsOpt){
const baseMs = Number.isFinite(nowMsOpt)?nowMsOpt:Date.now();
const bkkTomorrow = new Date(baseMs + 7 * 3600 * 1000 + 86400 * 1000);
const y = bkkTomorrow.getUTCFullYear();
const m = String(bkkTomorrow.getUTCMonth()+ 1).padStart(2,'0');
const d = String(bkkTomorrow.getUTCDate()).padStart(2,'0');
return `${y}-${m}-${d}`;
}
function buildPmPlanFromTxLoadRecord(txRec,healthOpt,optionsOpt){
const baseRec = txRec ||{};
const rec =(baseRec.state && typeof baseRec.state === 'object' && !baseRec.peaNo)
?{
...baseRec.state,
ownerGroup:baseRec.ownerGroup || baseRec.branch || baseRec.state.ownerGroup || baseRec.state.branch,
locationNote:baseRec.locationNote || baseRec.state.locationNote || baseRec.state.location
}
:baseRec;
const health = healthOpt || evaluateTxLoadHealth(rec);
const opts = optionsOpt ||{};
const peaNo = String(rec.peaNo || '').trim()|| 'ไม่ระบุรหัส';
const kva = Number(rec.kva)|| 160;
const ownerGroup = normalizeCleanBranchGroupName(opts.ownerGroup || rec.ownerGroup || rec.branch || 'กฟส.บึง');
const nowIso = opts.nowIso || new Date().toISOString();
const planDate = opts.dateIso || getTomorrowIsoBkk();
let actionTitle = 'ตรวจสอบหม้อแปลง';
if(health.isOverload && health.isUnbalanced){
actionTitle = `บาลานซ์เฟส/แก้โหลดเกินหม้อแปลง PEA ${peaNo} (${kva} kVA)`;
}else if(health.isOverload){
actionTitle = `แก้ไขหม้อแปลงโหลดเกิน ${health.maxLoadPct}% PEA ${peaNo} (${kva} kVA)`;
}else if(health.isUnbalanced){
actionTitle = `สลับเฟสบาลานซ์โหลด (${health.unbalancePct}%) หม้อแปลง PEA ${peaNo}`;
}else{
actionTitle = `บำรุงรักษาหม้อแปลง PEA ${peaNo} (${kva} kVA)`;
}
const coords = opts.coords || parseLatLonPair(rec.locationNote || rec.gpsLink || '');
const cleanLoc = String(rec.locationNote || '').replace(/https?:\/\/\S+/gi,'').trim();
const totals = rec.totals ||{};
const detailLines =[
`ผลวัดโหลด (${rec.measureDate || '-'}): A=${totals.sumA??0}A (${totals.pctA??0}%), B=${totals.sumB??0}A (${totals.pctB??0}%), C=${totals.sumC??0}A (${totals.pctC??0}%)`,
health.reasonTh?`สาเหตุแจ้งเตือน: ${health.reasonTh}`:'',
health.recommendedActionTh?`แนวทางแก้ไข: ${health.recommendedActionTh}`:'',
cleanLoc?`สถานที่: ${cleanLoc}`:''
].filter(Boolean);
return{
id:opts.id ||('pm_tx_' + Date.now()+ '_' + Math.random().toString(36).slice(2,6)),
title:actionTitle,
category:'tr',
pinColor:health.severity === 'critical'?'rose':'orange',
switchingStatus:health.isOverload?'pending':'',
siteNotifyStatus:health.isOverload?'pending':'',
equipGroups22kV:[],
equipGroups115kV:[],
equipChain22kV:'',
equipChain115kV:'',
photoIds:[],
oz:null,
pub:false,
pubNote:'',
pubPlaces:'',
pubLiveState:'',
pubLiveEta:'',
pubLiveAt:'',
pubLiveNote:'',
date:planDate,
timeSlot:opts.timeSlot || '09.00-12.00',
notifyDaysBefore:1,
repeatMonths:0,
alertMode:'standard',
customAlertTimes:[],
alertBaselineAt:nowIso,
createdAt:nowIso,
linkedPinId:String(opts.linkedPinId || ''),
equipCode:peaNo,
feeder:String(opts.feeder || ''),
note:detailLines.join(' | '),
lat:coords?coords.lat:null,
lon:coords?coords.lon:null,
gpsLink:coords?`https://www.google.com/maps?q=${coords.lat},${coords.lon}`:'',
status:'pending',
sourceModule:'tx_load',
ownerGroup,
createdBy:String(opts.createdBy || rec.inspector || 'ระบบวัดโหลดหม้อแปลง'),
updatedBy:String(opts.createdBy || rec.inspector || 'ระบบวัดโหลดหม้อแปลง'),
updatedAt:nowIso
};
}
function evaluateSheetsQuotaBannerState(quotaRows,currentGroup,isAdmin){
const rows = Array.isArray(quotaRows)?quotaRows:[];
const cleanGrp = String(currentGroup || '').trim();
const relevant = isAdmin
?rows
:rows.filter((r)=> r && String(r.groupName || '').trim()=== cleanGrp);
if(!relevant.length){
return{visible:false,level:'normal',maxPct:0,targetBranch:cleanGrp,messageTh:''};
}
let worst = null;
let worstPct = -1;
for(const r of relevant){
const pct = Math.max(Number(r.jobPct)|| 0,Number(r.txPct)|| 0);
if(pct > worstPct){
worstPct = pct;
worst = r;
}
}
if(!worst || worstPct < 75){
return{
visible:false,
level:'normal',
maxPct:Math.max(0,worstPct),
targetBranch:worst?worst.groupName:cleanGrp,
messageTh:''
};
}
const level = worstPct >= 90?'critical':'warn';
const isJobHigher =(Number(worst.jobPct)|| 0)>=(Number(worst.txPct)|| 0);
const metricText = isJobHigher
?`ใบงานสะสม ${worst.totalJobs}/${worst.jobCap || 500} รายการ (${worst.jobPct}%)`
:`ผลวัดโหลดหม้อแปลง ${worst.txCount}/${worst.txCap || 400} รายการ (${worst.txPct}%)`;
const prefix = level === 'critical'?'🚨 โควตาชีตใกล้เต็มวิกฤต':'⚠️ แจ้งเตือนโควตาชีตล่วงหน้า';
return{
visible:true,
level,
maxPct:worstPct,
targetBranch:worst.groupName,
totalJobs:worst.totalJobs || 0,
doneJobs:worst.doneJobs || 0,
txCount:worst.txCount || 0,
messageTh:`${prefix} (${worst.groupName}): ${metricText} — แนะนำส่งออกและตัดยอดใบงานที่เสร็จแล้วเพื่อรักษาความเร็วระบบ`
};
}
function resolveNightThemeState(modePref,currentHourBkk){
const pref = String(modePref || 'light').toLowerCase();
if(pref === 'dark')return 'dark';
if(pref === 'auto'){
const hr = Number.isFinite(currentHourBkk)
?currentHourBkk
:new Date(Date.now()+ 7 * 3600 * 1000).getUTCHours();
return(hr >= 18 || hr < 6)?'dark':'light';
}
return 'light';
}
function verifyExportPasscode(inputStr){
if(typeof inputStr !== 'string' || !inputStr)return false;
return sha256HexSync(inputStr)=== EXPORT_LOCK_SHA256;
}
function computeStormBackoffDelayMs(attempt,baseMs,maxMs,randFn){
const base = Math.max(200,Number(baseMs)|| 1200);
const capMax = Math.max(base,Number(maxMs)|| 25000);
const step = Math.min(10,Math.max(0,Math.floor(Number(attempt)|| 0)));
const expCap = Math.min(capMax,base * Math.pow(2,step));
const rndRaw = typeof randFn === 'function'?Number(randFn()):Math.random();
const rnd = Number.isFinite(rndRaw)?Math.min(1,Math.max(0,rndRaw)):0.5;
return Math.round(expCap * 0.5 + expCap * 0.5 * rnd);
}
function hexToKmlColorAabbggrr(hexColor,alphaHex){
const a = /^[0-9a-fA-F]{2}$/.test(String(alphaHex || ''))?String(alphaHex).toLowerCase():'ff';
const raw = String(hexColor || '').trim().replace(/^#/,'');
if(/^[0-9a-fA-F]{6}$/.test(raw)){
const rr = raw.slice(0,2).toLowerCase();
const gg = raw.slice(2,4).toLowerCase();
const bb = raw.slice(4,6).toLowerCase();
return `${a}${bb}${gg}${rr}`;
}
if(/^[0-9a-fA-F]{3}$/.test(raw)){
const rr =(raw[0]+ raw[0]).toLowerCase();
const gg =(raw[1]+ raw[1]).toLowerCase();
const bb =(raw[2]+ raw[2]).toLowerCase();
return `${a}${bb}${gg}${rr}`;
}
return `${a}81b910`;
}
function lonLatToSlippyTile(lat,lon,zoom){
const z = Math.max(1,Math.min(20,Math.floor(Number(zoom)|| 12)));
const clampedLat = Math.max(-85.0511,Math.min(85.0511,Number(lat)|| 0));
const clampedLon = Math.max(-180,Math.min(180,Number(lon)|| 0));
const n = Math.pow(2,z);
const x = Math.min(n - 1,Math.max(0,Math.floor(((clampedLon + 180)/ 360)* n)));
const latRad =(clampedLat * Math.PI)/ 180;
const y = Math.min(
n - 1,
Math.max(0,Math.floor(((1 - Math.log(Math.tan(latRad)+ 1 / Math.cos(latRad))/ Math.PI)/ 2)* n))
);
return{z,x,y};
}
function expandCenterRadiusToBounds(lat,lon,radiusKm){
const cLat = Number.isFinite(Number(lat))?Number(lat):13.095;
const cLon = Number.isFinite(Number(lon))?Number(lon):101.085;
const rKm = Math.max(0.5,Math.min(40,Number(radiusKm)|| 5));
const dLat = rKm / 110.574;
const cosLat = Math.max(0.15,Math.cos((cLat * Math.PI)/ 180));
const dLon = rKm /(111.32 * cosLat);
return{
minLat:Number((cLat - dLat).toFixed(6)),
maxLat:Number((cLat + dLat).toFixed(6)),
minLon:Number((cLon - dLon).toFixed(6)),
maxLon:Number((cLon + dLon).toFixed(6))
};
}
function computeSlippyTileCoordsForBounds(bounds,minZoom,maxZoom,maxTilesCap){
const b = bounds ||{};
const loLat = Math.min(Number(b.minLat)|| 13.05,Number(b.maxLat)|| 13.14);
const hiLat = Math.max(Number(b.minLat)|| 13.05,Number(b.maxLat)|| 13.14);
const loLon = Math.min(Number(b.minLon)|| 101.03,Number(b.maxLon)|| 101.13);
const hiLon = Math.max(Number(b.minLon)|| 101.03,Number(b.maxLon)|| 101.13);
const zMin = Math.max(8,Math.min(18,Math.floor(Number(minZoom)|| 12)));
const zMax = Math.max(zMin,Math.min(18,Math.floor(Number(maxZoom)|| 15)));
const cap = Math.max(10,Math.floor(Number(maxTilesCap)|| 1500));
const tiles =[];
let totalUncapped = 0;
let truncated = false;
for(let z = zMin;z <= zMax;z++){
const nw = lonLatToSlippyTile(hiLat,loLon,z);
const se = lonLatToSlippyTile(loLat,hiLon,z);
const xStart = Math.min(nw.x,se.x);
const xEnd = Math.max(nw.x,se.x);
const yStart = Math.min(nw.y,se.y);
const yEnd = Math.max(nw.y,se.y);
const zoomCount =(xEnd - xStart + 1)*(yEnd - yStart + 1);
totalUncapped += zoomCount;
for(let x = xStart;x <= xEnd;x++){
for(let y = yStart;y <= yEnd;y++){
if(tiles.length < cap){
tiles.push({z,x,y});
}else{
truncated = true;
}
}
}
}
return{tiles,totalUncapped,truncated,minZoom:zMin,maxZoom:zMax};
}
function buildOfflineMapTileUrls(bounds,options){
const opts = options ||{};
const layer = String(opts.layer || 'osm').toLowerCase();
const minZoom = Number(opts.minZoom)|| 12;
const maxZoom = Number(opts.maxZoom)|| 15;
const maxTilesCap = Number(opts.maxTilesCap)|| 1500;
const calc = computeSlippyTileCoordsForBounds(bounds,minZoom,maxZoom,maxTilesCap);
const avgTileKb = layer === 'google_hybrid'?28:16;
const urls = calc.tiles.map(({z,x,y})=>{
if(layer === 'google_hybrid')return `https://mt1.google.com/vt/lyrs=y&x=${x}&y=${y}&z=${z}`;
if(layer === 'google_streets')return `https://mt1.google.com/vt/lyrs=m&x=${x}&y=${y}&z=${z}`;
return `https://a.tile.openstreetmap.org/${z}/${x}/${y}.png`;
});
return{
urls,
tileCount:urls.length,
totalUncapped:calc.totalUncapped,
truncated:calc.truncated,
estimatedMb:Number(((urls.length * avgTileKb)/ 1024).toFixed(1))
};
}
function canShowTechSecurityAuditButton(state){
const s = state && typeof state === 'object'?state:{};
const isLogged = s.loggedIn === true || String(s.loggedIn || '').trim()=== 'true';
if(!isLogged)return false;
if(s.loginOverlayVisible === true)return false;
const baseRole = String(s.role || '').split('::')[0].trim().toLowerCase();
return baseRole === 'admin';
}
function canShowTechResetArchiveButton(state){
const s = state && typeof state === 'object'?state:{};
const isLogged = s.loggedIn === true || String(s.loggedIn || '').trim()=== 'true';
if(!isLogged)return false;
if(s.loginOverlayVisible === true)return false;
if(s.isEmbeddedIframe === true)return false;
const normRole =(v)=> String(v || '').split('::')[0].trim().toLowerCase();
const accRole = normRole(s.accountRole);
const baseRole = accRole || normRole(s.role);
if(!baseRole || baseRole === 'tech' || baseRole === 'viewer' || baseRole === 'readonly')return false;
return baseRole === 'user' || baseRole === 'admin';
}
function normalizePmPrepCodeV282(rawVal){
const txt = String(rawVal??'').trim().toLowerCase();
if(!txt || txt === 'none' || txt === 'clear' || txt === '-' || txt === 'hotline')return '';
if(txt === 'done' || txt === 'd' || txt.includes('ทำสวิชชิ่งดับไฟแล้ว')|| txt.includes('แจ้งดับไฟหน้างานแล้ว'))return 'done';
if(txt === 'pending' || txt === 'p' || txt === 'need_off' || txt.includes('รอทำสวิชชิ่งดับไฟ')|| txt.includes('รอแจ้งดับไฟหน้างาน'))return 'pending';
return '';
}
function formatPmPrepStatusForLine(item){
const it = item && typeof item === 'object'?item:{};
const sw = normalizePmPrepCodeV282(it.switchingStatus??it.sws);
const sn = normalizePmPrepCodeV282(it.siteNotifyStatus??it.sns);
const swText = sw === 'done'?'✅ ทำสวิชชิ่งดับไฟแล้ว':(sw === 'pending'?'⏳ รอทำสวิชชิ่งดับไฟ':'');
const snText = sn === 'done'?'📢 แจ้งดับไฟหน้างานแล้ว':(sn === 'pending'?'⏳ รอแจ้งดับไฟหน้างาน':'');
const combined =[swText,snText].filter(Boolean).join(' | ')|| '-';
return{
sw,
sn,
swText,
snText,
combined,
hasAny:Boolean(sw || sn)
};
}
function summarizePmPrepStatusCounts(items){
const arr = Array.isArray(items)?items:[];
let swDone = 0,swPending = 0,swUnset = 0;
let snDone = 0,snPending = 0,snUnset = 0;
for(let i = 0;i < arr.length;i++){
const res = formatPmPrepStatusForLine(arr[i]);
if(res.sw === 'done')swDone++;
else if(res.sw === 'pending')swPending++;
else swUnset++;
if(res.sn === 'done')snDone++;
else if(res.sn === 'pending')snPending++;
else snUnset++;
}
return{
total:arr.length,
swDone,
swPending,
swUnset,
snDone,
snPending,
snUnset
};
}
function initBrowserEnhancements(){
if(typeof window === 'undefined' || typeof document === 'undefined' || !document.createElement)return;
if(window.__peaV282BrowserInitialized)return;
window.__peaV282BrowserInitialized = true;
const rawGet =(k)=>{
try{
if(window.PeaCore && typeof window.PeaCore.rawStorageGet === 'function')return window.PeaCore.rawStorageGet(k);
return localStorage.getItem(k);
}catch(e){return null;}
};
const rawSet =(k,v)=>{
try{
if(window.PeaCore && typeof window.PeaCore.rawStorageSet === 'function'){
window.PeaCore.rawStorageSet(k,v);
return;
}
localStorage.setItem(k,v);
}catch(e){}
};
const escHtml =(s)=> String(s??'')
.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
.replace(/"/g,'&quot;').replace(/'/g,'&#39;');
if(typeof window.showToast !== 'function'){
window.showToast = function(msg){
if(typeof document === 'undefined' || !document.body || typeof document.createElement !== 'function')return;
let t = document.getElementById('toast');
if(!t){
t = document.createElement('div');
t.id = 'toast';
t.setAttribute('role','status');
t.setAttribute('aria-live','polite');
t.className = 'no-print pea-auto-toast opacity-0';
document.body.appendChild(t);
}
t.textContent = String(msg ?? '');
t.classList.remove('opacity-0');
t.classList.add('opacity-100');
clearTimeout(t.__hideTimer);
t.__hideTimer = setTimeout(()=>{
t.classList.remove('opacity-100');
t.classList.add('opacity-0');
},2500);
};
}
const notify =(msg)=>{
if(typeof window.showToast === 'function')window.showToast(msg);
};
const SINGLE_COORD_FIELD_IDS = new Set([
'gpsInput',
'gps',
'techGpsInput',
'pmCoordInput',
'pmQuickCoordInput'
]);
const SPLIT_COORD_FIELD_MAP = Object.freeze({
newTambonLatInput:{latId:'newTambonLatInput',lonId:'newTambonLonInput',decimals:6},
newTambonLonInput:{latId:'newTambonLatInput',lonId:'newTambonLonInput',decimals:6},
editTambonLatInput:{latId:'editTambonLatInput',lonId:'editTambonLonInput',decimals:6},
editTambonLonInput:{latId:'editTambonLatInput',lonId:'editTambonLonInput',decimals:6},
peaOfflineMapLatInput:{latId:'peaOfflineMapLatInput',lonId:'peaOfflineMapLonInput',decimals:6},
peaOfflineMapLonInput:{latId:'peaOfflineMapLatInput',lonId:'peaOfflineMapLonInput',decimals:6}
});
const coordFieldSeqMap = new WeakMap();

async function resolveUniversalCoordValueAsync(rawText){
const txt = String(rawText || '').trim();
if(!txt)return null;
const kit = window.PeaCoordsKit;
if(typeof window.resolveGoogleShortLinkUniversal === 'function'){
try{
const viaCore = await window.resolveGoogleShortLinkUniversal(txt);
if(viaCore && Number.isFinite(Number(viaCore.lat))&& Number.isFinite(Number(viaCore.lon))){
return{lat:Number(Number(viaCore.lat).toFixed(6)),lon:Number(Number(viaCore.lon).toFixed(6))};
}
}catch(_e){}
}
if(kit && typeof kit.resolveAnyCoordInputAsync === 'function'){
try{
const viaKit = await kit.resolveAnyCoordInputAsync(txt);
if(viaKit && Number.isFinite(viaKit.lat)&& Number.isFinite(viaKit.lon)){
return{lat:Number(viaKit.lat.toFixed(6)),lon:Number(viaKit.lon.toFixed(6))};
}
}catch(_e){}
}
return parseLatLonPair(txt);
}

async function resolveAndApplyCoordToInput(el){
if(!el || typeof el.value !== 'string' || el.readOnly || el.disabled)return null;
const id = String(el.id || '');
const raw = String(el.value || '').trim();
if(!raw)return null;
const kit = window.PeaCoordsKit;

if(id === 'peaUniGpsSearchInput'){
if((kit && kit.looksLikeResolvableLinkOrSpecialCoord(raw))|| parseLatLonPair(raw)){
if(typeof window.searchUniversalPeaGpsPlace === 'function'){
await window.searchUniversalPeaGpsPlace();
}
}
return null;
}

if(id === 'locationNoteInput'){
const linkInNote = kit?kit.extractMapUrlFromText(raw):'';
if(!linkInNote)return null;
const seq =(coordFieldSeqMap.get(el)|| 0)+ 1;
coordFieldSeqMap.set(el,seq);
const resolved = await resolveUniversalCoordValueAsync(linkInNote);
if(coordFieldSeqMap.get(el)!== seq || !resolved)return null;
const fmt = `${resolved.lat.toFixed(6)}, ${resolved.lon.toFixed(6)}`;
const curNow = String(el.value || '');
let replaced = curNow;
const rawLinkToken = curNow.match(/(?:https?:\/\/[^\s"'<>)\]]+|(?:maps\.app\.goo\.gl|goo\.gl(?:\/maps)?|g\.co(?:\/kgs)?|g\.page|(?:www\.|maps\.)?google\.[a-z.]{2,6}\/maps|maps\.apple\.com|(?:www\.|ul\.)?waze\.com|(?:www\.|th\.)?bing\.com\/maps|(?:www\.)?(?:openstreetmap|osm)\.org|map\.longdo\.com|line\.me\/R\/nv\/location|bit\.ly|tinyurl\.com|cutt\.ly|shorturl\.at)\/[^\s"'<>)\]]*)/i);
if(rawLinkToken && rawLinkToken[0]){
const withoutLink = curNow.replace(rawLinkToken[0],'').trim();
replaced = withoutLink?`${withoutLink} (${fmt})`:fmt;
}else{
replaced = `${curNow.trim()} (${fmt})`.trim();
}
el.value = replaced;
el.dispatchEvent(new Event('input',{bubbles:true}));
notify(`📍 คลายลิงก์เป็นพิกัด ${fmt} เรียบร้อยแล้ว`);
return resolved;
}

const splitCfg = SPLIT_COORD_FIELD_MAP[id];
if(splitCfg){
if(/^-?\d{1,3}(?:\.\d+)?$/.test(raw))return null;
const seq =(coordFieldSeqMap.get(el)|| 0)+ 1;
coordFieldSeqMap.set(el,seq);
const resolved = await resolveUniversalCoordValueAsync(raw);
if(coordFieldSeqMap.get(el)!== seq || !resolved)return null;
const latEl = document.getElementById(splitCfg.latId);
const lonEl = document.getElementById(splitCfg.lonId);
if(latEl)latEl.value = resolved.lat.toFixed(splitCfg.decimals);
if(lonEl)lonEl.value = resolved.lon.toFixed(splitCfg.decimals);
latEl?.dispatchEvent(new Event('input',{bubbles:true}));
lonEl?.dispatchEvent(new Event('input',{bubbles:true}));
if(typeof window.recalcPeaOfflineMapEstimate === 'function' && splitCfg.latId === 'peaOfflineMapLatInput'){
window.recalcPeaOfflineMapEstimate();
}
notify(`📍 แยกพิกัด Lat/Lon (${resolved.lat.toFixed(4)}, ${resolved.lon.toFixed(4)}) เรียบร้อยแล้ว`);
return resolved;
}

const isSingleCoordField = SINGLE_COORD_FIELD_IDS.has(id)|| el.hasAttribute('data-pea-coord-input');
if(!isSingleCoordField)return null;
if(/^\s*-?\d{1,2}\.\d{3,}\s*,\s*-?\d{2,3}\.\d{3,}\s*$/.test(raw))return parseLatLonPair(raw);
const needsConvert =(kit && kit.looksLikeResolvableLinkOrSpecialCoord(raw))
|| Boolean(parseLatLonPair(raw))
|| /^https?:\/\/|maps\.|goo\.gl|g\.co|g\.page|bit\.ly|tinyurl|cutt\.ly|waze|apple|bing|longdo|line\.me/i.test(raw);
if(!needsConvert)return null;
const seq =(coordFieldSeqMap.get(el)|| 0)+ 1;
coordFieldSeqMap.set(el,seq);
const resolved = await resolveUniversalCoordValueAsync(raw);
if(coordFieldSeqMap.get(el)!== seq || !resolved)return null;
if(String(el.value || '').trim()!== raw)return resolved;
const fmt = `${resolved.lat.toFixed(6)}, ${resolved.lon.toFixed(6)}`;
el.value = fmt;
el.dispatchEvent(new Event('input',{bubbles:true}));
notify(`📍 คลายลิงก์พิกัดสำเร็จ (${fmt})`);
return resolved;
}

window.resolveAndApplyCoordToInput = resolveAndApplyCoordToInput;
document.addEventListener('paste',(ev)=>{
const target = ev?.target;
if(!target || !(target instanceof HTMLElement))return;
if(target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA')return;
setTimeout(()=>{resolveAndApplyCoordToInput(target);},45);
},true);
document.addEventListener('change',(ev)=>{
const target = ev?.target;
if(!target || !(target instanceof HTMLElement))return;
if(target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA')return;
resolveAndApplyCoordToInput(target);
},true);

function runPasswordMigrationPass(){
try{
const raw = localStorage.getItem('elec_user_accounts');
if(!raw)return;
const parsed = JSON.parse(raw);
if(!Array.isArray(parsed))return;
const res = migrateAccountsToSha256(parsed);
if(res.migratedCount > 0){
const json = JSON.stringify(res.accounts);
origSetItem.call(localStorage,'elec_user_accounts',json);
}
}catch(e){}
}
const origSetItem = Storage.prototype.setItem;
const origRemoveItem = Storage.prototype.removeItem;
if(!Storage.prototype.__peaSha256GuardInstalled){
try{
Object.defineProperty(Storage.prototype,'__peaSha256GuardInstalled',{value:true});
Storage.prototype.setItem = function(key,value){
if(this === localStorage && key === 'elec_user_accounts' && typeof value === 'string'){
try{
const arr = JSON.parse(value);
if(Array.isArray(arr)){
const migrated = migrateAccountsToSha256(arr);
if(migrated.migratedCount > 0){
const ret = origSetItem.call(this,key,JSON.stringify(migrated.accounts));
if(typeof window.syncPeaTechSecurityAuditVisibility === 'function')window.syncPeaTechSecurityAuditVisibility();
return ret;
}
}
}catch(e){}
}
const res = origSetItem.call(this,key,value);
if(this === localStorage &&(key === 'elec_app_logged_in' || key === 'elec_app_current_role')){
if(typeof window.syncPeaTechSecurityAuditVisibility === 'function')window.syncPeaTechSecurityAuditVisibility();
}
return res;
};
Storage.prototype.removeItem = function(key){
const res = origRemoveItem.call(this,key);
if(this === localStorage &&(key === 'elec_app_logged_in' || key === 'elec_app_current_role')){
if(typeof window.syncPeaTechSecurityAuditVisibility === 'function')window.syncPeaTechSecurityAuditVisibility();
}
return res;
};
}catch(e){}
}
runPasswordMigrationPass();
const isMainOrTechPage = Boolean(document.getElementById('mainAppContent')|| document.getElementById('techMainApp'));
const isTechOnlyPage = Boolean(document.getElementById('techMainApp'))&& !document.getElementById('mainAppContent');
function injectV282OverlayLayerStyles(){
if(document.getElementById('peaV282LayerStyle'))return;
const st = document.createElement('style');
st.id = 'peaV282LayerStyle';
st.textContent = `
                #peaEnterpriseSecurityModal,
                #peaOfflineMapPreCacheModal {
                    z-index: 10085 !important;
                }
                #peaExportPasscodeModal {
                    z-index: 10090 !important;
                }
                #peaAuditTrailListWrap {
                    max-height: 48dvh;
                }
                body:has(#peaEnterpriseSecurityModal:not(.hidden), #peaExportPasscodeModal:not(.hidden), #peaOfflineMapPreCacheModal:not(.hidden), #peaSystemManageDrawer:not(.hidden)) #toast {
                    z-index: 10120 !important;
                }
                .pea-v282-masked-secret {
                    -webkit-text-security: disc;
                    text-security: disc;
                }
                .pea-auto-toast {
                    position: fixed;
                    bottom: 20px;
                    left: 50%;
                    transform: translateX(-50%);
                    z-index: 10120;
                    background: rgba(15, 23, 42, 0.96);
                    color: #ffffff;
                    font-family: 'Sarabun', 'Prompt', sans-serif;
                    font-size: 13px;
                    font-weight: 700;
                    padding: 10px 18px;
                    border-radius: 12px;
                    box-shadow: 0 12px 28px rgba(0, 0, 0, 0.3);
                    pointer-events: none;
                    transition: opacity 0.2s ease;
                    opacity: 0;
                    max-width: 92vw;
                    text-align: center;
                }
                .pea-auto-toast.opacity-100 {
                    opacity: 1;
                }
                .pea-auto-toast.opacity-0 {
                    opacity: 0;
                }
            `;
(document.head || document.documentElement).appendChild(st);
}
function injectDarkModeStyles(){
if(!isMainOrTechPage || document.getElementById('peaV282ThemeStyle'))return;
const st = document.createElement('style');
st.id = 'peaV282ThemeStyle';
st.textContent = `
                html[data-pea-theme="dark"] body {
                    background-color: #0b1120;
                    color: #e2e8f0;
                }
                html[data-pea-theme="dark"] #mainAppContent > div,
                html[data-pea-theme="dark"] #techMainApp,
                html[data-pea-theme="dark"] .tab-content,
                html[data-pea-theme="dark"] .bg-white:not(.leaflet-control):not(.pea-report-paper) {
                    background-color: #111827;
                    color: #e2e8f0;
                    border-color: #334155;
                }
                html[data-pea-theme="dark"] .bg-slate-50,
                html[data-pea-theme="dark"] .bg-slate-100,
                html[data-pea-theme="dark"] .bg-gray-50 {
                    background-color: #1e293b;
                    color: #cbd5e1;
                    border-color: #334155;
                }
                html[data-pea-theme="dark"] .text-slate-900,
                html[data-pea-theme="dark"] .text-slate-800,
                html[data-pea-theme="dark"] .text-gray-800 {
                    color: #f1f5f9;
                }
                html[data-pea-theme="dark"] .text-slate-700,
                html[data-pea-theme="dark"] .text-slate-600 {
                    color: #cbd5e1;
                }
                html[data-pea-theme="dark"] .text-slate-500,
                html[data-pea-theme="dark"] .text-slate-400 {
                    color: #94a3b8;
                }
                html[data-pea-theme="dark"] .border-slate-200,
                html[data-pea-theme="dark"] .border-slate-300,
                html[data-pea-theme="dark"] .border-b,
                html[data-pea-theme="dark"] .border-t {
                    border-color: #334155;
                }
                html[data-pea-theme="dark"] input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]),
                html[data-pea-theme="dark"] select:not(#txAdminBranchSelect),
                html[data-pea-theme="dark"] textarea {
                    background-color: #0f172a;
                    color: #f8fafc;
                    border-color: #475569;
                }
                html[data-pea-theme="dark"] input::placeholder,
                html[data-pea-theme="dark"] textarea::placeholder {
                    color: #64748b;
                }
            `;
document.head.appendChild(st);
}
function getSavedThemeMode(){
const v = String(rawGet(THEME_PREF_STORAGE_KEY)|| 'light').toLowerCase();
return(v === 'dark' || v === 'auto')?v:'light';
}
function applyFieldNightTheme(){
if(!isMainOrTechPage)return;
injectDarkModeStyles();
const pref = getSavedThemeMode();
const resolved = resolveNightThemeState(pref);
document.documentElement.setAttribute('data-pea-theme',resolved);
document.documentElement.setAttribute('data-pea-theme-pref',pref);
const labelMap ={
light:'🌙 <span>กลางคืน</span>',
dark:'☀️ <span>โหมดมืด</span>',
auto:'🌗 <span>มืดอัตโนมัติ</span>'
};
document.querySelectorAll('.pea-night-mode-btn').forEach((btn)=>{
btn.innerHTML = labelMap[pref]|| labelMap.light;
btn.setAttribute('aria-pressed',resolved === 'dark'?'true':'false');
btn.title = pref === 'auto'
?'โหมดกลางคืนอัตโนมัติ (18:00-06:00) — แตะเพื่อสลับโหมดสว่าง'
:(pref === 'dark'?'กำลังเปิดโหมดกลางคืน — แตะเพื่อสลับเป็นอัตโนมัติ 18:00-06:00':'แตะเพื่อเปิดโหมดกลางคืนถนอมสายตา');
});
}
window.cyclePeaNightThemeMode = function(){
const cur = getSavedThemeMode();
const next = cur === 'light'?'dark':(cur === 'dark'?'auto':'light');
rawSet(THEME_PREF_STORAGE_KEY,next);
applyFieldNightTheme();
const msg = next === 'dark'
?'🌙 เปิดโหมดกลางคืนถนอมสายตาแล้ว'
:(next === 'auto'?'🌗 ตั้งโหมดกลางคืนอัตโนมัติ (18:00-06:00 น.)':'☀️ กลับสู่โหมดสว่างปกติ');
notify(msg);
};
const RELOCATED_HEADER_BTN_IDS = new Set([
'adminUserManageBtn',
'adminGasSyncBtn',
'cloudManagerHeaderBtn',
'monthlyResetHeaderBtn',
'mainHeaderPushPermBtn',
'indexHeaderShiftHandoverBtn',
'indexHeaderLinePatrolBtn',
'peaOpsHandoverHdrBtn',
'peaOpsPatrolHdrBtn'
]);
function shouldRelocateHeaderNode(node){
if(!node || node.nodeType !== 1)return false;
if(node.id && RELOCATED_HEADER_BTN_IDS.has(node.id))return true;
const onclickAttr = String(node.getAttribute('onclick')|| '');
if(onclickAttr.includes('openBackupModal'))return true;
return false;
}
function initCompactCommandHeaderDrawer(){
const hdr = document.getElementById('mainHeaderActionBtns');
if(!hdr)return;
if(!document.getElementById('peaNightModeToggleBtn')){
const nightBtn = document.createElement('button');
nightBtn.type = 'button';
nightBtn.id = 'peaNightModeToggleBtn';
nightBtn.onclick =()=> window.cyclePeaNightThemeMode();
nightBtn.className = 'pea-night-mode-btn bg-slate-900/50 hover:bg-slate-900/75 text-amber-200 px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-white/20 whitespace-nowrap shrink-0';
nightBtn.innerHTML = '🌙 <span>กลางคืน</span>';
const logoutBtn = hdr.querySelector('button[onclick*="handleLogout"]');
if(logoutBtn)hdr.insertBefore(nightBtn,logoutBtn);
else hdr.appendChild(nightBtn);
}
let drawerModal = document.getElementById('peaSystemManageDrawer');
if(!drawerModal){
drawerModal = document.createElement('div');
drawerModal.id = 'peaSystemManageDrawer';
drawerModal.setAttribute('role','dialog');
drawerModal.setAttribute('aria-modal','true');
drawerModal.setAttribute('aria-label','เมนูจัดการระบบและเครื่องมือผู้ดูแล');
drawerModal.className = 'no-print fixed inset-0 z-[10055] hidden bg-slate-950/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4';
drawerModal.innerHTML = `
                    <div class="bg-slate-900 text-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[85dvh]">
                        <div class="px-4 py-3.5 bg-slate-800/90 border-b border-slate-700 flex items-center justify-between">
                            <div>
                                <h3 class="text-sm font-extrabold text-white">⚙️ จัดการระบบ &amp; เครื่องมือปฏิบัติการ</h3>
                                <p class="text-[11px] text-slate-300">รวมปุ่มตั้งค่าระบบ สำรองข้อมูล ส่งมอบเวร และผู้ดูแล</p>
                            </div>
                            <button type="button" onclick="window.closePeaSystemManageDrawer()" aria-label="ปิดเมนูจัดการระบบ" class="w-8 h-8 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-bold text-base flex items-center justify-center">&times;</button>
                        </div>
                        <div id="peaSystemManageDrawerGrid" class="p-4 grid grid-cols-2 gap-2.5 overflow-y-auto"></div>
                    </div>
                `;
drawerModal.addEventListener('click',(ev)=>{
if(ev.target === drawerModal)window.closePeaSystemManageDrawer();
});
document.body.appendChild(drawerModal);
}
let manageBtn = document.getElementById('peaSystemManageHdrBtn');
if(!manageBtn){
manageBtn = document.createElement('button');
manageBtn.type = 'button';
manageBtn.id = 'peaSystemManageHdrBtn';
manageBtn.setAttribute('aria-haspopup','dialog');
manageBtn.setAttribute('aria-expanded','false');
manageBtn.onclick =()=> window.togglePeaSystemManageDrawer();
manageBtn.className = 'bg-white/20 hover:bg-white/30 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-white/25 whitespace-nowrap shrink-0';
manageBtn.innerHTML = '⚙️ <span>จัดการระบบ ▾</span>';
const logoutBtn = hdr.querySelector('button[onclick*="handleLogout"]');
if(logoutBtn)hdr.insertBefore(manageBtn,logoutBtn);
else hdr.appendChild(manageBtn);
}
const drawerGrid = document.getElementById('peaSystemManageDrawerGrid');
const injectV291DrawerButtons =()=>{
if(!drawerGrid)return;
if(!document.getElementById('peaDrawerSecurityAuditBtn')){
const secBtn = document.createElement('button');
secBtn.type = 'button';
secBtn.id = 'peaDrawerSecurityAuditBtn';
secBtn.className = 'bg-indigo-600/95 hover:bg-indigo-500 text-white px-2.5 py-2.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center justify-center gap-1.5 border border-indigo-300/40 whitespace-nowrap w-full';
secBtn.innerHTML = '🛡️ <span>ความปลอดภัย &amp; Audit</span>';
secBtn.addEventListener('click',()=>{
window.closePeaSystemManageDrawer();
window.openPeaEnterpriseSecurityModal('audit');
});
drawerGrid.appendChild(secBtn);
}
if(!document.getElementById('peaDrawerOfflineMapBtn')){
const mapBtn = document.createElement('button');
mapBtn.type = 'button';
mapBtn.id = 'peaDrawerOfflineMapBtn';
mapBtn.className = 'bg-teal-600/95 hover:bg-teal-500 text-white px-2.5 py-2.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center justify-center gap-1.5 border border-teal-300/40 whitespace-nowrap w-full';
mapBtn.innerHTML = '🗺️ <span>โหลดแผนที่ออฟไลน์</span>';
mapBtn.addEventListener('click',()=>{
window.closePeaSystemManageDrawer();
window.openPeaOfflineMapPreCacheModal();
});
drawerGrid.appendChild(mapBtn);
}
};
const relocateMatchingButtons =()=>{
if(!drawerGrid)return;
Array.from(hdr.children).forEach((child)=>{
if(shouldRelocateHeaderNode(child)){
child.classList.add('justify-center','py-2.5','w-full');
child.addEventListener('click',()=>{
window.closePeaSystemManageDrawer();
});
drawerGrid.appendChild(child);
}
});
injectV291DrawerButtons();
};
relocateMatchingButtons();
if(typeof MutationObserver !== 'undefined'){
const mo = new MutationObserver(()=> relocateMatchingButtons());
mo.observe(hdr,{childList:true});
}
window.openPeaSystemManageDrawer = function(){
relocateMatchingButtons();
drawerModal.classList.remove('hidden');
manageBtn.setAttribute('aria-expanded','true');
};
window.closePeaSystemManageDrawer = function(){
drawerModal.classList.add('hidden');
manageBtn.setAttribute('aria-expanded','false');
};
window.togglePeaSystemManageDrawer = function(){
if(drawerModal.classList.contains('hidden'))window.openPeaSystemManageDrawer();
else window.closePeaSystemManageDrawer();
};
}
function syncTechSecurityAuditButtonVisibility(){
const sBtn = document.getElementById('peaTechSecurityAuditBtn');
if(!sBtn)return false;
const techLoginEl = document.getElementById('techLoginScreen');
const loginOverlayVisible = Boolean(techLoginEl && !techLoginEl.classList.contains('hidden')&& techLoginEl.style.display !== 'none');
const allow = canShowTechSecurityAuditButton({
loggedIn:rawGet('elec_app_logged_in'),
role:rawGet('elec_app_current_role'),
loginOverlayVisible
});
sBtn.classList.toggle('hidden',!allow);
sBtn.classList.toggle('flex',allow);
sBtn.style.display = allow?'':'none';
sBtn.setAttribute('aria-hidden',allow?'false':'true');
if(!allow && isTechOnlyPage){
document.getElementById('peaEnterpriseSecurityModal')?.classList.add('hidden');
}
return allow;
}
window.syncPeaTechSecurityAuditVisibility = syncTechSecurityAuditButtonVisibility;
function initTechHeaderNightButton(){
if(!document.getElementById('techMainApp'))return;
const gpsBtn = document.getElementById('gpsToggleBtn');
const bar = gpsBtn?gpsBtn.parentElement:null;
if(!bar)return;
const logoutBtn = bar.querySelector('button[onclick*="handleTechLogout"]');
if(!document.getElementById('peaTechOfflineMapBtn')){
const mBtn = document.createElement('button');
mBtn.type = 'button';
mBtn.id = 'peaTechOfflineMapBtn';
mBtn.onclick =()=> window.openPeaOfflineMapPreCacheModal();
mBtn.className = 'bg-teal-600/90 hover:bg-teal-500 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-teal-300/35 whitespace-nowrap shrink-0';
mBtn.innerHTML = '🗺️ <span>แผนที่ออฟไลน์</span>';
if(logoutBtn)bar.insertBefore(mBtn,logoutBtn);
else bar.appendChild(mBtn);
}
if(!document.getElementById('peaTechSecurityAuditBtn')){
const sBtn = document.createElement('button');
sBtn.type = 'button';
sBtn.id = 'peaTechSecurityAuditBtn';
sBtn.onclick =()=> window.openPeaEnterpriseSecurityModal('audit');
sBtn.className = 'hidden bg-indigo-600/90 hover:bg-indigo-500 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm items-center gap-1 border border-indigo-300/35 whitespace-nowrap shrink-0';
sBtn.style.display = 'none';
sBtn.setAttribute('aria-hidden','true');
sBtn.innerHTML = '🛡️ <span>Audit</span>';
if(logoutBtn)bar.insertBefore(sBtn,logoutBtn);
else bar.appendChild(sBtn);
}
if(!document.getElementById('peaTechNightModeBtn')){
const btn = document.createElement('button');
btn.type = 'button';
btn.id = 'peaTechNightModeBtn';
btn.onclick =()=> window.cyclePeaNightThemeMode();
btn.className = 'pea-night-mode-btn bg-slate-900/45 hover:bg-slate-900/70 text-amber-200 px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-white/20 whitespace-nowrap shrink-0';
btn.innerHTML = '🌙 <span>กลางคืน</span>';
if(logoutBtn)bar.insertBefore(btn,logoutBtn);
else bar.appendChild(btn);
}
syncTechSecurityAuditButtonVisibility();
const techLoginEl = document.getElementById('techLoginScreen');
if(techLoginEl && typeof MutationObserver !== 'undefined' && !techLoginEl.__peaAuditLoginObserver){
techLoginEl.__peaAuditLoginObserver = true;
const loginMo = new MutationObserver(()=> syncTechSecurityAuditButtonVisibility());
loginMo.observe(techLoginEl,{attributes:true,attributeFilter:['class','style']});
}
}
const BUFFERABLE_POST_ACTIONS = new Set([
'patchDelta','saveTxLoad','deleteTxLoad','saveMeterState','saveUsers','saveGroupNodes'
]);
const ADMIN_ONLY_QUEUE_ACTIONS = new Set(['saveUsers','saveGroupNodes','runDriveBackupNow','setupWeeklyBackup']);
let isFlushingOfflineQueue = false;
const baseFetch = typeof window.fetch === 'function'?window.fetch.bind(window):null;
function readOfflineQueue(){
try{
const arr = JSON.parse(localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY)|| '[]');
return Array.isArray(arr)?arr:[];
}catch(e){return[];}
}
function writeOfflineQueue(list){
try{
const capped = Array.isArray(list)?list.slice(-40):[];
localStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY,JSON.stringify(capped));
}catch(e){}
updatePendingSyncBadgesUI();
}
function countAllPendingSyncItems(){
const curRole = String(rawGet('elec_app_current_role')|| 'user').split('::')[0].trim();
const queue = readOfflineQueue();
let count = 0;
for(let i = 0;i < queue.length;i++){
const it = queue[i];
let act = String(it?.action || '').trim();
if(!act && typeof it?.body === 'string'){
try{act = String(JSON.parse(it.body)?.action || '').trim();}catch(_e){}
}
if(ADMIN_ONLY_QUEUE_ACTIONS.has(act)&& curRole !== 'admin')continue;
count++;
}
try{
for(let i = 0;i < localStorage.length;i++){
const k = localStorage.key(i)|| '';
if(k.startsWith('pea_meter_pending_sync_')&& localStorage.getItem(k)){
count++;
}
}
}catch(e){}
return count;
}
function enqueueOfflineGasWrite(urlStr,bodyStr,action){
if(!urlStr || !bodyStr || bodyStr.length > 350000)return;
const list = readOfflineQueue();
let dedupeKey = `${action}::${Date.now()}`;
try{
const p = JSON.parse(bodyStr);
const idPart = p.record?.id || p.id || p.shortJobId || p.branchGroup || p.group || '';
if(idPart)dedupeKey = `${action}::${idPart}`;
else if(action === 'saveUsers' || action === 'saveGroupNodes')dedupeKey = action;
}catch(e){}
const filtered = list.filter((it)=> it && it.dedupeKey !== dedupeKey);
filtered.push({
id:'oq_' + Date.now()+ '_' + Math.random().toString(36).slice(2,6),
dedupeKey,
action,
url:stripStaleUrlAuthQueryParams(urlStr),
body:bodyStr,
queuedAt:Date.now()
});
writeOfflineQueue(filtered);
}
function ensureHeaderPendingSyncBadge(){
let badge = document.getElementById('peaPendingSyncBadge');
if(badge)return badge;
const targetContainer =
document.getElementById('mainHeaderActionBtns')||
document.getElementById('gpsToggleBtn')?.parentElement ||
document.getElementById('syncTxCloudBtn')?.parentElement;
if(!targetContainer)return null;
badge = document.createElement('button');
badge.type = 'button';
badge.id = 'peaPendingSyncBadge';
badge.onclick =()=> window.flushPeaOfflinePendingQueueNow(true);
badge.className = 'no-print hidden bg-amber-400 hover:bg-amber-300 text-slate-950 px-2.5 py-1.5 rounded-xl text-xs font-extrabold shadow-sm transition items-center gap-1 border border-amber-200 whitespace-nowrap shrink-0';
targetContainer.insertBefore(badge,targetContainer.firstChild);
return badge;
}
function updatePendingSyncBadgesUI(){
const badge = ensureHeaderPendingSyncBadge();
if(!badge)return;
const count = countAllPendingSyncItems();
const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
if(count > 0){
badge.classList.remove('hidden');
badge.classList.add('flex');
badge.textContent = isFlushingOfflineQueue
?`🔄 กำลังซิงค์ ${count} รายการ...`
:`⏳ รอซิงค์ ${count} รายการ`;
badge.title = 'แตะเพื่อส่งข้อมูลค้างซิงค์ขึ้น Google Sheets ทันที';
}else if(isOffline){
badge.classList.remove('hidden');
badge.classList.add('flex');
badge.textContent = '📡 โหมดออฟไลน์';
badge.title = 'ขณะนี้ออฟไลน์ ข้อมูลที่บันทึกจะเข้าคิวซิงค์อัตโนมัติเมื่อมีสัญญาณ';
}else{
badge.classList.add('hidden');
badge.classList.remove('flex');
}
}
function stripStaleUrlAuthQueryParams(rawUrlStr){
const raw = String(rawUrlStr || '').trim();
if(!raw || !raw.includes('?'))return raw;
const qIdx = raw.indexOf('?');
const base = raw.slice(0,qIdx);
const query = raw.slice(qIdx + 1).split('&').filter(part =>{
const key =(part.split('=')[0]|| '').trim();
return key && !/^(?:authUser|authToken|sessionToken|adminUser|adminToken|role)$/i.test(key);
});
return query.length?`${base}?${query.join('&')}`:base;
}
function refreshOfflineBodyAuth(rawBodyStr){
if(typeof rawBodyStr !== 'string' || !rawBodyStr)return rawBodyStr;
try{
const parsed = JSON.parse(rawBodyStr);
if(!parsed || typeof parsed !== 'object')return rawBodyStr;
const curUser = String(rawGet('elec_app_current_user')|| '').trim();
const curToken = String(rawGet('elec_app_session_token')|| '').trim();
if(curUser && curToken){
parsed.authUser = curUser;
parsed.authToken = curToken;
if('sessionToken' in parsed)parsed.sessionToken = curToken;
if('adminUser' in parsed)parsed.adminUser = curUser;
if('adminToken' in parsed)parsed.adminToken = curToken;
}
return JSON.stringify(parsed);
}catch(e){
return rawBodyStr;
}
}
async function isGasResponseConfirmedSuccess(res){
if(!res)return{ok:false,targetApiUrl:''};
if(res.type === 'opaque')return{ok:true,targetApiUrl:''};
if(!res.ok)return{ok:false,targetApiUrl:''};
try{
const txt = String(await res.clone().text()|| '').trim();
if(!txt || txt.charAt(0)=== '<')return{ok:false,targetApiUrl:''};
const data = JSON.parse(txt);
if(!data || typeof data !== 'object')return{ok:false,targetApiUrl:''};
if(
data.status === 'error' ||
data.result === 'error' ||
data.ok === false ||
data.busy === true ||
data.unauthorized === true ||
data.wrongNode === true ||
data.skippedBusyRam === true ||
data.skippedQuota === true ||
data.patched === false
){
return{
ok:false,
targetApiUrl:typeof data.targetApiUrl === 'string'?data.targetApiUrl.trim():'',
unauthorized:Boolean(data.unauthorized)
};
}
return{ok:true,targetApiUrl:''};
}catch(e){
return{ok:false,targetApiUrl:''};
}
}
let stormRetryTimerId = null;
function scheduleStormOfflineQueueRetry(attemptNum){
if(stormRetryTimerId)clearTimeout(stormRetryTimerId);
const delayMs = computeStormBackoffDelayMs(attemptNum,1500,30000);
stormRetryTimerId = setTimeout(()=>{
stormRetryTimerId = null;
if(typeof navigator === 'undefined' || navigator.onLine !== false){
window.flushPeaOfflinePendingQueueNow(false);
}
},delayMs);
}
window.encodePeaCanvasWebpOrJpeg = function(canvas,quality){
const q = Number.isFinite(Number(quality))?Number(quality):0.80;
const jpgUrl = canvas.toDataURL('image/jpeg',q);
try{
const webpUrl = canvas.toDataURL('image/webp',q);
if(webpUrl && webpUrl.startsWith('data:image/webp')&& webpUrl.length < jpgUrl.length){
return{dataUrl:webpUrl,mimeType:'image/webp',rawBase64:webpUrl.split(',')[1]|| ''};
}
}catch(e){}
return{dataUrl:jpgUrl,mimeType:'image/jpeg',rawBase64:jpgUrl.split(',')[1]|| ''};
};
window.flushPeaOfflinePendingQueueNow = async function(manualTrigger){
if(isFlushingOfflineQueue || !baseFetch)return{flushed:0,remaining:countAllPendingSyncItems()};
if(typeof navigator !== 'undefined' && navigator.onLine === false){
if(manualTrigger)notify('📡 ยังไม่มีสัญญาณอินเทอร์เน็ต ระบบจะซิงค์ให้อัตโนมัติทันทีที่ออนไลน์');
updatePendingSyncBadgesUI();
return{flushed:0,remaining:countAllPendingSyncItems()};
}
if(rawGet('elec_app_logged_in')!== 'true' || !String(rawGet('elec_app_session_token')|| '').trim()){
updatePendingSyncBadgesUI();
return{flushed:0,remaining:countAllPendingSyncItems()};
}
const queue = readOfflineQueue();
if(!queue.length){
if(typeof window.retryAllOfflineTechSyncNow === 'function' && manualTrigger){
try{window.retryAllOfflineTechSyncNow();}catch(e){}
}
updatePendingSyncBadgesUI();
return{flushed:0,remaining:0};
}
isFlushingOfflineQueue = true;
updatePendingSyncBadgesUI();
const remaining =[];
let flushed = 0;
let skippedRoleDeferred = 0;
let sawAuthFailure = false;
let maxAttemptSeen = 0;
const curRole = String(rawGet('elec_app_current_role')|| 'user').split('::')[0].trim();
for(let idx = 0;idx < queue.length;idx++){
const item = queue[idx];
let itemAction = String(item.action || '').trim();
if(!itemAction && typeof item.body === 'string'){
try{itemAction = String(JSON.parse(item.body)?.action || '').trim();}catch(_e){}
}
if(ADMIN_ONLY_QUEUE_ACTIONS.has(itemAction)&& curRole !== 'admin'){
skippedRoleDeferred++;
remaining.push(item);
continue;
}
if(idx > 0 && queue.length > 1){
await new Promise((r)=> setTimeout(r,180 + Math.floor(Math.random()* 240)));
}
try{
const refreshedBody = refreshOfflineBodyAuth(item.body);
let targetUrl = stripStaleUrlAuthQueryParams(item.url);
if(ADMIN_ONLY_QUEUE_ACTIONS.has(itemAction)&& typeof window.getMasterCloudApiUrl === 'function'){
const liveMaster = window.getMasterCloudApiUrl();
if(liveMaster)targetUrl = stripStaleUrlAuthQueryParams(liveMaster);
}
let res = await baseFetch(targetUrl,{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:refreshedBody
});
let check = await isGasResponseConfirmedSuccess(res);
if(!check.ok && check.targetApiUrl && /^https:\/\/script\.google\.com\/macros\/s\//i.test(check.targetApiUrl)){
targetUrl = stripStaleUrlAuthQueryParams(check.targetApiUrl);
res = await baseFetch(targetUrl,{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:refreshedBody
});
check = await isGasResponseConfirmedSuccess(res);
}
if(check.ok){
flushed++;
}else{
const nextAttempts =(Number(item.attempts)|| 0)+ 1;
if(nextAttempts > maxAttemptSeen)maxAttemptSeen = nextAttempts;
if(check.unauthorized)sawAuthFailure = true;
remaining.push({...item,url:targetUrl,body:refreshedBody,attempts:nextAttempts});
}
}catch(err){
const nextAttempts =(Number(item.attempts)|| 0)+ 1;
if(nextAttempts > maxAttemptSeen)maxAttemptSeen = nextAttempts;
remaining.push({...item,url:stripStaleUrlAuthQueryParams(item.url),attempts:nextAttempts});
}
}
isFlushingOfflineQueue = false;
writeOfflineQueue(remaining);
const actionableRemaining = remaining.length - skippedRoleDeferred;
if(actionableRemaining > 0 && !sawAuthFailure){
scheduleStormOfflineQueueRetry(maxAttemptSeen);
}
if(flushed > 0){
notify(`✅ ซิงค์ข้อมูลออฟไลน์ขึ้นคลาวด์สำเร็จ ${flushed} รายการ`);
}else if(manualTrigger && actionableRemaining > 0){
notify(sawAuthFailure
?'🔑 เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่เพื่อส่งข้อมูลที่ค้างซิงค์'
:`⏳ โหมดรับมือพายุ: เก็บคิวไว้ ${actionableRemaining} รายการ และตั้งเวลาส่งซ้ำแบบสุ่มกระจายโหลดอัตโนมัติ`);
}
return{flushed,remaining:remaining.length};
};
if(baseFetch && !window.__peaV282OfflineFetchWrapped){
window.__peaV282OfflineFetchWrapped = true;
window.fetch = async function(input,init){
const urlStr = typeof input === 'string'?input:(input && input.url?input.url:String(input || ''));
const method = String((init && init.method)|| 'GET').toUpperCase();
const isGas = /script\.google\.com|script\.googleusercontent\.com/i.test(urlStr);
let action = '';
if(isGas && method === 'POST' && init && typeof init.body === 'string'){
try{
const parsed = JSON.parse(init.body);
if(!parsed.ramOnly)action = String(parsed.action || '').trim();
}catch(e){}
}
try{
const res = await baseFetch(input,init);
if(isGas && method === 'POST' && BUFFERABLE_POST_ACTIONS.has(action)&& init && typeof init.body === 'string'){
const check = await isGasResponseConfirmedSuccess(res);
if(!check.ok && !check.unauthorized){
enqueueOfflineGasWrite(check.targetApiUrl || urlStr,init.body,action);
}
}
return res;
}catch(err){
if(isGas && method === 'POST' && BUFFERABLE_POST_ACTIONS.has(action)&& init && typeof init.body === 'string'){
enqueueOfflineGasWrite(urlStr,init.body,action);
}
throw err;
}
};
}
window.addEventListener('online',()=>{
updatePendingSyncBadgesUI();
window.flushPeaOfflinePendingQueueNow(false);
});
window.addEventListener('offline',()=> updatePendingSyncBadgesUI());
function refreshSheetsQuotaWarningBanner(){
const mainWrap = document.getElementById('mainAppContent');
if(!mainWrap || !window.PeaNodeBalancer || typeof window.PeaNodeBalancer.computeBranchQuotaMetrics !== 'function')return;
if(rawGet('elec_app_logged_in')!== 'true')return;
try{
if(sessionStorage.getItem(QUOTA_DISMISS_SESSION_KEY)=== '1')return;
}catch(e){}
let outages =[],faults =[],txRecords =[],closedReg ={},deletedReg ={};
try{outages = JSON.parse(rawGet('elecReportsComplete_all')|| '[]');}catch(e){}
try{faults = JSON.parse(rawGet('fault_reports_all')|| '[]');}catch(e){}
try{txRecords = JSON.parse(rawGet('elec_tx_load_records_v1')|| '[]');}catch(e){}
try{closedReg = JSON.parse(rawGet('elec_closed_jobs_registry')|| '{}');}catch(e){}
try{deletedReg = JSON.parse(rawGet('elec_deleted_jobs_registry')|| '{}');}catch(e){}
const curGroup =(window.PeaCore && typeof window.PeaCore.getCurrentUserGroup === 'function')
?window.PeaCore.getCurrentUserGroup()
:String(rawGet('elec_app_current_group')|| 'กฟส.บึง');
const isAdmin =(window.PeaCore && typeof window.PeaCore.isCurrentUserAdmin === 'function')
?window.PeaCore.isCurrentUserAdmin()
:String(rawGet('elec_app_current_role')|| '').startsWith('admin');
const rows = window.PeaNodeBalancer.computeBranchQuotaMetrics({
outages,
faults,
txRecords,
closedRegistry:closedReg,
deletedRegistry:deletedReg,
knownBranches:curGroup?[curGroup]:[]
});
const state = evaluateSheetsQuotaBannerState(rows,curGroup,isAdmin);
let banner = document.getElementById('peaQuotaWarningBanner');
if(!state.visible){
if(banner)banner.classList.add('hidden');
return;
}
if(!banner){
banner = document.createElement('div');
banner.id = 'peaQuotaWarningBanner';
banner.setAttribute('role','region');
banner.setAttribute('aria-label','แจ้งเตือนโควตาข้อมูล Google Sheets');
const tab1El = document.getElementById('tab1');
if(tab1El && tab1El.parentElement){
tab1El.parentElement.insertBefore(banner,tab1El);
}
}
const isCrit = state.level === 'critical';
const curBaseRole = String(rawGet('elec_app_current_role')|| '').split('::')[0].trim().toLowerCase();
const allowResetBtn = curBaseRole === 'admin' || curBaseRole === 'user';
banner.className = `no-print px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 text-xs ${
isCrit?'bg-rose-50 border-rose-300 text-rose-950':'bg-amber-50 border-amber-300 text-amber-950'}`;
banner.innerHTML = `
                <div class="font-bold flex-1 min-w-[200px]">${escHtml(state.messageTh)}</div>
                <div class="flex items-center gap-1.5 shrink-0">
                    ${allowResetBtn?`<button type="button" onclick="if(typeof openMonthlyResetArchiveModal==='function') openMonthlyResetArchiveModal(); else if(typeof openTechResetArchiveModal==='function') openTechResetArchiveModal(); else if(typeof openNodeManagerModal==='function') openNodeManagerModal();" class="${
isCrit?'bg-rose-600 hover:bg-rose-700':'bg-amber-600 hover:bg-amber-700'} text-white font-extrabold px-3 py-1.5 rounded-xl text-[11px] shadow-sm transition whitespace-nowrap">🧹 ตัดยอด Excel</button>`:''}
                    <button type="button" aria-label="ซ่อนแถบเตือนโควตาชั่วคราว" onclick="try{sessionStorage.setItem('${QUOTA_DISMISS_SESSION_KEY}','1');}catch(e){} document.getElementById('peaQuotaWarningBanner')?.classList.add('hidden');" class="px-2 py-1 rounded-lg hover:bg-black/10 font-bold">✕</button>
                </div>
            `;
}
let uniMapInstance = null;
let uniMarker = null;
let uniHybridLayer = null;
let uniStreetLayer = null;
let uniIsHybrid = true;
let uniActiveOpts = null;
let uniPickedCoords = null;
let leafletLoadPromise = null;
function ensureLeafletReady(){
if(window.L && typeof window.L.map === 'function')return Promise.resolve(true);
if(leafletLoadPromise)return leafletLoadPromise;
leafletLoadPromise = new Promise((resolve)=>{
if(!document.querySelector('link[href*="leaflet.css"]')){
const css = document.createElement('link');
css.rel = 'stylesheet';
css.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';
document.head.appendChild(css);
}
const s = document.createElement('script');
s.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
s.onload =()=> resolve(Boolean(window.L));
s.onerror =()=>{
const s2 = document.createElement('script');
s2.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
s2.onload =()=> resolve(Boolean(window.L));
s2.onerror =()=>{leafletLoadPromise = null;resolve(false);};
document.head.appendChild(s2);
};
document.head.appendChild(s);
});
return leafletLoadPromise;
}
function resolveBranchDefaultCenter(){
try{
const pins = JSON.parse(rawGet('elec_labeled_places_list')|| '[]');
if(Array.isArray(pins)){
const valid = pins.find((p)=> p && Number.isFinite(Number(p.lat))&& Number.isFinite(Number(p.lon)));
if(valid)return{lat:Number(valid.lat),lon:Number(valid.lon)};
}
}catch(e){}
return{lat:13.0816,lon:101.0825};
}
function renderInlineCoordChipForInput(inputEl,lat,lon){
if(!inputEl || !inputEl.parentElement)return;
const chipId = `peaUniGpsChip_${inputEl.id || 'default'}`;
let chip = document.getElementById(chipId);
if(!Number.isFinite(lat)|| !Number.isFinite(lon)){
if(chip)chip.remove();
return;
}
if(!chip){
chip = document.createElement('div');
chip.id = chipId;
chip.className = 'no-print mt-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-[11px]';
inputEl.insertAdjacentElement('afterend',chip);
}
const latFixed = Number(lat).toFixed(6);
const lonFixed = Number(lon).toFixed(6);
const gUrl = `https://www.google.com/maps?q=${latFixed},${lonFixed}`;
chip.innerHTML = `
                <span class="font-bold text-emerald-900 font-mono">📍 พิกัดที่เลือก: ${latFixed}, ${lonFixed}</span>
                <div class="flex items-center gap-1.5">
                    <a href="${gUrl}" target="_blank" rel="noopener noreferrer" class="text-blue-700 hover:underline font-bold">เปิด Maps ↗</a>
                    <button type="button" onclick="window.openUniversalPeaGpsPicker({ inputId: '${escHtml(inputEl.id)}' })" class="bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-0.5 rounded-lg font-bold">🗺️ เปลี่ยนจุด</button>
                </div>
            `;
}
function ensureUniversalGpsPickerModal(){
let modal = document.getElementById('peaUniversalGpsPickerModal');
if(modal)return modal;
modal = document.createElement('div');
modal.id = 'peaUniversalGpsPickerModal';
modal.setAttribute('role','dialog');
modal.setAttribute('aria-modal','true');
modal.setAttribute('aria-labelledby','peaUniGpsModalTitle');
modal.className = 'no-print fixed inset-0 z-[10075] hidden bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-0 md:p-4';
modal.innerHTML = `
                <div id="peaUniGpsDialogCard" class="bg-white w-screen h-[100dvh] md:w-full md:max-w-2xl md:h-[82vh] md:max-h-[720px] rounded-none md:rounded-2xl shadow-2xl overflow-hidden flex flex-col border-0 md:border md:border-slate-300">
                    <div class="px-3.5 py-2.5 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
                        <div class="min-w-0">
                            <h3 id="peaUniGpsModalTitle" class="text-xs sm:text-sm font-extrabold text-amber-300 truncate">🗺️ แตะเลือกพิกัดจุดเกิดเหตุ / อุปกรณ์บนแผนที่</h3>
                            <p id="peaUniGpsSubHint" class="text-[10.5px] text-slate-300 truncate">บนมือถือ: แตะจุดบนแผนที่แล้วย่อกลับพร้อมใส่พิกัดให้อัตโนมัติ</p>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                            <button type="button" id="peaUniGpsAutoCollapseBtn" onclick="window.toggleUniGpsAutoCollapse()" class="md:hidden bg-emerald-600 text-white px-2 py-1 rounded-lg text-[10.5px] font-extrabold whitespace-nowrap">⚡ แตะจุดแล้วย่อ: เปิด</button>
                            <button type="button" id="peaUniGpsLayerBtn" onclick="window.toggleUniGpsLayer()" class="bg-slate-700 hover:bg-slate-600 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap">🛰️ ดาวเทียม</button>
                            <button type="button" onclick="window.closeUniversalPeaGpsPicker()" aria-label="ปิดแผนที่เลือกพิกัด" class="bg-rose-600 hover:bg-rose-500 text-white px-2.5 py-1 rounded-lg text-xs font-extrabold">✕ ปิด</button>
                        </div>
                    </div>
                    <div class="p-2 bg-slate-100 border-b border-slate-200 flex items-center gap-1.5 shrink-0">
                        <input type="text" id="peaUniGpsSearchInput" onkeydown="if(event.key==='Enter'){event.preventDefault();window.searchUniversalPeaGpsPlace();}" placeholder="ค้นหาชื่อซอย หมู่บ้าน รหัสสวิตช์ หรือวาง Lat, Lon..." aria-label="ค้นหาสถานที่บนแผนที่" class="flex-1 min-w-0 px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl">
                        <button type="button" onclick="window.searchUniversalPeaGpsPlace()" class="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-xl text-xs font-extrabold shrink-0">🔍 ค้นหา</button>
                        <button type="button" onclick="window.locateMyGpsInUniversalPicker()" class="bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1.5 rounded-xl text-xs font-extrabold shrink-0 whitespace-nowrap">📍 พิกัดฉัน</button>
                    </div>
                    <div id="peaUniGpsSearchResults" class="hidden max-h-36 overflow-y-auto bg-white border-b border-slate-200 divide-y divide-slate-100 text-xs shrink-0"></div>
                    <div id="peaUniGpsMapCanvas" class="flex-1 w-full bg-slate-200 min-h-[260px]"></div>
                    <div class="px-3.5 py-2.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                        <div id="peaUniGpsCoordReadout" class="text-xs font-mono font-bold text-slate-700 truncate">แตะบนแผนที่เพื่อปักหมุดพิกัด</div>
                        <div class="flex items-center gap-2 ml-auto">
                            <button type="button" onclick="window.closeUniversalPeaGpsPicker()" class="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold">ยกเลิก</button>
                            <button type="button" id="peaUniGpsConfirmBtn" onclick="window.confirmUniversalPeaGpsSelection()" class="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow">✅ ใช้พิกัดนี้</button>
                        </div>
                    </div>
                </div>
            `;
document.body.appendChild(modal);
return modal;
}
let uniAutoCollapseMobile = true;
window.toggleUniGpsAutoCollapse = function(){
uniAutoCollapseMobile = !uniAutoCollapseMobile;
const btn = document.getElementById('peaUniGpsAutoCollapseBtn');
if(btn){
btn.textContent = uniAutoCollapseMobile?'⚡ แตะจุดแล้วย่อ: เปิด':'⚡ แตะจุดแล้วย่อ: ปิด';
btn.className = uniAutoCollapseMobile
?'md:hidden bg-emerald-600 text-white px-2 py-1 rounded-lg text-[10.5px] font-extrabold whitespace-nowrap'
:'md:hidden bg-slate-700 text-slate-200 px-2 py-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap';
}
};
window.toggleUniGpsLayer = function(){
if(!uniMapInstance || !uniHybridLayer || !uniStreetLayer)return;
uniIsHybrid = !uniIsHybrid;
if(uniIsHybrid){
if(uniMapInstance.hasLayer(uniStreetLayer))uniMapInstance.removeLayer(uniStreetLayer);
uniHybridLayer.addTo(uniMapInstance);
}else{
if(uniMapInstance.hasLayer(uniHybridLayer))uniMapInstance.removeLayer(uniHybridLayer);
uniStreetLayer.addTo(uniMapInstance);
}
const btn = document.getElementById('peaUniGpsLayerBtn');
if(btn)btn.textContent = uniIsHybrid?'🛰️ ดาวเทียม':'🗺️ แผนที่ถนน';
};
function setUniPickerMarker(lat,lon,panTo){
if(!uniMapInstance || !window.L)return;
const cleanLat = Number(Number(lat).toFixed(6));
const cleanLon = Number(Number(lon).toFixed(6));
uniPickedCoords ={lat:cleanLat,lon:cleanLon};
if(!uniMarker){
uniMarker = window.L.marker([cleanLat,cleanLon],{draggable:true}).addTo(uniMapInstance);
uniMarker.on('dragend',()=>{
const pos = uniMarker.getLatLng();
setUniPickerMarker(pos.lat,pos.lng,false);
});
}else{
uniMarker.setLatLng([cleanLat,cleanLon]);
}
if(panTo)uniMapInstance.setView([cleanLat,cleanLon],Math.max(uniMapInstance.getZoom()|| 15,16));
const readout = document.getElementById('peaUniGpsCoordReadout');
if(readout)readout.textContent = `📍 ${cleanLat.toFixed(6)}, ${cleanLon.toFixed(6)}`;
}
function applyUniPickedCoordsToTarget(lat,lon){
const opts = uniActiveOpts ||{};
const inputEl = opts.inputId?document.getElementById(opts.inputId):null;
const lonEl = opts.lonInputId?document.getElementById(opts.lonInputId):null;
const latStr = Number(lat).toFixed(6);
const lonStr = Number(lon).toFixed(6);
const mapsUrl = `https://www.google.com/maps?q=${latStr},${lonStr}`;
if(inputEl && lonEl){
inputEl.value = latStr;
lonEl.value = lonStr;
inputEl.dispatchEvent(new Event('input',{bubbles:true}));
lonEl.dispatchEvent(new Event('input',{bubbles:true}));
}else if(inputEl){
if(opts.format === 'latlon'){
inputEl.value = `${latStr}, ${lonStr}`;
}else if(opts.appendMode){
const cur = String(inputEl.value || '')
.replace(/https?:\/\/(?:www\.)?google\.com\/maps\?q=[-0-9.,]+/gi,'')
.replace(/\(\s*-?\d{1,2}\.\d{4,}\s*,\s*-?\d{2,3}\.\d{4,}\s*\)/g,'')
.trim();
inputEl.value = cur?`${cur} (${latStr}, ${lonStr})`:`${latStr}, ${lonStr}`;
}else{
inputEl.value = opts.preferUrl?mapsUrl:`${latStr}, ${lonStr}`;
}
inputEl.dispatchEvent(new Event('input',{bubbles:true}));
inputEl.dispatchEvent(new Event('change',{bubbles:true}));
renderInlineCoordChipForInput(inputEl,Number(latStr),Number(lonStr));
}
if(typeof opts.onPick === 'function'){
try{opts.onPick({lat:Number(latStr),lon:Number(lonStr),url:mapsUrl});}catch(e){}
}
}
window.confirmUniversalPeaGpsSelection = function(){
if(!uniPickedCoords){
notify('⚠️ กรุณาแตะเลือกจุดบนแผนที่ก่อนยืนยันพิกัด');
return;
}
applyUniPickedCoordsToTarget(uniPickedCoords.lat,uniPickedCoords.lon);
window.closeUniversalPeaGpsPicker();
notify(`📍 เลือกพิกัด ${uniPickedCoords.lat.toFixed(6)}, ${uniPickedCoords.lon.toFixed(6)} เรียบร้อย`);
};
window.closeUniversalPeaGpsPicker = function(){
const modal = document.getElementById('peaUniversalGpsPickerModal');
if(modal)modal.classList.add('hidden');
};
window.locateMyGpsInUniversalPicker = function(){
if(!navigator.geolocation){
notify('⚠️ เบราว์เซอร์นี้ไม่รองรับการดึงพิกัด GPS');
return;
}
navigator.geolocation.getCurrentPosition(
(pos)=>{
setUniPickerMarker(pos.coords.latitude,pos.coords.longitude,true);
if(window.innerWidth < 768 && uniAutoCollapseMobile){
window.confirmUniversalPeaGpsSelection();
}
},
()=> notify('⚠️ ไม่สามารถดึงตำแหน่ง GPS ปัจจุบันได้ กรุณาเปิดสิทธิ์ตำแหน่ง'),
{enableHighAccuracy:true,timeout:10000}
);
};
window.searchUniversalPeaGpsPlace = async function(){
const inp = document.getElementById('peaUniGpsSearchInput');
const box = document.getElementById('peaUniGpsSearchResults');
if(!inp || !box)return;
const q = String(inp.value || '').trim();
if(!q){box.classList.add('hidden');return;}
const direct = parseLatLonPair(q);
if(direct){
box.classList.add('hidden');
inp.value = `${direct.lat.toFixed(6)}, ${direct.lon.toFixed(6)}`;
setUniPickerMarker(direct.lat,direct.lon,true);
return;
}
const kit = window.PeaCoordsKit;
if(kit && kit.looksLikeResolvableLinkOrSpecialCoord(q)){
box.innerHTML = '<div class="px-3 py-2 text-amber-700 font-bold">⏳ กำลังคลายลิงก์แผนที่เป็นพิกัด...</div>';
box.classList.remove('hidden');
try{
const resolved = await kit.resolveAnyCoordInputAsync(q);
if(resolved && Number.isFinite(resolved.lat)&& Number.isFinite(resolved.lon)){
box.classList.add('hidden');
inp.value = `${resolved.lat.toFixed(6)}, ${resolved.lon.toFixed(6)}`;
setUniPickerMarker(resolved.lat,resolved.lon,true);
notify(`📍 คลายลิงก์สำเร็จ (${resolved.lat.toFixed(6)}, ${resolved.lon.toFixed(6)})`);
return;
}
}catch(_e){}
}
const matches =[];
const qLower = q.toLowerCase();
try{
const pins = JSON.parse(rawGet('elec_labeled_places_list')|| '[]');
if(Array.isArray(pins)){
for(const p of pins){
if(!p || !Number.isFinite(Number(p.lat))|| !Number.isFinite(Number(p.lon)))continue;
const hay = `${p.name || ''} ${p.scadaNode?.id || ''} ${p.scadaNode?.peaNo || ''}`.toLowerCase();
if(hay.includes(qLower)){
matches.push({label:`⚡ ${p.scadaNode?.id || p.name}`,lat:Number(p.lat),lon:Number(p.lon)});
if(matches.length >= 6)break;
}
}
}
}catch(e){}
try{
if(matches.length < 6 && typeof navigator !== 'undefined' && navigator.onLine !== false && baseFetch){
const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=th&limit=5&q=${encodeURIComponent(q)}`;
const res = await baseFetch(url,{headers:{'Accept-Language':'th'}});
if(res && res.ok){
const data = await res.json();
if(Array.isArray(data)){
data.forEach((d)=>{
if(d && d.lat && d.lon){
matches.push({label:`📍 ${d.display_name}`,lat:parseFloat(d.lat),lon:parseFloat(d.lon)});
}
});
}
}
}
}catch(e){}
if(!matches.length){
box.innerHTML = '<div class="px-3 py-2 text-slate-500">ไม่พบสถานที่ที่ค้นหา — สามารถเลื่อนแตะบนแผนที่ได้โดยตรง</div>';
box.classList.remove('hidden');
return;
}
box.innerHTML = matches.map((m)=> `
                <button type="button" data-lat="${m.lat}" data-lon="${m.lon}" class="w-full text-left px-3 py-2 hover:bg-indigo-50 font-semibold text-slate-800 truncate">
                    ${escHtml(m.label)}
                </button>
            `).join('');
box.querySelectorAll('button[data-lat]').forEach((b)=>{
b.addEventListener('click',()=>{
const lat = parseFloat(b.getAttribute('data-lat'));
const lon = parseFloat(b.getAttribute('data-lon'));
box.classList.add('hidden');
setUniPickerMarker(lat,lon,true);
});
});
box.classList.remove('hidden');
};
window.openUniversalPeaGpsPicker = async function(options){
uniActiveOpts = options ||{};
const modal = ensureUniversalGpsPickerModal();
const titleEl = document.getElementById('peaUniGpsModalTitle');
if(titleEl)titleEl.textContent = uniActiveOpts.title || '🗺️ แตะเลือกพิกัดบนแผนที่';
modal.classList.remove('hidden');
const ok = await ensureLeafletReady();
if(!ok || !window.L){
notify('⚠️ โหลดแผนที่ไม่สำเร็จ กรุณาตรวจสอบสัญญาณอินเทอร์เน็ต');
return;
}
const canvas = document.getElementById('peaUniGpsMapCanvas');
if(!uniMapInstance && canvas){
uniMapInstance = window.L.map(canvas,{zoomControl:true,attributionControl:false});
uniHybridLayer = window.L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}',{maxZoom:21});
uniStreetLayer = window.L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}',{maxZoom:21});
uniHybridLayer.addTo(uniMapInstance);
uniMapInstance.on('click',(ev)=>{
setUniPickerMarker(ev.latlng.lat,ev.latlng.lng,false);
if(window.innerWidth < 768 && uniAutoCollapseMobile){
setTimeout(()=> window.confirmUniversalPeaGpsSelection(),140);
}
});
}
let initCoord = null;
const inputEl = uniActiveOpts.inputId?document.getElementById(uniActiveOpts.inputId):null;
const lonEl = uniActiveOpts.lonInputId?document.getElementById(uniActiveOpts.lonInputId):null;
if(inputEl && lonEl){
const la = parseFloat(inputEl.value);
const lo = parseFloat(lonEl.value);
if(Number.isFinite(la)&& Number.isFinite(lo))initCoord ={lat:la,lon:lo};
}else if(inputEl && inputEl.value){
initCoord = parseLatLonPair(inputEl.value);
}
const center = initCoord || resolveBranchDefaultCenter();
setTimeout(()=>{
if(!uniMapInstance)return;
uniMapInstance.invalidateSize();
uniMapInstance.setView([center.lat,center.lon],initCoord?17:14);
if(initCoord){
setUniPickerMarker(initCoord.lat,initCoord.lon,false);
}else{
uniPickedCoords = null;
if(uniMarker){uniMapInstance.removeLayer(uniMarker);uniMarker = null;}
const readout = document.getElementById('peaUniGpsCoordReadout');
if(readout)readout.textContent = 'แตะบนแผนที่เพื่อปักหมุดพิกัด';
}
},90);
};
let scannerStream = null;
let scannerLoopActive = false;
let scannerTargetInputId = '';
function ensureBarcodeScannerStylesAndModal(){
if(!document.getElementById('peaBarcodeScannerStyle')){
const st = document.createElement('style');
st.id = 'peaBarcodeScannerStyle';
st.textContent = `
                    #peaBarcodeScannerModal {
                        position: fixed; inset: 0; z-index: 10080;
                        background: rgba(2, 6, 23, 0.78);
                        display: none; align-items: center; justify-content: center;
                        padding: 12px; font-family: 'Prompt', 'Sarabun', sans-serif;
                    }
                    #peaBarcodeScannerModal.pea-scan-open { display: flex; }
                    .pea-scan-card {
                        background: #0f172a; color: #f8fafc; width: 100%; max-width: 430px;
                        border-radius: 18px; border: 1px solid #334155; overflow: hidden;
                        box-shadow: 0 24px 48px rgba(0,0,0,0.45);
                    }
                    .pea-scan-hdr {
                        padding: 12px 14px; background: #1e293b; border-bottom: 1px solid #334155;
                        display: flex; align-items: center; justify-content: space-between; gap: 8px;
                    }
                    .pea-scan-video-wrap {
                        position: relative; background: #020617; width: 100%; aspect-ratio: 4/3;
                        display: flex; align-items: center; justify-content: center; overflow: hidden;
                    }
                    .pea-scan-video-wrap video { width: 100%; height: 100%; object-fit: cover; }
                    .pea-scan-reticle {
                        position: absolute; width: 74%; height: 46%; border: 2px solid #34d399;
                        border-radius: 12px; box-shadow: 0 0 0 9999px rgba(2, 6, 23, 0.38); pointer-events: none;
                    }
                    .pea-scan-body { padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; font-size: 13px; }
                    .pea-scan-row { display: flex; gap: 8px; align-items: center; }
                    .pea-scan-btn {
                        border: 0; border-radius: 10px; padding: 9px 12px; font-weight: 700;
                        font-size: 12.5px; cursor: pointer; font-family: inherit;
                    }
                    .pea-scan-input {
                        flex: 1; padding: 8px 10px; border-radius: 10px; border: 1px solid #475569;
                        background: #1e293b; color: #fff; font-size: 13px; font-family: monospace;
                    }
                    @media print { #peaBarcodeScannerModal, .pea-inline-scan-btn { display: none !important; } }
                `;
document.head.appendChild(st);
}
let modal = document.getElementById('peaBarcodeScannerModal');
if(modal)return modal;
modal = document.createElement('div');
modal.id = 'peaBarcodeScannerModal';
modal.className = 'no-print';
modal.setAttribute('role','dialog');
modal.setAttribute('aria-modal','true');
modal.setAttribute('aria-labelledby','peaBarcodeScannerTitle');
modal.innerHTML = `
                <div class="pea-scan-card">
                    <div class="pea-scan-hdr">
                        <div id="peaBarcodeScannerTitle" style="font-weight:800;font-size:13.5px;color:#fcd34d;">📷 สแกนบาร์โค้ด / QR มิเตอร์ &amp; หม้อแปลง</div>
                        <button type="button" class="pea-scan-btn" style="background:#dc2626;color:#fff;padding:5px 10px;" onclick="window.closePeaBarcodeScanner()">✕ ปิด</button>
                    </div>
                    <div class="pea-scan-video-wrap">
                        <video id="peaBarcodeVideoEl" playsinline muted autoplay></video>
                        <div class="pea-scan-reticle"></div>
                    </div>
                    <div class="pea-scan-body">
                        <div id="peaBarcodeStatusText" style="font-size:12px;color:#94a3b8;">เล็งบาร์โค้ดหรือ QR ให้อยู่ในกรอบสีเขียว หรือถ่ายรูปป้าย</div>
                        <input type="file" id="peaBarcodeImageInput" accept="image/*" capture="environment" style="display:none" onchange="window.handlePeaBarcodeImageFile(event)">
                        <div class="pea-scan-row">
                            <button type="button" class="pea-scan-btn" style="flex:1;background:#2563eb;color:#fff;" onclick="document.getElementById('peaBarcodeImageInput').click()">📸 ถ่ายรูป / เลือกรูปบาร์โค้ด</button>
                        </div>
                        <div class="pea-scan-row">
                            <input type="text" id="peaBarcodeManualInput" class="pea-scan-input" placeholder="หรือวางข้อความ/รหัสที่สแกนได้..." onkeydown="if(event.key==='Enter'){event.preventDefault();window.confirmPeaBarcodeManual();}">
                            <button type="button" class="pea-scan-btn" style="background:#059669;color:#fff;" onclick="window.confirmPeaBarcodeManual()">✅ ใช้รหัส</button>
                        </div>
                    </div>
                </div>
            `;
document.body.appendChild(modal);
return modal;
}
function stopBarcodeCamera(){
scannerLoopActive = false;
if(scannerStream){
try{scannerStream.getTracks().forEach((t)=> t.stop());}catch(e){}
scannerStream = null;
}
const vid = document.getElementById('peaBarcodeVideoEl');
if(vid)vid.srcObject = null;
}
function commitScannedBarcodeValue(rawVal){
const clean = extractCleanSerialFromBarcodeText(rawVal);
if(!clean){
notify('⚠️ ไม่พบรหัสหมายเลขในภาพ กรุณาลองใหม่หรือพิมพ์ระบุ');
return false;
}
const inp = scannerTargetInputId?document.getElementById(scannerTargetInputId):null;
if(inp){
inp.value = typeof window.normalizePeaNo === 'function' && scannerTargetInputId === 'peaNoInput'
?window.normalizePeaNo(clean)
:clean;
inp.dispatchEvent(new Event('input',{bubbles:true}));
inp.dispatchEvent(new Event('change',{bubbles:true}));
}
window.closePeaBarcodeScanner();
notify(`✅ สแกนรหัส ${clean} สำเร็จ`);
return true;
}
function createDetectorSafe(){
if(typeof window.BarcodeDetector !== 'function')return null;
try{
return new window.BarcodeDetector({
formats:['qr_code','code_128','code_39','ean_13','ean_8','itf','codabar','data_matrix']
});
}catch(e){
try{return new window.BarcodeDetector();}catch(e2){return null;}
}
}
window.openPeaBarcodeScanner = async function(opts){
const options = typeof opts === 'string'?{targetInputId:opts}:(opts ||{});
scannerTargetInputId = String(options.targetInputId || '');
const modal = ensureBarcodeScannerStylesAndModal();
const titleEl = document.getElementById('peaBarcodeScannerTitle');
if(titleEl && options.label)titleEl.textContent = `📷 ${options.label}`;
const manualInp = document.getElementById('peaBarcodeManualInput');
const targetEl = scannerTargetInputId?document.getElementById(scannerTargetInputId):null;
if(manualInp)manualInp.value = targetEl?targetEl.value:'';
const statusEl = document.getElementById('peaBarcodeStatusText');
modal.classList.add('pea-scan-open');
const detector = createDetectorSafe();
if(!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function'){
if(statusEl)statusEl.textContent = 'เบราว์เซอร์นี้ไม่เปิดกล้องสด — กดปุ่ม "📸 ถ่ายรูป / เลือกรูปบาร์โค้ด" ด้านล่างได้เลย';
return;
}
try{
scannerStream = await navigator.mediaDevices.getUserMedia({
video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},
audio:false
});
const vid = document.getElementById('peaBarcodeVideoEl');
if(vid){
vid.srcObject = scannerStream;
await vid.play().catch(()=>{});
}
if(!detector){
if(statusEl)statusEl.textContent = 'กล้องพร้อมแล้ว — หากเครื่องไม่สแกนอัตโนมัติ ให้กดปุ่มถ่ายรูปบาร์โค้ดหรือพิมพ์รหัส';
return;
}
if(statusEl)statusEl.textContent = '🟢 กำลังสแกนบาร์โค้ด/QR อัตโนมัติ... เล็งให้อยู่ในกรอบสีเขียว';
scannerLoopActive = true;
const tick = async()=>{
if(!scannerLoopActive)return;
const v = document.getElementById('peaBarcodeVideoEl');
if(v && v.readyState >= 2){
try{
const codes = await detector.detect(v);
if(Array.isArray(codes)&& codes.length > 0 && codes[0].rawValue){
if(commitScannedBarcodeValue(codes[0].rawValue))return;
}
}catch(e){}
}
if(scannerLoopActive)setTimeout(tick,220);
};
setTimeout(tick,260);
}catch(err){
if(statusEl)statusEl.textContent = 'ไม่สามารถเปิดกล้องสดได้ — กรุณากดปุ่ม "📸 ถ่ายรูป / เลือกรูปบาร์โค้ด" แทน';
}
};
window.handlePeaBarcodeImageFile = async function(ev){
const file = ev?.target?.files?.[0];
if(!file)return;
const statusEl = document.getElementById('peaBarcodeStatusText');
const detector = createDetectorSafe();
if(!detector || typeof createImageBitmap !== 'function'){
if(statusEl)statusEl.textContent = 'อุปกรณ์นี้ไม่รองรับตัวอ่านบาร์โค้ดในเบราว์เซอร์ กรุณาพิมพ์รหัสในช่องด้านล่าง';
return;
}
try{
if(statusEl)statusEl.textContent = '⏳ กำลังถอดรหัสบาร์โค้ดจากรูปภาพ...';
const bmp = await createImageBitmap(file);
const codes = await detector.detect(bmp);
if(Array.isArray(codes)&& codes.length > 0 && codes[0].rawValue){
commitScannedBarcodeValue(codes[0].rawValue);
}else if(statusEl){
statusEl.textContent = '⚠️ ไม่พบบาร์โค้ด/QR ในภาพ กรุณาถ่ายให้ชัดขึ้นหรือพิมพ์รหัสด้านล่าง';
}
}catch(e){
if(statusEl)statusEl.textContent = '⚠️ อ่านรูปภาพไม่สำเร็จ กรุณาพิมพ์รหัสในช่องด้านล่าง';
}finally{
ev.target.value = '';
}
};
window.confirmPeaBarcodeManual = function(){
const inp = document.getElementById('peaBarcodeManualInput');
if(!inp || !String(inp.value || '').trim())return;
commitScannedBarcodeValue(inp.value);
};
window.closePeaBarcodeScanner = function(){
stopBarcodeCamera();
const modal = document.getElementById('peaBarcodeScannerModal');
if(modal)modal.classList.remove('pea-scan-open');
};
let latestTxStateCache = null;
function findMatchingScadaPinByPeaNo(peaNo){
const clean = String(peaNo || '').replace(/[^a-zA-Z0-9]/g,'').toUpperCase();
if(!clean)return null;
try{
const pins = JSON.parse(rawGet('elec_labeled_places_list')|| '[]');
if(!Array.isArray(pins))return null;
return pins.find((p)=>{
if(!p)return false;
const nd = p.scadaNode ||{};
const cands =[nd.peaNo,nd.id,p.name]
.map((x)=> String(x || '').replace(/[^a-zA-Z0-9]/g,'').toUpperCase())
.filter(Boolean);
return cands.some((c)=> c === clean ||(clean.length >= 6 && c.includes(clean)));
})|| null;
}catch(e){return null;}
}
function syncTxAlertToSharedMap(st,health){
const cleanKey = String(st?.peaNo || '').replace(/[^a-zA-Z0-9]/g,'').toUpperCase();
if(!cleanKey || cleanKey.length < 4 || !health?.hasMeasurement)return;
try{
const map = JSON.parse(localStorage.getItem(TX_ALERTS_MAP_KEY)|| '{}')||{};
if(health.hasAlert){
map[cleanKey]={
key:cleanKey,
peaNo:st.peaNo,
kva:st.kva,
ownerGroup:st.ownerGroup || 'กฟส.บึง',
measureDate:st.measureDate || '',
locationNote:st.locationNote || '',
totals:st.totals,
loadPct:health.maxLoadPct,
unbPct:health.unbalancePct,
heavyPhase:health.heavyPhase,
severity:health.severity,
reasonTh:health.reasonTh,
updatedAt:new Date().toISOString()
};
}else if(map[cleanKey]){
delete map[cleanKey];
}
localStorage.setItem(TX_ALERTS_MAP_KEY,JSON.stringify(map));
}catch(e){}
}
function resolveBranchCloudGasUrl(ownerGroup){
const cleanGrp = normalizeCleanBranchGroupName(ownerGroup);
if(window.PeaCore && typeof window.PeaCore.getWorkerUrlForGroupFromCache === 'function'){
const wUrl = String(window.PeaCore.getWorkerUrlForGroupFromCache(cleanGrp)|| '').trim();
if(wUrl)return wUrl.split('?')[0];
}
if(typeof window.getActiveCloudApiUrl === 'function'){
const actUrl = String(window.getActiveCloudApiUrl(false)|| '').trim();
if(actUrl)return actUrl.split('?')[0];
}
if(typeof window.getMasterCloudApiUrl === 'function'){
const mUrl = String(window.getMasterCloudApiUrl()|| '').trim();
if(mUrl)return mUrl.split('?')[0];
}
return String(rawGet('elec_master_cloud_api_url')|| rawGet('elec_cloud_api_url')|| window.PEA_FALLBACK_CLOUD_API_URL || '').trim().split('?')[0];
}
async function pushDirectPmPlanDeltaToCloud(planObj){
if(!planObj || !planObj.id)return false;
const grp = normalizeCleanBranchGroupName(planObj.ownerGroup || 'กฟส.บึง');
const gasUrl = resolveBranchCloudGasUrl(grp);
const curUser = String(rawGet('elec_app_current_user')|| '').trim();
const curToken = String(rawGet('elec_app_session_token')|| '').trim();
if(!gasUrl || !curUser || !curToken)return false;
const nowIso = planObj.updatedAt || new Date().toISOString();
const shardKey = '__PM_SCHEDULE__' + grp;
const payloadStr = JSON.stringify({
action:'patchDelta',
_pmDirectShardSync:true,
group:grp,
authUser:curUser,
authToken:curToken,
upsertedJobs:[],
removedJobKeys:[],
techLocDelta:{
id:'TECH_LOC_REGISTRY',
jobType:'tech_loc',
dateTimeSaved:'TECH_LOC_REGISTRY',
techLocations:{
[shardKey]:{
isSystemRegistry:true,
username:'',
group:grp,
isOnline:false,
gpsDisabled:true,
lat:null,
lon:null,
pmPlansMap:{[planObj.id]:{...planObj,ownerGroup:grp}},
lastSeenAt:nowIso,
updatedAt:nowIso
}
},
_keepBackups:true,
_keepPins:true,
_keepDelPins:true,
_keepAuditLogs:true,
updatedAt:nowIso
}
});
if(typeof navigator !== 'undefined' && navigator.onLine === false){
enqueueOfflineGasWrite(gasUrl,payloadStr,'patchDelta');
return false;
}
try{
const res = await window.fetch(gasUrl,{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:payloadStr
});
const check = await isGasResponseConfirmedSuccess(res);
return check.ok;
}catch(e){
return false;
}
}
async function persistPmPlanRecord(planObj){
const normalizedPlan ={
...planObj,
ownerGroup:normalizeCleanBranchGroupName(planObj?.ownerGroup || 'กฟส.บึง')
};
if(typeof window.createPmPlanFromLinePatrol === 'function'){
try{
const created = await window.createPmPlanFromLinePatrol(normalizedPlan);
if(created)return created;
}catch(e){}
}
const existing =(()=>{
try{
const arr = JSON.parse(localStorage.getItem(PM_STORAGE_KEY)|| '[]');
return Array.isArray(arr)?arr:[];
}catch(e){return[];}
})();
const idx = existing.findIndex((p)=> p && p.id === normalizedPlan.id);
if(idx >= 0)existing[idx]= normalizedPlan;
else existing.push(normalizedPlan);
localStorage.setItem(PM_STORAGE_KEY,JSON.stringify(existing));
try{
if(typeof BroadcastChannel !== 'undefined'){
const bc = new BroadcastChannel('pea_pm_live_sync_v1');
bc.postMessage({type:'PM_PLANS_SYNC',plans:existing,pushCloudFromIframe:true,touchedGroups:[normalizedPlan.ownerGroup],ts:Date.now()});
bc.close();
}
}catch(e){}
await pushDirectPmPlanDeltaToCloud(normalizedPlan);
if(typeof window.recordPeaAuditTrail === 'function'){
window.recordPeaAuditTrail({
category:'job_ops',
action:idx >= 0?'อัปเดตแผนงาน PM':'สร้างแผนงาน PM',
target:normalizedPlan.title || normalizedPlan.equipCode || normalizedPlan.id,
detail:`กำหนดวัน ${normalizedPlan.date || '-'} (${normalizedPlan.ownerGroup})`,
branch:normalizedPlan.ownerGroup
});
}
return normalizedPlan;
}
window.createPmPlanFromTxLoadForm = async function(){
const st = latestTxStateCache;
if(!st)return null;
if(!st.peaNo){
notify('⚠️ กรุณาระบุรหัส PEA หม้อแปลงก่อนส่งเข้าแผน PM');
document.getElementById('peaNoInput')?.focus();
return null;
}
const health = evaluateTxLoadHealth(st);
const matchedPin = findMatchingScadaPinByPeaNo(st.peaNo);
const pinCoords = matchedPin && Number.isFinite(Number(matchedPin.lat))&& Number.isFinite(Number(matchedPin.lon))
?{lat:Number(matchedPin.lat),lon:Number(matchedPin.lon)}
:null;
const cleanOwnerGroup = normalizeCleanBranchGroupName(st.ownerGroup);
const plan = buildPmPlanFromTxLoadRecord(st,health,{
ownerGroup:cleanOwnerGroup,
linkedPinId:matchedPin?.id || '',
feeder:matchedPin?.scadaNode?.fd || '',
coords:parseLatLonPair(st.locationNote)|| pinCoords
});
await persistPmPlanRecord(plan);
syncTxAlertToSharedMap({...st,ownerGroup:cleanOwnerGroup},health);
const btn = document.getElementById('peaCreatePmFromTxBtn');
if(btn){
btn.textContent = `✅ ส่งเข้าแผน PM (${plan.date}) เรียบร้อย`;
btn.classList.remove('bg-amber-600','bg-rose-600');
btn.classList.add('bg-emerald-600');
}
notify(`📅 สร้างแผน PM "${plan.title}" วันที่ ${plan.date} เรียบร้อย`);
return plan;
};
window.createPmPlanFromTxAlertKey = async function(alertKey){
const cleanKey = String(alertKey || '').replace(/[^a-zA-Z0-9]/g,'').toUpperCase();
if(!cleanKey)return null;
let entry = null;
try{
const map = JSON.parse(localStorage.getItem(TX_ALERTS_MAP_KEY)|| '{}')||{};
entry = map[cleanKey]|| null;
}catch(e){}
if(!entry){
notify('⚠️ ไม่พบข้อมูลแจ้งเตือนโหลดหม้อแปลงรายการนี้');
return null;
}
const matchedPin = findMatchingScadaPinByPeaNo(entry.peaNo || cleanKey);
const pinCoords = matchedPin && Number.isFinite(Number(matchedPin.lat))&& Number.isFinite(Number(matchedPin.lon))
?{lat:Number(matchedPin.lat),lon:Number(matchedPin.lon)}
:null;
const health = evaluateTxLoadHealth({sysType:'3P',totals:entry.totals ||{sumA:100,sumB:50,sumC:50,pctA:entry.loadPct || 85,pctB:50,pctC:50}});
const plan = buildPmPlanFromTxLoadRecord(entry,health,{
ownerGroup:normalizeCleanBranchGroupName(entry.ownerGroup),
linkedPinId:matchedPin?.id || '',
feeder:matchedPin?.scadaNode?.fd || '',
coords:parseLatLonPair(entry.locationNote)|| pinCoords
});
await persistPmPlanRecord(plan);
notify(`📅 สร้างแผน PM บำรุงรักษาหม้อแปลง ${entry.peaNo || cleanKey} เรียบร้อย`);
return plan;
};
function initTxLoadToPmBridge(){
const saveBtn = document.getElementById('saveTxRecordBtn');
if(!saveBtn || typeof window.recalcAndRender !== 'function')return;
let bridgeBox = document.getElementById('peaTxLoadPmBridgeBox');
if(!bridgeBox){
bridgeBox = document.createElement('div');
bridgeBox.id = 'peaTxLoadPmBridgeBox';
bridgeBox.className = 'no-print hidden p-3.5 rounded-2xl border space-y-2 text-xs';
const actionGrid = saveBtn.parentElement;
if(actionGrid && actionGrid.parentElement){
actionGrid.parentElement.insertBefore(bridgeBox,actionGrid);
}
}
const origRecalc = window.recalcAndRender;
window.recalcAndRender = function(...args){
const ret = origRecalc.apply(this,args);
try{
const draftRaw = window.sessionStorage.getItem('elec_tx_load_unsaved_draft_v1');
let st = draftRaw?JSON.parse(draftRaw)?.state:null;
if(!st){
const peaNo = document.getElementById('peaNoInput')?.value || '';
const kvaParts = String(document.getElementById('txKvaSelect')?.value || '3P:160').split(':');
const flAmp = Math.max(1,parseFloat(document.getElementById('flAmpInput')?.value)|| 230.9);
const readAmp =(id)=> Math.max(0,parseFloat(document.getElementById(id)?.value)|| 0);
let sA = 0,sB = 0,sC = 0;
for(let c = 1;c <= 4;c++){
sA += readAmp(`iC${c}A`);sB += readAmp(`iC${c}B`);sC += readAmp(`iC${c}C`);
}
const stPh = document.getElementById('streetPhaseSelect')?.value || 'ไม่มี';
const stA = stPh === 'ไม่มี'?0:readAmp('streetAmpInput');
if(stPh === 'A')sA += stA;else if(stPh === 'B')sB += stA;else if(stPh === 'C')sC += stA;
st ={
peaNo,
sysType:kvaParts[0]|| '3P',
kva:Number(kvaParts[1])|| 160,
measureDate:document.getElementById('measureDateInput')?.value || '',
locationNote:document.getElementById('locationNoteInput')?.value || '',
inspector:document.getElementById('inspectorNameInput')?.value || '',
ownerGroup:normalizeCleanBranchGroupName(
document.getElementById('txAdminBranchSelect')?.value ||
rawGet('elec_app_current_group')||
document.getElementById('txBranchHeaderBadge')?.textContent ||
'กฟส.บึง'
),
totals:{
sumA:Number(sA.toFixed(2)),
sumB:Number(sB.toFixed(2)),
sumC:Number(sC.toFixed(2)),
pctA:Number(((sA / flAmp)* 100).toFixed(2)),
pctB:Number(((sB / flAmp)* 100).toFixed(2)),
pctC:Number(((sC / flAmp)* 100).toFixed(2))
}
};
}else if(st.ownerGroup){
st ={...st,ownerGroup:normalizeCleanBranchGroupName(st.ownerGroup)};
}
latestTxStateCache = st;
const health = evaluateTxLoadHealth(st);
if(st.peaNo)syncTxAlertToSharedMap(st,health);
if(!health.hasAlert){
bridgeBox.classList.add('hidden');
}else{
const isCrit = health.severity === 'critical';
bridgeBox.className = `no-print p-3.5 rounded-2xl border space-y-2 text-xs ${
isCrit?'bg-rose-50 border-rose-300 text-rose-950':'bg-amber-50 border-amber-300 text-amber-950'}`;
bridgeBox.innerHTML = `
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <div class="font-extrabold text-xs sm:text-sm">
                                    ${isCrit?'🚨 พบหม้อแปลงโหลดวิกฤต / เฟสไม่สมดุลสูง':'⚠️ แจ้งเตือนโหลดหม้อแปลง ≥ 80% หรือเฟสไม่สมดุล ≥ 20%'}
                                </div>
                                <span class="font-mono font-extrabold text-[11px]">Max Load ${health.maxLoadPct}% · Unbalance ${health.unbalancePct}%</span>
                            </div>
                            <div class="text-[11.5px] leading-relaxed">
                                <b>ผลการวิเคราะห์:</b> ${escHtml(health.reasonTh)}<br>
                                <b>ข้อเสนอแนะ:</b> ${escHtml(health.recommendedActionTh)}
                            </div>
                            <button type="button" id="peaCreatePmFromTxBtn" onclick="window.createPmPlanFromTxLoadForm()" class="${
isCrit?'bg-rose-600 hover:bg-rose-700':'bg-amber-600 hover:bg-amber-700'} w-full text-white font-extrabold py-2.5 px-4 rounded-xl shadow-sm transition text-xs">
                                📅 ส่งเข้าแผน PM บำรุงรักษาหม้อแปลง (คลิกเดียว)
                            </button>
                        `;
}
}catch(e){}
return ret;
};
try{window.recalcAndRender();}catch(e){}
}
function initExecutiveAnalyticsEnhancements(){
const tab4 = document.getElementById('tab4');
if(!tab4)return;
['dashStartDate','dashEndDate','dashboardSystemFilter','dashboardShiftFilter'].forEach((id)=>{
const el = document.getElementById(id);
if(el && !el.getAttribute('onchange')){
el.addEventListener('change',()=>{
if(typeof window.loadAnalyticsData === 'function')window.loadAnalyticsData();
});
}
});
const headerBtnRow = tab4.querySelector('.flex.gap-1\\.5');
if(headerBtnRow && !document.getElementById('peaExecInfographicBtn')){
headerBtnRow.classList.add('flex-wrap');
const pngBtn = document.createElement('button');
pngBtn.type = 'button';
pngBtn.id = 'peaExecInfographicBtn';
pngBtn.onclick =()=> window.exportPeaExecutiveInfographicPng();
pngBtn.className = 'bg-indigo-600 hover:bg-indigo-700 text-white text-xs px-2.5 py-1.5 rounded-lg font-semibold shadow-sm whitespace-nowrap';
pngBtn.textContent = '🖼️ สรุปผู้บริหาร 1 หน้า PNG';
headerBtnRow.insertBefore(pngBtn,headerBtnRow.firstChild);
}
const dateSelect = document.getElementById('dashboardDateFilter');
if(dateSelect && dateSelect.parentElement && !document.getElementById('peaDashQuickPresetBar')){
const bar = document.createElement('div');
bar.id = 'peaDashQuickPresetBar';
bar.className = 'flex flex-wrap gap-1.5 mt-1.5';
const presets =[
['today','วันนี้'],
['7days','7 วัน'],
['thisMonth','เดือนนี้'],
['thisQuarter','ไตรมาสนี้'],
['all','ทั้งหมด']
];
bar.innerHTML = presets.map(([val,label])=> `
                    <button type="button" data-dash-preset="${val}" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 text-[11px] font-bold transition">${label}</button>
                `).join('');
bar.querySelectorAll('button[data-dash-preset]').forEach((b)=>{
b.addEventListener('click',()=>{
dateSelect.value = b.getAttribute('data-dash-preset');
if(typeof window.toggleCustomDateFilter === 'function')window.toggleCustomDateFilter();
if(typeof window.loadAnalyticsData === 'function')window.loadAnalyticsData();
});
});
dateSelect.parentElement.appendChild(bar);
}
}
function drawRoundedRect(ctx,x,y,w,h,r,fillStyle,strokeStyle){
ctx.beginPath();
ctx.moveTo(x + r,y);
ctx.arcTo(x + w,y,x + w,y + h,r);
ctx.arcTo(x + w,y + h,x,y + h,r);
ctx.arcTo(x,y + h,x,y,r);
ctx.arcTo(x,y,x + w,y,r);
ctx.closePath();
if(fillStyle){ctx.fillStyle = fillStyle;ctx.fill();}
if(strokeStyle){ctx.strokeStyle = strokeStyle;ctx.lineWidth = 2;ctx.stroke();}
}
window.renderPeaExecutiveInfographicCanvas = function(){
if(typeof window.loadAnalyticsData === 'function' && !window.__peaLastAnalyticsSnapshot){
try{window.loadAnalyticsData();}catch(e){}
}
const snap = window.__peaLastAnalyticsSnapshot ||{
faultCount:0,outageCount:0,sysCounts:{'22kV':0,'115kV':0},
topCauses:[],topAreas:[],topIssues:[]
};
const curGroup =(window.PeaCore && typeof window.PeaCore.getCurrentUserGroup === 'function')
?(window.PeaCore.getCurrentUserGroup()|| 'ทุกสาขารวม')
:String(rawGet('elec_app_current_group')|| 'กฟส.บึง');
const filterSel = document.getElementById('dashboardDateFilter');
const periodLabel = filterSel && filterSel.selectedOptions?.[0]
?filterSel.selectedOptions[0].textContent
:'ทั้งหมด';
const canvas = document.createElement('canvas');
canvas.width = 1200;
canvas.height = 1520;
const ctx = canvas.getContext('2d');
if(!ctx)return canvas;
ctx.fillStyle = '#f8fafc';
ctx.fillRect(0,0,canvas.width,canvas.height);
const hdrGrad = ctx.createLinearGradient(0,0,1200,190);
hdrGrad.addColorStop(0,'#1e1b4b');
hdrGrad.addColorStop(0.55,'#1e3a8a');
hdrGrad.addColorStop(1,'#0f766e');
ctx.fillStyle = hdrGrad;
ctx.fillRect(0,0,1200,190);
ctx.fillStyle = '#fcd34d';
ctx.font = 'bold 22px Prompt, Sarabun, sans-serif';
ctx.fillText('การไฟฟ้าส่วนภูมิภาค (PEA SMART GRID EXECUTIVE SUMMARY)',56,58);
ctx.fillStyle = '#ffffff';
ctx.font = 'bold 40px Prompt, Sarabun, sans-serif';
ctx.fillText(`สรุปสถิติไฟฟ้าขัดข้อง — ${curGroup}`,56,114);
const nowStr = new Date().toLocaleString('th-TH',{dateStyle:'medium',timeStyle:'short'});
ctx.fillStyle = '#cbd5e1';
ctx.font = '20px Prompt, Sarabun, sans-serif';
ctx.fillText(`ช่วงเวลาข้อมูล: ${periodLabel}   ·   ออกรายงานเมื่อ: ${nowStr}`,56,156);
const totalEvents =(Number(snap.faultCount)|| 0)+(Number(snap.outageCount)|| 0);
const kpis =[
{label:'รวมเหตุการณ์ทั้งหมด',val:`${totalEvents} รายการ`,sub:'TR/TL + รับแจ้งรายย่อย',bg:'#ffffff',accent:'#1d4ed8'},
{label:'เหตุสถานี / สายส่ง (TR/TL)',val:`${snap.faultCount || 0} รายการ`,sub:`22kV: ${snap.sysCounts?.['22kV']|| 0} · 115kV: ${snap.sysCounts?.['115kV']|| 0}`,bg:'#eff6ff',accent:'#1e40af'},
{label:'รับแจ้งกระแสไฟขัดข้อง',val:`${snap.outageCount || 0} รายการ`,sub:'ใบงานภาคสนามรายจุด',bg:'#ecfdf5',accent:'#047857'}
];
kpis.forEach((k,idx)=>{
const x = 56 + idx * 372;
drawRoundedRect(ctx,x,224,344,156,20,k.bg,'#cbd5e1');
ctx.fillStyle = '#475569';
ctx.font = 'bold 20px Prompt, Sarabun, sans-serif';
ctx.fillText(k.label,x + 24,266);
ctx.fillStyle = k.accent;
ctx.font = 'bold 42px Prompt, Sarabun, sans-serif';
ctx.fillText(k.val,x + 24,322);
ctx.fillStyle = '#64748b';
ctx.font = '17px Prompt, Sarabun, sans-serif';
ctx.fillText(k.sub,x + 24,358);
});
const drawRankSection =(title,items,topY,barColor)=>{
drawRoundedRect(ctx,56,topY,1088,326,22,'#ffffff','#cbd5e1');
ctx.fillStyle = '#0f172a';
ctx.font = 'bold 26px Prompt, Sarabun, sans-serif';
ctx.fillText(title,86,topY + 48);
if(!Array.isArray(items)|| !items.length){
ctx.fillStyle = '#94a3b8';
ctx.font = '20px Prompt, Sarabun, sans-serif';
ctx.fillText('ยังไม่มีข้อมูลในช่วงเวลาที่เลือก',86,topY + 170);
return;
}
const maxVal = Math.max(1,...items.map((x)=> Number(x[1])|| 0));
items.slice(0,5).forEach(([name,count],i)=>{
const rowY = topY + 86 + i * 45;
const label = `${i + 1}. ${String(name || '-').slice(0,38)}`;
ctx.fillStyle = '#1e293b';
ctx.font = 'bold 19px Prompt, Sarabun, sans-serif';
ctx.fillText(label,86,rowY + 18);
const barX = 560;
const maxBarW = 430;
drawRoundedRect(ctx,barX,rowY,maxBarW,24,10,'#f1f5f9',null);
const w = Math.max(18,Math.round((Number(count)/ maxVal)* maxBarW));
drawRoundedRect(ctx,barX,rowY,w,24,10,barColor,null);
ctx.fillStyle = '#0f172a';
ctx.font = 'bold 19px monospace';
ctx.fillText(`${count} ครั้ง`,barX + maxBarW + 18,rowY + 19);
});
};
drawRankSection('1. Top 5 สาเหตุไฟดับที่ตรวจพบจริง (จากรายงานช่างภาคสนาม)',snap.topCauses,410,'#0284c7');
drawRankSection('2. Top 5 พื้นที่ / โซนที่เกิดเหตุขัดข้องสูงสุด',snap.topAreas,764,'#d97706');
drawRankSection('3. Top 5 ลักษณะอาการที่ได้รับแจ้งสูงสุด',snap.topIssues,1118,'#4f46e5');
ctx.fillStyle = '#64748b';
ctx.font = '17px Prompt, Sarabun, sans-serif';
ctx.fillText('สร้างโดยระบบ PEA Smart Grid Tools v304 — พร้อมแชร์เข้ากลุ่ม LINE ผู้บริหารและหัวหน้าแผนกได้ทันที',56,1484);
return canvas;
};
window.exportPeaExecutiveInfographicPng = function(){
const canvas = window.renderPeaExecutiveInfographicCanvas();
const dataUrl = canvas.toDataURL('image/png');
const a = document.createElement('a');
const dIso = getTodayIsoBkk();
a.href = dataUrl;
a.download = `PEA_Executive_Summary_${dIso}.png`;
document.body.appendChild(a);
a.click();
a.remove();
notify('🖼️ ดาวน์โหลดภาพอินโฟกราฟิกสรุปผู้บริหาร 1 หน้า (PNG) เรียบร้อย');
return dataUrl;
};
function getAdminAuthPayload(){
const curUser = String(rawGet('elec_app_current_user')|| 'admin').trim();
const curToken = String(rawGet('elec_app_session_token')|| '').trim();
return{
authUser:curUser,
authToken:curToken,
adminUser:curUser,
adminToken:curToken
};
}
function getMasterGasUrl(){
if(typeof window.getMasterCloudApiUrl === 'function'){
const mUrl = String(window.getMasterCloudApiUrl()|| '').trim();
if(mUrl)return mUrl.split('?')[0];
}
if(window.PeaCore && typeof window.PeaCore.getMasterCloudApiUrl === 'function'){
const cUrl = String(window.PeaCore.getMasterCloudApiUrl()|| '').trim();
if(cUrl)return cUrl.split('?')[0];
}
return String(rawGet('elec_master_cloud_api_url')|| window.PEA_FALLBACK_CLOUD_API_URL || '').trim().split('?')[0];
}
function sanitizeBackupHttpHref(raw){
const s = String(raw || '').trim();
return /^https?:\/\/[^\s"'<>`\\]+$/i.test(s)?s:'';
}
window.runPeaWeeklyDriveBackupNow = async function(){
const url = getMasterGasUrl();
const statusBox = document.getElementById('peaDriveBackupStatusBox');
if(!url || !baseFetch)return;
if(statusBox)statusBox.textContent = '⏳ กำลังรวบรวมข้อมูลทุกสาขาและบันทึกไฟล์ JSON ลง Google Drive...';
try{
const auth = getAdminAuthPayload();
const res = await baseFetch(url,{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:JSON.stringify({action:'runDriveBackupNow',...auth})
});
const data = await res.json();
if(data &&(data.status === 'ok' || data.status === 'success')){
const outName = data.fileName || data.createdFileName || 'Snapshot.json';
const outUrl = sanitizeBackupHttpHref(data.fileUrl || data.createdFileUrl || '');
if(statusBox){
statusBox.innerHTML = `✅ สำรองสำเร็จ: <b>${escHtml(outName)}</b> (${data.branchCount || 0} สาขา)${
outUrl?` — <a href="${escHtml(outUrl)}" target="_blank" rel="noopener noreferrer" class="underline font-bold text-indigo-700">เปิดไฟล์บน Drive ↗</a>`:''}`;
}
notify('✅ สำรองข้อมูลทุกสาขาลง Google Drive สำเร็จ');
window.refreshPeaDriveBackupsList();
}else if(statusBox){
statusBox.textContent = `⚠️ ${data?.message || 'ไม่สามารถสำรองข้อมูลลง Google Drive ได้ (ต้องใช้สิทธิ์ Admin และอัปเดต Code.gs ล่าสุด)'}`;
}
}catch(err){
if(statusBox)statusBox.textContent = '⚠️ เชื่อมต่อ Google Apps Script ไม่สำเร็จ กรุณาตรวจสอบอินเทอร์เน็ตหรืออัปเดต Code.gs v292';
}
};
window.enablePeaWeeklyDriveBackupSchedule = async function(){
const url = getMasterGasUrl();
const statusBox = document.getElementById('peaDriveBackupStatusBox');
if(!url || !baseFetch)return;
if(statusBox)statusBox.textContent = '⏳ กำลังตั้งเวลา Trigger สำรองข้อมูลอัตโนมัติรายสัปดาห์บน Google Apps Script...';
try{
const auth = getAdminAuthPayload();
const res = await baseFetch(url,{
method:'POST',
headers:{'Content-Type':'text/plain;charset=utf-8'},
body:JSON.stringify({action:'setupWeeklyBackup',...auth})
});
const data = await res.json();
if(data &&(data.status === 'ok' || data.status === 'success')){
if(statusBox)statusBox.textContent = `✅ เปิดสำรองอัตโนมัติรายสัปดาห์แล้ว (${data.schedule || 'ทุกวันอาทิตย์ 02:00 น.'} เก็บย้อนหลัง 8 ชุดล่าสุด)`;
notify('⏰ ตั้งเวลาสำรองข้อมูลลง Google Drive อัตโนมัติรายสัปดาห์สำเร็จ');
}else if(statusBox){
statusBox.textContent = `⚠️ ${data?.message || 'ตั้งเวลาไม่สำเร็จ (ต้องใช้สิทธิ์ Admin)'}`;
}
}catch(err){
if(statusBox)statusBox.textContent = '⚠️ เชื่อมต่อ Google Apps Script ไม่สำเร็จ';
}
};
window.refreshPeaDriveBackupsList = async function(){
const url = getMasterGasUrl();
const listBox = document.getElementById('peaDriveBackupFilesList');
if(!url || !listBox || !baseFetch)return;
listBox.innerHTML = '<div class="text-slate-400">⏳ กำลังดึงรายการไฟล์สำรองบน Google Drive...</div>';
try{
const auth = getAdminAuthPayload();
const qs = `action=listDriveBackups&authUser=${encodeURIComponent(auth.authUser)}&authToken=${encodeURIComponent(auth.authToken)}&_t=${Date.now()}`;
const res = await baseFetch(`${url}${url.includes('?')?'&':'?'}${qs}`);
const data = await res.json();
if(data &&(data.status === 'ok' || data.status === 'success')&& Array.isArray(data.snapshots)){
if(!data.snapshots.length){
listBox.innerHTML = '<div class="text-slate-500">ยังไม่มีไฟล์สำรองรายสัปดาห์ในโฟลเดอร์ Google Drive</div>';
return;
}
listBox.innerHTML = data.snapshots.map((f)=> {
const safeSnapUrl = sanitizeBackupHttpHref(f?.url || '');
return `
                        <div class="flex items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-0">
                            <span class="truncate font-medium text-slate-700">${escHtml(f.name)}</span>
                            ${safeSnapUrl?`<a href="${escHtml(safeSnapUrl)}" target="_blank" rel="noopener noreferrer" class="text-indigo-600 hover:underline font-bold shrink-0">ดาวน์โหลด ↗</a>`:'<span class="text-slate-400 shrink-0">-</span>'}
                        </div>
                    `;
}).join('');
}else{
listBox.innerHTML = `<div class="text-slate-500">${escHtml(data?.message || 'เข้าสู่ระบบด้วยสิทธิ์ Admin เพื่อดูไฟล์สำรองบน Google Drive')}</div>`;
}
}catch(err){
listBox.innerHTML = '<div class="text-slate-400">ไม่สามารถดึงรายการไฟล์จาก Google Drive ได้ในขณะนี้</div>';
}
};
function initWeeklyDriveBackupCard(){
const backupBody = document.querySelector('#backupModal .overflow-y-auto');
if(!backupBody || document.getElementById('peaDriveWeeklyBackupCard'))return;
const card = document.createElement('div');
card.id = 'peaDriveWeeklyBackupCard';
card.className = 'viewer-hide-restore bg-white p-4 rounded-xl border border-indigo-200 shadow-sm space-y-2.5';
card.innerHTML = `
                <div class="flex items-center justify-between gap-2">
                    <h4 class="text-xs font-bold text-indigo-950">☁️ 3. สำรองทุกสาขาลง Google Drive อัตโนมัติรายสัปดาห์</h4>
                    <span class="text-[10px] font-bold text-indigo-600">เก็บ 8 ชุดล่าสุด</span>
                </div>
                <p class="text-[11px] text-slate-500 leading-relaxed">รวบรวมข้อมูลใบงาน หมุดอุปกรณ์ SCADA แผน PM และผลวัดโหลดของทุกโหนดสาขา บันทึกเป็นไฟล์ JSON เก็บในโฟลเดอร์ Google Drive อัตโนมัติทุกสัปดาห์</p>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button type="button" id="peaRunDriveBackupNowBtn" onclick="window.runPeaWeeklyDriveBackupNow()" class="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-2 px-3 rounded-lg text-xs shadow-sm transition">☁️ สำรองลง Drive ทันที</button>
                    <button type="button" id="peaSetupWeeklyBackupBtn" onclick="window.enablePeaWeeklyDriveBackupSchedule()" class="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-2 px-3 rounded-lg text-xs shadow-sm transition">⏰ ตั้งเวลาอัตโนมัติทุกสัปดาห์</button>
                </div>
                <div class="flex items-center justify-between pt-1">
                    <span class="text-[10.5px] font-bold text-slate-600">รายการไฟล์สำรองใน Google Drive:</span>
                    <button type="button" onclick="window.refreshPeaDriveBackupsList()" class="text-[10.5px] text-indigo-600 hover:underline font-bold">🔄 รีเฟรชรายการ</button>
                </div>
                <div id="peaDriveBackupStatusBox" class="text-[11px] text-indigo-800 font-medium"></div>
                <div id="peaDriveBackupFilesList" class="text-[11px] space-y-1 max-h-28 overflow-y-auto"></div>
            `;
backupBody.appendChild(card);
}
function readAuditTrailRecords(){
try{
const raw = localStorage.getItem(AUDIT_TRAIL_STORAGE_KEY);
const parsed = raw?JSON.parse(raw):[];
return Array.isArray(parsed)?parsed:[];
}catch(e){
return[];
}
}
function writeAuditTrailRecords(records,touchShardBranch){
const capped =(Array.isArray(records)?records:[]).slice(0,500);
try{
localStorage.setItem(AUDIT_TRAIL_STORAGE_KEY,JSON.stringify(capped));
}catch(e){}
if(touchShardBranch){
try{
const cleanGrp = normalizeCleanBranchGroupName(touchShardBranch);
const locRaw = localStorage.getItem('elec_tech_locations_map')|| '{}';
const locMap = JSON.parse(locRaw)||{};
const branchRecs = capped
.filter((r)=> r && normalizeCleanBranchGroupName(r.branch || r.ownerGroup)=== cleanGrp)
.slice(0,120);
const nowIso = new Date().toISOString();
const shardKey = AUDIT_TRAIL_SHARD_PREFIX + cleanGrp;
locMap[shardKey]={
...(locMap[shardKey]||{}),
name:shardKey,
username:'',
group:cleanGrp,
isSystemRegistry:true,
isSystemShard:true,
isOnline:false,
gpsDisabled:true,
lat:null,
lon:null,
lastSeenAt:nowIso,
updatedAt:nowIso,
recordsJson:JSON.stringify(branchRecs)
};
localStorage.setItem('elec_tech_locations_map',JSON.stringify(locMap));
}catch(e){}
}
}
window.__peaIngestCloudAuditShard = function(cloudRecords){
if(!Array.isArray(cloudRecords)|| !cloudRecords.length)return;
const local = readAuditTrailRecords();
const byId = new Map();
local.forEach((r)=>{if(r && r.id)byId.set(r.id,r);});
let added = 0;
cloudRecords.forEach((r)=>{
if(r && r.id && !byId.has(r.id)){
byId.set(r.id,r);
added++;
}
});
if(!added)return;
const merged = Array.from(byId.values())
.sort((a,b)=> String(b.ts || '').localeCompare(String(a.ts || '')))
.slice(0,500);
writeAuditTrailRecords(merged,'');
};
window.recordPeaAuditTrail = function(entry){
const e = entry && typeof entry === 'object'?entry:{};
const now = new Date();
const nowIso = now.toISOString();
const bkkStr = now.toLocaleString('th-TH',{
timeZone:'Asia/Bangkok',
year:'numeric',month:'2-digit',day:'2-digit',
hour:'2-digit',minute:'2-digit',second:'2-digit',
hour12:false
});
const curUser = String(rawGet('elec_app_current_user')|| 'ผู้ใช้งาน').trim()|| 'ผู้ใช้งาน';
const rawRole = String(rawGet('elec_app_current_role')|| 'staff').split('::')[0].trim()|| 'staff';
const curGrp = normalizeCleanBranchGroupName(
e.branch ||
(window.PeaCore?.getCurrentUserGroup?.())||
rawGet('elec_app_current_group')||
'กฟส.บึง'
);
const rec ={
id:'aud_' + now.getTime()+ '_' + Math.random().toString(36).slice(2,6),
ts:nowIso,
createdAt:nowIso,
updatedAt:nowIso,
tsTh:bkkStr,
user:String(e.user || curUser),
role:rawRole,
branch:curGrp,
ownerGroup:curGrp,
category:String(e.category || 'system'),
action:String(e.action || 'บันทึกกิจกรรม'),
target:String(e.target || '-').slice(0,140),
detail:String(e.detail || '').slice(0,260)
};
const list = readAuditTrailRecords();
list.unshift(rec);
writeAuditTrailRecords(list,curGrp);
const modal = document.getElementById('peaEnterpriseSecurityModal');
if(modal && !modal.classList.contains('hidden')){
renderAuditTrailTableRows();
}
return rec;
};
let pendingExportCallback = null;
let pendingExportLabel = '';
function ensureExportPasscodeModalDom(){
injectV282OverlayLayerStyles();
let modal = document.getElementById('peaExportPasscodeModal');
if(modal){
modal.style.zIndex = '10090';
return modal;
}
modal = document.createElement('div');
modal.id = 'peaExportPasscodeModal';
modal.setAttribute('role','dialog');
modal.setAttribute('aria-modal','true');
modal.setAttribute('aria-labelledby','peaExportLockTitle');
modal.className = 'no-print fixed inset-0 z-[10090] hidden bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4';
modal.style.zIndex = '10090';
modal.innerHTML = `
                <div class="bg-white text-slate-900 w-full max-w-sm rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
                    <div class="px-4 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-2">
                        <div>
                            <h3 id="peaExportLockTitle" class="text-sm font-bold text-white">🔐 ยืนยันรหัสความปลอดภัยก่อนส่งออกไฟล์</h3>
                            <p id="peaExportLockTargetText" class="text-[11px] text-slate-300 mt-0.5 truncate">ป้องกันการนำข้อมูลผังไฟฟ้าออกโดยไม่ได้รับอนุญาต</p>
                        </div>
                        <button type="button" onclick="window.closePeaExportPasscodeModal()" aria-label="ปิดหน้าต่างยืนยันรหัสส่งออกไฟล์" class="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-base flex items-center justify-center">&times;</button>
                    </div>
                    <div class="p-4 space-y-3 text-xs">
                        <div>
                            <label for="peaExportPasscodeInput" class="block font-bold text-slate-700 mb-1.5">กรอกรหัสอนุมัติส่งออกข้อมูล</label>
                            <div class="flex items-center gap-1.5">
                                <input type="text" id="peaExportPasscodeInput" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" placeholder="กรอกรหัสความปลอดภัย..." class="pea-v282-masked-secret flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-900 font-mono font-bold text-sm focus:outline-none">
                                <button type="button" id="peaExportPasscodeEyeBtn" onclick="window.togglePeaExportPasscodeVisibility()" aria-label="แสดงหรือซ่อนรหัสความปลอดภัย" class="px-2.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs whitespace-nowrap shrink-0">แสดง</button>
                            </div>
                        </div>
                        <div id="peaExportPasscodeError" role="alert" class="hidden px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold text-xs">
                            รหัสความปลอดภัยไม่ถูกต้อง ไม่อนุญาตให้ส่งออกไฟล์
                        </div>
                    </div>
                    <div class="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
                        <button type="button" onclick="window.closePeaExportPasscodeModal()" class="px-3.5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-xs whitespace-nowrap shrink-0">ยกเลิก</button>
                        <button type="button" id="peaExportPasscodeSubmitBtn" onclick="window.confirmPeaExportPasscode()" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm whitespace-nowrap shrink-0">ยืนยันส่งออกไฟล์</button>
                    </div>
                </div>
            `;
modal.addEventListener('click',(ev)=>{
if(ev.target === modal)window.closePeaExportPasscodeModal();
});
const inp = modal.querySelector('#peaExportPasscodeInput');
if(inp){
inp.addEventListener('keydown',(ev)=>{
if(ev.key === 'Enter' && !ev.isComposing){
ev.preventDefault();
window.confirmPeaExportPasscode();
}else if(ev.key === 'Escape'){
ev.preventDefault();
window.closePeaExportPasscodeModal();
}
});
inp.addEventListener('input',()=>{
document.getElementById('peaExportPasscodeError')?.classList.add('hidden');
});
}
document.body.appendChild(modal);
return modal;
}
window.togglePeaExportPasscodeVisibility = function(){
const inp = document.getElementById('peaExportPasscodeInput');
const btn = document.getElementById('peaExportPasscodeEyeBtn');
if(!inp)return;
const showPlain = inp.classList.contains('pea-v282-masked-secret');
inp.classList.toggle('pea-v282-masked-secret',!showPlain);
if(btn)btn.textContent = showPlain?'ซ่อน':'แสดง';
inp.focus();
};
window.closePeaExportPasscodeModal = function(){
pendingExportCallback = null;
pendingExportLabel = '';
const modal = document.getElementById('peaExportPasscodeModal');
if(modal)modal.classList.add('hidden');
};
window.requestPeaExportPasscode = function(exportLabel,onVerified){
if(typeof onVerified !== 'function')return;
pendingExportLabel = String(exportLabel || 'ส่งออกไฟล์ข้อมูลระบบ');
pendingExportCallback = onVerified;
const modal = ensureExportPasscodeModalDom();
const sub = document.getElementById('peaExportLockTargetText');
if(sub)sub.textContent = `รายการ: ${pendingExportLabel}`;
const err = document.getElementById('peaExportPasscodeError');
if(err)err.classList.add('hidden');
const inp = document.getElementById('peaExportPasscodeInput');
const eye = document.getElementById('peaExportPasscodeEyeBtn');
if(inp){
inp.type = 'text';
inp.classList.add('pea-v282-masked-secret');
inp.value = '';
}
if(eye)eye.textContent = 'แสดง';
modal.classList.remove('hidden');
setTimeout(()=> inp?.focus(),50);
};
window.confirmPeaExportPasscode = function(){
const inp = document.getElementById('peaExportPasscodeInput');
const err = document.getElementById('peaExportPasscodeError');
const typed = inp?String(inp.value || ''):'';
if(!verifyExportPasscode(typed)){
if(err)err.classList.remove('hidden');
window.recordPeaAuditTrail({
category:'security_denied',
action:'ปฏิเสธการส่งออกไฟล์ (รหัสไม่ถูกต้อง)',
target:pendingExportLabel || 'ส่งออกไฟล์',
detail:'กรอกรหัสความปลอดภัยไม่ถูกต้อง'
});
if(inp){
inp.focus();
if(typeof inp.select === 'function')inp.select();
}
return false;
}
const cb = pendingExportCallback;
const lbl = pendingExportLabel;
window.recordPeaAuditTrail({
category:'security_export',
action:'อนุมัติส่งออกไฟล์สำเร็จ',
target:lbl || 'ส่งออกไฟล์',
detail:'ยืนยันรหัสความปลอดภัยถูกต้อง'
});
window.closePeaExportPasscodeModal();
try{
if(typeof cb === 'function')cb();
}catch(e){}
return true;
};
let activeSecurityTab = 'audit';
let activeAuditCatFilter = 'all';
let activePrivMqttScope = 'all';
let isPrivMqttProbeBusy = false;
function isCurrentPeaUserAdmin(){
if(rawGet('elec_app_logged_in')!== 'true')return false;
if(typeof window.PeaCore?.isCurrentUserAdmin === 'function' && window.PeaCore.isCurrentUserAdmin())return true;
return String(rawGet('elec_app_current_role')|| '').split('::')[0].trim()=== 'admin';
}
function collectKnownPeaBranchesList(){
const set = new Set(['กฟส.บึง']);
const cur = normalizeCleanBranchGroupName((window.PeaCore?.getCurrentUserGroup?.())|| rawGet('elec_app_current_group')|| '');
if(cur)set.add(cur);
try{
if(typeof window.getValidSystemGroupsSet === 'function'){
window.getValidSystemGroupsSet().forEach((g)=>{
const ng = normalizeCleanBranchGroupName(g);
if(ng)set.add(ng);
});
}
}catch(e){}
try{
const nodes = window.PeaCore?.readCachedGroupNodesMap?.()||{};
Object.keys(nodes).forEach((g)=>{
const ng = normalizeCleanBranchGroupName(g);
if(ng)set.add(ng);
});
}catch(e){}
try{
const pins = JSON.parse(rawGet('elec_labeled_places_list')|| '[]');
if(Array.isArray(pins)){
pins.forEach((p)=>{
const og = normalizeCleanBranchGroupName(p?.ownerGroup);
if(og)set.add(og);
});
}
}catch(e){}
try{
const store = window.PEA_SMART_GRID_CONFIG?.getPrivateMqttPolicyStore?.();
Object.keys(store?.branches ||{}).forEach((b)=>{
const nb = normalizeCleanBranchGroupName(b);
if(nb)set.add(nb);
});
}catch(e){}
return Array.from(set).filter(Boolean).sort((a,b)=> a.localeCompare(b,'th'));
}
function getAuditCategoryLabel(cat){
if(cat === 'scada_ops')return 'สับ-ปลด / ผัง SCADA';
if(cat === 'security_export')return 'อนุมัติส่งออกไฟล์';
if(cat === 'security_denied')return 'ระงับความปลอดภัย';
if(cat === 'job_ops')return 'ใบงาน / แผน PM';
return 'ตั้งค่าระบบ';
}
function ensureEnterpriseSecurityModalDom(){
injectV282OverlayLayerStyles();
let modal = document.getElementById('peaEnterpriseSecurityModal');
if(modal){
modal.style.zIndex = '10085';
return modal;
}
modal = document.createElement('div');
modal.id = 'peaEnterpriseSecurityModal';
modal.setAttribute('role','dialog');
modal.setAttribute('aria-modal','true');
modal.setAttribute('aria-labelledby','peaEntSecModalTitle');
modal.className = 'no-print fixed inset-0 z-[10085] hidden bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4';
modal.style.zIndex = '10085';
modal.innerHTML = `
                <div class="bg-white text-slate-900 w-full max-w-3xl max-h-[88dvh] rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
                    <div class="px-4 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
                        <div>
                            <h3 id="peaEntSecModalTitle" class="text-sm font-bold text-white">🛡️ ความปลอดภัยองค์กร — Audit Trail &amp; Private MQTT</h3>
                            <p id="peaEntSecModalSub" class="text-[11px] text-slate-300 mt-0.5">บันทึกประวัติปฏิบัติการสำคัญ และตั้งค่าโบรกเกอร์ซิงค์ส่วนตัวของหน่วยงาน</p>
                        </div>
                        <button type="button" onclick="window.closePeaEnterpriseSecurityModal()" aria-label="ปิดหน้าต่างความปลอดภัยองค์กร" class="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-base flex items-center justify-center">&times;</button>
                    </div>
                    <div id="peaEntSecTabBar" class="px-4 pt-3 pb-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2 shrink-0">
                        <button type="button" id="peaSecTabBtn-audit" onclick="window.switchPeaEnterpriseSecurityTab('audit')" class="px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition">📜 ประวัติ Audit Trail</button>
                        <button type="button" id="peaSecTabBtn-mqtt" onclick="window.switchPeaEnterpriseSecurityTab('mqtt')" class="px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition">🔐 ตั้งค่า Private MQTT (Admin)</button>
                    </div>
                    <div id="peaSecPanel-audit" class="p-4 flex-1 overflow-y-auto space-y-3 text-xs">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div class="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl" role="group" aria-label="กรองหมวดหมู่ประวัติ">
                                <button type="button" data-audit-cat="all" onclick="window.setPeaAuditCategoryFilter('all')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0">ทั้งหมด</button>
                                <button type="button" data-audit-cat="scada_ops" onclick="window.setPeaAuditCategoryFilter('scada_ops')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0">ผัง SCADA</button>
                                <button type="button" data-audit-cat="security" onclick="window.setPeaAuditCategoryFilter('security')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0">ส่งออก / รหัสล็อก</button>
                                <button type="button" data-audit-cat="job_ops" onclick="window.setPeaAuditCategoryFilter('job_ops')" class="px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0">ใบงาน / PM</button>
                            </div>
                            <button type="button" onclick="window.exportPeaAuditTrailCsv()" class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm whitespace-nowrap shrink-0">📥 ส่งออก CSV</button>
                        </div>
                        <div class="flex items-center gap-2">
                            <input type="text" id="peaAuditSearchInput" oninput="window.renderPeaAuditTrailNow()" aria-label="ค้นหาประวัติ Audit Trail" placeholder="ค้นหาชื่อผู้ใช้ อุปกรณ์ ใบงาน หรือกิจกรรม..." class="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs">
                            <span id="peaAuditCountReadout" class="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">0 รายการ</span>
                        </div>
                        <div id="peaAuditTrailListWrap" style="max-height:48dvh;" class="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white max-h-[48dvh] overflow-y-auto"></div>
                    </div>
                    <div id="peaSecPanel-mqtt" class="hidden p-4 flex-1 overflow-y-auto space-y-3.5 text-xs">
                        <p class="text-slate-600 leading-relaxed">ตั้งค่าเพียงครั้งเดียวโดยผู้ดูแลระบบ (Admin) เพื่อซิงค์บังคับใช้อัตโนมัติทุกเครื่องในขอบเขตที่เลือก ระบบจะทดสอบความสมบูรณ์ของการรับ-ส่งข้อมูลครบวงจรทุกครั้งก่อนสลับใช้งานจริง หากไม่สมบูรณ์จะคงค่าเดิมไว้โดยไม่ทำให้เครื่องในสนามหลุดจากระบบ</p>
                        <div class="space-y-2">
                            <span class="block font-bold text-slate-800">ขอบเขตการซิงค์บังคับใช้</span>
                            <div class="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl" role="group" aria-label="ขอบเขตการซิงค์บังคับใช้ Private MQTT">
                                <button type="button" id="peaPrivMqttScopeBtn-all" onclick="window.setPeaPrivateMqttScopeMode('all')" class="px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition">🌐 ทุกกลุ่ม กฟส. ทั้งระบบ</button>
                                <button type="button" id="peaPrivMqttScopeBtn-branch" onclick="window.setPeaPrivateMqttScopeMode('branch')" class="px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition">🏢 เฉพาะกลุ่ม กฟส. ที่เลือก</button>
                            </div>
                        </div>
                        <div id="peaPrivMqttBranchWrap" class="hidden space-y-2">
                            <label for="peaPrivMqttTargetBranchSelect" class="block font-bold text-slate-700">เลือกกลุ่ม กฟส. ที่ต้องการบังคับใช้เฉพาะสาขา</label>
                            <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                                <select id="peaPrivMqttTargetBranchSelect" onchange="window.onPeaPrivateMqttTargetBranchChange()" class="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 bg-white font-semibold text-xs"></select>
                                <input type="text" id="peaPrivMqttCustomBranchInput" placeholder="ระบุชื่อ กฟส. เช่น กฟส.บ่อวิน" class="hidden flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs">
                            </div>
                        </div>
                        <div id="peaPrivMqttClearOverridesWrap">
                            <label class="flex items-center gap-2 text-slate-700 font-medium cursor-pointer select-none">
                                <input type="checkbox" id="peaPrivMqttClearOverridesChk" checked class="w-4 h-4 accent-indigo-600 rounded">
                                <span>ล้างค่าเฉพาะรายกลุ่ม กฟส. เดิม เพื่อให้ทุกสาขาทั้งระบบใช้นโยบายชุดนี้ตรงกันทั้งหมด</span>
                            </label>
                        </div>
                        <div id="peaPrivMqttPoliciesSummary" class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 space-y-1"></div>
                        <label class="flex items-center gap-2.5 font-bold text-slate-800 cursor-pointer select-none pt-1">
                            <input type="checkbox" id="peaPrivMqttEnabledChk" class="w-4 h-4 accent-indigo-600 rounded">
                            <span>เปิดใช้งาน Private WSS MQTT Broker เป็นท่อซิงค์หลักในขอบเขตที่เลือก</span>
                        </label>
                        <div>
                            <label for="peaPrivMqttUrlInput" class="block font-bold text-slate-700 mb-1">WSS Broker URL</label>
                            <input type="text" id="peaPrivMqttUrlInput" placeholder="เช่น wss://mqtt.pea-branch.local:8084/mqtt" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono text-xs">
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label for="peaPrivMqttUserInput" class="block font-bold text-slate-700 mb-1">Username (ถ้ามี)</label>
                                <input type="text" id="peaPrivMqttUserInput" autocomplete="off" placeholder="เว้นว่างได้หากไม่ตั้งรหัส" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs">
                            </div>
                            <div>
                                <label for="peaPrivMqttPassInput" class="block font-bold text-slate-700 mb-1">Password (ถ้ามี)</label>
                                <input type="text" id="peaPrivMqttPassInput" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore="true" placeholder="••••••••" class="pea-v282-masked-secret w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs">
                            </div>
                        </div>
                        <label class="flex items-center gap-2.5 text-slate-700 font-medium cursor-pointer select-none">
                            <input type="checkbox" id="peaPrivMqttFallbackChk" checked class="w-4 h-4 accent-indigo-600 rounded">
                            <span>อนุญาตสลับไปโบรกเกอร์สำรองพอร์ต 443 อัตโนมัติกรณีเครือข่ายมือถือภายนอกเข้าโบรกเกอร์ภายในไม่ได้</span>
                        </label>
                        <div id="peaPrivMqttStatusBox" role="status" class="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-medium leading-relaxed"></div>
                        <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
                            <button type="button" id="peaPrivMqttTestBtn" onclick="window.testPeaPrivateMqttConnection()" class="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold text-xs whitespace-nowrap shrink-0">🔌 ทดสอบก่อนเปลี่ยนระบบ</button>
                            <button type="button" id="peaPrivMqttSaveSyncBtn" onclick="window.savePeaPrivateMqttSettings()" class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm whitespace-nowrap shrink-0">🛡️ ทดสอบและซิงค์บังคับใช้</button>
                        </div>
                    </div>
                </div>
            `;
modal.addEventListener('click',(ev)=>{
if(ev.target === modal)window.closePeaEnterpriseSecurityModal();
});
document.body.appendChild(modal);
return modal;
}
function renderAuditTrailTableRows(){
const wrap = document.getElementById('peaAuditTrailListWrap');
const cntEl = document.getElementById('peaAuditCountReadout');
if(!wrap)return;
const q = String(document.getElementById('peaAuditSearchInput')?.value || '').trim().toLowerCase();
const isAdmin = Boolean(window.PeaCore?.isCurrentUserAdmin?.())|| String(rawGet('elec_app_current_role')|| '').startsWith('admin');
const curGrp = normalizeCleanBranchGroupName((window.PeaCore?.getCurrentUserGroup?.())|| rawGet('elec_app_current_group')|| 'กฟส.บึง');
const all = readAuditTrailRecords().filter((r)=>{
if(!r)return false;
if(!isAdmin && normalizeCleanBranchGroupName(r.branch || r.ownerGroup)!== curGrp)return false;
if(activeAuditCatFilter === 'scada_ops' && r.category !== 'scada_ops')return false;
if(activeAuditCatFilter === 'security' && r.category !== 'security_export' && r.category !== 'security_denied')return false;
if(activeAuditCatFilter === 'job_ops' && r.category !== 'job_ops')return false;
if(q){
const hay = `${r.user || ''} ${r.branch || ''} ${r.action || ''} ${r.target || ''} ${r.detail || ''}`.toLowerCase();
if(!hay.includes(q))return false;
}
return true;
});
if(cntEl)cntEl.textContent = `${all.length} รายการ`;
document.querySelectorAll('#peaEnterpriseSecurityModal [data-audit-cat]').forEach((btn)=>{
const act = btn.getAttribute('data-audit-cat')=== activeAuditCatFilter;
btn.className = act
?'px-2.5 py-1 rounded-lg bg-white text-slate-900 shadow-sm text-[11px] font-bold whitespace-nowrap shrink-0'
:'px-2.5 py-1 rounded-lg text-slate-600 hover:text-slate-900 text-[11px] font-medium whitespace-nowrap shrink-0';
});
if(!all.length){
wrap.innerHTML = '<div class="px-4 py-8 text-center text-slate-500">ยังไม่มีประวัติกิจกรรมในหมวดหมู่นี้ ระบบจะบันทึกอัตโนมัติเมื่อมีการสับ-ปลดสวิตช์ แก้ไขหมุด ปิดงาน หรือส่งออกไฟล์</div>';
return;
}
wrap.innerHTML = all.slice(0,200).map((r)=>{
const isDenied = r.category === 'security_denied';
const actionColor = isDenied?'text-rose-700':'text-slate-900';
return `
                    <div class="px-3.5 py-2.5 hover:bg-slate-50 transition space-y-1">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <span class="font-bold ${actionColor}">${escHtml(r.action)} — <span class="font-semibold text-indigo-700">${escHtml(r.target || '-')}</span></span>
                            <span class="font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap">${escHtml(r.tsTh || r.ts || '-')}</span>
                        </div>
                        <div class="text-[11px] text-slate-500">
                            <span>ผู้ดำเนินการ: <b class="text-slate-700">${escHtml(r.user || '-')}</b></span>
                            <span aria-hidden="true"> · </span>
                            <span>สังกัด: ${escHtml(r.branch || '-')}</span>
                            <span aria-hidden="true"> · </span>
                            <span>หมวด: ${escHtml(getAuditCategoryLabel(r.category))}</span>
                            ${r.detail?`<span aria-hidden="true"> · </span><span>${escHtml(r.detail)}</span>`:''}
                        </div>
                    </div>
                `;
}).join('');
}
window.renderPeaAuditTrailNow = renderAuditTrailTableRows;
window.setPeaAuditCategoryFilter = function(cat){
activeAuditCatFilter = String(cat || 'all');
renderAuditTrailTableRows();
};
window.exportPeaAuditTrailCsv = function(){
const rows = readAuditTrailRecords();
if(!rows.length){
notify('⚠️ ยังไม่มีประวัติ Audit Trail สำหรับส่งออก');
return;
}
window.requestPeaExportPasscode('ประวัติ Audit Trail (.csv)',()=>{
const headers =['วันเวลา (GMT+7)','ผู้ใช้งาน','สิทธิ์','สังกัด','หมวดหมู่','กิจกรรม','เป้าหมาย','รายละเอียด'];
const bodyRows = readAuditTrailRecords().map((r)=>[
r.tsTh || r.ts || '-',
r.user || '-',
r.role || '-',
r.branch || '-',
getAuditCategoryLabel(r.category),
r.action || '-',
r.target || '-',
r.detail || ''
]);
const csvEsc =(v)=> `"${String(v??'').replace(/"/g,'""')}"`;
const csv = '\uFEFF' +[headers.map(csvEsc).join(','),...bodyRows.map((row)=> row.map(csvEsc).join(','))].join('\r\n');
const url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
const a = document.createElement('a');
a.href = url;
a.download = `PEA_Audit_Trail_${getTodayIsoBkk()}.csv`;
document.body.appendChild(a);
a.click();
a.remove();
setTimeout(()=> URL.revokeObjectURL(url),2500);
notify('📥 ส่งออกประวัติ Audit Trail (.csv) เรียบร้อย');
});
};
function getSelectedPrivateMqttTargetBranch(){
const sel = document.getElementById('peaPrivMqttTargetBranchSelect');
const customInp = document.getElementById('peaPrivMqttCustomBranchInput');
if(!sel){
return normalizeCleanBranchGroupName((window.PeaCore?.getCurrentUserGroup?.())|| rawGet('elec_app_current_group')|| 'กฟส.บึง');
}
if(sel.value === '__CUSTOM__'){
return normalizeCleanBranchGroupName(customInp?.value || '');
}
return normalizeCleanBranchGroupName(sel.value || 'กฟส.บึง');
}
function renderPrivateMqttPoliciesSummary(){
const sumEl = document.getElementById('peaPrivMqttPoliciesSummary');
if(!sumEl)return;
const store = window.PEA_SMART_GRID_CONFIG?.getPrivateMqttPolicyStore?.()||{global:null,branches:{}};
const gPol = store.global;
const gDesc =(gPol && !gPol.cleared && gPol.enabled && gPol.brokerUrl)
?`เปิดใช้ Private MQTT (${escHtml(gPol.brokerUrl)})`
:'ใช้โบรกเกอร์มาตรฐานพอร์ต 443';
const branchEntries = Object.entries(store.branches ||{}).filter(([,bp])=> bp && !bp.cleared);
let html = `<div><span class="font-bold text-slate-800">นโยบายกลางทั้งระบบ:</span> <span>${gDesc}</span></div>`;
if(branchEntries.length){
const itemsHtml = branchEntries.map(([br,bp])=>{
const bDesc =(bp.enabled && bp.brokerUrl)?escHtml(bp.brokerUrl):'โบรกเกอร์มาตรฐานพอร์ต 443 (แยกเฉพาะสาขา)';
return `<div class="flex flex-wrap items-center justify-between gap-2 pt-0.5"><span><b class="text-slate-800">${escHtml(br)}</b> <span aria-hidden="true">·</span> ${bDesc}</span><button type="button" data-clear-priv-branch="${escHtml(br)}" class="text-rose-700 hover:underline font-bold whitespace-nowrap shrink-0">ยกเลิกค่าเฉพาะสาขา</button></div>`;
}).join('');
html += `<div class="pt-1 border-t border-slate-200/80"><div class="text-[11px] font-bold text-slate-700">สาขาที่ตั้งค่าแยกเฉพาะ (${branchEntries.length} สาขา):</div>${itemsHtml}</div>`;
}else{
html += `<div class="text-[11px] text-slate-500">ยังไม่มีการแยกตั้งค่าเฉพาะรายสาขา · ทุกกลุ่ม กฟส. อ้างอิงตามนโยบายกลาง</div>`;
}
sumEl.innerHTML = html;
sumEl.querySelectorAll('[data-clear-priv-branch]').forEach((btn)=>{
btn.addEventListener('click',()=>{
const brName = btn.getAttribute('data-clear-priv-branch')|| '';
if(brName)window.clearPeaBranchPrivateMqttOverride(brName);
});
});
}
function setPrivMqttStatusAppearance(tone,messageText){
const stBox = document.getElementById('peaPrivMqttStatusBox');
if(!stBox)return;
if(tone === 'error'){
stBox.className = 'px-3 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold leading-relaxed';
}else if(tone === 'ok'){
stBox.className = 'px-3 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold leading-relaxed';
}else if(tone === 'warn'){
stBox.className = 'px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-semibold leading-relaxed';
}else{
stBox.className = 'px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-medium leading-relaxed';
}
stBox.textContent = messageText;
}
function populatePrivateMqttBranchSelect(preferredBr){
const sel = document.getElementById('peaPrivMqttTargetBranchSelect');
const customInp = document.getElementById('peaPrivMqttCustomBranchInput');
if(!sel)return;
const branches = collectKnownPeaBranchesList();
const curDefault = normalizeCleanBranchGroupName(preferredBr ||(window.PeaCore?.getCurrentUserGroup?.())|| rawGet('elec_app_current_group')|| branches[0]|| 'กฟส.บึง');
if(curDefault && !branches.includes(curDefault))branches.unshift(curDefault);
sel.innerHTML = branches.map((b)=> `<option value="${escHtml(b)}">${escHtml(b)}</option>`).join('')+
'<option value="__CUSTOM__">➕ ระบุชื่อกลุ่ม กฟส. อื่น...</option>';
sel.value = branches.includes(curDefault)?curDefault:branches[0];
if(customInp)customInp.classList.toggle('hidden',sel.value !== '__CUSTOM__');
}
function populatePrivateMqttForm(preserveScope){
if(!isCurrentPeaUserAdmin())return;
if(!preserveScope){
const curBr = normalizeCleanBranchGroupName((window.PeaCore?.getCurrentUserGroup?.())|| rawGet('elec_app_current_group')|| '');
const store = window.PEA_SMART_GRID_CONFIG?.getPrivateMqttPolicyStore?.();
if(curBr && store?.branches?.[curBr]&& !store.branches[curBr].cleared){
activePrivMqttScope = 'branch';
}
populatePrivateMqttBranchSelect(curBr);
}
const btnAll = document.getElementById('peaPrivMqttScopeBtn-all');
const btnBr = document.getElementById('peaPrivMqttScopeBtn-branch');
const brWrap = document.getElementById('peaPrivMqttBranchWrap');
const clearWrap = document.getElementById('peaPrivMqttClearOverridesWrap');
if(btnAll){
btnAll.className = activePrivMqttScope === 'all'
?'px-3 py-1.5 rounded-lg bg-white text-slate-900 shadow-sm text-xs font-bold whitespace-nowrap shrink-0 transition'
:'px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-medium whitespace-nowrap shrink-0 transition';
}
if(btnBr){
btnBr.className = activePrivMqttScope === 'branch'
?'px-3 py-1.5 rounded-lg bg-white text-slate-900 shadow-sm text-xs font-bold whitespace-nowrap shrink-0 transition'
:'px-3 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 text-xs font-medium whitespace-nowrap shrink-0 transition';
}
if(brWrap)brWrap.classList.toggle('hidden',activePrivMqttScope !== 'branch');
if(clearWrap)clearWrap.classList.toggle('hidden',activePrivMqttScope !== 'all');
const targetBr = activePrivMqttScope === 'branch'?getSelectedPrivateMqttTargetBranch():'';
const cfg = window.PEA_SMART_GRID_CONFIG?.getScopedPrivateMqttPolicy?.(activePrivMqttScope,targetBr)||{
enabled:false,brokerUrl:'',username:'',password:'',allowPublicFallback:true
};
const chk = document.getElementById('peaPrivMqttEnabledChk');
const urlInp = document.getElementById('peaPrivMqttUrlInput');
const usrInp = document.getElementById('peaPrivMqttUserInput');
const pwdInp = document.getElementById('peaPrivMqttPassInput');
const fbChk = document.getElementById('peaPrivMqttFallbackChk');
if(chk)chk.checked = Boolean(cfg.enabled);
if(urlInp)urlInp.value = cfg.brokerUrl || '';
if(usrInp)usrInp.value = cfg.username || '';
if(pwdInp)pwdInp.value = cfg.password || '';
if(fbChk)fbChk.checked = cfg.allowPublicFallback !== false;
renderPrivateMqttPoliciesSummary();
const storeNow = window.PEA_SMART_GRID_CONFIG?.getPrivateMqttPolicyStore?.()||{global:null,branches:{}};
const hasOwnBranchOverride = Boolean(
activePrivMqttScope === 'branch' &&
targetBr &&
storeNow.branches?.[targetBr]&&
!storeNow.branches[targetBr].cleared
);
const effCfg = window.PEA_SMART_GRID_CONFIG?.getPrivateMqttConfig?.(targetBr)|| cfg;
const preferredTargetBroker =(window.PEA_SMART_GRID_CONFIG?.getPreferredMqttBrokers?.(targetBr)||[])[0]|| '-';
const myCurBr = normalizeCleanBranchGroupName((window.PeaCore?.getCurrentUserGroup?.())|| rawGet('elec_app_current_group')|| '');
const liveConnectedBroker = window.PeaCore?.mqttBus?.isConnected?.()
?(window.PeaCore?.mqttBus?.getActiveBrokerUrl?.()|| '')
:'';
const isViewingCurrentScope = activePrivMqttScope === 'all' ||(!myCurBr || myCurBr === targetBr);
const runtimePipeText =(liveConnectedBroker && isViewingCurrentScope)
?`ท่อที่เชื่อมต่อจริงขณะนี้: ${liveConnectedBroker}`
:`ท่อเป้าหมายของขอบเขตนี้: ${preferredTargetBroker}`;
const scopeTitle = activePrivMqttScope === 'branch'?`กลุ่ม ${targetBr || 'กฟส.'}`:'ทุกกลุ่ม กฟส. ทั้งระบบ';
if(effCfg.rolledBack){
setPrivMqttStatusAppearance(
'warn',
`🛡️ สถานะ (${scopeTitle}): ระบบสลับกลับใช้ค่าเดิมอัตโนมัติ (${preferredTargetBroker}) เนื่องจากโบรกเกอร์ใหม่ (${effCfg.rolledBackFromUrl || '-'}) เชื่อมต่อไม่สมบูรณ์`
);
}else if(activePrivMqttScope === 'branch' && !hasOwnBranchOverride){
const inheritedText =(effCfg.enabled && effCfg.brokerUrl)
?`เปิดใช้ Private MQTT ตามนโยบายกลาง (${effCfg.brokerUrl})`
:'ใช้โบรกเกอร์มาตรฐานพอร์ต 443 ตามนโยบายกลาง';
setPrivMqttStatusAppearance(
'neutral',
`สถานะปัจจุบัน (${scopeTitle}): ยังไม่ได้ตั้งค่าแยกเฉพาะสาขานี้ · ปัจจุบัน${inheritedText} · ${runtimePipeText}`
);
}else{
setPrivMqttStatusAppearance(
'neutral',
effCfg.enabled && effCfg.brokerUrl
?`สถานะปัจจุบัน (${scopeTitle}): เปิดใช้ Private MQTT (${effCfg.brokerUrl}) · ${runtimePipeText}`
:`สถานะปัจจุบัน (${scopeTitle}): ใช้โบรกเกอร์มาตรฐานพอร์ต 443 · ${runtimePipeText}`
);
}
}
window.setPeaPrivateMqttScopeMode = function(mode){
if(!isCurrentPeaUserAdmin())return;
activePrivMqttScope = mode === 'branch'?'branch':'all';
if(activePrivMqttScope === 'branch'){
const sel = document.getElementById('peaPrivMqttTargetBranchSelect');
if(sel && !sel.options.length)populatePrivateMqttBranchSelect('');
}
populatePrivateMqttForm(true);
};
window.onPeaPrivateMqttTargetBranchChange = function(){
if(!isCurrentPeaUserAdmin())return;
const sel = document.getElementById('peaPrivMqttTargetBranchSelect');
const customInp = document.getElementById('peaPrivMqttCustomBranchInput');
if(customInp && sel)customInp.classList.toggle('hidden',sel.value !== '__CUSTOM__');
if(sel && sel.value !== '__CUSTOM__')populatePrivateMqttForm(true);
};
window.clearPeaBranchPrivateMqttOverride = async function(branchName){
if(!isCurrentPeaUserAdmin()){
notify('⛔ เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่จัดการ Private MQTT ได้');
return false;
}
const cleanBr = normalizeCleanBranchGroupName(branchName);
if(!cleanBr)return false;
const curUser = String(rawGet('elec_app_current_user')|| 'admin').trim();
const cleared = window.PEA_SMART_GRID_CONFIG?.clearBranchPrivateMqttOverride?.(cleanBr,curUser);
try{
if(cleared && typeof window.PeaCore?.pushAdminPrivateMqttPolicyToCloud === 'function'){
await window.PeaCore.pushAdminPrivateMqttPolicyToCloud(cleared,{clearBranchOverrides:false,reconnectLocalAfterAnnounce:true});
}else{
window.PeaCore?.reconnectMqttWithLatestConfig?.();
}
}catch(e){
try{window.PeaCore?.reconnectMqttWithLatestConfig?.();}catch(_e){}
}
window.recordPeaAuditTrail({
category:'system',
action:'ยกเลิกค่า Private MQTT เฉพาะสาขา (กลับไปใช้นโยบายกลาง)',
target:cleanBr,
detail:'ซิงค์คืนค่านโยบายกลางให้สาขาเรียบร้อย'
});
populatePrivateMqttForm(true);
notify(`✅ ยกเลิกค่าเฉพาะของ ${cleanBr} และซิงค์ใช้นโยบายกลางเรียบร้อย`);
return true;
};
function syncSecurityModalAdminVisibility(){
const isAdmin = isCurrentPeaUserAdmin();
const mqttBtn = document.getElementById('peaSecTabBtn-mqtt');
const mqttPanel = document.getElementById('peaSecPanel-mqtt');
const titleEl = document.getElementById('peaEntSecModalTitle');
const subEl = document.getElementById('peaEntSecModalSub');
if(mqttBtn)mqttBtn.classList.toggle('hidden',!isAdmin);
if(!isAdmin && mqttPanel)mqttPanel.classList.add('hidden');
if(titleEl){
titleEl.textContent = isAdmin
?'🛡️ ความปลอดภัยองค์กร — Audit Trail & Private MQTT'
:'🛡️ ความปลอดภัยองค์กร — ประวัติปฏิบัติการ (Audit Trail)';
}
if(subEl){
subEl.textContent = isAdmin
?'บันทึกประวัติปฏิบัติการสำคัญ และตั้งค่าโบรกเกอร์ซิงค์บังคับใช้รายกลุ่ม กฟส. หรือทั้งระบบ (เฉพาะ Admin)'
:'บันทึกประวัติปฏิบัติการสำคัญของหน่วยงานแบบตรวจสอบย้อนหลังได้';
}
return isAdmin;
}
window.switchPeaEnterpriseSecurityTab = function(tab){
const isAdmin = syncSecurityModalAdminVisibility();
if(tab === 'mqtt' && !isAdmin){
activeSecurityTab = 'audit';
notify('⛔ เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่ตั้งค่า Private MQTT ได้');
}else{
activeSecurityTab = tab === 'mqtt'?'mqtt':'audit';
}
const auditPanel = document.getElementById('peaSecPanel-audit');
const mqttPanel = document.getElementById('peaSecPanel-mqtt');
const auditBtn = document.getElementById('peaSecTabBtn-audit');
const mqttBtn = document.getElementById('peaSecTabBtn-mqtt');
if(auditPanel)auditPanel.classList.toggle('hidden',activeSecurityTab !== 'audit');
if(mqttPanel)mqttPanel.classList.toggle('hidden',!isAdmin || activeSecurityTab !== 'mqtt');
if(auditBtn){
auditBtn.className = activeSecurityTab === 'audit'
?'px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold whitespace-nowrap shrink-0 transition'
:'px-3.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-bold whitespace-nowrap shrink-0 transition';
}
if(mqttBtn && isAdmin){
mqttBtn.className = activeSecurityTab === 'mqtt'
?'px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold whitespace-nowrap shrink-0 transition'
:'px-3.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-bold whitespace-nowrap shrink-0 transition';
}
if(activeSecurityTab === 'audit')renderAuditTrailTableRows();
else populatePrivateMqttForm(false);
};
window.openPeaEnterpriseSecurityModal = function(defaultTab){
if(isTechOnlyPage && !isCurrentPeaUserAdmin()){
syncTechSecurityAuditButtonVisibility();
notify('⛔ เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่เข้าดู Audit ในหน้าช่างได้');
return;
}
if(typeof window.closePeaSystemManageDrawer === 'function'){
try{window.closePeaSystemManageDrawer();}catch(e){}
}
const modal = ensureEnterpriseSecurityModalDom();
modal.style.zIndex = '10085';
const isAdmin = syncSecurityModalAdminVisibility();
modal.classList.remove('hidden');
window.switchPeaEnterpriseSecurityTab(isAdmin && defaultTab === 'mqtt'?'mqtt':'audit');
};
window.closePeaEnterpriseSecurityModal = function(){
document.getElementById('peaEnterpriseSecurityModal')?.classList.add('hidden');
};
window.probePeaPrivateMqttCompleteness = function(candidateCfg,timeoutMs = 5800){
const cfg = candidateCfg && typeof candidateCfg === 'object'?candidateCfg:{};
const urlVal = String(cfg.brokerUrl || '').trim();
const usrVal = String(cfg.username || '').trim();
const pwdVal = String(cfg.password || '');
if(!window.PEA_SMART_GRID_CONFIG?.isValidMqttBrokerUrl?.(urlVal)){
return Promise.resolve({
ok:false,
complete:false,
stage:'validate_url',
reason:'รูปแบบ WSS Broker URL ไม่ถูกต้อง (ต้องขึ้นต้นด้วย wss:// หรือ ws://)'
});
}
if(typeof window.mqtt === 'undefined' || typeof window.mqtt.connect !== 'function'){
return Promise.resolve({
ok:false,
complete:false,
stage:'mqtt_lib',
reason:'ไลบรารี MQTT ยังไม่พร้อมใช้งานในหน้านี้ จึงระงับการสลับระบบเพื่อความปลอดภัย'
});
}
return new Promise((resolve)=>{
const t0 = Date.now();
let settled = false;
let stage = 'connect';
const probeId = Math.random().toString(36).slice(2,10)+ '_' + Date.now().toString(36);
const probeTopic = `psg2/_health_probe/${probeId}`;
const opts ={
clientId:'pea_verify_' + Math.random().toString(36).slice(2,9),
clean:true,
connectTimeout:Math.max(2000,timeoutMs - 400),
reconnectPeriod:0
};
if(usrVal)opts.username = usrVal;
if(pwdVal)opts.password = pwdVal;
let probe = null;
const finish =(resultObj)=>{
if(settled)return;
settled = true;
clearTimeout(timer);
if(probe){
try{probe.end(true);}catch(e){}
}
resolve(resultObj);
};
const timer = setTimeout(()=>{
const stageLabel = stage === 'connect'
?'เชื่อมต่อ WebSocket/SSL ไม่ผ่านภายในเวลาที่กำหนด'
:(stage === 'subscribe'?'เชื่อมต่อได้แต่ไม่มีสิทธิ์ Subscribe หัวข้อซิงค์ (ติด ACL)':'เชื่อมต่อได้แต่ทดสอบรับ-ส่งแพ็กเก็ตจริงไม่ครบรอบ');
finish({
ok:false,
complete:false,
stage,
reason:`หมดเวลาทดสอบ (${(timeoutMs / 1000).toFixed(1)}s): ${stageLabel}`
});
},timeoutMs);
try{
probe = window.mqtt.connect(urlVal,opts);
probe.on('connect',()=>{
if(settled)return;
stage = 'subscribe';
probe.subscribe(probeTopic,{qos:0},(subErr)=>{
if(settled)return;
if(subErr){
finish({
ok:false,
complete:false,
stage:'subscribe',
reason:`โบรกเกอร์ปฏิเสธการ Subscribe: ${subErr.message || subErr}`
});
return;
}
stage = 'pubsub_echo';
probe.publish(probeTopic,JSON.stringify({probeId,ts:Date.now()}),{qos:0},(pubErr)=>{
if(pubErr){
finish({
ok:false,
complete:false,
stage:'publish',
reason:`โบรกเกอร์ปฏิเสธการส่งข้อมูล (Publish): ${pubErr.message || pubErr}`
});
}
});
});
});
probe.on('message',(topic,payloadBuf)=>{
if(settled || String(topic)!== probeTopic)return;
try{
const txt = typeof payloadBuf === 'string'?payloadBuf:new TextDecoder().decode(payloadBuf);
const parsed = JSON.parse(txt);
if(parsed && parsed.probeId === probeId){
finish({
ok:true,
complete:true,
stage:'complete',
latencyMs:Math.max(1,Date.now()- t0),
brokerUrl:urlVal
});
}
}catch(e){}
});
probe.on('error',(err)=>{
finish({
ok:false,
complete:false,
stage,
reason:`เชื่อมต่อไม่สำเร็จ: ${err?.message || 'ตรวจสอบ URL / SSL / Username / Password'}`
});
});
probe.on('close',()=>{
if(!settled){
finish({
ok:false,
complete:false,
stage,
reason:stage === 'connect'
?'เชื่อมต่อ WebSocket/SSL ไปยังโบรกเกอร์ไม่ได้ (พอร์ตปิด / ใบรับรองไม่ผ่าน / เครือข่ายเข้าไม่ถึง)'
:'การเชื่อมต่อถูกตัดกลางคันระหว่างทดสอบสิทธิ์รับ-ส่งข้อมูล'
});
}
});
}catch(err){
finish({
ok:false,
complete:false,
stage:'exception',
reason:`เปิดการเชื่อมต่อไม่ได้: ${err?.message || err}`
});
}
});
};
window.testPeaPrivateMqttConnection = async function(){
if(!isCurrentPeaUserAdmin()){
notify('⛔ เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่ทดสอบและตั้งค่า Private MQTT ได้');
return{ok:false,denied:true};
}
if(isPrivMqttProbeBusy)return{ok:false,busy:true};
const urlVal = String(document.getElementById('peaPrivMqttUrlInput')?.value || '').trim();
const usrVal = String(document.getElementById('peaPrivMqttUserInput')?.value || '').trim();
const pwdVal = String(document.getElementById('peaPrivMqttPassInput')?.value || '');
const testBtn = document.getElementById('peaPrivMqttTestBtn');
isPrivMqttProbeBusy = true;
if(testBtn)testBtn.disabled = true;
setPrivMqttStatusAppearance('neutral',`⏳ กำลังทดสอบความสมบูรณ์ครบวงจร (Connect + Subscribe + รับ-ส่งข้อมูลจริง) ไปยัง ${urlVal || '(ยังไม่ระบุ URL)'} ...`);
try{
const res = await window.probePeaPrivateMqttCompleteness({brokerUrl:urlVal,username:usrVal,password:pwdVal},5800);
if(res.ok){
setPrivMqttStatusAppearance(
'ok',
`✅ ทดสอบสมบูรณ์ 100% (${res.latencyMs} ms) — เชื่อมต่อ + Subscribe + รับ-ส่งข้อมูลครบรอบจริง พร้อมกดซิงค์บังคับใช้ได้อย่างปลอดภัย`
);
}else{
setPrivMqttStatusAppearance(
'error',
`❌ ผลการทดสอบไม่สมบูรณ์: ${res.reason} (ระบบยังไม่ได้เปลี่ยนค่า เครื่องทั้งหมดยังคงใช้ท่อเดิมตามปกติ)`
);
}
return res;
}finally{
isPrivMqttProbeBusy = false;
if(testBtn)testBtn.disabled = false;
}
};
window.savePeaPrivateMqttSettings = async function(){
if(!isCurrentPeaUserAdmin()){
notify('⛔ เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่ตั้งค่าและซิงค์ Private MQTT ได้');
return{ok:false,denied:true};
}
if(isPrivMqttProbeBusy)return{ok:false,busy:true};
const scope = activePrivMqttScope === 'branch'?'branch':'all';
const targetBranch = scope === 'branch'?getSelectedPrivateMqttTargetBranch():'';
if(scope === 'branch' && !targetBranch){
setPrivMqttStatusAppearance('error','⚠️ กรุณาเลือกหรือระบุชื่อกลุ่ม กฟส. ที่ต้องการซิงค์บังคับใช้');
return{ok:false,keptOldConfig:true,reason:'missing_branch'};
}
const enabled = Boolean(document.getElementById('peaPrivMqttEnabledChk')?.checked);
const brokerUrl = String(document.getElementById('peaPrivMqttUrlInput')?.value || '').trim();
const username = String(document.getElementById('peaPrivMqttUserInput')?.value || '').trim();
const password = String(document.getElementById('peaPrivMqttPassInput')?.value || '');
const allowPublicFallback = Boolean(document.getElementById('peaPrivMqttFallbackChk')?.checked);
const clearBranchOverrides = scope === 'all' && Boolean(document.getElementById('peaPrivMqttClearOverridesChk')?.checked);
const scopeDesc = scope === 'branch'?`เฉพาะกลุ่ม ${targetBranch}`:'ทุกกลุ่ม กฟส. ทั้งระบบ';
const oldEffective = window.PEA_SMART_GRID_CONFIG?.getPrivateMqttConfig?.(targetBranch)||{enabled:false,brokerUrl:''};
const oldLabel =(oldEffective.enabled && oldEffective.brokerUrl)
?`Private MQTT เดิม (${oldEffective.brokerUrl})`
:'โบรกเกอร์มาตรฐานพอร์ต 443 เดิม';
const saveBtn = document.getElementById('peaPrivMqttSaveSyncBtn');
const testBtn = document.getElementById('peaPrivMqttTestBtn');
isPrivMqttProbeBusy = true;
if(saveBtn)saveBtn.disabled = true;
if(testBtn)testBtn.disabled = true;
try{
let verifiedLatencyMs = 0;
if(enabled){
setPrivMqttStatusAppearance(
'neutral',
`⏳ กำลังตรวจสอบความสมบูรณ์ของ ${brokerUrl || '(ไม่ระบุ URL)'} ก่อนซิงค์บังคับใช้ (${scopeDesc}) เพื่อกันหลุดทั้งระบบ...`
);
const probe = await window.probePeaPrivateMqttCompleteness({brokerUrl,username,password},5800);
if(!probe.ok){
setPrivMqttStatusAppearance(
'error',
`🛡️ โบรกเกอร์ใหม่ไม่สมบูรณ์ (${probe.reason}) — ระบบระงับการซิงค์และคงค่าเดิมไว้ (${oldLabel}) ไม่มีเครื่องใดในระบบหลุดการเชื่อมต่อ`
);
window.recordPeaAuditTrail({
category:'security_denied',
action:'ระงับการเปลี่ยน Private MQTT (ไม่สมบูรณ์ — ใช้ค่าเดิมอัตโนมัติ)',
target:`${scopeDesc} -> ${brokerUrl || '-'}`,
detail:`สาเหตุ: ${probe.reason} · คงค่าเดิม: ${oldLabel}`
});
notify('🛡️ โบรกเกอร์ใหม่ไม่สมบูรณ์ ระบบคงค่าเดิมไว้เพื่อกันหลุดทั้งระบบ');
return{ok:false,keptOldConfig:true,reason:probe.reason,activeOldConfig:oldEffective};
}
verifiedLatencyMs = probe.latencyMs;
}
const curUser = String(rawGet('elec_app_current_user')|| 'admin').trim();
const saved = window.PEA_SMART_GRID_CONFIG?.saveScopedPrivateMqttPolicy?.(
{
enabled,
brokerUrl,
username,
password,
allowPublicFallback,
scope,
targetBranch,
cleared:false,
updatedAt:new Date().toISOString(),
updatedBy:curUser
},
{markVerifiedGood:true,clearBranchOverrides}
);
let cloudSyncInfo ={ok:false,syncedNodes:0,totalNodes:0};
try{
if(saved && typeof window.PeaCore?.pushAdminPrivateMqttPolicyToCloud === 'function'){
cloudSyncInfo = await window.PeaCore.pushAdminPrivateMqttPolicyToCloud(saved,{
clearBranchOverrides,
reconnectLocalAfterAnnounce:true
});
}else{
window.PeaCore?.reconnectMqttWithLatestConfig?.();
}
}catch(e){
try{window.PeaCore?.reconnectMqttWithLatestConfig?.();}catch(_e){}
}
const cloudStatusDesc = cloudSyncInfo.ok
?`ซิงค์คลาวด์สำเร็จ ${cloudSyncInfo.syncedNodes}/${cloudSyncInfo.totalNodes || cloudSyncInfo.syncedNodes} โหนด`
:'บันทึกในเครื่องและเข้าคิวรอซิงค์คลาวด์อัตโนมัติ';
window.recordPeaAuditTrail({
category:'system',
action:saved?.enabled?`ซิงค์บังคับใช้ Private MQTT (${scopeDesc})`:`ซิงค์สลับกลับใช้ Public MQTT มาตรฐาน (${scopeDesc})`,
target:saved?.enabled?saved.brokerUrl:'DEFAULT_MQTT_BROKERS',
detail:saved?.enabled
?`ทดสอบสมบูรณ์ ${verifiedLatencyMs} ms · สำรองพอร์ต 443: ${saved.allowPublicFallback?'เปิด':'ปิด'} · ${cloudStatusDesc}`
:`บังคับใช้ขอบเขต: ${scopeDesc} · ${cloudStatusDesc}`
});
renderPrivateMqttPoliciesSummary();
if(saved?.enabled){
setPrivMqttStatusAppearance(
'ok',
`✅ ทดสอบสมบูรณ์ 100% (${verifiedLatencyMs} ms) — เปลี่ยนมาใช้ของใหม่ (${saved.brokerUrl}) และซิงค์บังคับใช้ไปยัง ${scopeDesc} เรียบร้อย`
);
notify(`🔐 ทดสอบสมบูรณ์และซิงค์ Private MQTT (${scopeDesc}) เรียบร้อย`);
}else{
setPrivMqttStatusAppearance(
'ok',
`✅ บันทึกและซิงค์สลับกลับใช้โบรกเกอร์มาตรฐานพอร์ต 443 (${scopeDesc}) เรียบร้อย`
);
notify(`✅ ซิงค์ค่า MQTT มาตรฐาน (${scopeDesc}) เรียบร้อย`);
}
return{ok:true,usedNewConfig:true,policy:saved,latencyMs:verifiedLatencyMs};
}finally{
isPrivMqttProbeBusy = false;
if(saveBtn)saveBtn.disabled = false;
if(testBtn)testBtn.disabled = false;
}
};
let incomingCloudMqttVerifySeq = 0;
window.__peaHandleIncomingCloudPrivMqttPolicy = async function(scopeOrBranch,policyObj){
const cfgApi = window.PEA_SMART_GRID_CONFIG;
if(!cfgApi || typeof cfgApi.ingestCloudPrivateMqttShard !== 'function')return;
const res = cfgApi.ingestCloudPrivateMqttShard(scopeOrBranch,policyObj);
if(!res || !res.applied)return;
if(!res.policy || !res.policy.enabled || !res.policy.brokerUrl){
try{window.PeaCore?.reconnectMqttWithLatestConfig?.();}catch(e){}
return;
}
const mySeq = ++incomingCloudMqttVerifySeq;
const probe = await window.probePeaPrivateMqttCompleteness(res.policy,5000);
if(mySeq !== incomingCloudMqttVerifySeq)return;
if(probe.ok){
try{window.PeaCore?.reconnectMqttWithLatestConfig?.();}catch(e){}
}else{
cfgApi.rollbackPrivateMqttToLastKnownGood?.(
res.policy.scope,
res.policy.targetBranch,
`เครือข่ายเครื่องนี้เข้าถึง ${res.policy.brokerUrl} ไม่สมบูรณ์ (${probe.reason}) ระบบคงท่อเดิมอัตโนมัติ`
);
try{window.PeaCore?.reconnectMqttWithLatestConfig?.();}catch(e){}
}
};
let offlineTileJobAbort = false;
let offlineTileJobRunning = false;
function detectActiveBranchAreaCenter(){
const curGrp = normalizeCleanBranchGroupName((window.PeaCore?.getCurrentUserGroup?.())|| rawGet('elec_app_current_group')|| 'กฟส.บึง');
try{
const pins = JSON.parse(rawGet('elec_labeled_places_list')|| '[]');
if(Array.isArray(pins)&& pins.length){
const branchPins = pins.filter((p)=>
p && Number.isFinite(Number(p.lat))&& Number.isFinite(Number(p.lon))&&
(!p.ownerGroup || normalizeCleanBranchGroupName(p.ownerGroup)=== curGrp)
);
const pool = branchPins.length?branchPins:pins.filter((p)=> p && Number.isFinite(Number(p.lat))&& Number.isFinite(Number(p.lon)));
if(pool.length){
const sumLat = pool.reduce((s,p)=> s + Number(p.lat),0);
const sumLon = pool.reduce((s,p)=> s + Number(p.lon),0);
return{
branch:curGrp,
pinCount:pool.length,
lat:Number((sumLat / pool.length).toFixed(5)),
lon:Number((sumLon / pool.length).toFixed(5))
};
}
}
}catch(e){}
return{branch:curGrp,pinCount:0,lat:13.115,lon:101.055};
}
async function refreshCachedMapTilesCountUI(){
const el = document.getElementById('peaOfflineMapCachedCount');
if(!el || typeof caches === 'undefined')return;
try{
const c = await caches.open(TILE_CACHE_NAME);
const keys = await c.keys();
el.textContent = `${keys.length.toLocaleString()} บล็อก`;
}catch(e){
el.textContent = '0 บล็อก';
}
}
function ensureOfflineMapPreCacheModalDom(){
injectV282OverlayLayerStyles();
let modal = document.getElementById('peaOfflineMapPreCacheModal');
if(modal){
modal.style.zIndex = '10085';
return modal;
}
modal = document.createElement('div');
modal.id = 'peaOfflineMapPreCacheModal';
modal.setAttribute('role','dialog');
modal.setAttribute('aria-modal','true');
modal.setAttribute('aria-labelledby','peaOfflineMapTitle');
modal.className = 'no-print fixed inset-0 z-[10085] hidden bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4';
modal.style.zIndex = '10085';
modal.innerHTML = `
                <div class="bg-white text-slate-900 w-full max-w-md rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col">
                    <div class="px-4 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-2">
                        <div>
                            <h3 id="peaOfflineMapTitle" class="text-sm font-bold text-white">🗺️ โหลดแผนที่ออฟไลน์ล่วงหน้าประจำพื้นที่</h3>
                            <p id="peaOfflineMapBranchSub" class="text-[11px] text-slate-300 mt-0.5">พร้อมเปิดดูผังสายไฟและนำทางได้แม้เข้าป่า/หุบเขาไม่มีคลื่นมือถือ</p>
                        </div>
                        <button type="button" onclick="window.closePeaOfflineMapPreCacheModal()" aria-label="ปิดหน้าต่างโหลดแผนที่ออฟไลน์" class="w-8 h-8 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-base flex items-center justify-center">&times;</button>
                    </div>
                    <div class="p-4 space-y-3 text-xs">
                        <div class="grid grid-cols-2 gap-2.5">
                            <div>
                                <label for="peaOfflineMapLatInput" class="block font-bold text-slate-700 mb-1">จุดศูนย์กลาง (Lat)</label>
                                <input type="text" id="peaOfflineMapLatInput" oninput="window.recalcPeaOfflineMapEstimate()" class="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-mono tabular-nums text-xs">
                            </div>
                            <div>
                                <label for="peaOfflineMapLonInput" class="block font-bold text-slate-700 mb-1">จุดศูนย์กลาง (Lon)</label>
                                <input type="text" id="peaOfflineMapLonInput" oninput="window.recalcPeaOfflineMapEstimate()" class="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white font-mono tabular-nums text-xs">
                            </div>
                        </div>
                        <div class="grid grid-cols-2 gap-2.5">
                            <div>
                                <label for="peaOfflineMapRadiusSel" class="block font-bold text-slate-700 mb-1">รัศมีครอบคลุมพื้นที่</label>
                                <select id="peaOfflineMapRadiusSel" onchange="window.recalcPeaOfflineMapEstimate()" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white font-semibold text-xs">
                                    <option value="3">รัศมี 3 กม. (รอบสถานี/จุดงาน)</option>
                                    <option value="6" selected>รัศมี 6 กม. (ระดับตำบล/สาขา)</option>
                                    <option value="10">รัศมี 10 กม. (ครอบคลุมพื้นที่กว้าง)</option>
                                </select>
                            </div>
                            <div>
                                <label for="peaOfflineMapZoomSel" class="block font-bold text-slate-700 mb-1">ความละเอียดการซูม</label>
                                <select id="peaOfflineMapZoomSel" onchange="window.recalcPeaOfflineMapEstimate()" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white font-semibold text-xs">
                                    <option value="15" selected>ซูม 12–15 (ถนนหลัก-หมู่บ้าน)</option>
                                    <option value="16">ซูม 12–16 (เห็นระดับซอยย่อย)</option>
                                </select>
                            </div>
                        </div>
                        <div>
                            <label for="peaOfflineMapLayerSel" class="block font-bold text-slate-700 mb-1">ชั้นแผนที่ที่ต้องการเก็บลงเครื่อง</label>
                            <select id="peaOfflineMapLayerSel" onchange="window.recalcPeaOfflineMapEstimate()" class="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white font-semibold text-xs">
                                <option value="osm" selected>แผนที่ถนนมาตรฐาน (OpenStreetMap — แนะนำ เสถียรสุด)</option>
                                <option value="google_streets">แผนที่ถนน Google Streets</option>
                                <option value="google_hybrid">ภาพถ่ายดาวเทียม + ถนน (Google Hybrid)</option>
                            </select>
                        </div>
                        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                            <div class="flex items-center justify-between text-xs">
                                <span class="text-slate-600">จำนวนบล็อกที่จะโหลดรอบนี้:</span>
                                <span id="peaOfflineMapEstText" class="font-bold text-slate-900 font-mono tabular-nums">-</span>
                            </div>
                            <div class="flex items-center justify-between text-xs">
                                <span class="text-slate-600">บล็อกแผนที่ในเครื่องตอนนี้:</span>
                                <span id="peaOfflineMapCachedCount" class="font-bold text-teal-700 font-mono tabular-nums">0 บล็อก</span>
                            </div>
                        </div>
                        <div id="peaOfflineMapProgressWrap" class="hidden space-y-1.5">
                            <div class="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                                <div id="peaOfflineMapProgressBar" class="h-full bg-teal-600 transition-all" style="width:0%"></div>
                            </div>
                            <div id="peaOfflineMapProgressText" class="text-[11px] font-mono tabular-nums text-slate-700 font-semibold">กำลังเตรียมดาวน์โหลด...</div>
                        </div>
                    </div>
                    <div class="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <button type="button" onclick="window.clearPeaOfflineMapTileCache()" class="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs whitespace-nowrap shrink-0">🗑️ ล้างแคชแผนที่</button>
                        <div class="flex items-center gap-2">
                            <button type="button" id="peaOfflineMapStopBtn" onclick="window.stopPeaOfflineMapPreCache()" class="hidden px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs whitespace-nowrap shrink-0">⏹️ หยุดพัก</button>
                            <button type="button" id="peaOfflineMapStartBtn" onclick="window.startPeaOfflineMapPreCacheNow()" class="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs shadow-sm whitespace-nowrap shrink-0">⬇️ เริ่มโหลดเก็บออฟไลน์</button>
                        </div>
                    </div>
                </div>
            `;
modal.addEventListener('click',(ev)=>{
if(ev.target === modal)window.closePeaOfflineMapPreCacheModal();
});
document.body.appendChild(modal);
return modal;
}
function computeCurrentModalMapPlan(){
const lat = parseFloat(document.getElementById('peaOfflineMapLatInput')?.value || '13.115');
const lon = parseFloat(document.getElementById('peaOfflineMapLonInput')?.value || '101.055');
const radiusKm = parseFloat(document.getElementById('peaOfflineMapRadiusSel')?.value || '6');
const maxZoom = parseInt(document.getElementById('peaOfflineMapZoomSel')?.value || '15',10);
const layer = String(document.getElementById('peaOfflineMapLayerSel')?.value || 'osm');
const bounds = expandCenterRadiusToBounds(lat,lon,radiusKm);
return buildOfflineMapTileUrls(bounds,{layer,minZoom:12,maxZoom,maxTilesCap:1500});
}
window.recalcPeaOfflineMapEstimate = function(){
const estEl = document.getElementById('peaOfflineMapEstText');
if(!estEl)return;
const plan = computeCurrentModalMapPlan();
estEl.textContent = `${plan.tileCount.toLocaleString()} บล็อก (~${plan.estimatedMb} MB)${plan.truncated?' [จำกัดสูงสุดต่อรอบ]':''}`;
};
window.openPeaOfflineMapPreCacheModal = function(){
const modal = ensureOfflineMapPreCacheModalDom();
const info = detectActiveBranchAreaCenter();
const latInp = document.getElementById('peaOfflineMapLatInput');
const lonInp = document.getElementById('peaOfflineMapLonInput');
const sub = document.getElementById('peaOfflineMapBranchSub');
if(latInp && !offlineTileJobRunning)latInp.value = String(info.lat);
if(lonInp && !offlineTileJobRunning)lonInp.value = String(info.lon);
if(sub){
sub.textContent = info.pinCount > 0
?`ตรวจพบศูนย์กลางผัง ${info.branch} อัตโนมัติ (จากหมุดอุปกรณ์ ${info.pinCount} จุด)`
:`พื้นที่เริ่มต้น ${info.branch} — ปรับพิกัดและรัศมีได้ตามต้องการ`;
}
window.recalcPeaOfflineMapEstimate();
refreshCachedMapTilesCountUI();
modal.classList.remove('hidden');
};
window.closePeaOfflineMapPreCacheModal = function(){
document.getElementById('peaOfflineMapPreCacheModal')?.classList.add('hidden');
};
window.stopPeaOfflineMapPreCache = function(){
offlineTileJobAbort = true;
};
window.clearPeaOfflineMapTileCache = async function(){
if(typeof caches === 'undefined')return;
offlineTileJobAbort = true;
try{
await caches.delete(TILE_CACHE_NAME);
await refreshCachedMapTilesCountUI();
notify('🗑️ ล้างแคชแผ่นแผนที่ออฟไลน์เรียบร้อยแล้ว');
}catch(e){}
};
window.startPeaOfflineMapPreCacheNow = async function(){
if(offlineTileJobRunning)return;
if(typeof navigator !== 'undefined' && navigator.onLine === false){
notify('📡 กรุณาเชื่อมต่ออินเทอร์เน็ตก่อนโหลดแผนที่เก็บล่วงหน้า');
return;
}
if(typeof caches === 'undefined'){
notify('⚠️ เบราว์เซอร์นี้ไม่รองรับ Cache Storage สำหรับเก็บแผนที่ออฟไลน์');
return;
}
const plan = computeCurrentModalMapPlan();
if(!plan.urls.length)return;
offlineTileJobRunning = true;
offlineTileJobAbort = false;
const startBtn = document.getElementById('peaOfflineMapStartBtn');
const stopBtn = document.getElementById('peaOfflineMapStopBtn');
const progWrap = document.getElementById('peaOfflineMapProgressWrap');
const progBar = document.getElementById('peaOfflineMapProgressBar');
const progTxt = document.getElementById('peaOfflineMapProgressText');
if(startBtn)startBtn.disabled = true;
if(stopBtn)stopBtn.classList.remove('hidden');
if(progWrap)progWrap.classList.remove('hidden');
let done = 0;
let cachedHits = 0;
const total = plan.urls.length;
const cache = await caches.open(TILE_CACHE_NAME);
let cursor = 0;
const CONCURRENCY = 6;
const updateProg =()=>{
const pct = Math.min(100,Math.round((done / total)* 100));
if(progBar)progBar.style.width = `${pct}%`;
if(progTxt)progTxt.textContent = `ดาวน์โหลดแล้ว ${done.toLocaleString()} / ${total.toLocaleString()} บล็อก (${pct}%)`;
};
updateProg();
const worker = async()=>{
while(!offlineTileJobAbort){
const myIdx = cursor++;
if(myIdx >= total)break;
const url = plan.urls[myIdx];
try{
const existing = await cache.match(url,{ignoreVary:true});
if(existing){
cachedHits++;
}else{
const isOsm = url.includes('openstreetmap.org');
const res = await(baseFetch || fetch)(url,{mode:isOsm?'cors':'no-cors'});
if(res &&(res.status === 200 || res.type === 'opaque')){
await cache.put(url,res);
}
}
}catch(e){}
done++;
if(done % 4 === 0 || done === total)updateProg();
}
};
await Promise.all(Array.from({length:CONCURRENCY},()=> worker()));
offlineTileJobRunning = false;
if(startBtn)startBtn.disabled = false;
if(stopBtn)stopBtn.classList.add('hidden');
await refreshCachedMapTilesCountUI();
if(offlineTileJobAbort){
if(progTxt)progTxt.textContent = `⏸️ หยุดพักที่ ${done.toLocaleString()} / ${total.toLocaleString()} บล็อก (ส่วนที่โหลดแล้วใช้งานออฟไลน์ได้ทันที)`;
}else{
if(progTxt)progTxt.textContent = `✅ โหลดแผนที่ออฟไลน์ครบ ${total.toLocaleString()} บล็อกเรียบร้อย (มีในแคชเดิม ${cachedHits.toLocaleString()} บล็อก)`;
notify(`🗺️ บันทึกแผนที่ออฟไลน์ ${total.toLocaleString()} บล็อก ลงเครื่องเรียบร้อยแล้ว`);
}
};
const bootAll =()=>{
injectV282OverlayLayerStyles();
applyFieldNightTheme();
initCompactCommandHeaderDrawer();
initTechHeaderNightButton();
syncTechSecurityAuditButtonVisibility();
applyFieldNightTheme();
updatePendingSyncBadgesUI();
initTxLoadToPmBridge();
initExecutiveAnalyticsEnhancements();
initWeeklyDriveBackupCard();
setTimeout(refreshSheetsQuotaWarningBanner,450);
if(window.PeaCore && typeof window.PeaCore.onRealtimeChange === 'function'){
window.PeaCore.onRealtimeChange((keys)=>{
if(!Array.isArray(keys)|| keys.includes('elec_app_logged_in')|| keys.includes('elec_app_current_role')){
syncTechSecurityAuditButtonVisibility();
}
});
}
if(typeof document.addEventListener === 'function'){
document.addEventListener('keydown',(ev)=>{
if(ev.key !== 'Escape')return;
const expModal = document.getElementById('peaExportPasscodeModal');
if(expModal && !expModal.classList.contains('hidden')){
window.closePeaExportPasscodeModal();
return;
}
const secModal = document.getElementById('peaEnterpriseSecurityModal');
if(secModal && !secModal.classList.contains('hidden')){
window.closePeaEnterpriseSecurityModal();
return;
}
const mapModal = document.getElementById('peaOfflineMapPreCacheModal');
if(mapModal && !mapModal.classList.contains('hidden')){
window.closePeaOfflineMapPreCacheModal();
return;
}
const sysDrawer = document.getElementById('peaSystemManageDrawer');
if(sysDrawer && !sysDrawer.classList.contains('hidden')&& typeof window.closePeaSystemManageDrawer === 'function'){
window.closePeaSystemManageDrawer();
}
});
}
if(window.navigation || window.addEventListener){
window.addEventListener('storage',()=>{
runPasswordMigrationPass();
syncTechSecurityAuditButtonVisibility();
updatePendingSyncBadgesUI();
refreshSheetsQuotaWarningBanner();
});
}
};
if(document.readyState === 'loading'){
document.addEventListener('DOMContentLoaded',bootAll);
}else{
bootAll();
}
}
function parseCircuitPinDateMs(rawVal){
if(!rawVal || rawVal === true)return 0;
if(typeof rawVal === 'number')return Number.isFinite(rawVal)?rawVal:0;
const s = String(rawVal).trim();
if(!s || s === '-')return 0;
const th = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4}|\d{2})(?!\d)(?:[,\s|\-]+(?:เวลา\s*)?(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?)?/);
if(th){
let d = parseInt(th[1],10)|| 1,m = parseInt(th[2],10)|| 1,yr = parseInt(th[3],10)|| 2569;
if(m > 12 && d <= 12){const tmp = d;d = m;m = tmp;}
if(yr < 100)yr +=(yr >= 45?1957:2000);
else if(yr > 2400)yr -= 543;
const ms = Date.UTC(yr,m - 1,d,parseInt(th[4]|| '0',10),parseInt(th[5]|| '0',10),parseInt(th[6]|| '0',10))-(7 * 3600 * 1000);
if(Number.isFinite(ms)&& ms > 0)return ms;
}
const t = Date.parse(s);
return Number.isFinite(t)?t:0;
}
function formatFaultCircuitForLine(rawCircuit,opts ={}){
const isEquipTag =(t)=> /^(?:CB|RC|VS|VR|VC|LB|SW|DS|FCO|ABS|RMU)$/i.test(String(t || '').trim());
const cleanToken =(t)=> String(t || '').replace(/^(?:■|📌)\s*/,'').replace(/\s*\[[^\]]*\]\s*$/,'').trim();
const optFd = cleanToken(opts && opts.fd);
if(optFd && !/^[-–—]+$/.test(optFd)&& !isEquipTag(optFd)){
return optFd;
}
const extractParenCode =(str)=>{
const base = cleanToken(str);
if(!base)return '';
const matches =[...base.matchAll(/\(([^()]+)\)/g)];
for(let i = matches.length - 1;i >= 0;i--){
const cand = String(matches[i][1]|| '').trim();
if(cand && !/^[-–—]+$/.test(cand)&& !isEquipTag(cand))return cand;
}
return '';
};
const fromLabel = extractParenCode(opts && opts.optionLabel);
if(fromLabel)return fromLabel;
const fromRawParen = extractParenCode(rawCircuit);
if(fromRawParen)return fromRawParen;
const rawBase = cleanToken(rawCircuit).replace(/\s*\((?:CB|RC|VS|VR|VC|LB|SW|DS|FCO|ABS|RMU)\)\s*$/i,'').trim();
if(!rawBase || rawBase === '-')return rawBase || '-';
const pins = Array.isArray(opts && opts.rawPins)?opts.rawPins:null;
if(pins && pins.length > 0){
const upperTarget = rawBase.toUpperCase();
let bestFd = '';
let bestScore = -1;
for(let i = 0;i < pins.length;i++){
const p = pins[i];
if(!p || typeof p !== 'object')continue;
const pName = String(p.name || '').trim();
if(!pName || pName.toUpperCase()!== upperTarget)continue;
const fd = String(p.scadaNode?.fd || '').trim();
if(!fd || /^[-–—]+$/.test(fd)|| isEquipTag(fd))continue;
const eqT = String(p.scadaNode?.t || '').trim().toUpperCase();
const score =(Array.isArray(p.scadaLines)&& p.scadaLines.length > 0?4:0)+(eqT === 'CB'?2:(eqT === 'RC'?1:0));
if(score > bestScore){
bestScore = score;
bestFd = fd;
}
}
if(bestFd)return bestFd;
}
const suffixMatch = rawBase.match(/^([A-Za-z]{2,6}\d{1,3})(?:(?:VS|VR|VC|CB|RC|LB|SW|DS|FCO|ABS|RMU)(?:$|[-_A-Za-z0-9]*)|[-_]\d{2,4})$/i);
if(suffixMatch && suffixMatch[1]){
return suffixMatch[1];
}
return rawBase;
}
function normalizeFaultFormattedTextForLine(formattedText,rawCircuit,opts ={}){
const txt = String(formattedText || '');
if(!txt)return '';
const lineMatch = txt.match(/^⚡\s*วงจร\s*:\s*(.+)$/m);
const sourceCir = String(rawCircuit ||(lineMatch?lineMatch[1]:'')|| '').trim();
const cleanCir = formatFaultCircuitForLine(sourceCir,opts);
if(!cleanCir || cleanCir === '-')return txt;
let out = txt.replace(/^(⚡\s*วงจร\s*:\s*)(.+)$/m,`$1${cleanCir}`);
out = out.replace(/((?:📋|🟢|🟡|🔴|⚪)\s*วงจร\s+)([^\s]+)(\s+สถานี)/g,`$1${cleanCir}$3`);
return out;
}
function buildCbRcCircuitDropdownModel(rawPins,opts ={}){
const list = Array.isArray(rawPins)?rawPins:[];
const delMap =(opts && typeof opts.delMap === 'object' && opts.delMap)?opts.delMap:{};
const ramDelMap =(opts && typeof opts.ramDelMap === 'object' && opts.ramDelMap)?opts.ramDelMap:{};
const normFn = typeof opts.normGrpFn === 'function'
?opts.normGrpFn
:(g)=> normalizeCleanBranchGroupName(g,'');
const isAdmin = Boolean(opts.isAdmin);
const adminSelGrp = isAdmin?normFn(opts.adminSelectedGroup || ''):'';
const myGrp = normFn(opts.userGroup || 'กฟส.บึง')|| 'กฟส.บึง';
const isGlobalAdminView = Boolean(isAdmin && !adminSelGrp);
const system = String(opts.system || '').trim();
const cleanPreserve = String(opts.preserveValue || '').trim();
const byNameKey = new Map();
list.forEach((p)=>{
if(!p || typeof p !== 'object' || !p.id)return;
const rawName = String(p.name || '').trim();
if(!rawName)return;
if(p.lat !== undefined || p.lon !== undefined){
const la = parseFloat(p.lat),lo = parseFloat(p.lon);
if(!Number.isFinite(la)|| !Number.isFinite(lo))return;
}
const delIso = delMap[p.id]??ramDelMap[p.id];
if(delIso){
if(delIso === true)return;
const delMs = parseCircuitPinDateMs(delIso);
const pinMs = parseCircuitPinDateMs(p.updatedAt);
if(delMs <= 0 || pinMs <= delMs)return;
}
const pGrp = normFn(p.ownerGroup || 'กฟส.บึง')|| 'กฟส.บึง';
if(isAdmin){
if(adminSelGrp && pGrp !== adminSelGrp)return;
}else if(pGrp !== myGrp){
return;
}
const eqT = String(p.scadaNode?.t || '').trim().toUpperCase();
const isCb = eqT === 'CB' ||(eqT !== 'RC' && /\(\s*CB\b/i.test(rawName));
const isRc = !isCb &&(eqT === 'RC' || /\(\s*RC\b/i.test(rawName));
if(!isCb && !isRc)return;
const equipType = isCb?'CB':'RC';
const fd = String(p.scadaNode?.fd || '').trim();
const wiredScore =(Array.isArray(p.scadaLines)&& p.scadaLines.length > 0?4:0)+(fd?2:0)+(equipType === 'CB'?1:0);
const updMs = parseCircuitPinDateMs(p.updatedAt);
const dedupKey = rawName.toLowerCase();
const prev = byNameKey.get(dedupKey);
if(!prev){
byNameKey.set(dedupKey,{
name:rawName,
equipType,
fd,
groups:[pGrp],
wiredScore,
updMs,
pinId:p.id
});
}else{
if(!prev.groups.includes(pGrp))prev.groups.push(pGrp);
if(wiredScore > prev.wiredScore ||(wiredScore === prev.wiredScore && updMs > prev.updMs)){
prev.name = rawName;
prev.equipType = equipType;
if(fd)prev.fd = fd;
prev.wiredScore = wiredScore;
prev.updMs = updMs;
prev.pinId = p.id;
}else if(!prev.fd && fd){
prev.fd = fd;
}
}
});
const cbItems =[],rcItems =[];
byNameKey.forEach((entry)=>{
const fdClean = String(entry.fd || '').trim();
const showFd = Boolean(fdClean && fdClean.toUpperCase()!== entry.name.toUpperCase()&& !/^[-–—]+$/.test(fdClean));
const fdSuffix = showFd?` (${fdClean})`:'';
const grpSuffix = isGlobalAdminView && entry.groups.length > 0?` [${entry.groups.join(', ')}]`:'';
const opt ={
value:entry.name,
label:`■ ${entry.name}${fdSuffix}${grpSuffix}`,
equipType:entry.equipType,
fd:fdClean,
ownerGroup:entry.groups[0]|| myGrp,
pinId:entry.pinId
};
if(entry.equipType === 'CB')cbItems.push(opt);
else rcItems.push(opt);
});
const sortNaturally =(a,b)=> a.value.localeCompare(b.value,'th',{numeric:true,sensitivity:'base'});
cbItems.sort(sortNaturally);
rcItems.sort(sortNaturally);
const groups =[];
if(cbItems.length > 0){
groups.push({key:'CB',label:'■ เบรกเกอร์สถานีต้นทาง (CB)',options:cbItems});
}
if(rcItems.length > 0){
groups.push({key:'RC',label:'■ รีคลอสเซอร์ต้นทาง/กลางสาย (RC)',options:rcItems});
}
const prefix = system === '115kV'?'LINE ':'F';
const stdOpts =[];
for(let i = 1;i <= 15;i++){
stdOpts.push({value:`${prefix}${i}`,label:`${prefix}${i}`,equipType:'STD'});
}
groups.push({
key:'STD',
label:system === '115kV'?'⚡ สายส่งมาตรฐาน 115kV (LINE 1–15)':'⚡ วงจรมาตรฐาน (F1–F15)',
options:stdOpts
});
let selectedValue = '';
if(cleanPreserve && cleanPreserve !== '-'){
let matchedOptVal = '';
for(const g of groups){
const exact = g.options.find((o)=> o.value === cleanPreserve);
if(exact){matchedOptVal = exact.value;break;}
const ci = g.options.find((o)=> o.value.toLowerCase()=== cleanPreserve.toLowerCase());
if(ci && !matchedOptVal)matchedOptVal = ci.value;
}
if(!matchedOptVal){
for(const g of groups){
const fdMatch = g.options.find((o)=> o.fd && o.fd.toLowerCase()=== cleanPreserve.toLowerCase());
if(fdMatch){matchedOptVal = fdMatch.value;break;}
}
}
if(matchedOptVal){
selectedValue = matchedOptVal;
}else{
groups.unshift({
key:'CUSTOM',
label:'📌 วงจรที่ระบุไว้เดิม',
options:[{value:cleanPreserve,label:`📌 ${cleanPreserve}`,equipType:'CUSTOM'}]
});
selectedValue = cleanPreserve;
}
}
const totalEquipCount = cbItems.length + rcItems.length;
const placeholder = totalEquipCount > 0
?`-- เลือกวงจร CB / RC (${totalEquipCount} อุปกรณ์) --`
:'-- กรุณาเลือกวงจร --';
return{
placeholder,
groups,
cbCount:cbItems.length,
rcCount:rcItems.length,
totalEquipCount,
selectedValue
};
}
initBrowserEnhancements();
return{
OFFLINE_QUEUE_STORAGE_KEY,
TX_ALERTS_MAP_KEY,
PM_STORAGE_KEY,
THEME_PREF_STORAGE_KEY,
AUDIT_TRAIL_STORAGE_KEY,
EXPORT_LOCK_SHA256,
sha256HexSync,
verifyExportPasscode,
computeStormBackoffDelayMs,
hexToKmlColorAabbggrr,
lonLatToSlippyTile,
expandCenterRadiusToBounds,
computeSlippyTileCoordsForBounds,
buildOfflineMapTileUrls,
migrateAccountsToSha256,
extractCleanSerialFromBarcodeText,
evaluateTxLoadHealth,
getTodayIsoBkk,
normalizeCleanBranchGroupName,
buildPmPlanFromTxLoadRecord,
evaluateSheetsQuotaBannerState,
resolveNightThemeState,
canShowTechSecurityAuditButton,
canShowTechResetArchiveButton,
formatPmPrepStatusForLine,
summarizePmPrepStatusCounts,
formatFaultCircuitForLine,
normalizeFaultFormattedTextForLine,
buildCbRcCircuitDropdownModel
};
});
