(function(root){
'use strict';
const SCOPES =[
'https://www.googleapis.com/auth/script.projects',
'https://www.googleapis.com/auth/script.deployments'
];
const GCP_PROJECT_NUMBER = '1055129121431';
const GCP_PROJECT_ID = 'gen-lang-client-0544772012';
const FIREBASE_NAMED_APP = 'pea-gas-oauth';
const SAVED_NODES_STORAGE_KEY = 'elec_admin_gas_nodes_v1';
const LAST_MASTER_SHEET_STORAGE_KEY = 'elec_admin_last_master_sheet_v1';
const FALLBACK_FIREBASE_APPLET_CONFIG ={
projectId:'gen-lang-client-0544772012',
appId:'1:1055129121431:web:cbaf3a70ec2bb70202afd2',
apiKey:'AIzaSyAc7x-3IWantuoNw07uOV3qLqUTjzcQ63Q',
authDomain:'gen-lang-client-0544772012.firebaseapp.com',
storageBucket:'gen-lang-client-0544772012.firebasestorage.app',
messagingSenderId:'1055129121431',
measurementId:'',
oAuthClientId:'1055129121431-lkluultqjibn18dimpii38d80dsokbqb.apps.googleusercontent.com',
recaptchaSiteKey:''
};
const REQUIRED_CROSS_FILE_SYMBOLS =[
{name:'tryHandlePmPushPost',definedIn:'PushAlerts',usedIn:'Code'},
{name:'PM_PUSH_CRON_GUARD_KEY',definedIn:'PushAlerts',usedIn:'Code'},
{name:'proxyPostToRemoteNode_',definedIn:'Code',usedIn:'PushAlerts'},
{name:'reloadWorkerMasterRoutesThrottled_',definedIn:'Code',usedIn:'PushAlerts'},
{name:'getMasterGroupNodesRoutingMap_',definedIn:'Code',usedIn:'PushAlerts'},
{name:'getLocalHostSpreadsheet_',definedIn:'Code',usedIn:'PushAlerts'},
{name:'putLargeCache_',definedIn:'Code',usedIn:'PushAlerts'},
{name:'getLargeCache_',definedIn:'Code',usedIn:'PushAlerts'},
{name:'splitStringSafeUtf16_',definedIn:'Code',usedIn:'PushAlerts'},
{name:'normalizePeaGroupNameServer_',definedIn:'Code',usedIn:'PushAlerts'},
{name:'hasExistingLocalGroupData_',definedIn:'Code',usedIn:'PushAlerts'},
{name:'getStatePool_',definedIn:'Code',usedIn:'PushAlerts'},
{name:'verifyRequestAuth_',definedIn:'Code',usedIn:'PushAlerts'},
{name:'isWorkerNode_',definedIn:'Code',usedIn:'PushAlerts'},
{name:'getRemoteWorkerUrlForGroup_',definedIn:'Code',usedIn:'PushAlerts'},
{name:'isGroupHostedOnThisNode_',definedIn:'Code',usedIn:'PushAlerts'},
{name:'logSystemEvent_',definedIn:'Code',usedIn:'PushAlerts'}
];
const REQUIRED_CODE_ACTIONS =[
'getUsers','getJob','getPublicOutages','verifyPushReady',
'verifyLogin','verifyUserPassword','verifyPassword','invalidateAuthCache','changeOwnPassword','saveUsers','saveGroupNodes',
'patchDelta','saveJobs','resetCompletedJobs',
'resolveShortUrl','saveMeterState',
'listTxLoads','saveTxLoad','deleteTxLoad','uploadTxPdf','deleteTxPdf',
'uploadJobPhoto','deleteJobPhoto','getJobPhotoBase64','scanConsentCardOcr',
'getOutageRadioForSign','submitOutageRadioSignature',
'listDriveBackups','runDriveBackupNow','setupWeeklyBackup',
'saveGroupCallTurnConfig','getGroupCallTurnIceServers','reportGroupCallTurnUsage'
];
const REQUIRED_PUSH_ACTIONS =[
'pmPushRegister','pmPushUnregister','pmPushSyncSchedule','pmPushTest',
'notifyNewJobPush','notifyJobClosedPush'
];
const REQUIRED_MANIFEST_OAUTH_SCOPES =[
'https://www.googleapis.com/auth/spreadsheets',
'https://www.googleapis.com/auth/drive',
'https://www.googleapis.com/auth/script.external_request',
'https://www.googleapis.com/auth/script.scriptapp'
];
function normalizeAndMergeManifestJson(rawManifestJson,fallbackManifestJson){
let baseObj = null;
let hadValidExisting = false;
const rawTrim = String(rawManifestJson || '').trim();
if(rawTrim){
try{
const parsed = JSON.parse(rawTrim);
if(parsed && typeof parsed === 'object' && !Array.isArray(parsed)){
baseObj = parsed;
hadValidExisting = true;
}
}catch(e){}
}
if(!baseObj){
const fbTrim = String(fallbackManifestJson || '').trim();
if(fbTrim){
try{
const parsedFb = JSON.parse(fbTrim);
if(parsedFb && typeof parsedFb === 'object' && !Array.isArray(parsedFb)){
baseObj = parsedFb;
}
}catch(e){}
}
}
const merged = Object.assign({},baseObj ||{});
let updatedRuntime = false;
let updatedWebapp = false;
if(!merged.timeZone){
merged.timeZone = 'Asia/Bangkok';
}
if(!merged.dependencies || typeof merged.dependencies !== 'object' || Array.isArray(merged.dependencies)){
merged.dependencies ={};
}
const prevWebapp =(merged.webapp && typeof merged.webapp === 'object' && !Array.isArray(merged.webapp))
?merged.webapp
:null;
const validAccess = prevWebapp &&(prevWebapp.access === 'ANYONE_ANONYMOUS' || prevWebapp.access === 'ANYONE');
const validExecAs = prevWebapp && prevWebapp.executeAs === 'USER_DEPLOYING';
if(!validAccess || !validExecAs){
merged.webapp = Object.assign({},prevWebapp ||{},{
executeAs:'USER_DEPLOYING',
access:'ANYONE_ANONYMOUS'
});
updatedWebapp = true;
}
if(!merged.exceptionLogging){
merged.exceptionLogging = 'STACKDRIVER';
}
const existingScopes = Array.isArray(merged.oauthScopes)
?merged.oauthScopes.map((s)=> String(s || '').trim()).filter(Boolean)
:[];
const scopeSet = new Set(existingScopes);
const addedScopes =[];
REQUIRED_MANIFEST_OAUTH_SCOPES.forEach((reqScope)=>{
if(!scopeSet.has(reqScope)){
scopeSet.add(reqScope);
existingScopes.push(reqScope);
addedScopes.push(reqScope);
}
});
merged.oauthScopes = existingScopes;
if(merged.runtimeVersion !== 'V8'){
merged.runtimeVersion = 'V8';
updatedRuntime = true;
}
const manifestSource = JSON.stringify(merged,null,2)+ '\n';
const prevNormalized = hadValidExisting
?(JSON.stringify(baseObj,null,2)+ '\n')
:'';
const changed = !hadValidExisting || addedScopes.length > 0 || updatedWebapp || updatedRuntime || manifestSource !== prevNormalized;
return{
manifestSource,
hadValidExisting,
addedScopes,
updatedWebapp,
updatedRuntime,
changed
};
}
function extractAppsScriptId(rawInput){
const s = String(rawInput || '').trim();
if(!s){
return{ok:false,scriptId:'',error:'กรุณาวาง Script ID หรือลิงก์หน้าแก้ไขโปรเจกต์ Google Apps Script'};
}
if(/\/macros\/s\/AKfyc[A-Za-z0-9_-]+/i.test(s)|| /^AKfyc[A-Za-z0-9_-]{20,}$/.test(s)){
return{
ok:false,
scriptId:'',
error:'รหัสที่ขึ้นต้นด้วย AKfyc... คือ Deployment ID (ลิงก์ /exec) ไม่ใช่ Script ID — กรุณาเปิดหน้า Apps Script > การตั้งค่าโปรเจกต์ (⚙️) > คัดลอก "รหัสสคริปต์ (Script ID)" หรือวางลิงก์หน้าแก้ไข /home/projects/.../edit'
};
}
const urlMatch =
s.match(/\/projects\/([A-Za-z0-9_-]{20,90})(?:\/|$|[?#])/i)||
s.match(/\/d\/([A-Za-z0-9_-]{20,90})(?:\/|$|[?#])/i)||
s.match(/[?&]scriptId=([A-Za-z0-9_-]{20,90})(?:&|$)/i);
if(urlMatch){
return{ok:true,scriptId:urlMatch[1],error:''};
}
if(/^[A-Za-z0-9_-]{20,90}$/.test(s)){
return{ok:true,scriptId:s,error:''};
}
return{
ok:false,
scriptId:'',
error:'รูปแบบ Script ID ไม่ถูกต้อง (ต้องเป็นรหัสความยาว 20–90 ตัวอักษร หรือลิงก์ https://script.google.com/home/projects/<SCRIPT_ID>/edit)'
};
}
function extractSpreadsheetId(rawInput){
const s = String(rawInput || '').trim();
if(!s)return '';
const urlMatch = s.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{18,90})(?:\/|$|[?#])/i);
if(urlMatch)return urlMatch[1];
if(/^[A-Za-z0-9_-]{18,90}$/.test(s))return s;
return '';
}
function extractMasterSpreadsheetIdFromCodeGs(codeSource){
const src = String(codeSource || '');
const m = src.match(/const\s+MASTER_SPREADSHEET_ID\s*=\s*['"]([^'"]*)['"]\s*;/);
return m?String(m[1]|| '').trim():'';
}
function applyNodeConfigToCodeGs(codeSource,options){
const opts = options ||{};
const isWorker = Boolean(opts.isWorkerNode);
const sheetId = isWorker?extractSpreadsheetId(opts.masterSpreadsheetId):'';
if(isWorker && !sheetId){
throw new Error('โหมดโหนดย่อย (Worker Node) ต้องระบุ Spreadsheet ID หรือลิงก์ Google Sheets ของชีตหลัก (Master Node)');
}
const src = String(codeSource || '').replace(/\r\n/g,'\n');
const re = /const\s+MASTER_SPREADSHEET_ID\s*=\s*['"][^'"]*['"]\s*;/;
if(!re.test(src)){
throw new Error('ไม่พบบรรทัด const MASTER_SPREADSHEET_ID ในไฟล์ Code.gs');
}
return src.replace(re,`const MASTER_SPREADSHEET_ID = '${sheetId}';`);
}
function normalizeCodeForDiff(source,ignoreMasterSheetId){
let s = String(source || '').replace(/\r\n/g,'\n').trim();
if(ignoreMasterSheetId){
s = s.replace(/const\s+MASTER_SPREADSHEET_ID\s*=\s*['"][^'"]*['"]\s*;/,"const MASTER_SPREADSHEET_ID = '';");
}
return s;
}
function checkJsSyntax(source,label){
const src = String(source || '');
if(!src.trim()){
return{ok:false,error:`ไม่พบเนื้อหาไฟล์ ${label}`};
}
try{
new Function(src);
return{ok:true,error:''};
}catch(err){
return{ok:false,error:`${label}: ${String((err && err.message)|| err)}`};
}
}
function scanCopyPasteCorruptions(source,label){
const issues =[];
const lines = String(source || '').split(/\r?\n/);
for(let i = 0;i < lines.length;i++){
const ln = lines[i];
const noUrl = ln.replace(/https?:\/\//g,'HTTP_URL').replace(/\s+\/\/.*$/,'');
if(/(?:replace|match|split|test)\(\s*\/\//.test(noUrl)){
issues.push(`${label} บรรทัด ${i + 1}: พบรูปแบบ Regex แหว่ง (.replace(//...)) จากการคัดลอกผ่านแชท`);
}
if(/\/\^?[^/\n]*\|\s*1\.'\)/.test(ln)){
issues.push(`${label} บรรทัด ${i + 1}: พบรูปแบบ $1 แหว่งหายใน Regex normalizePeaGroupNameServer_`);
}
}
return issues;
}
function collectTopLevelIdentifiers(source){
const fns = new Set();
const consts = new Set();
const src = String(source || '');
const fnRe = /^function\s+([A-Za-z0-9_$]+)\s*\(/gm;
const constRe = /^(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=/gm;
let m;
while((m = fnRe.exec(src))!== null)fns.add(m[1]);
while((m = constRe.exec(src))!== null)consts.add(m[1]);
return{fns,consts};
}
function auditAppsScriptProject(input){
const codeGs = String((input && input.codeGs)|| '');
const pushAlertsGs = String((input && input.pushAlertsGs)|| '');
const manifestJson = String((input && input.manifestJson)|| '');
const canonicalCodeGs = String((input && input.canonicalCodeGs)|| '');
const canonicalPushGs = String((input && input.canonicalPushGs)|| '');
const errors =[];
const warnings =[];
const codeSyntax = checkJsSyntax(codeGs,'Code.gs');
const pushSyntax = checkJsSyntax(pushAlertsGs,'PushAlerts.gs');
if(!codeSyntax.ok)errors.push(codeSyntax.error);
if(!pushSyntax.ok)errors.push(pushSyntax.error);
scanCopyPasteCorruptions(codeGs,'Code.gs').forEach((msg)=> errors.push(msg));
scanCopyPasteCorruptions(pushAlertsGs,'PushAlerts.gs').forEach((msg)=> errors.push(msg));
let manifestScopesVerified = 0;
let missingManifestScopes = REQUIRED_MANIFEST_OAUTH_SCOPES.slice();
let manifestWebAppReady = false;
let manifestRuntimeV8 = false;
if(manifestJson.trim()){
try{
const mf = JSON.parse(manifestJson);
manifestRuntimeV8 = mf.runtimeVersion === 'V8';
if(mf.runtimeVersion && mf.runtimeVersion !== 'V8'){
warnings.push(`appsscript.json ตั้งค่า runtimeVersion เป็น "${mf.runtimeVersion}" (ระบบจะปรับเป็น "V8" ให้อัตโนมัติเมื่อกดอัปเดต)`);
}
const declaredScopes = Array.isArray(mf.oauthScopes)
?mf.oauthScopes.map((s)=> String(s || '').trim()).filter(Boolean)
:[];
const declaredSet = new Set(declaredScopes);
missingManifestScopes = REQUIRED_MANIFEST_OAUTH_SCOPES.filter((sc)=> !declaredSet.has(sc));
manifestScopesVerified = REQUIRED_MANIFEST_OAUTH_SCOPES.length - missingManifestScopes.length;
if(missingManifestScopes.length > 0){
const shortNames = missingManifestScopes.map((sc)=> sc.split('/').pop());
warnings.push(`appsscript.json ยังไม่ได้ระบุ oauthScopes ครบ 4 สิทธิ์ (ขาด: ${shortNames.join(', ')}) — กดปุ่ม "อัปเดตโค้ดต้นฉบับขึ้น Apps Script" เพื่อเติมสิทธิ์อัตโนมัติ ป้องกัน Error SpreadsheetApp.openById / UrlFetchApp`);
}
manifestWebAppReady = Boolean(
mf.webapp &&
mf.webapp.executeAs === 'USER_DEPLOYING' &&
(mf.webapp.access === 'ANYONE_ANONYMOUS' || mf.webapp.access === 'ANYONE')
);
if(!manifestWebAppReady){
warnings.push('appsscript.json ยังไม่ได้ตั้งค่า webapp (USER_DEPLOYING / ANYONE_ANONYMOUS) — ระบบจะเติมให้อัตโนมัติเมื่อกดอัปเดต');
}
}catch(e){
errors.push('appsscript.json: รูปแบบ JSON ไม่ถูกต้อง (' + String(e.message || e)+ ')');
}
}else{
warnings.push('ยังไม่มีไฟล์ Manifest (appsscript.json) ระบบจะสร้างพร้อมเติม oauthScopes ครบ 4 สิทธิ์ให้อัตโนมัติเมื่อกดอัปเดต');
}
const codeIds = collectTopLevelIdentifiers(codeGs);
const pushIds = collectTopLevelIdentifiers(pushAlertsGs);
const collisions =[];
pushIds.fns.forEach((n)=>{
if(codeIds.fns.has(n)|| codeIds.consts.has(n))collisions.push(n);
});
pushIds.consts.forEach((n)=>{
if(codeIds.consts.has(n)|| codeIds.fns.has(n))collisions.push(n);
});
if(collisions.length > 0){
errors.push('พบชื่อฟังก์ชัน/ตัวแปร Global ชนกันระหว่าง Code.gs และ PushAlerts.gs: ' + collisions.join(', '));
}
const missingCrossSymbols =[];
REQUIRED_CROSS_FILE_SYMBOLS.forEach((item)=>{
const defSet = item.definedIn === 'Code'?codeIds:pushIds;
const useSrc = item.usedIn === 'Code'?codeGs:pushAlertsGs;
const isDefined = defSet.fns.has(item.name)|| defSet.consts.has(item.name);
const isUsed = useSrc.indexOf(item.name)!== -1;
if(!isDefined){
missingCrossSymbols.push(`${item.name} (ไม่พบตัวประกาศใน ${item.definedIn}.gs)`);
}else if(!isUsed){
warnings.push(`${item.name} ประกาศไว้ใน ${item.definedIn}.gs แต่ไม่พบการอ้างอิงใน ${item.usedIn}.gs`);
}
});
if(missingCrossSymbols.length > 0){
errors.push('จุดเชื่อมข้ามไฟล์ขาดหาย: ' + missingCrossSymbols.join(', '));
}
const missingCodeActions = REQUIRED_CODE_ACTIONS.filter(
(act)=> codeGs.indexOf(`'${act}'`)=== -1 && codeGs.indexOf(`"${act}"`)=== -1
);
if(missingCodeActions.length > 0){
errors.push('Code.gs ขาด Action ที่หน้าเว็บเรียกใช้: ' + missingCodeActions.join(', '));
}
const missingPushActions = REQUIRED_PUSH_ACTIONS.filter(
(act)=> pushAlertsGs.indexOf(`'${act}'`)=== -1 && pushAlertsGs.indexOf(`"${act}"`)=== -1
);
if(missingPushActions.length > 0){
errors.push('PushAlerts.gs ขาด Web Push Action: ' + missingPushActions.join(', '));
}
const detectedMasterSheetId = extractMasterSpreadsheetIdFromCodeGs(codeGs);
const codeMatchesCanonical = canonicalCodeGs
?normalizeCodeForDiff(codeGs,true)=== normalizeCodeForDiff(canonicalCodeGs,true)
:null;
const pushMatchesCanonical = canonicalPushGs
?normalizeCodeForDiff(pushAlertsGs,false)=== normalizeCodeForDiff(canonicalPushGs,false)
:null;
return{
ok:errors.length === 0,
codeSyntaxOk:codeSyntax.ok,
pushSyntaxOk:pushSyntax.ok,
codeLines:codeGs?codeGs.split(/\r?\n/).length:0,
pushLines:pushAlertsGs?pushAlertsGs.split(/\r?\n/).length:0,
crossSymbolsVerified:REQUIRED_CROSS_FILE_SYMBOLS.length - missingCrossSymbols.length,
crossSymbolsTotal:REQUIRED_CROSS_FILE_SYMBOLS.length,
codeActionsVerified:REQUIRED_CODE_ACTIONS.length - missingCodeActions.length,
codeActionsTotal:REQUIRED_CODE_ACTIONS.length,
pushActionsVerified:REQUIRED_PUSH_ACTIONS.length - missingPushActions.length,
pushActionsTotal:REQUIRED_PUSH_ACTIONS.length,
detectedMasterSheetId,
detectedNodeRole:detectedMasterSheetId?'worker':'master',
codeMatchesCanonical,
pushMatchesCanonical,
manifestScopesVerified,
manifestScopesTotal:REQUIRED_MANIFEST_OAUTH_SCOPES.length,
missingManifestScopes,
manifestWebAppReady,
manifestRuntimeV8,
manifestComplete:missingManifestScopes.length === 0 && manifestWebAppReady && manifestRuntimeV8,
errors,
warnings
};
}
function inspectRemoteFilesMap(remoteFiles){
const list = Array.isArray(remoteFiles)?remoteFiles:[];
let codeFile = null;
let thaiDefaultCodeFile = null;
let pushFile = null;
let manifestFile = null;
const extraFiles =[];
list.forEach((f)=>{
if(!f || !f.name)return;
const name = String(f.name).trim();
const lower = name.toLowerCase();
if(name === 'appsscript' && f.type === 'JSON'){
manifestFile = f;
}else if(lower === 'code' && f.type === 'SERVER_JS'){
codeFile = f;
}else if(name === 'รหัส' && f.type === 'SERVER_JS'){
thaiDefaultCodeFile = f;
}else if(lower === 'pushalerts' && f.type === 'SERVER_JS'){
pushFile = f;
}else{
extraFiles.push(f);
}
});
const effectiveCodeFile = codeFile || thaiDefaultCodeFile;
const hasDuplicateThaiCodeFile = Boolean(codeFile && thaiDefaultCodeFile);
return{
effectiveCodeFile,
codeFile,
thaiDefaultCodeFile,
hasDuplicateThaiCodeFile,
pushFile,
manifestFile,
extraFiles
};
}
function isDisposableThaiBoilerplateOrDuplicate(thaiFile){
if(!thaiFile || thaiFile.name !== 'รหัส')return false;
const src = String(thaiFile.source || '').trim();
if(!src)return true;
if(/^function\s+myFunction\s*\(\s*\)\s*\{\s*\}$/.test(src))return true;
if(src.indexOf('MASTER_SPREADSHEET_ID')!== -1 || src.indexOf('function doPost')!== -1)return true;
return false;
}
function auditPartialAppsScriptBundle(input){
const codeGs = String((input && input.codeGs)|| '');
const pushAlertsGs = String((input && input.pushAlertsGs)|| '');
const manifestJson = String((input && input.manifestJson)|| '');
const hasCode = Boolean(codeGs.trim());
const hasPush = Boolean(pushAlertsGs.trim());
const hasExplicitManifest = Boolean(input && input.hasExplicitManifest);
if(hasCode && hasPush){
return Object.assign(
auditAppsScriptProject({
codeGs,
pushAlertsGs,
manifestJson,
canonicalCodeGs:codeGs,
canonicalPushGs:pushAlertsGs
}),
{partialBundle:false,hasCode:true,hasPush:true,hasExplicitManifest}
);
}
const errors =[];
const warnings =[];
let codeSyntaxOk = true;
let pushSyntaxOk = true;
let codeActionsVerified = 0;
let pushActionsVerified = 0;
let crossSymbolsVerified = 0;
let crossSymbolsTotal = 0;
if(!hasCode && !hasPush && !hasExplicitManifest){
errors.push('ไม่พบไฟล์ Code.gs, PushAlerts.gs หรือ appsscript.json');
}
if(hasCode){
const codeSyntax = checkJsSyntax(codeGs,'Code.gs');
codeSyntaxOk = codeSyntax.ok;
if(!codeSyntax.ok)errors.push(codeSyntax.error);
scanCopyPasteCorruptions(codeGs,'Code.gs').forEach((msg)=> errors.push(msg));
const missingCodeActions = REQUIRED_CODE_ACTIONS.filter(
(act)=> codeGs.indexOf(`'${act}'`)=== -1 && codeGs.indexOf(`"${act}"`)=== -1
);
codeActionsVerified = REQUIRED_CODE_ACTIONS.length - missingCodeActions.length;
if(missingCodeActions.length > 0){
errors.push('Code.gs ขาด Action ที่หน้าเว็บเรียกใช้: ' + missingCodeActions.join(', '));
}
const codeIds = collectTopLevelIdentifiers(codeGs);
const missingCodeDefs =[];
REQUIRED_CROSS_FILE_SYMBOLS.forEach((item)=>{
if(item.definedIn === 'Code'){
crossSymbolsTotal++;
if(codeIds.fns.has(item.name)|| codeIds.consts.has(item.name)){
crossSymbolsVerified++;
}else{
missingCodeDefs.push(`${item.name} (ไม่พบตัวประกาศใน Code.gs)`);
}
}else if(item.usedIn === 'Code'){
crossSymbolsTotal++;
if(codeGs.indexOf(item.name)!== -1){
crossSymbolsVerified++;
}else{
warnings.push(`${item.name} ไม่พบจุดอ้างอิงใน Code.gs`);
}
}
});
if(missingCodeDefs.length > 0){
errors.push('Code.gs ขาดฟังก์ชันเชื่อมข้ามไฟล์: ' + missingCodeDefs.join(', '));
}
}
if(hasPush){
const pushSyntax = checkJsSyntax(pushAlertsGs,'PushAlerts.gs');
pushSyntaxOk = pushSyntax.ok;
if(!pushSyntax.ok)errors.push(pushSyntax.error);
scanCopyPasteCorruptions(pushAlertsGs,'PushAlerts.gs').forEach((msg)=> errors.push(msg));
const missingPushActions = REQUIRED_PUSH_ACTIONS.filter(
(act)=> pushAlertsGs.indexOf(`'${act}'`)=== -1 && pushAlertsGs.indexOf(`"${act}"`)=== -1
);
pushActionsVerified = REQUIRED_PUSH_ACTIONS.length - missingPushActions.length;
if(missingPushActions.length > 0){
errors.push('PushAlerts.gs ขาด Web Push Action: ' + missingPushActions.join(', '));
}
const pushIds = collectTopLevelIdentifiers(pushAlertsGs);
const missingPushDefs =[];
REQUIRED_CROSS_FILE_SYMBOLS.forEach((item)=>{
if(item.definedIn === 'PushAlerts'){
crossSymbolsTotal++;
if(pushIds.fns.has(item.name)|| pushIds.consts.has(item.name)){
crossSymbolsVerified++;
}else{
missingPushDefs.push(`${item.name} (ไม่พบตัวประกาศใน PushAlerts.gs)`);
}
}else if(item.usedIn === 'PushAlerts'){
crossSymbolsTotal++;
if(pushAlertsGs.indexOf(item.name)!== -1){
crossSymbolsVerified++;
}else{
warnings.push(`${item.name} ไม่พบจุดอ้างอิงใน PushAlerts.gs`);
}
}
});
if(missingPushDefs.length > 0){
errors.push('PushAlerts.gs ขาดฟังก์ชันเชื่อมข้ามไฟล์: ' + missingPushDefs.join(', '));
}
}
let manifestScopesVerified = 0;
let missingManifestScopes = REQUIRED_MANIFEST_OAUTH_SCOPES.slice();
let manifestWebAppReady = false;
let manifestRuntimeV8 = false;
if(manifestJson.trim()){
try{
const mf = JSON.parse(manifestJson);
manifestRuntimeV8 = mf.runtimeVersion === 'V8';
const declaredScopes = Array.isArray(mf.oauthScopes)
?mf.oauthScopes.map((s)=> String(s || '').trim()).filter(Boolean)
:[];
const declaredSet = new Set(declaredScopes);
missingManifestScopes = REQUIRED_MANIFEST_OAUTH_SCOPES.filter((sc)=> !declaredSet.has(sc));
manifestScopesVerified = REQUIRED_MANIFEST_OAUTH_SCOPES.length - missingManifestScopes.length;
manifestWebAppReady = Boolean(
mf.webapp &&
mf.webapp.executeAs === 'USER_DEPLOYING' &&
(mf.webapp.access === 'ANYONE_ANONYMOUS' || mf.webapp.access === 'ANYONE')
);
}catch(e){
errors.push('appsscript.json: รูปแบบ JSON ไม่ถูกต้อง (' + String(e.message || e)+ ')');
}
}
const detectedMasterSheetId = hasCode?extractMasterSpreadsheetIdFromCodeGs(codeGs):'';
return{
ok:errors.length === 0,
partialBundle:true,
hasCode,
hasPush,
hasExplicitManifest,
codeSyntaxOk,
pushSyntaxOk,
codeLines:hasCode?codeGs.split(/\r?\n/).length:0,
pushLines:hasPush?pushAlertsGs.split(/\r?\n/).length:0,
crossSymbolsVerified,
crossSymbolsTotal:crossSymbolsTotal || REQUIRED_CROSS_FILE_SYMBOLS.length,
codeActionsVerified,
codeActionsTotal:hasCode?REQUIRED_CODE_ACTIONS.length:0,
pushActionsVerified,
pushActionsTotal:hasPush?REQUIRED_PUSH_ACTIONS.length:0,
detectedMasterSheetId,
detectedNodeRole:detectedMasterSheetId?'worker':'master',
codeMatchesCanonical:hasCode?true:null,
pushMatchesCanonical:hasPush?true:null,
manifestScopesVerified,
manifestScopesTotal:REQUIRED_MANIFEST_OAUTH_SCOPES.length,
missingManifestScopes,
manifestWebAppReady,
manifestRuntimeV8,
manifestComplete:missingManifestScopes.length === 0 && manifestWebAppReady && manifestRuntimeV8,
errors,
warnings
};
}
function resolveEffectiveUpdateScope(requestedScope,bundleState){
const b = bundleState ||{};
const hasCode = Boolean(b.codeGs && String(b.codeGs).trim());
const hasPush = Boolean(b.pushAlertsGs && String(b.pushAlertsGs).trim());
const hasExplicitManifest = Boolean(b.hasExplicitManifest);
const req = String(requestedScope || 'auto').trim().toLowerCase();
if(req === 'code_only'){
if(!hasCode){
return{ok:false,error:'ยังไม่ได้เลือกไฟล์ Code.gs ในหน่วยความจำ กรุณาเลือกไฟล์ Code.gs หรือ .ZIP ก่อนอัปเดตเฉพาะ Code.gs'};
}
return{
ok:true,
scope:'code_only',
updateCode:true,
updatePush:false,
updateManifestOnly:false,
preferLocalManifest:false
};
}
if(req === 'push_only'){
if(!hasPush){
return{ok:false,error:'ยังไม่ได้เลือกไฟล์ PushAlerts.gs ในหน่วยความจำ กรุณาเลือกไฟล์ PushAlerts.gs หรือ .ZIP ก่อนอัปเดตเฉพาะ PushAlerts.gs'};
}
return{
ok:true,
scope:'push_only',
updateCode:false,
updatePush:true,
updateManifestOnly:false,
preferLocalManifest:false
};
}
if(req === 'manifest_only'){
if(!hasExplicitManifest && !hasCode && !hasPush){
return{ok:false,error:'กรุณาเลือกไฟล์ appsscript.json หรือ .ZIP จากเครื่องแอดมินก่อนอัปเดต'};
}
return{
ok:true,
scope:'manifest_only',
updateCode:false,
updatePush:false,
updateManifestOnly:true,
preferLocalManifest:hasExplicitManifest
};
}
if(req === 'all'){
if(!hasCode || !hasPush){
return{ok:false,error:'โหมดอัปเดตครบทุกไฟล์ต้องโหลดทั้ง Code.gs และ PushAlerts.gs ในหน่วยความจำ'};
}
return{
ok:true,
scope:'all',
updateCode:true,
updatePush:true,
updateManifestOnly:false,
preferLocalManifest:hasExplicitManifest
};
}
if(hasCode && hasPush){
return{
ok:true,
scope:'all',
updateCode:true,
updatePush:true,
updateManifestOnly:false,
preferLocalManifest:hasExplicitManifest
};
}
if(hasCode){
return{
ok:true,
scope:'code_only',
updateCode:true,
updatePush:false,
updateManifestOnly:false,
preferLocalManifest:hasExplicitManifest
};
}
if(hasPush){
return{
ok:true,
scope:'push_only',
updateCode:false,
updatePush:true,
updateManifestOnly:false,
preferLocalManifest:hasExplicitManifest
};
}
if(hasExplicitManifest){
return{
ok:true,
scope:'manifest_only',
updateCode:false,
updatePush:false,
updateManifestOnly:true,
preferLocalManifest:true
};
}
return{
ok:false,
error:'กรุณาเลือกไฟล์ .ZIP หรือไฟล์เดี่ยว (Code.gs, PushAlerts.gs หรือ appsscript.json) จากเครื่องแอดมินก่อนดำเนินการ'
};
}
function buildUpdatedProjectFilesPayload(remoteFiles,options){
const opts = options ||{};
const inspected = inspectRemoteFilesMap(remoteFiles);
const updateCode = typeof opts.updateCode === 'boolean'
?opts.updateCode
:Boolean(opts.codeGs && String(opts.codeGs).trim());
const updatePush = typeof opts.updatePush === 'boolean'
?opts.updatePush
:Boolean(opts.pushAlertsGs && String(opts.pushAlertsGs).trim());
const updateManifestOnly = Boolean(opts.updateManifestOnly);
const preferLocalManifest = Boolean(opts.preferLocalManifest);
const existingManifestRaw =(inspected.manifestFile && String(inspected.manifestFile.source || '').trim())
?inspected.manifestFile.source
:'';
const autoSyncManifest = opts.autoSyncManifest !== false;
let manifestSource = '';
let manifestMergeInfo ={
hadValidExisting:Boolean(existingManifestRaw),
addedScopes:[],
updatedWebapp:false,
updatedRuntime:false,
changed:false
};
const explicitLocalManifest = String(opts.explicitManifestJson || '').trim();
if(updateManifestOnly ||(preferLocalManifest && explicitLocalManifest)){
const baseForExplicit = explicitLocalManifest || existingManifestRaw || opts.defaultManifestJson;
const mergedRes = normalizeAndMergeManifestJson(baseForExplicit,existingManifestRaw || opts.defaultManifestJson);
manifestSource = mergedRes.manifestSource;
let prevNormalized = '';
if(existingManifestRaw){
try{
prevNormalized = JSON.stringify(JSON.parse(existingManifestRaw),null,2)+ '\n';
}catch(e){
prevNormalized = existingManifestRaw;
}
}
manifestMergeInfo ={
hadValidExisting:Boolean(existingManifestRaw),
addedScopes:mergedRes.addedScopes,
updatedWebapp:mergedRes.updatedWebapp,
updatedRuntime:mergedRes.updatedRuntime,
changed:!existingManifestRaw || manifestSource !== prevNormalized
};
}else if(autoSyncManifest || !existingManifestRaw){
const mergedRes = normalizeAndMergeManifestJson(existingManifestRaw,opts.defaultManifestJson);
manifestSource = mergedRes.manifestSource;
manifestMergeInfo ={
hadValidExisting:mergedRes.hadValidExisting,
addedScopes:mergedRes.addedScopes,
updatedWebapp:mergedRes.updatedWebapp,
updatedRuntime:mergedRes.updatedRuntime,
changed:mergedRes.changed
};
}else{
manifestSource = existingManifestRaw;
}
let codeFileEntry = null;
if(updateCode){
codeFileEntry ={name:'Code',type:'SERVER_JS',source:String(opts.codeGs || '')};
}else{
const remoteCode = inspected.effectiveCodeFile;
if(!remoteCode || !String(remoteCode.source || '').trim()){
throw new Error('ไม่พบไฟล์ Code.gs เดิมบนโปรเจกต์ปลายทาง — สำหรับโหนดใหม่ที่ยังไม่มีโค้ด กรุณาเลือกอัปเดตทั้ง Code.gs และ PushAlerts.gs พร้อมกันในครั้งแรก');
}
codeFileEntry ={
name:inspected.codeFile?'Code':String(remoteCode.name || 'Code'),
type:'SERVER_JS',
source:String(remoteCode.source || '')
};
}
let pushFileEntry = null;
if(updatePush){
pushFileEntry ={name:'PushAlerts',type:'SERVER_JS',source:String(opts.pushAlertsGs || '')};
}else{
const remotePush = inspected.pushFile;
if(!remotePush || !String(remotePush.source || '').trim()){
throw new Error('ไม่พบไฟล์ PushAlerts.gs เดิมบนโปรเจกต์ปลายทาง — สำหรับโหนดใหม่ที่ยังไม่มีไฟล์นี้ กรุณาเลือกอัปเดตทั้ง Code.gs และ PushAlerts.gs พร้อมกันในครั้งแรก');
}
pushFileEntry ={
name:'PushAlerts',
type:'SERVER_JS',
source:String(remotePush.source || '')
};
}
const outFiles =[
{name:'appsscript',type:'JSON',source:manifestSource},
codeFileEntry,
pushFileEntry
];
const consolidatedThaiCode = Boolean(
updateCode &&
inspected.thaiDefaultCodeFile &&
isDisposableThaiBoilerplateOrDuplicate(inspected.thaiDefaultCodeFile)
);
if(opts.preserveExtraFiles !== false){
if(inspected.thaiDefaultCodeFile && !consolidatedThaiCode && codeFileEntry.name !== inspected.thaiDefaultCodeFile.name){
outFiles.push({
name:inspected.thaiDefaultCodeFile.name,
type:inspected.thaiDefaultCodeFile.type,
source:inspected.thaiDefaultCodeFile.source
});
}
inspected.extraFiles.forEach((ef)=>{
outFiles.push({
name:ef.name,
type:ef.type,
source:ef.source
});
});
}
const updatedCoreNames =[];
const preservedCoreNames =[];
if(updateCode)updatedCoreNames.push('Code.gs');
else preservedCoreNames.push(`${codeFileEntry.name}.gs`);
if(updatePush)updatedCoreNames.push('PushAlerts.gs');
else preservedCoreNames.push('PushAlerts.gs');
if(updateManifestOnly || manifestMergeInfo.changed){
updatedCoreNames.push('appsscript.json');
}else if(existingManifestRaw){
preservedCoreNames.push('appsscript.json');
}
return{
files:outFiles,
updateCode,
updatePush,
updateManifestOnly,
updatedCoreNames,
preservedCoreNames,
effectiveCodeGs:codeFileEntry.source,
effectivePushAlertsGs:pushFileEntry.source,
effectiveManifestJson:manifestSource,
consolidatedThaiCode,
manifestChanged:manifestMergeInfo.changed,
manifestAddedScopes:manifestMergeInfo.addedScopes,
manifestUpdatedWebapp:manifestMergeInfo.updatedWebapp,
preservedExtraNames:outFiles
.filter((f)=> !['appsscript',codeFileEntry.name,'PushAlerts'].includes(f.name))
.map((f)=> `${f.name}${f.type === 'SERVER_JS'?'.gs':(f.type === 'HTML'?'.html':'.json')}`)
};
}
function classifyAppsScriptApiError(httpStatus,rawBodyText){
const txt = String(rawBodyText || '');
let apiMsg = txt;
try{
const parsed = JSON.parse(txt);
if(parsed && parsed.error && parsed.error.message){
apiMsg = parsed.error.message;
}
}catch(e){}
if(httpStatus === 401){
return{
code:'AUTH_EXPIRED',
title:'เซสชัน Google หมดอายุ',
detail:'กรุณากดปุ่ม "Sign in with Google" เพื่อยืนยันสิทธิ์ใหม่อีกครั้ง',
needsReauth:true
};
}
if(httpStatus === 403 && /User has not enabled the Apps Script API|usersettings/i.test(apiMsg)){
return{
code:'USER_SETTINGS_API_OFF',
title:'ยังไม่ได้เปิดสวิตช์ Google Apps Script API ในบัญชีนี้',
detail:'กรุณาเปิดหน้า https://script.google.com/home/usersettings แล้วสลับสวิตช์ "Google Apps Script API" เป็น "เปิด (ON)" จากนั้นกดลองใหม่อีกครั้ง',
needsUserSettingsSwitch:true
};
}
if(httpStatus === 403){
return{
code:'GCP_PROJECT_OR_PERMISSION',
title:'Google ปฏิเสธสิทธิ์เข้าถึงโปรเจกต์ Apps Script นี้ (403)',
detail:`ตรวจสอบ 3 ข้อ: (1) เปิดสวิตช์ที่ script.google.com/home/usersettings เป็น ON แล้ว (2) บัญชี Google ที่ล็อกอินต้องเป็นเจ้าของหรือมีสิทธิ์แก้ไขไฟล์ Apps Script นี้ (3) ในหน้า Apps Script > การตั้งค่าโปรเจกต์ (⚙️) > โปรเจกต์ Google Cloud Platform (GCP) ให้กด "เปลี่ยนโปรเจกต์" แล้วใส่หมายเลขโปรเจกต์ ${GCP_PROJECT_NUMBER} (และเปิดใช้งาน Apps Script API ใน GCP Project ${GCP_PROJECT_ID})`,
needsGcpLinkHelp:true
};
}
if(httpStatus === 400){
return{
code:'INVALID_SCRIPT_ID_OR_PAYLOAD',
title:'รหัสสคริปต์ (Script ID) หรือข้อมูลคำขอไม่ถูกต้อง (400)',
detail:'กรุณาตรวจสอบว่าคัดลอก "รหัสสคริปต์ (Script ID)" จากหน้าตั้งค่าโปรเจกต์ Apps Script (⚙️) มาครบทุกตัวอักษร (ระวังตัว l เล็ก กับ I ใหญ่ และระวังอย่าเผลอวาง Spreadsheet ID ของ Google Sheets)'
};
}
if(httpStatus === 404){
return{
code:'SCRIPT_NOT_FOUND',
title:'ไม่พบโปรเจกต์ Apps Script ตาม Script ID ที่ระบุ (404)',
detail:'กรุณาตรวจสอบว่าคัดลอก "รหัสสคริปต์ (Script ID)" จากเมนูการตั้งค่าโปรเจกต์ (⚙️) ถูกต้อง และล็อกอินตรงบัญชี Gmail ที่เป็นเจ้าของโหนดนั้น'
};
}
return{
code:'API_ERROR_' + httpStatus,
title:`Google Apps Script API แจ้งข้อผิดพลาด (${httpStatus})`,
detail:apiMsg || 'ไม่สามารถติดต่อ Google Apps Script API ได้ในขณะนี้'
};
}
function validateAndBuildNodeProfile(form,existingNodes,lastKnownMasterSheetId,ownerEmail){
const safeForm = form ||{};
const parsed = extractAppsScriptId(safeForm.rawScriptInput);
if(!parsed.ok){
return{
ok:false,
error:parsed.error,
focusId:'peaGasScriptIdInput'
};
}
const nodes = Array.isArray(existingNodes)?existingNodes.slice():[];
const exIdx = nodes.findIndex((n)=> n && n.scriptId === parsed.scriptId);
const prev = exIdx >= 0?nodes[exIdx]:null;
const isWorker = Boolean(safeForm.isWorkerNode);
let cleanSheetId = '';
let autoFilledSheetId = '';
if(isWorker){
const rawSheet = String(safeForm.rawMasterSheet || '').trim();
if(rawSheet){
cleanSheetId = extractSpreadsheetId(rawSheet);
if(!cleanSheetId){
return{
ok:false,
error:'รูปแบบ Spreadsheet ID หรือลิงก์ Google Sheets ของชีตหลักไม่ถูกต้อง',
focusId:'peaGasMasterSheetInput'
};
}
}else{
const fromPrev = prev && prev.masterSpreadsheetId?extractSpreadsheetId(prev.masterSpreadsheetId):'';
const fromLast = extractSpreadsheetId(lastKnownMasterSheetId || '');
const anyWorker = nodes.find((n)=> n && n.isWorkerNode && extractSpreadsheetId(n.masterSpreadsheetId));
const fromAnyWorker = anyWorker?extractSpreadsheetId(anyWorker.masterSpreadsheetId):'';
cleanSheetId = fromPrev || fromLast || fromAnyWorker || '';
if(cleanSheetId){
autoFilledSheetId = cleanSheetId;
}
}
}
const rawLabel = String(safeForm.nodeLabel || '').trim().slice(0,60);
const label = rawLabel
||(prev && prev.label)
||(isWorker?'Worker Node (สาขาย่อย)':'Master Node (ชีตหลัก)');
const cleanEmail = String(ownerEmail ||(prev && prev.ownerEmail)|| '').trim().slice(0,80);
const cleanWebAppUrl = String(safeForm.webAppUrl ||(prev && prev.webAppUrl)|| '').split('?')[0].trim();
const record ={
label,
scriptId:parsed.scriptId,
isWorkerNode:isWorker,
masterSpreadsheetId:isWorker?cleanSheetId:'',
ownerEmail:cleanEmail,
webAppUrl:cleanWebAppUrl
};
if(exIdx >= 0){
nodes[exIdx]= record;
}else{
nodes.unshift(record);
}
return{
ok:true,
record,
updatedExisting:exIdx >= 0,
nodes,
autoFilledSheetId,
missingWorkerSheetHint:isWorker && !cleanSheetId
};
}
const DEPLOY_MODE_AUTO_LATEST = '__AUTO_LATEST__';
const DEPLOY_MODE_HEAD_ONLY = '__HEAD_ONLY__';
function extractDeploymentIdFromWebAppUrl(urlStr){
const m = String(urlStr || '').trim().match(/\/macros\/s\/(AKfyc[A-Za-z0-9_-]{18,})(?:\/|$|[?#])/i);
return m?m[1]:'';
}
function isEligibleWebAppDeployment(d){
if(!d || !d.deploymentId)return false;
const ver = Number(d.deploymentConfig && d.deploymentConfig.versionNumber);
if(!ver || ver <= 0)return false;
const eps = Array.isArray(d.entryPoints)?d.entryPoints:[];
if(eps.length > 0){
return eps.some((ep)=> Boolean(ep && ep.entryPointType === 'WEB_APP'));
}
return /^AKfyc[A-Za-z0-9_-]{18,}$/.test(String(d.deploymentId));
}
function selectLatestWebAppDeployment(deployments,preferredLiveUrl = ''){
const list = Array.isArray(deployments)?deployments:[];
const preferredDepId = extractDeploymentIdFromWebAppUrl(preferredLiveUrl);
if(preferredDepId){
const exactLive = list.find((d)=> isEligibleWebAppDeployment(d)&& String(d.deploymentId)=== preferredDepId);
if(exactLive)return exactLive;
}
let bestDep = null;
let bestVer = -1;
list.forEach((d)=>{
if(!isEligibleWebAppDeployment(d))return;
const ver = Number(d.deploymentConfig && d.deploymentConfig.versionNumber);
if(ver >= bestVer){
bestVer = ver;
bestDep = d;
}
});
return bestDep;
}
function resolveTargetDeploymentForPush(requestedDeploymentId,deployments,preferredLiveUrl = ''){
const req = String(requestedDeploymentId || '').trim();
if(req === DEPLOY_MODE_HEAD_ONLY){
return '';
}
const list = Array.isArray(deployments)?deployments:[];
if(req && req !== DEPLOY_MODE_AUTO_LATEST){
const exact = list.find((d)=> isEligibleWebAppDeployment(d)&& d.deploymentId === req);
if(exact)return String(exact.deploymentId);
}
const best = selectLatestWebAppDeployment(list,preferredLiveUrl);
return best && best.deploymentId?String(best.deploymentId):'';
}
function extractLatestWebAppUrlFromDeployments(deployments){
const list = Array.isArray(deployments)?deployments:[];
let bestUrl = '';
let bestVer = -1;
list.forEach((d)=>{
if(!d || !d.deploymentId)return;
const ver = Number(d.deploymentConfig && d.deploymentConfig.versionNumber);
if(!ver || ver < 0)return;
let foundUrl = '';
(Array.isArray(d.entryPoints)?d.entryPoints:[]).forEach((ep)=>{
if(ep && ep.entryPointType === 'WEB_APP' && ep.webApp && ep.webApp.url){
const u = String(ep.webApp.url).split('?')[0].trim();
if(/\/exec$/i.test(u))foundUrl = u;
}
});
if(!foundUrl && /^AKfyc[A-Za-z0-9_-]{18,}$/.test(String(d.deploymentId))){
foundUrl = `https://script.google.com/macros/s/${d.deploymentId}/exec`;
}
if(foundUrl && ver >= bestVer){
bestVer = ver;
bestUrl = foundUrl;
}
});
return bestUrl;
}
const DEFAULT_CANONICAL_MANIFEST_JSON = JSON.stringify({
timeZone:'Asia/Bangkok',
dependencies:{},
webapp:{
executeAs:'USER_DEPLOYING',
access:'ANYONE_ANONYMOUS'
},
exceptionLogging:'STACKDRIVER',
oauthScopes:REQUIRED_MANIFEST_OAUTH_SCOPES,
runtimeVersion:'V8'
},null,2);
const MAX_LOCAL_BUNDLE_ENTRY_BYTES = 8 * 1024 * 1024;
function classifyLocalAppsScriptFileEntry(entryPath,textContent){
const cleanPath = String(entryPath || '').replace(/\\/g,'/').trim();
const baseName = cleanPath.split('/').pop()|| '';
const lowerBase = baseName.toLowerCase();
if(/^(?:code(?:\s*\(\d+\))?\.gs|รหัส(?:\s*\(\d+\))?\.gs)$/i.test(baseName)){
return 'codeGs';
}
if(/^pushalerts(?:\s*\(\d+\))?\.gs$/i.test(baseName)){
return 'pushAlertsGs';
}
if(/^appsscript(?:\s*\(\d+\))?\.json$/i.test(baseName)){
return 'manifestJson';
}
const sample = String(textContent || '');
if(lowerBase.endsWith('.json')&& /"oauthScopes"|"runtimeVersion"|"webapp"/.test(sample)){
return 'manifestJson';
}
if(/\.(?:gs|js|txt)$/i.test(lowerBase)){
if(/function\s+tryHandlePmPushPost\b/.test(sample)&& /PM_PUSH_CRON_GUARD_KEY/.test(sample)){
return 'pushAlertsGs';
}
if(/const\s+MASTER_SPREADSHEET_ID\s*=/.test(sample)&& /function\s+doPost\b/.test(sample)){
return 'codeGs';
}
}
return '';
}
async function inflateRawZipEntryBytes(rawCompBytes){
if(typeof DecompressionStream !== 'undefined' && typeof Response !== 'undefined'){
const ds = new DecompressionStream('deflate-raw');
const writer = ds.writable.getWriter();
writer.write(rawCompBytes);
writer.close();
const ab = await new Response(ds.readable).arrayBuffer();
return new Uint8Array(ab);
}
if(typeof require === 'function'){
const zlib = require('zlib');
return new Uint8Array(zlib.inflateRawSync(rawCompBytes));
}
throw new Error('เบราว์เซอร์นี้ไม่รองรับการแตกไฟล์ .ZIP อัตโนมัติ กรุณาแตกไฟล์แล้วเลือก Code.gs และ PushAlerts.gs โดยตรง');
}
async function extractAppsScriptBundleFromZipBytes(zipBufferOrUint8){
const zipU8 = zipBufferOrUint8 instanceof Uint8Array
?zipBufferOrUint8
:new Uint8Array(zipBufferOrUint8 || 0);
if(zipU8.byteLength < 22){
throw new Error('ไฟล์ .ZIP ไม่ถูกต้องหรือมีขนาดเล็กผิดปกติ');
}
const dv = new DataView(zipU8.buffer,zipU8.byteOffset,zipU8.byteLength);
const maxCommentScan = Math.max(0,zipU8.byteLength - 65558);
let eocdOffset = -1;
for(let i = zipU8.byteLength - 22;i >= maxCommentScan;i--){
if(dv.getUint32(i,true)=== 0x06054b50){
eocdOffset = i;
break;
}
}
if(eocdOffset < 0){
throw new Error('ไม่พบโครงสร้างไฟล์ .ZIP มาตรฐาน (กรุณาเลือกไฟล์ .ZIP หรือไฟล์ .gs แท้)');
}
const totalEntries = dv.getUint16(eocdOffset + 10,true);
const cdOffset = dv.getUint32(eocdOffset + 16,true);
const decoder = new TextDecoder('utf-8');
const namedEntries =[];
let ptr = cdOffset;
for(let i = 0;i < totalEntries && ptr + 46 <= zipU8.byteLength;i++){
if(dv.getUint32(ptr,true)!== 0x02014b50){
throw new Error('โครงสร้างสารบัญไฟล์ .ZIP เสียหาย');
}
const method = dv.getUint16(ptr + 10,true);
const compSize = dv.getUint32(ptr + 20,true);
const uncompSize = dv.getUint32(ptr + 24,true);
const nameLen = dv.getUint16(ptr + 28,true);
const extraLen = dv.getUint16(ptr + 30,true);
const commentLen = dv.getUint16(ptr + 32,true);
const localHdrOffset = dv.getUint32(ptr + 42,true);
const entryName = decoder.decode(zipU8.subarray(ptr + 46,ptr + 46 + nameLen));
ptr += 46 + nameLen + extraLen + commentLen;
if(/\/$/.test(entryName))continue;
const quickBase =(entryName.replace(/\\/g,'/').split('/').pop()|| '').toLowerCase();
if(!/\.(?:gs|json)$/i.test(quickBase))continue;
if(uncompSize > MAX_LOCAL_BUNDLE_ENTRY_BYTES || compSize > MAX_LOCAL_BUNDLE_ENTRY_BYTES){
throw new Error(`ไฟล์ ${entryName} ใน .ZIP มีขนาดใหญ่เกินเพดานความปลอดภัย`);
}
if(localHdrOffset + 30 > zipU8.byteLength || dv.getUint32(localHdrOffset,true)!== 0x04034b50){
throw new Error(`ส่วนหัวของไฟล์ ${entryName} ใน .ZIP ไม่ถูกต้อง`);
}
const localNameLen = dv.getUint16(localHdrOffset + 26,true);
const localExtraLen = dv.getUint16(localHdrOffset + 28,true);
const dataStart = localHdrOffset + 30 + localNameLen + localExtraLen;
if(dataStart + compSize > zipU8.byteLength){
throw new Error(`ข้อมูลไฟล์ ${entryName} ใน .ZIP ไม่สมบูรณ์`);
}
const rawComp = zipU8.subarray(dataStart,dataStart + compSize);
let dataU8;
if(method === 0){
dataU8 = rawComp;
}else if(method === 8){
dataU8 = await inflateRawZipEntryBytes(rawComp);
}else{
throw new Error(`ไม่รองรับวิธีบีบอัด (Method ${method}) ของไฟล์ ${entryName}`);
}
if(dataU8.byteLength > MAX_LOCAL_BUNDLE_ENTRY_BYTES){
throw new Error(`ไฟล์ ${entryName} หลังแตกไฟล์มีขนาดใหญ่เกินกำหนด`);
}
const text = decoder.decode(dataU8).replace(/^\uFEFF/,'');
namedEntries.push({name:entryName,text});
}
return assembleLocalAppsScriptBundle(namedEntries,null);
}
function assembleLocalAppsScriptBundle(namedEntries,prevBundle){
const base = prevBundle && typeof prevBundle === 'object'?prevBundle:{};
let codeGs = String(base.codeGs || '');
let pushAlertsGs = String(base.pushAlertsGs || '');
let manifestJson = String(base.manifestJson || '');
let hasExplicitManifest = Boolean(base.hasExplicitManifest);
const matchedNames =[];
(Array.isArray(namedEntries)?namedEntries:[]).forEach((item)=>{
if(!item || typeof item.text !== 'string')return;
const cleanedText = item.text.replace(/^\uFEFF/,'');
const kind = classifyLocalAppsScriptFileEntry(item.name,cleanedText);
if(kind === 'codeGs'){
codeGs = cleanedText;
matchedNames.push('Code.gs');
}else if(kind === 'pushAlertsGs'){
pushAlertsGs = cleanedText;
matchedNames.push('PushAlerts.gs');
}else if(kind === 'manifestJson'){
manifestJson = cleanedText;
hasExplicitManifest = true;
matchedNames.push('appsscript.json');
}
});
if(!manifestJson.trim()){
manifestJson = DEFAULT_CANONICAL_MANIFEST_JSON;
}
const hasCode = Boolean(codeGs.trim());
const hasPush = Boolean(pushAlertsGs.trim());
const complete = hasCode && hasPush;
const readyToSync = hasCode || hasPush || hasExplicitManifest;
const audit = readyToSync
?(complete
?auditAppsScriptProject({
codeGs,
pushAlertsGs,
manifestJson,
canonicalCodeGs:codeGs,
canonicalPushGs:pushAlertsGs
})
:auditPartialAppsScriptBundle({
codeGs,
pushAlertsGs,
manifestJson,
hasCode,
hasPush,
hasExplicitManifest
}))
:null;
return{
ok:matchedNames.length > 0,
complete,
readyToSync,
hasCode,
hasPush,
hasExplicitManifest,
codeGs,
pushAlertsGs,
manifestJson,
matchedNames:Array.from(new Set(matchedNames)),
audit
};
}
const exportedApi ={
SCOPES,
REQUIRED_MANIFEST_OAUTH_SCOPES,
DEFAULT_CANONICAL_MANIFEST_JSON,
GCP_PROJECT_NUMBER,
GCP_PROJECT_ID,
extractAppsScriptId,
extractSpreadsheetId,
extractMasterSpreadsheetIdFromCodeGs,
applyNodeConfigToCodeGs,
normalizeAndMergeManifestJson,
checkJsSyntax,
scanCopyPasteCorruptions,
auditAppsScriptProject,
auditPartialAppsScriptBundle,
resolveEffectiveUpdateScope,
inspectRemoteFilesMap,
buildUpdatedProjectFilesPayload,
classifyAppsScriptApiError,
validateAndBuildNodeProfile,
DEPLOY_MODE_AUTO_LATEST,
DEPLOY_MODE_HEAD_ONLY,
selectLatestWebAppDeployment,
resolveTargetDeploymentForPush,
extractLatestWebAppUrlFromDeployments,
classifyLocalAppsScriptFileEntry,
assembleLocalAppsScriptBundle,
extractAppsScriptBundleFromZipBytes
};
root.PeaAppsScriptSync = exportedApi;
if(typeof window === 'undefined' || typeof document === 'undefined'){
return;
}
let firebaseAuthInstance = null;
let firebaseAuthMod = null;
let googleProvider = null;
let authListenerAttached = false;
let isSigningIn = false;
let cachedAccessToken = null;
let currentGoogleUserEmail = '';
let canonicalBundle ={
loaded:false,
complete:false,
loading:false,
codeGs:'',
pushAlertsGs:'',
manifestJson:DEFAULT_CANONICAL_MANIFEST_JSON,
hasExplicitManifest:false,
sourceLabel:'',
audit:null,
loadError:''
};
let appendNextLocalFilePick = false;
let remoteInspectionState ={
scriptId:'',
projectTitle:'',
rawFiles:null,
deployments:[],
audit:null,
pulledAtIso:''
};
let pendingPushPlan = null;
let isApiBusy = false;
function escHtml(str){
return String(str??'')
.replace(/&/g,'&amp;')
.replace(/</g,'&lt;')
.replace(/>/g,'&gt;')
.replace(/"/g,'&quot;')
.replace(/'/g,'&#39;');
}
function notifyToast(msg){
if(typeof window.showToast === 'function')window.showToast(msg);
}
function isCurrentAdminUser(){
const Core = window.PeaCore;
const logged =(Core?Core.rawStorageGet('elec_app_logged_in'):localStorage.getItem('elec_app_logged_in'))=== 'true';
const rawRole = String((Core?Core.rawStorageGet('elec_app_current_role'):localStorage.getItem('elec_app_current_role'))|| '');
const role = rawRole.split('::')[0].trim().toLowerCase();
return logged && role === 'admin';
}
function canAccessAppsScriptStudio(){
return isCurrentAdminUser();
}
function loadSavedNodesList(){
try{
const raw = localStorage.getItem(SAVED_NODES_STORAGE_KEY);
const arr = JSON.parse(raw || '[]');
if(!Array.isArray(arr))return[];
return arr
.filter((it)=> it && typeof it === 'object' && it.scriptId)
.map((it)=>({
label:String(it.label || 'โหนด Apps Script').trim().slice(0,60),
scriptId:String(it.scriptId || '').trim(),
isWorkerNode:Boolean(it.isWorkerNode),
masterSpreadsheetId:String(it.masterSpreadsheetId || '').trim(),
ownerEmail:String(it.ownerEmail || '').trim().slice(0,80),
webAppUrl:String(it.webAppUrl || '').split('?')[0].trim()
}));
}catch(e){
return[];
}
}
function persistSavedNodesList(list){
try{
const safeList =(Array.isArray(list)?list:[]).slice(0,45).map((it)=>({
label:String(it.label || '').trim().slice(0,60),
scriptId:String(it.scriptId || '').trim(),
isWorkerNode:Boolean(it.isWorkerNode),
masterSpreadsheetId:String(it.masterSpreadsheetId || '').trim(),
ownerEmail:String(it.ownerEmail || '').trim().slice(0,80),
webAppUrl:String(it.webAppUrl || '').split('?')[0].trim()
}));
localStorage.setItem(SAVED_NODES_STORAGE_KEY,JSON.stringify(safeList));
}catch(e){}
}
function getRememberedMasterSheetId(){
try{
return extractSpreadsheetId(localStorage.getItem(LAST_MASTER_SHEET_STORAGE_KEY)|| '');
}catch(e){
return '';
}
}
function rememberMasterSheetId(sheetId){
const clean = extractSpreadsheetId(sheetId || '');
if(!clean)return;
try{
localStorage.setItem(LAST_MASTER_SHEET_STORAGE_KEY,clean);
}catch(e){}
}
function gasSyncFetchWithTimeout(url,opts ={},timeoutMs = 25000){
if(window.PeaCore && typeof window.PeaCore.fetchWithTimeout === 'function'){
return window.PeaCore.fetchWithTimeout(url,opts,timeoutMs);
}
if(typeof AbortController === 'undefined' || opts?.signal)return fetch(url,opts);
const ctrl = new AbortController();
const timer = setTimeout(()=> ctrl.abort(new Error(`GasSyncTimeout:${timeoutMs}ms`)),timeoutMs);
return fetch(url,Object.assign({},opts,{signal:ctrl.signal})).finally(()=> clearTimeout(timer));
}
async function loadAppletFirebaseConfig(){
try{
const res = await gasSyncFetchWithTimeout('./firebase-applet-config.json',{cache:'no-store'},6000);
if(res.ok){
const cfg = await res.json();
if(cfg && cfg.apiKey && cfg.authDomain && cfg.projectId){
return cfg;
}
}
}catch(e){}
return FALLBACK_FIREBASE_APPLET_CONFIG;
}
async function ensureGoogleOAuthSdk(){
if(firebaseAuthInstance && firebaseAuthMod && googleProvider){
return{auth:firebaseAuthInstance,authMod:firebaseAuthMod,provider:googleProvider};
}
const[appMod,authMod,cfg]= await Promise.all([
import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js'),
loadAppletFirebaseConfig()
]);
const existingNamed = appMod.getApps().find((a)=> a.name === FIREBASE_NAMED_APP);
const namedApp = existingNamed || appMod.initializeApp(cfg,FIREBASE_NAMED_APP);
let auth;
try{
auth = existingNamed
?authMod.getAuth(namedApp)
:authMod.initializeAuth(namedApp,{
persistence:authMod.inMemoryPersistence,
popupRedirectResolver:authMod.browserPopupRedirectResolver
});
}catch(e){
auth = authMod.getAuth(namedApp);
}
const provider = new authMod.GoogleAuthProvider();
SCOPES.forEach((sc)=> provider.addScope(sc));
provider.setCustomParameters({prompt:'select_account'});
firebaseAuthInstance = auth;
firebaseAuthMod = authMod;
googleProvider = provider;
if(!authListenerAttached){
authListenerAttached = true;
authMod.onAuthStateChanged(auth,(user)=>{
if(user){
currentGoogleUserEmail = String(user.email || user.displayName || '');
if(!cachedAccessToken && !isSigningIn){
cachedAccessToken = null;
}
}else{
cachedAccessToken = null;
currentGoogleUserEmail = '';
}
renderOAuthConnectionBanner();
});
}
return{auth,authMod,provider};
}
async function handleGoogleOAuthSignIn(){
if(isSigningIn)return;
isSigningIn = true;
renderOAuthConnectionBanner();
setApiStatusFeedback('info','⏳ กำลังเปิดหน้าต่างยืนยันตัวตน Google...');
try{
const{auth,authMod,provider}= await ensureGoogleOAuthSdk();
const result = await authMod.signInWithPopup(auth,provider);
const credential = authMod.GoogleAuthProvider.credentialFromResult(result);
if(!credential || !credential.accessToken){
throw new Error('ไม่ได้รับ Access Token จาก Google กรุณาลองกดเข้าสู่ระบบอีกครั้ง');
}
cachedAccessToken = credential.accessToken;
currentGoogleUserEmail = String((result.user &&(result.user.email || result.user.displayName))|| '');
setApiStatusFeedback('ok',`✅ เชื่อมต่อบัญชี Google (${currentGoogleUserEmail || 'สำเร็จ'}) พร้อมตรวจสอบและอัปเดต Apps Script แล้ว`);
notifyToast('✅ เชื่อมต่อ Google Apps Script API สำเร็จ');
}catch(err){
const code = String((err && err.code)|| '');
const msg = String((err && err.message)|| err || '');
if(code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request'){
setApiStatusFeedback('warn','⚠️ ยกเลิกหน้าต่างล็อกอิน Google ก่อนเสร็จสิ้น');
}else if(code === 'auth/unauthorized-domain'){
setApiStatusFeedback(
'error',
`🚫 โดเมนปัจจุบัน (${location.hostname}) ยังไม่ได้เพิ่มใน Firebase Authentication > Settings > Authorized domains ของโปรเจกต์ ${GCP_PROJECT_ID}`
);
}else{
setApiStatusFeedback('error','❌ เข้าสู่ระบบ Google ไม่สำเร็จ: ' + msg);
}
}finally{
isSigningIn = false;
renderOAuthConnectionBanner();
}
}
async function handleGoogleOAuthLogout(){
cachedAccessToken = null;
currentGoogleUserEmail = '';
if(firebaseAuthInstance && firebaseAuthMod){
try{
await firebaseAuthMod.signOut(firebaseAuthInstance);
}catch(e){}
}
renderOAuthConnectionBanner();
setApiStatusFeedback('info','🔌 ตัดการเชื่อมต่อบัญชี Google และล้างโทเคนในหน่วยความจำเรียบร้อยแล้ว');
}
async function ensureCanonicalBundleLoaded(){
renderCanonicalBundleCard();
return canonicalBundle;
}
function triggerLocalBundleFilePicker(appendMode = false){
appendNextLocalFilePick = Boolean(appendMode);
const inp = document.getElementById('peaGasLocalBundleFileInput');
if(inp && typeof inp.click === 'function'){
inp.value = '';
inp.click();
}
}
function syncUpdateScopeDropdownOptions(){
const scopeSel = document.getElementById('peaGasUpdateScopeSelect');
if(!scopeSel)return;
const hasCode = Boolean(canonicalBundle.codeGs && canonicalBundle.codeGs.trim());
const hasPush = Boolean(canonicalBundle.pushAlertsGs && canonicalBundle.pushAlertsGs.trim());
const hasManifest = Boolean(canonicalBundle.hasExplicitManifest);
if(!canonicalBundle.loaded){
scopeSel.value = 'auto';
return;
}
if(scopeSel.value === 'code_only' && !hasCode)scopeSel.value = 'auto';
else if(scopeSel.value === 'push_only' && !hasPush)scopeSel.value = 'auto';
else if(scopeSel.value === 'manifest_only' && !hasManifest && !(hasCode && hasPush))scopeSel.value = 'auto';
}
function clearLocalCanonicalBundle(){
appendNextLocalFilePick = false;
canonicalBundle ={
loaded:false,
complete:false,
loading:false,
codeGs:'',
pushAlertsGs:'',
manifestJson:DEFAULT_CANONICAL_MANIFEST_JSON,
hasExplicitManifest:false,
sourceLabel:'',
audit:null,
loadError:''
};
syncUpdateScopeDropdownOptions();
if(remoteInspectionState.rawFiles){
const inspected = inspectRemoteFilesMap(remoteInspectionState.rawFiles);
remoteInspectionState.audit = auditAppsScriptProject({
codeGs:inspected.effectiveCodeFile?String(inspected.effectiveCodeFile.source || ''):'',
pushAlertsGs:inspected.pushFile?String(inspected.pushFile.source || ''):'',
manifestJson:inspected.manifestFile?String(inspected.manifestFile.source || ''):''
});
renderRemoteAuditResultPanel();
}
renderCanonicalBundleCard();
setApiStatusFeedback('info','🗑️ ล้างไฟล์ชุดอัปเดตออกจากหน่วยความจำ (RAM) เรียบร้อยแล้ว');
}
async function ingestLocalAppsScriptFiles(fileList,forceAppendMode = undefined){
const files = Array.from(fileList ||[]).filter(Boolean);
const shouldAppend = typeof forceAppendMode === 'boolean'?forceAppendMode:appendNextLocalFilePick;
appendNextLocalFilePick = false;
if(!files.length)return;
canonicalBundle.loading = true;
canonicalBundle.loadError = '';
renderCanonicalBundleCard();
try{
let nextState = null;
const labelParts =[];
const directEntries =[];
for(let i = 0;i < files.length;i++){
const f = files[i];
const fName = String(f.name || '').trim();
if(f.size > 35 * 1024 * 1024){
throw new Error(`ไฟล์ ${fName} มีขนาดใหญ่เกินเพดานความปลอดภัย (35 MB)`);
}
if(/\.zip$/i.test(fName)){
const ab = await f.arrayBuffer();
nextState = await extractAppsScriptBundleFromZipBytes(new Uint8Array(ab));
if(!nextState.ok){
throw new Error(`ไม่พบไฟล์ Code.gs, PushAlerts.gs หรือ appsscript.json ภายในไฟล์ ${fName}`);
}
labelParts.push(fName);
}else{
const txt = await f.text();
directEntries.push({name:fName,text:txt});
labelParts.push(fName);
}
}
if(directEntries.length > 0){
const baseForMerge = nextState ||(shouldAppend?canonicalBundle:null);
const merged = assembleLocalAppsScriptBundle(directEntries,baseForMerge);
if(!merged.ok && !nextState){
throw new Error('ไม่พบไฟล์ Code.gs, PushAlerts.gs หรือ appsscript.json ในไฟล์ที่เลือก');
}
nextState = merged;
}
if(!nextState)return;
const loadedNames =[];
if(nextState.hasCode)loadedNames.push('Code.gs');
if(nextState.hasPush)loadedNames.push('PushAlerts.gs');
if(nextState.hasExplicitManifest)loadedNames.push('appsscript.json');
const srcSummary = shouldAppend && loadedNames.length > 0
?loadedNames.join(' + ')
:(labelParts.slice(0,3).join(', ')+(labelParts.length > 3?` (+${labelParts.length - 3})`:''));
canonicalBundle ={
loaded:Boolean(nextState.readyToSync),
complete:Boolean(nextState.complete),
loading:false,
codeGs:nextState.codeGs,
pushAlertsGs:nextState.pushAlertsGs,
manifestJson:nextState.manifestJson || DEFAULT_CANONICAL_MANIFEST_JSON,
hasExplicitManifest:Boolean(nextState.hasExplicitManifest),
sourceLabel:srcSummary || canonicalBundle.sourceLabel || 'ไฟล์จากเครื่องแอดมิน',
audit:nextState.audit,
loadError:''
};
syncUpdateScopeDropdownOptions();
renderCanonicalBundleCard();
if(remoteInspectionState.rawFiles && canonicalBundle.loaded){
const inspected = inspectRemoteFilesMap(remoteInspectionState.rawFiles);
remoteInspectionState.audit = auditAppsScriptProject({
codeGs:inspected.effectiveCodeFile?String(inspected.effectiveCodeFile.source || ''):'',
pushAlertsGs:inspected.pushFile?String(inspected.pushFile.source || ''):'',
manifestJson:inspected.manifestFile?String(inspected.manifestFile.source || ''):'',
canonicalCodeGs:canonicalBundle.codeGs,
canonicalPushGs:canonicalBundle.pushAlertsGs
});
renderRemoteAuditResultPanel();
}
if(canonicalBundle.loaded){
if(canonicalBundle.audit && canonicalBundle.audit.ok){
if(canonicalBundle.complete){
const okText = `✅ โหลดชุดโค้ดครบชุด (${canonicalBundle.sourceLabel}) เข้าหน่วยความจำสำเร็จ — พร้อมอัปเดตทั้งชุดหรือเลือกอัปเดตไฟล์เดี่ยวขึ้นโหนดได้ทันที`;
setApiStatusFeedback('ok',okText);
notifyToast('📂 โหลดชุดโค้ด Apps Script พร้อมซิงค์แล้ว');
}else{
const singleDesc = loadedNames.join(' + ')|| canonicalBundle.sourceLabel;
const okSingleText = `✅ โหลดไฟล์เดี่ยว (${singleDesc}) เข้าหน่วยความจำสำเร็จ — กดปุ่ม "🚀 อัปเดตโค้ดขึ้น Apps Script" เพื่ออัปเดตเฉพาะไฟล์นี้ได้เลย (ระบบจะคงไฟล์อื่นบนโหนดปลายทางไว้อัตโนมัติ)`;
setApiStatusFeedback('ok',okSingleText);
notifyToast(`📂 โหลดไฟล์เดี่ยว ${singleDesc} พร้อมอัปเดตแล้ว`);
}
}else{
setApiStatusFeedback('error','❌ พบข้อผิดพลาดในไฟล์ที่เลือก: ' +((canonicalBundle.audit && canonicalBundle.audit.errors)||[]).join(' | '));
}
}
}catch(err){
canonicalBundle.loading = false;
canonicalBundle.loadError = String((err && err.message)|| err);
renderCanonicalBundleCard();
setApiStatusFeedback('error','❌ โหลดไฟล์จากเครื่องไม่สำเร็จ: ' + canonicalBundle.loadError);
}
}
async function callAppsScriptRestApi(pathSuffix,method,jsonBody){
if(!cachedAccessToken){
const err = new Error('กรุณากดปุ่ม "Sign in with Google" เพื่ออนุญาตสิทธิ์ก่อนเชื่อมต่อ Apps Script API');
err.needsAuth = true;
throw err;
}
const url = `https://script.googleapis.com/v1/${pathSuffix.replace(/^\/+/,'')}`;
const headers ={
Authorization:`Bearer ${cachedAccessToken}`,
Accept:'application/json'
};
const fetchOpts ={
method:method || 'GET',
headers,
mode:'cors',
credentials:'omit',
cache:'no-store'
};
if(jsonBody !== undefined){
headers['Content-Type']= 'application/json; charset=utf-8';
fetchOpts.body = JSON.stringify(jsonBody);
}
let resp = null;
let lastNetErr = null;
const retryDelaysMs =[0,550,1300];
for(let attempt = 0;attempt < retryDelaysMs.length;attempt++){
if(retryDelaysMs[attempt]> 0){
await new Promise((r)=> setTimeout(r,retryDelaysMs[attempt]));
}
try{
resp = await gasSyncFetchWithTimeout(url,fetchOpts,25000);
lastNetErr = null;
break;
}catch(netErr){
lastNetErr = netErr;
}
}
if(!resp){
const friendlyErr = new Error(
'การเชื่อมต่อเครือข่ายสะดุดชั่วคราว (เช่น สลับแอปบนมือถือหรือสัญญาณเน็ตตัดจังหวะดึงไฟล์โค้ดขนาดใหญ่) — กรุณากดปุ่มลองใหม่อีกครั้ง หรือกด "🔄 สลับบัญชี Gmail" เพื่อรีเฟรชสิทธิ์ Google (' +
String((lastNetErr && lastNetErr.message)|| 'Failed to fetch')+ ')'
);
throw friendlyErr;
}
const rawText = await resp.text();
if(!resp.ok){
const classified = classifyAppsScriptApiError(resp.status,rawText);
if(classified.needsReauth){
cachedAccessToken = null;
renderOAuthConnectionBanner();
}
const apiErr = new Error(classified.detail);
apiErr.classified = classified;
apiErr.httpStatus = resp.status;
throw apiErr;
}
return rawText?JSON.parse(rawText):{};
}
function syncAdminGasHeaderButtonVisibility(){
const adminOk = isCurrentAdminUser();
let btn = document.getElementById('adminGasSyncBtn');
const hdr = document.getElementById('mainHeaderActionBtns');
if(!btn && hdr){
btn = document.createElement('button');
btn.type = 'button';
btn.id = 'adminGasSyncBtn';
btn.setAttribute('aria-label','จัดการและตรวจสอบโค้ด Google Apps Script');
btn.onclick = openAppsScriptStudioModal;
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
function getSelectedNodeFormValues(){
const rawScriptInput =(document.getElementById('peaGasScriptIdInput')?.value || '').trim();
const nodeLabel =(document.getElementById('peaGasNodeLabelInput')?.value || '').trim();
const roleVal = document.getElementById('peaGasNodeRoleSelect')?.value || 'master';
const isWorkerNode = roleVal === 'worker';
const rawMasterSheet =(document.getElementById('peaGasMasterSheetInput')?.value || '').trim();
const preserveExtraFiles = document.getElementById('peaGasPreserveExtraChk')?.checked !== false;
const autoSyncManifest = document.getElementById('peaGasSyncManifestChk')?.checked !== false;
const targetDeploymentId =(document.getElementById('peaGasDeploymentSelect')?.value || '').trim();
const updateScope =(document.getElementById('peaGasUpdateScopeSelect')?.value || 'auto').trim();
return{
rawScriptInput,
nodeLabel,
isWorkerNode,
rawMasterSheet,
preserveExtraFiles,
autoSyncManifest,
targetDeploymentId,
updateScope
};
}
function getConfiguredLocalCodeGsOrThrow(fallbackMasterSheetId = ''){
if(!canonicalBundle.loaded || !canonicalBundle.codeGs || !canonicalBundle.codeGs.trim()){
throw new Error('ยังไม่ได้โหลดไฟล์ Code.gs ในหน่วยความจำ — กรุณากดปุ่ม "📂 เลือกไฟล์ .ZIP หรือ .gs จากเครื่อง" เพื่อเลือกไฟล์ Code.gs ก่อน');
}
const form = getSelectedNodeFormValues();
const effectiveMasterSheet = form.rawMasterSheet || fallbackMasterSheetId || '';
return applyNodeConfigToCodeGs(canonicalBundle.codeGs,{
isWorkerNode:form.isWorkerNode,
masterSpreadsheetId:effectiveMasterSheet
});
}
function setApiStatusFeedback(level,titleText,extraHtml){
const box = document.getElementById('peaGasStatusFeedbackBox');
if(!box)return;
const palette ={
ok:'bg-emerald-50 border-emerald-300 text-emerald-900',
warn:'bg-amber-50 border-amber-300 text-amber-900',
error:'bg-rose-50 border-rose-300 text-rose-900',
info:'bg-indigo-50 border-indigo-200 text-indigo-900'
}[level]|| 'bg-slate-50 border-slate-200 text-slate-800';
box.className = `rounded-xl border p-3 text-xs space-y-1.5 ${palette}`;
box.innerHTML = `<div class="font-bold leading-relaxed">${escHtml(titleText)}</div>${extraHtml || ''}`;
box.classList.remove('hidden');
}
function renderApiErrorHelpHtml(classified){
if(!classified)return '';
if(classified.needsUserSettingsSwitch || classified.needsGcpLinkHelp){
return `
                <div class="mt-1.5 pt-1.5 border-t border-rose-200/80 text-[11px] text-slate-700 space-y-1.5 bg-white/80 rounded-lg p-2.5">
                    <div class="font-bold text-rose-800">📌 วิธีตั้งค่าครั้งแรกสำหรับโปรเจกต์ Google Apps Script:</div>
                    <div>1) เปิดหน้า <code class="bg-slate-100 px-1.5 py-0.5 rounded font-mono">https://script.google.com/home/usersettings</code> แล้วเปิดสวิตช์ <b>Google Apps Script API = ON</b></div>
                    <div class="flex flex-wrap items-center gap-1.5">
                        <span>2) ในหน้าแก้ไข Apps Script กด <b>การตั้งค่าโปรเจกต์ (⚙️)</b> &gt; หัวข้อ <b>โปรเจกต์ GCP</b> &gt; กด <b>เปลี่ยนโปรเจกต์</b> แล้ววางหมายเลข:</span>
                        <code class="bg-violet-100 text-violet-900 px-2 py-0.5 rounded font-mono font-extrabold">${GCP_PROJECT_NUMBER}</code>
                        <button type="button" onclick="window.PeaAppsScriptSync.copyGcpProjectNumber()" class="bg-violet-600 hover:bg-violet-700 text-white px-2 py-0.5 rounded text-[10px] font-bold">📋 คัดลอกเลข GCP</button>
                    </div>
                </div>`;
}
return '';
}
function renderOAuthConnectionBanner(){
const wrap = document.getElementById('peaGasOAuthBanner');
if(!wrap)return;
const hasToken = Boolean(cachedAccessToken);
if(hasToken){
wrap.innerHTML = `
                <div class="flex flex-wrap items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                    <div class="flex items-center gap-2 min-w-0">
                        <span class="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500 shrink-0"></span>
                        <div class="text-xs">
                            <div class="font-extrabold text-emerald-900">เชื่อมต่อ Google Apps Script API พร้อมใช้งานแล้ว</div>
                            <div class="text-[11px] text-emerald-700 truncate">บัญชีปัจจุบัน: <b>${escHtml(currentGoogleUserEmail || 'Google Account')}</b> (เก็บโทเคนเฉพาะใน RAM ปลอดภัย 100%)</div>
                        </div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" onclick="window.PeaAppsScriptSync.signInGoogle()" class="bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition">🔄 สลับบัญชี Gmail โหนดอื่น</button>
                        <button type="button" onclick="window.PeaAppsScriptSync.signOutGoogle()" class="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition">ออกจาก Google</button>
                    </div>
                </div>`;
return;
}
wrap.innerHTML = `
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-3">
                <div class="text-xs space-y-0.5">
                    <div class="font-extrabold text-slate-800">🔐 ยืนยันสิทธิ์เชื่อมต่อ Google Apps Script (เฉพาะแอดมิน)</div>
                    <div class="text-[11px] text-slate-600">เข้าสู่ระบบด้วยบัญชี Gmail ที่เป็นเจ้าของโหนด เพื่อดึงโค้ดมาตรวจหรืออัปเดตโค้ดขึ้น Apps Script โดยตรง</div>
                </div>
                <button type="button" id="peaGasGoogleSignInBtn" onclick="window.PeaAppsScriptSync.signInGoogle()" ${isSigningIn?'disabled':''} class="gsi-material-button shrink-0 inline-flex items-center justify-center bg-white hover:bg-slate-50 active:bg-slate-100 disabled:opacity-60 text-slate-800 border border-slate-300 rounded-full px-4 py-2 shadow-sm transition cursor-pointer">
                    <div class="gsi-material-button-state"></div>
                    <div class="gsi-material-button-content-wrapper inline-flex items-center gap-2.5">
                        <div class="gsi-material-button-icon w-4 h-4 shrink-0">
                            <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" xmlns:xlink="http://www.w3.org/1999/xlink" class="block w-4 h-4">
                                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
                                <path fill="none" d="M0 0h48v48H0z"></path>
                            </svg>
                        </div>
                        <span class="gsi-material-button-contents text-xs font-bold tracking-tight">${isSigningIn?'กำลังเชื่อมต่อ...':'Sign in with Google'}</span>
                        <span class="sr-only">Sign in with Google</span>
                    </div>
                </button>
            </div>`;
}
function renderCanonicalBundleCard(){
const box = document.getElementById('peaGasCanonicalSummaryBox');
if(!box)return;
if(canonicalBundle.loading){
box.innerHTML = `<div class="text-xs text-slate-600 font-bold">⏳ กำลังอ่านและตรวจสอบไฟล์โค้ดจากเครื่องแอดมินในหน่วยความจำ (RAM)...</div>`;
return;
}
const hasCode = Boolean(canonicalBundle.codeGs && canonicalBundle.codeGs.trim());
const hasPush = Boolean(canonicalBundle.pushAlertsGs && canonicalBundle.pushAlertsGs.trim());
if(!canonicalBundle.loaded || !canonicalBundle.audit){
const errBanner = canonicalBundle.loadError
?`<div class="bg-rose-50 border border-rose-200 text-rose-700 rounded-lg px-3 py-2 text-[11px] font-bold">❌ ${escHtml(canonicalBundle.loadError)}</div>`
:'';
box.innerHTML = `
            <div class="flex flex-wrap items-start justify-between gap-2.5">
                <div class="space-y-1 min-w-0 flex-1">
                    <div class="text-xs font-extrabold text-emerald-950 flex flex-wrap items-center gap-1.5">
                        <span>🛡️ โหมดซิงค์ปลอดภัยจากเครื่องแอดมิน (รองรับทั้งชุด .ZIP และอัปเดตไฟล์เดี่ยว)</span>
                        <span class="bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full text-[10px] font-extrabold">RAM-Only 100%</span>
                    </div>
                    <p class="text-[11px] text-slate-600 leading-relaxed">
                        เลือกไฟล์ <b>.ZIP</b> ชุดอัปเดต หรือเลือก<b>ไฟล์เดี่ยวเพียง 1 ไฟล์</b> (เช่น เฉพาะ <b>Code.gs</b> หรือเฉพาะ <b>PushAlerts.gs</b> หรือ <b>appsscript.json</b>) เพื่อตรวจ Syntax V8 และอัปเดตเฉพาะไฟล์นั้นขึ้นโหนดโดยระบบจะคงไฟล์อื่นบนโหนดปลายทางไว้อัตโนมัติ
                    </p>
                </div>
                <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button type="button" id="peaGasPickLocalBundleBtn" onclick="window.PeaAppsScriptSync.pickLocalFiles(false)" class="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-xl text-xs font-extrabold shadow-sm transition cursor-pointer">📂 เลือกไฟล์ .ZIP หรือไฟล์เดี่ยว (.gs)</button>
                    <button type="button" onclick="window.PeaAppsScriptSync.copyRawLocalFile('appsscript.json')" class="bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 px-2.5 py-2 rounded-xl text-[11px] font-bold transition">📋 คัดลอก appsscript.json</button>
                </div>
            </div>
            ${errBanner}`;
return;
}
const a = canonicalBundle.audit;
const isPartial = !canonicalBundle.complete;
const badgeCls = a.ok
?'bg-emerald-100 text-emerald-800 border-emerald-300'
:'bg-rose-100 text-rose-800 border-rose-300';
const badgeLabel = !a.ok
?'❌ พบข้อผิดพลาดในไฟล์ที่เลือก'
:(isPartial?'✅ โหมดอัปเดตไฟล์เดี่ยว — V8 Syntax ผ่านพร้อมซิงค์':'✅ V8 Syntax & ความเชื่อมโยงครบชุดผ่าน 100%');
const singleModeHint = isPartial && a.ok
?`<div class="bg-indigo-50/90 border border-indigo-200 text-indigo-950 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold">
    🎯 <b>พร้อมอัปเดตไฟล์เดี่ยวทันที:</b> ระบบจะอัปเดตเฉพาะไฟล์ที่โหลดไว้ และดึงไฟล์ที่เหลือบนโหนดปลายทางมาผสานคงสภาพเดิมให้อัตโนมัติ 100% (หรือกด <b>"➕ เพิ่มไฟล์เข้าชุด"</b> หากต้องการอัปเดตหลายไฟล์พร้อมกัน)
  </div>`
:'';
box.innerHTML = `
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="text-xs font-extrabold text-slate-800 flex flex-wrap items-center gap-1.5">
                    <span>📂 ไฟล์ในหน่วยความจำแอดมิน:</span>
                    <span class="text-emerald-800 bg-white border border-emerald-200 px-2 py-0.5 rounded-lg font-mono text-[11px]">${escHtml(canonicalBundle.sourceLabel || 'ไฟล์จากเครื่องแอดมิน')}</span>
                </div>
                <span class="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${badgeCls}">
                    ${badgeLabel}
                </span>
            </div>
            ${singleModeHint}
            <div class="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1 text-[11px]">
                <div class="bg-white rounded-lg border border-slate-200 px-2.5 py-1.5">
                    <div class="text-slate-500">Code.gs (v6.9.5)</div>
                    <div class="font-extrabold ${hasCode?'text-slate-800':'text-slate-400'}">${hasCode?`${a.codeLines.toLocaleString()} บรรทัด`:'คงไฟล์เดิมบนโหนด'}</div>
                </div>
                <div class="bg-white rounded-lg border border-slate-200 px-2.5 py-1.5">
                    <div class="text-slate-500">PushAlerts.gs (v2.2)</div>
                    <div class="font-extrabold ${hasPush?'text-slate-800':'text-slate-400'}">${hasPush?`${a.pushLines.toLocaleString()} บรรทัด`:'คงไฟล์เดิมบนโหนด'}</div>
                </div>
                <div class="bg-white rounded-lg border border-slate-200 px-2.5 py-1.5">
                    <div class="text-slate-500">appsscript.json</div>
                    <div class="font-extrabold ${a.manifestComplete?'text-emerald-700':'text-amber-700'}">สิทธิ์ ${a.manifestScopesVerified}/${a.manifestScopesTotal} • V8</div>
                </div>
                <div class="bg-white rounded-lg border border-slate-200 px-2.5 py-1.5">
                    <div class="text-slate-500">จุดเชื่อมข้ามไฟล์</div>
                    <div class="font-extrabold text-emerald-700">${a.crossSymbolsVerified}/${a.crossSymbolsTotal} จุด</div>
                </div>
                <div class="bg-white rounded-lg border border-slate-200 px-2.5 py-1.5 col-span-2 sm:col-span-1">
                    <div class="text-slate-500">API ที่ตรวจในไฟล์นี้</div>
                    <div class="font-extrabold text-emerald-700">${a.codeActionsVerified + a.pushActionsVerified}/${(a.codeActionsTotal + a.pushActionsTotal)|| 0} คำสั่ง</div>
                </div>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                <div class="flex flex-wrap items-center gap-1.5">
                    ${hasCode?`<button type="button" onclick="window.PeaAppsScriptSync.copyRawLocalFile('Code.gs')" class="bg-slate-800 hover:bg-slate-900 text-white px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition">📋 คัดลอก Code.gs ดิบ 100%</button>
                    <button type="button" onclick="window.PeaAppsScriptSync.downloadRawLocalFile('Code.gs')" class="bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition">⬇️ ดาวน์โหลด Code.gs</button>`:''}
                    ${hasPush?`<button type="button" onclick="window.PeaAppsScriptSync.copyRawLocalFile('PushAlerts.gs')" class="bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition">📋 คัดลอก PushAlerts.gs ดิบ 100%</button>
                    <button type="button" onclick="window.PeaAppsScriptSync.downloadRawLocalFile('PushAlerts.gs')" class="bg-white hover:bg-slate-100 text-indigo-800 border border-indigo-200 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition">⬇️ ดาวน์โหลด PushAlerts.gs</button>`:''}
                    <button type="button" onclick="window.PeaAppsScriptSync.copyRawLocalFile('appsscript.json')" class="bg-emerald-700 hover:bg-emerald-800 text-white px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition">📋 คัดลอก appsscript.json</button>
                    <button type="button" onclick="window.PeaAppsScriptSync.downloadRawLocalFile('appsscript.json')" class="bg-white hover:bg-slate-100 text-emerald-800 border border-emerald-300 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition">⬇️ ดาวน์โหลด appsscript.json</button>
                </div>
                <div class="flex flex-wrap items-center gap-1.5">
                    ${isPartial?`<button type="button" id="peaGasAppendLocalFileBtn" onclick="window.PeaAppsScriptSync.pickLocalFiles(true)" class="bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold transition">➕ เพิ่มไฟล์เข้าชุด</button>`:''}
                    <button type="button" onclick="window.PeaAppsScriptSync.pickLocalFiles(false)" class="bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 rounded-lg text-[11px] font-extrabold transition">🔄 เลือกไฟล์ใหม่</button>
                    <button type="button" onclick="window.PeaAppsScriptSync.clearLocalFiles()" class="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition">🗑️ ล้างจาก RAM</button>
                </div>
            </div>`;
}
function setNodeProfileInlineFeedback(level,message){
const box = document.getElementById('peaGasNodeProfileFeedback');
if(!box)return;
if(!message){
box.classList.add('hidden');
box.textContent = '';
return;
}
const palette ={
ok:'bg-emerald-50 border-emerald-300 text-emerald-900',
warn:'bg-amber-50 border-amber-300 text-amber-900',
error:'bg-rose-50 border-rose-300 text-rose-900',
info:'bg-indigo-50 border-indigo-200 text-indigo-900'
}[level]|| 'bg-slate-50 border-slate-200 text-slate-800';
box.className = `rounded-lg border px-3 py-2 text-[11px] font-bold leading-relaxed ${palette}`;
box.textContent = message;
box.classList.remove('hidden');
}
function renderSavedNodesDropdown(){
const sel = document.getElementById('peaGasSavedNodesSelect');
if(!sel)return;
const nodes = loadSavedNodesList();
const curId = extractAppsScriptId(document.getElementById('peaGasScriptIdInput')?.value || '').scriptId;
sel.innerHTML = `<option value="">📌 เลือกโหนดที่บันทึกไว้ (${nodes.length} โหนด)...</option>` +
nodes.map((n,idx)=>{
const roleTag = n.isWorkerNode?'🛰️ Worker':'👑 Master';
const emailTag = n.ownerEmail?` [${n.ownerEmail}]`:'';
const selected =(curId && n.scriptId === curId)?'selected':'';
return `<option value="${idx}" ${selected}>${escHtml(roleTag + ' — ' + n.label + emailTag)} (${escHtml(n.scriptId.slice(0,10))}...)</option>`;
}).join('');
}
function onNodeRoleSelectChanged(){
const roleVal = document.getElementById('peaGasNodeRoleSelect')?.value || 'master';
const wrap = document.getElementById('peaGasWorkerSheetWrap');
if(wrap){
wrap.classList.toggle('hidden',roleVal !== 'worker');
}
if(roleVal === 'worker'){
const sheetInp = document.getElementById('peaGasMasterSheetInput');
if(sheetInp && !sheetInp.value.trim()){
const remembered = getRememberedMasterSheetId()||
(loadSavedNodesList().find((n)=> n.isWorkerNode && n.masterSpreadsheetId)?.masterSpreadsheetId || '');
if(remembered){
sheetInp.value = remembered;
}
}
}
}
function prepareNewNodeForm(){
const sel = document.getElementById('peaGasSavedNodesSelect');
const idInp = document.getElementById('peaGasScriptIdInput');
const lblInp = document.getElementById('peaGasNodeLabelInput');
const roleSel = document.getElementById('peaGasNodeRoleSelect');
const sheetInp = document.getElementById('peaGasMasterSheetInput');
const depSel = document.getElementById('peaGasDeploymentSelect');
if(sel)sel.value = '';
if(idInp)idInp.value = '';
if(lblInp)lblInp.value = '';
if(roleSel)roleSel.value = 'worker';
if(sheetInp){
const remembered = getRememberedMasterSheetId()||
(loadSavedNodesList().find((n)=> n.isWorkerNode && n.masterSpreadsheetId)?.masterSpreadsheetId || '');
sheetInp.value = remembered || '';
}
if(depSel){
depSel.innerHTML = `<option value="${DEPLOY_MODE_AUTO_LATEST}" selected>🚀 อัตโนมัติ: สร้าง Version ใหม่ + อัปเดตทับลิงก์ Web App (/exec) เดิมทันที</option><option value="${DEPLOY_MODE_HEAD_ONLY}">📝 อัปเดตเฉพาะโค้ดร่าง (HEAD) — กด Deploy เองภายหลัง</option>`;
}
onNodeRoleSelectChanged();
setNodeProfileInlineFeedback('info','➕ ล้างช่องรหัสสคริปต์เดิมแล้ว — วาง Script ID ของโหนดสาขาใหม่แล้วกด "🔍 ดึงโค้ดสด..." หรือกด "💾 บันทึกโหนดนี้ไว้ใช้ซ้ำ" ได้เลย');
if(idInp && typeof idInp.focus === 'function')idInp.focus();
}
function onSelectSavedNodeProfile(idxStr){
if(idxStr === '')return;
const nodes = loadSavedNodesList();
const item = nodes[Number(idxStr)];
if(!item)return;
const idInp = document.getElementById('peaGasScriptIdInput');
const lblInp = document.getElementById('peaGasNodeLabelInput');
const roleSel = document.getElementById('peaGasNodeRoleSelect');
const sheetInp = document.getElementById('peaGasMasterSheetInput');
const depSel = document.getElementById('peaGasDeploymentSelect');
if(idInp)idInp.value = item.scriptId;
if(lblInp)lblInp.value = item.label;
if(roleSel)roleSel.value = item.isWorkerNode?'worker':'master';
if(sheetInp)sheetInp.value = item.masterSpreadsheetId || '';
if(depSel && remoteInspectionState.scriptId !== item.scriptId){
const keepHeadOnly = depSel.value === DEPLOY_MODE_HEAD_ONLY;
depSel.innerHTML = `<option value="${DEPLOY_MODE_AUTO_LATEST}" ${keepHeadOnly?'':'selected'}>🚀 อัตโนมัติ: สร้าง Version ใหม่ + อัปเดตทับลิงก์ Web App (/exec) เดิมทันที</option><option value="${DEPLOY_MODE_HEAD_ONLY}" ${keepHeadOnly?'selected':''}>📝 อัปเดตเฉพาะโค้ดร่าง (HEAD) — กด Deploy เองภายหลัง</option>`;
}
onNodeRoleSelectChanged();
const emailHint = item.ownerEmail?` (บัญชีที่บันทึกไว้: ${item.ownerEmail})`:'';
setNodeProfileInlineFeedback('info',`📌 โหลดข้อมูลโหนด "${item.label}" (${item.scriptId.slice(0,12)}...) แล้ว${emailHint}`);
notifyToast(`📌 โหลดข้อมูลโหนด "${item.label}" แล้ว`);
}
function saveCurrentNodeProfile(){
const form = getSelectedNodeFormValues();
const existingNodes = loadSavedNodesList();
const result = validateAndBuildNodeProfile(
form,
existingNodes,
getRememberedMasterSheetId(),
currentGoogleUserEmail
);
if(!result.ok){
const errMsg = '❌ ' + result.error;
setNodeProfileInlineFeedback('error',errMsg);
setApiStatusFeedback('error',errMsg);
notifyToast(errMsg);
if(result.focusId){
const el = document.getElementById(result.focusId);
if(el && typeof el.focus === 'function')el.focus();
}
return;
}
if(result.record.masterSpreadsheetId){
rememberMasterSheetId(result.record.masterSpreadsheetId);
}
persistSavedNodesList(result.nodes);
const idInp = document.getElementById('peaGasScriptIdInput');
const lblInp = document.getElementById('peaGasNodeLabelInput');
const sheetInp = document.getElementById('peaGasMasterSheetInput');
if(idInp)idInp.value = result.record.scriptId;
if(lblInp)lblInp.value = result.record.label;
if(sheetInp && result.autoFilledSheetId){
sheetInp.value = result.autoFilledSheetId;
}
renderSavedNodesDropdown();
const actionWord = result.updatedExisting?'อัปเดตรายการโหนด':'บันทึกโหนดใหม่';
const extraHint = result.missingWorkerSheetHint
?' (เมื่อกด "🔍 ดึงโค้ดสด..." ระบบจะดึง Spreadsheet ID ชีตหลักเดิมมาบันทึกเพิ่มให้อัตโนมัติ)'
:(result.autoFilledSheetId?' (เติม Spreadsheet ID ชีตหลักที่จำไว้ให้อัตโนมัติแล้ว)':'');
const okMsg = `💾 ${actionWord} "${result.record.label}" (${result.record.scriptId.slice(0,12)}...) เรียบร้อยแล้ว!${extraHint}`;
setNodeProfileInlineFeedback('ok',okMsg);
setApiStatusFeedback('ok',okMsg);
notifyToast(`💾 ${actionWord} "${result.record.label}" เรียบร้อยแล้ว`);
}
function deleteCurrentSavedNodeProfile(){
const parsed = extractAppsScriptId(document.getElementById('peaGasScriptIdInput')?.value || '');
if(!parsed.ok){
const warnMsg = '⚠️ กรุณาเลือกโหนดที่ต้องการลบจากรายการที่บันทึกไว้ก่อน';
setNodeProfileInlineFeedback('warn',warnMsg);
notifyToast(warnMsg);
return;
}
const nodes = loadSavedNodesList();
const target = nodes.find((n)=> n.scriptId === parsed.scriptId);
const next = nodes.filter((n)=> n.scriptId !== parsed.scriptId);
if(next.length === nodes.length){
const infoMsg = 'ℹ️ ไม่พบ Script ID นี้ในรายการโหนดที่บันทึกไว้';
setNodeProfileInlineFeedback('info',infoMsg);
notifyToast(infoMsg);
return;
}
persistSavedNodesList(next);
renderSavedNodesDropdown();
const delMsg = `🗑️ ลบโหนด "${(target && target.label)|| parsed.scriptId.slice(0,12)}" ออกจากรายการที่บันทึกไว้แล้ว`;
setNodeProfileInlineFeedback('info',delMsg);
notifyToast(delMsg);
}
function renderRemoteAuditResultPanel(){
const panel = document.getElementById('peaGasRemoteAuditBox');
const depSel = document.getElementById('peaGasDeploymentSelect');
if(!panel)return;
if(!remoteInspectionState.rawFiles || !remoteInspectionState.audit){
panel.classList.add('hidden');
panel.innerHTML = '';
return;
}
const a = remoteInspectionState.audit;
const inspected = inspectRemoteFilesMap(remoteInspectionState.rawFiles);
const allNames =(remoteInspectionState.rawFiles ||[]).map((f)=>
`${f.name}${f.type === 'SERVER_JS'?'.gs':(f.type === 'HTML'?'.html':'.json')}`
);
if(depSel){
const prevDepVal = depSel.value;
const versionedDeps =(remoteInspectionState.deployments ||[]).filter(isEligibleWebAppDeployment);
const savedMatch =(loadSavedNodesList()||[]).find((n)=> n && n.scriptId === remoteInspectionState.scriptId);
const knownNodeUrl =(savedMatch && savedMatch.webAppUrl)||(!remoteInspectionState.audit.detectedMasterSheetId?(root.PEA_FALLBACK_CLOUD_API_URL || root.CLOUD_API_URL || ''):'');
const bestDep = selectLatestWebAppDeployment(versionedDeps,knownNodeUrl);
const explicitHeadOnly = prevDepVal === DEPLOY_MODE_HEAD_ONLY;
const preferredDepId = explicitHeadOnly
?DEPLOY_MODE_HEAD_ONLY
:(versionedDeps.some((d)=> d.deploymentId === prevDepVal)
?prevDepVal
:((bestDep && bestDep.deploymentId)||(versionedDeps.length > 0?versionedDeps[versionedDeps.length - 1].deploymentId:DEPLOY_MODE_AUTO_LATEST)));
depSel.innerHTML =(versionedDeps.length === 0
?`<option value="${DEPLOY_MODE_AUTO_LATEST}" ${preferredDepId === DEPLOY_MODE_AUTO_LATEST?'selected':''}>🚀 อัตโนมัติ: สร้าง Version ใหม่ + อัปเดตทับลิงก์ Web App (/exec) เดิมทันที</option>`
:'')+
versionedDeps.map((d)=>{
const ver = d.deploymentConfig.versionNumber;
const desc = d.deploymentConfig.description?` (${d.deploymentConfig.description})`:'';
const selected = d.deploymentId === preferredDepId?'selected':'';
return `<option value="${escHtml(d.deploymentId)}" ${selected}>🚀 สร้าง Version ใหม่ + อัปเดตทับ Deployment v${escHtml(ver)}${escHtml(desc)} (ลิงก์ /exec เดิมไม่เปลี่ยน)</option>`;
}).join('')+
`<option value="${DEPLOY_MODE_HEAD_ONLY}" ${explicitHeadOnly?'selected':''}>📝 อัปเดตเฉพาะโค้ดร่าง (HEAD) — กด Deploy เองภายหลัง</option>`;
}
const statusBadge = a.ok
?`<span class="bg-emerald-100 text-emerald-800 border border-emerald-300 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold">✅ โค้ดบน Apps Script ใช้งานได้ปกติ</span>`
:`<span class="bg-rose-100 text-rose-800 border border-rose-300 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold">🚨 พบข้อผิดพลาดบน Apps Script (${a.errors.length} จุด)</span>`;
const remoteCodeText = inspected.effectiveCodeFile?String(inspected.effectiveCodeFile.source || ''):'';
const isCompatibleV694Worker = Boolean(
a.ok &&
a.detectedMasterSheetId &&
a.pushMatchesCanonical &&
/HYPER-SCALE BACKEND ENGINE v6\.9\.4/.test(remoteCodeText)
);
const loadedBoth = Boolean(canonicalBundle.codeGs && canonicalBundle.pushAlertsGs);
const loadedMatchedRemote = loadedBoth
?(a.codeMatchesCanonical && a.pushMatchesCanonical)
:((canonicalBundle.codeGs?a.codeMatchesCanonical === true:true)&&(canonicalBundle.pushAlertsGs?a.pushMatchesCanonical === true:true)&&(Boolean(canonicalBundle.codeGs)|| Boolean(canonicalBundle.pushAlertsGs)));
const syncCompareText = !canonicalBundle.loaded
?`<span class="text-slate-600 font-bold">ℹ️ เลือกไฟล์ชุดอัปเดต (.ZIP หรือไฟล์เดี่ยว .gs) จากเครื่องแอดมินในกล่องด้านบน หากต้องการเทียบเนื้อหาล่าสุดหรือกดอัปเดตทับโหนดนี้</span>`
:(loadedMatchedRemote
?`<span class="text-emerald-700 font-extrabold">✨ เนื้อหาไฟล์บนโหนดนี้ตรงกับไฟล์ที่เลือกในเครื่องแอดมิน 100%</span>`
:(isCompatibleV694Worker && loadedBoth
?`<span class="text-emerald-700 font-bold">✅ โหนดย่อยเป็น v6.9.4 + v2.2 ใช้งานร่วมกับระบบแบ่งโหนดอัตโนมัติของโหนดหลัก v6.9.5 ได้ปกติ (หรือกดอัปเดตเป็นรุ่นล่าสุดเมื่อสะดวก)</span>`
:`<span class="text-amber-700 font-extrabold">⚡ โค้ดบน Apps Script ยังไม่ตรงกับไฟล์ล่าสุดที่เลือกไว้ (กดปุ่ม "อัปเดตโค้ดขึ้น Apps Script" เพื่ออัปเกรดทันที)</span>`));
const detectedExecUrl = extractLatestWebAppUrlFromDeployments(remoteInspectionState.deployments);
const execUrlBannerHtml = detectedExecUrl
?`<div class="bg-indigo-50/70 border border-indigo-200 rounded-lg px-2.5 py-2 text-[11px] text-indigo-950 flex flex-wrap items-center justify-between gap-2">
                    <div class="min-w-0 flex-1 truncate">
                        <span class="font-bold">ลิงก์ Web App (/exec):</span>
                        <code class="font-mono text-[10px] ml-1">${escHtml(detectedExecUrl)}</code>
                    </div>
                    <span class="text-emerald-700 font-bold shrink-0">${a.detectedMasterSheetId?'ซิงค์เข้าคลังแบ่งโหนดอัตโนมัติแล้ว':'โหนดหลัก'}</span>
               </div>`
:'';
const errListHtml = a.errors.length > 0
?`<div class="bg-rose-50 border border-rose-200 rounded-lg p-2.5 space-y-1">
                    <div class="font-extrabold text-rose-800 text-[11px]">🚨 รายการบั๊ก / Syntax Error ที่ตรวจพบบนโหนดนี้:</div>
                    <ul class="list-disc pl-4 text-[11px] text-rose-900 space-y-0.5">
                        ${a.errors.map((e)=> `<li>${escHtml(e)}</li>`).join('')}
                    </ul>
               </div>`
:'';
const warnListHtml =(a.warnings.length > 0 || inspected.hasDuplicateThaiCodeFile)
?`<div class="bg-amber-50 border border-amber-200 rounded-lg p-2.5 space-y-1 text-[11px] text-amber-900">
                    ${inspected.hasDuplicateThaiCodeFile?'<div>⚠️ พบทั้งไฟล์ <b>Code.gs</b> และ <b>รหัส.gs</b> ซ้อนกัน — ระบบจะยุบรวมให้เหลือ Code.gs ชุดเดียวอัตโนมัติเมื่อกดอัปเดต</div>':''}
                    ${a.warnings.map((w)=> `<div>⚠️ ${escHtml(w)}</div>`).join('')}
               </div>`
:'';
panel.className = 'rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 text-xs shadow-sm';
panel.innerHTML = `
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                <div>
                    <div class="font-extrabold text-slate-800">🔍 ผลตรวจโปรเจกต์สด: <span class="text-violet-700">${escHtml(remoteInspectionState.projectTitle || remoteInspectionState.scriptId)}</span></div>
                    <div class="text-[11px] text-slate-500 font-mono">Script ID: ${escHtml(remoteInspectionState.scriptId)}</div>
                    <div class="text-[11px] text-slate-500">ไฟล์ปัจจุบันบนโหนด: ${escHtml(allNames.join(', ')|| '-')}</div>
                </div>
                ${statusBadge}
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                <div class="bg-slate-50 rounded-lg p-2 border border-slate-200/80">
                    <div class="text-slate-500">โหมดโหนดที่ตรวจพบ</div>
                    <div class="font-extrabold text-slate-800">${a.detectedMasterSheetId?'🛰️ Worker Node':'👑 Master Node'}</div>
                </div>
                <div class="bg-slate-50 rounded-lg p-2 border border-slate-200/80">
                    <div class="text-slate-500">Code.gs / PushAlerts.gs</div>
                    <div class="font-extrabold text-slate-800">${a.codeLines.toLocaleString()} / ${a.pushLines.toLocaleString()} บรรทัด</div>
                </div>
                <div class="bg-slate-50 rounded-lg p-2 border border-slate-200/80">
                    <div class="text-slate-500">สิทธิ์ appsscript.json</div>
                    <div class="font-extrabold ${a.manifestComplete?'text-emerald-700':'text-amber-700'}">${a.manifestComplete?`ครบ ${a.manifestScopesVerified}/${a.manifestScopesTotal} สิทธิ์`:`${a.manifestScopesVerified}/${a.manifestScopesTotal} สิทธิ์ (ซ่อมได้)`}</div>
                </div>
                <div class="bg-slate-50 rounded-lg p-2 border border-slate-200/80">
                    <div class="text-slate-500">ความเชื่อมโยงข้ามไฟล์</div>
                    <div class="font-extrabold ${a.crossSymbolsVerified === a.crossSymbolsTotal?'text-emerald-700':'text-rose-700'}">${a.crossSymbolsVerified}/${a.crossSymbolsTotal} จุด</div>
                </div>
                <div class="bg-slate-50 rounded-lg p-2 border border-slate-200/80 col-span-2 sm:col-span-1">
                    <div class="text-slate-500">ความครบถ้วน API</div>
                    <div class="font-extrabold ${(a.codeActionsVerified === a.codeActionsTotal && a.pushActionsVerified === a.pushActionsTotal)?'text-emerald-700':'text-rose-700'}">${a.codeActionsVerified + a.pushActionsVerified}/${a.codeActionsTotal + a.pushActionsTotal} คำสั่ง</div>
                </div>
            </div>
            ${execUrlBannerHtml}
            <div class="text-[11px]">${syncCompareText}</div>
            ${errListHtml}
            ${warnListHtml}`;
panel.classList.remove('hidden');
}
async function pullAndAuditRemoteProject(){
if(isApiBusy)return;
await ensureCanonicalBundleLoaded(false);
const form = getSelectedNodeFormValues();
const parsed = extractAppsScriptId(form.rawScriptInput);
if(!parsed.ok){
setNodeProfileInlineFeedback('error','❌ ' + parsed.error);
setApiStatusFeedback('error','❌ ' + parsed.error);
return;
}
const idInp = document.getElementById('peaGasScriptIdInput');
if(idInp)idInp.value = parsed.scriptId;
if(!cachedAccessToken){
setApiStatusFeedback('warn','🔐 กรุณากดปุ่ม "Sign in with Google" ด้านบนก่อนดึงโค้ดจาก Apps Script');
return;
}
isApiBusy = true;
setApiStatusFeedback('info','⏳ กำลังดึงไฟล์โค้ดสดจาก Google Apps Script มาตรวจ Syntax และความเชื่อมโยง...');
try{
const contentRes = await callAppsScriptRestApi(`projects/${encodeURIComponent(parsed.scriptId)}/content`,'GET');
const[projMeta,depRes]= await Promise.all([
callAppsScriptRestApi(`projects/${encodeURIComponent(parsed.scriptId)}`,'GET').catch(()=>({})),
callAppsScriptRestApi(`projects/${encodeURIComponent(parsed.scriptId)}/deployments`,'GET').catch(()=>({deployments:[]}))
]);
const remoteFiles = Array.isArray(contentRes.files)?contentRes.files:[];
const inspected = inspectRemoteFilesMap(remoteFiles);
const remoteCodeSrc = inspected.effectiveCodeFile?String(inspected.effectiveCodeFile.source || ''):'';
const remotePushSrc = inspected.pushFile?String(inspected.pushFile.source || ''):'';
const remoteManifestSrc = inspected.manifestFile?String(inspected.manifestFile.source || ''):'';
const detectedSheetId = extractMasterSpreadsheetIdFromCodeGs(remoteCodeSrc);
const hasMasterConst = /const\s+MASTER_SPREADSHEET_ID\s*=/.test(remoteCodeSrc);
const roleSel = document.getElementById('peaGasNodeRoleSelect');
const sheetInp = document.getElementById('peaGasMasterSheetInput');
const lblInp = document.getElementById('peaGasNodeLabelInput');
const savedNodes = loadSavedNodesList();
const savedIdx = savedNodes.findIndex((n)=> n.scriptId === parsed.scriptId);
if(detectedSheetId){
rememberMasterSheetId(detectedSheetId);
if(roleSel)roleSel.value = 'worker';
if(sheetInp)sheetInp.value = detectedSheetId;
onNodeRoleSelectChanged();
}else if(hasMasterConst){
if(roleSel)roleSel.value = 'master';
onNodeRoleSelectChanged();
if(form.isWorkerNode){
setNodeProfileInlineFeedback(
'warn',
`⚠️ รหัสสคริปต์ในช่องตอนนี้ (${parsed.scriptId.slice(0,12)}...) คือโปรเจกต์ "${String((projMeta && projMeta.title)|| parsed.scriptId)}" ซึ่งเป็น 👑 Master Node — หากต้องการดึงโหนดสาขา ให้กดปุ่ม "➕ เพิ่มโหนดใหม่" แล้ววาง Script ID ของโหนดสาขาครับ`
);
}
}
if(lblInp){
if(savedIdx >= 0 && savedNodes[savedIdx].label){
lblInp.value = savedNodes[savedIdx].label;
}else if(projMeta && projMeta.title){
lblInp.value = String(projMeta.title).trim();
}
}
const detectedExecUrl = extractLatestWebAppUrlFromDeployments(depRes && depRes.deployments);
const effectiveNodeLabel =(savedIdx >= 0 && savedNodes[savedIdx].label)
|| String((projMeta && projMeta.title)|| '').trim()
||(detectedSheetId?'Worker Node':'Master Node');
if(savedIdx >= 0){
const updatedNode = Object.assign({},savedNodes[savedIdx]);
if(detectedSheetId){
updatedNode.isWorkerNode = true;
updatedNode.masterSpreadsheetId = detectedSheetId;
}else if(hasMasterConst){
updatedNode.isWorkerNode = false;
updatedNode.masterSpreadsheetId = '';
}
if(currentGoogleUserEmail && !updatedNode.ownerEmail){
updatedNode.ownerEmail = currentGoogleUserEmail;
}
if(detectedExecUrl){
updatedNode.webAppUrl = detectedExecUrl;
}
savedNodes[savedIdx]= updatedNode;
persistSavedNodesList(savedNodes);
}
if(detectedSheetId && detectedExecUrl && window.PeaNodeBalancer && typeof window.PeaNodeBalancer.upsertWorkerInPool === 'function'){
window.PeaNodeBalancer.upsertWorkerInPool({
url:detectedExecUrl,
label:effectiveNodeLabel,
scriptId:parsed.scriptId
});
}
renderSavedNodesDropdown();
const audit = auditAppsScriptProject({
codeGs:remoteCodeSrc,
pushAlertsGs:remotePushSrc,
manifestJson:remoteManifestSrc,
canonicalCodeGs:canonicalBundle.codeGs,
canonicalPushGs:canonicalBundle.pushAlertsGs
});
remoteInspectionState ={
scriptId:parsed.scriptId,
projectTitle:String(projMeta.title || parsed.scriptId),
rawFiles:remoteFiles,
deployments:Array.isArray(depRes.deployments)?depRes.deployments:[],
audit,
pulledAtIso:new Date().toISOString()
};
renderRemoteAuditResultPanel();
if(audit.ok){
setApiStatusFeedback('ok',`✅ ดึงและตรวจสอบโปรเจกต์ "${remoteInspectionState.projectTitle}" สำเร็จ ไม่พบ Syntax Error`);
}else{
setApiStatusFeedback('warn',`⚠️ ตรวจพบจุดที่ต้องซ่อมบนโปรเจกต์ "${remoteInspectionState.projectTitle}" จำนวน ${audit.errors.length} รายการ — กดปุ่ม "อัปเดตโค้ดขึ้น Apps Script" เพื่อซ่อมอัตโนมัติได้ทันที`);
}
}catch(err){
setApiStatusFeedback(
'error',
'❌ ' +((err.classified && err.classified.title)?`${err.classified.title}: ${err.classified.detail}`:String(err.message || err)),
renderApiErrorHelpHtml(err.classified)
);
}finally{
isApiBusy = false;
}
}
async function requestPushToAppsScriptWithConfirm(){
if(isApiBusy)return;
if(!canonicalBundle.loaded){
setApiStatusFeedback('warn','📂 กรุณาเลือกไฟล์ชุดอัปเดต (.ZIP) หรือไฟล์เดี่ยว (Code.gs / PushAlerts.gs / appsscript.json) จากเครื่องแอดมินในกล่องสีเขียวด้านบนก่อนกดอัปเดตขึ้น Apps Script');
document.getElementById('peaGasPickLocalBundleBtn')?.focus?.();
return;
}
const form = getSelectedNodeFormValues();
const scopePlan = resolveEffectiveUpdateScope(form.updateScope,canonicalBundle);
if(!scopePlan.ok){
setApiStatusFeedback('warn','⚠️ ' + scopePlan.error);
return;
}
const parsed = extractAppsScriptId(form.rawScriptInput);
if(!parsed.ok){
setApiStatusFeedback('error','❌ ' + parsed.error);
return;
}
if(!cachedAccessToken){
setApiStatusFeedback('warn','🔐 กรุณากดปุ่ม "Sign in with Google" ด้านบนก่อนสั่งอัปเดตโปรเจกต์ Apps Script');
return;
}
const localSelectedPreAudit = auditPartialAppsScriptBundle({
codeGs:scopePlan.updateCode?canonicalBundle.codeGs:'',
pushAlertsGs:scopePlan.updatePush?canonicalBundle.pushAlertsGs:'',
manifestJson:canonicalBundle.manifestJson,
hasExplicitManifest:scopePlan.updateManifestOnly || scopePlan.preferLocalManifest
});
if(!localSelectedPreAudit.ok){
setApiStatusFeedback('error','❌ ระบบบล็อกการส่งโค้ดเนื่องจากตรวจพบข้อผิดพลาดในไฟล์ที่เลือก: ' + localSelectedPreAudit.errors.join(' | '));
return;
}
isApiBusy = true;
setApiStatusFeedback('info','⏳ กำลังดึงรายการไฟล์ปัจจุบันบน Google Apps Script เพื่อผสานและตรวจความเชื่อมโยงข้ามไฟล์ก่อนขอยืนยัน...');
try{
const[projMeta,contentRes,depRes]= await Promise.all([
callAppsScriptRestApi(`projects/${encodeURIComponent(parsed.scriptId)}`,'GET').catch(()=>({})),
callAppsScriptRestApi(`projects/${encodeURIComponent(parsed.scriptId)}/content`,'GET'),
callAppsScriptRestApi(`projects/${encodeURIComponent(parsed.scriptId)}/deployments`,'GET').catch(()=> null)
]);
const liveDeployments = Array.isArray(depRes && depRes.deployments)
?depRes.deployments
:(remoteInspectionState.scriptId === parsed.scriptId && Array.isArray(remoteInspectionState.deployments)?remoteInspectionState.deployments:[]);
const savedNodeForPush =(loadSavedNodesList()||[]).find((n)=> n && n.scriptId === parsed.scriptId);
const knownPushLiveUrl =(savedNodeForPush && savedNodeForPush.webAppUrl)||(!form.isWorkerNode?(root.PEA_FALLBACK_CLOUD_API_URL || root.CLOUD_API_URL || ''):'');
const resolvedTargetDeploymentId = resolveTargetDeploymentForPush(form.targetDeploymentId,liveDeployments,knownPushLiveUrl);
const remoteFiles = Array.isArray(contentRes.files)?contentRes.files:[];
const remoteInspected = inspectRemoteFilesMap(remoteFiles);
const remoteCodeSrc = remoteInspected.effectiveCodeFile?String(remoteInspected.effectiveCodeFile.source || ''):'';
const remoteDetectedSheetId = extractMasterSpreadsheetIdFromCodeGs(remoteCodeSrc);
if(remoteDetectedSheetId){
rememberMasterSheetId(remoteDetectedSheetId);
const sheetInp = document.getElementById('peaGasMasterSheetInput');
if(sheetInp && !sheetInp.value.trim()){
sheetInp.value = remoteDetectedSheetId;
}
}
let configuredCodeGs = '';
let effectiveIsWorker = form.isWorkerNode;
let cleanSheetId = form.isWorkerNode?extractSpreadsheetId(form.rawMasterSheet || remoteDetectedSheetId):'';
if(scopePlan.updateCode){
configuredCodeGs = getConfiguredLocalCodeGsOrThrow(remoteDetectedSheetId);
}else{
effectiveIsWorker = Boolean(remoteDetectedSheetId);
cleanSheetId = remoteDetectedSheetId;
}
const payloadPlan = buildUpdatedProjectFilesPayload(remoteFiles,{
updateCode:scopePlan.updateCode,
updatePush:scopePlan.updatePush,
updateManifestOnly:scopePlan.updateManifestOnly,
preferLocalManifest:scopePlan.preferLocalManifest,
explicitManifestJson:canonicalBundle.hasExplicitManifest?canonicalBundle.manifestJson:'',
codeGs:configuredCodeGs,
pushAlertsGs:canonicalBundle.pushAlertsGs,
defaultManifestJson:canonicalBundle.manifestJson,
preserveExtraFiles:form.preserveExtraFiles,
autoSyncManifest:form.autoSyncManifest
});
const mergedAudit = auditAppsScriptProject({
codeGs:payloadPlan.effectiveCodeGs,
pushAlertsGs:payloadPlan.effectivePushAlertsGs,
manifestJson:payloadPlan.effectiveManifestJson
});
if(!mergedAudit.ok){
setApiStatusFeedback(
'error',
'❌ ระบบบล็อกการอัปเดตเนื่องจากเมื่อผสานกับไฟล์เดิมบนโหนดแล้วพบจุดไม่เข้ากัน: ' + mergedAudit.errors.join(' | ') + ' (แนะนำให้อัปเดตทั้ง Code.gs และ PushAlerts.gs พร้อมกัน)'
);
return;
}
pendingPushPlan ={
scriptId:parsed.scriptId,
projectTitle:String(projMeta.title || form.nodeLabel || parsed.scriptId),
isWorkerNode:effectiveIsWorker,
masterSpreadsheetId:cleanSheetId,
targetDeploymentId:resolvedTargetDeploymentId,
updateScope:scopePlan.scope,
updateCode:payloadPlan.updateCode,
updatePush:payloadPlan.updatePush,
updateManifestOnly:payloadPlan.updateManifestOnly,
updatedCoreNames:payloadPlan.updatedCoreNames,
preservedCoreNames:payloadPlan.preservedCoreNames,
filesPayload:payloadPlan.files,
consolidatedThaiCode:payloadPlan.consolidatedThaiCode,
manifestChanged:payloadPlan.manifestChanged,
manifestAddedScopes:payloadPlan.manifestAddedScopes,
manifestUpdatedWebapp:payloadPlan.manifestUpdatedWebapp,
preservedExtraNames:payloadPlan.preservedExtraNames
};
openExplicitPushConfirmDialog(pendingPushPlan);
setApiStatusFeedback('info','🛡️ กรุณาตรวจสอบรายละเอียดไฟล์ที่จะอัปเดตและไฟล์ที่จะคงสภาพเดิม แล้วกดยืนยัน');
}catch(err){
setApiStatusFeedback(
'error',
'❌ ' +((err.classified && err.classified.title)?`${err.classified.title}: ${err.classified.detail}`:String(err.message || err)),
renderApiErrorHelpHtml(err.classified)
);
}finally{
isApiBusy = false;
}
}
function openExplicitPushConfirmDialog(plan){
let dlg = document.getElementById('peaGasConfirmModal');
if(!dlg){
dlg = document.createElement('div');
dlg.id = 'peaGasConfirmModal';
dlg.setAttribute('role','alertdialog');
dlg.setAttribute('aria-modal','true');
dlg.setAttribute('aria-labelledby','peaGasConfirmTitle');
dlg.className = 'fixed inset-0 bg-slate-950/65 hidden z-[1360] flex items-center justify-center p-4 backdrop-blur-sm';
document.body.appendChild(dlg);
}
const codeLine = plan.updateCode
?`<li class="text-slate-900">✏️ เขียนทับไฟล์ <b>Code.gs</b> (v6.9.5 — รองรับระบบแบ่งโหนดอัตโนมัติ &amp; ตรวจ V8 Syntax ผ่านแล้ว)</li>`
:`<li class="text-indigo-800 font-semibold">🔒 คงไฟล์ <b>Code.gs</b> เดิมบนโหนดไว้ไม่เปลี่ยนแปลง (รักษาค่า MASTER_SPREADSHEET_ID เดิม 100%)</li>`;
const pushLine = plan.updatePush
?`<li class="text-slate-900">✏️ เขียนทับไฟล์ <b>PushAlerts.gs</b> (v2.2 — ระบบแจ้งเตือน FCM Web Push)</li>`
:`<li class="text-indigo-800 font-semibold">🔒 คงไฟล์ <b>PushAlerts.gs</b> เดิมบนโหนดไว้ไม่เปลี่ยนแปลง</li>`;
const depLine = plan.targetDeploymentId
?`<li class="text-violet-800 font-bold">🚀 สร้าง Version ใหม่ และอัปเดตทับ Web App Deployment (${escHtml(plan.targetDeploymentId.slice(0,14))}...) โดยลิงก์ /exec เดิมไม่เปลี่ยน</li>`
:`<li>📝 บันทึกเฉพาะโค้ดร่าง (HEAD) บน Apps Script (ยังไม่เปลี่ยน Web App Deployment ที่กำลังรันอยู่จนกว่าจะกด Deploy)</li>`;
const extraLine = plan.preservedExtraNames.length > 0
?`<li>คงไฟล์เสริมเดิมบนโปรเจกต์ไว้ไม่ลบ (${escHtml(plan.preservedExtraNames.join(', '))})</li>`
:'';
const thaiConsolidateLine = plan.consolidatedThaiCode
?`<li class="text-amber-800 font-semibold">ยุบรวมไฟล์เริ่มต้นภาษาไทย <code>รหัส.gs</code> เข้ากับ <code>Code.gs</code> เพื่อป้องกันฟังก์ชัน <code>doPost</code> ชนกัน</li>`
:'';
const manifestConfirmLine =(plan.updateManifestOnly || plan.manifestChanged)
?`<li class="text-emerald-800 font-bold">✏️ อัปเดตไฟล์ <b>appsscript.json</b> (${plan.manifestAddedScopes && plan.manifestAddedScopes.length > 0?`เติมสิทธิ์ oauthScopes ${plan.manifestAddedScopes.length} รายการ: ${escHtml(plan.manifestAddedScopes.map((s)=> s.split('/').pop()).join(', '))}`:'ตั้งค่า Web App / V8 Runtime ครบถ้วน'})</li>`
:`<li>🔒 คงค่าไฟล์ <b>appsscript.json</b> เดิม (สิทธิ์ oauthScopes ครบ 4/4 รายการแล้ว)</li>`;
const updatedSummaryLabel =(Array.isArray(plan.updatedCoreNames)&& plan.updatedCoreNames.length > 0)
?plan.updatedCoreNames.join(' + ')
:'ตรวจทานและบันทึกค่าเดิม';
const isSingleFileMode = !(plan.updateCode && plan.updatePush);
dlg.innerHTML = `
            <div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200">
                <div class="px-4 py-3 bg-gradient-to-r from-violet-700 to-indigo-700 text-white flex items-center justify-between">
                    <h4 id="peaGasConfirmTitle" class="font-extrabold text-sm">🛡️ ยืนยันการอัปเดตโปรเจกต์ Google Apps Script ${isSingleFileMode?'(โหมดไฟล์เดี่ยว)':''}</h4>
                    <button type="button" onclick="window.PeaAppsScriptSync.cancelConfirmedPush()" aria-label="ยกเลิกการอัปเดต" class="text-violet-100 hover:text-white text-xl font-bold leading-none">&times;</button>
                </div>
                <div class="p-4 space-y-3 text-xs text-slate-700">
                    <div class="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1">
                        <div><b>โปรเจกต์ปลายทาง:</b> <span class="text-violet-800 font-extrabold">${escHtml(plan.projectTitle)}</span></div>
                        <div><b>Script ID:</b> <code class="bg-slate-200/70 px-1.5 py-0.5 rounded font-mono text-[11px]">${escHtml(plan.scriptId)}</code></div>
                        <div><b>ไฟล์ที่จะเขียนอัปเดต:</b> <span class="text-emerald-800 font-extrabold">${escHtml(updatedSummaryLabel)}</span></div>
                        <div><b>การตั้งค่าโหนด:</b> ${plan.isWorkerNode
?`<span class="text-indigo-700 font-bold">🛰️ Worker Node (MASTER_SPREADSHEET_ID = '${escHtml(plan.masterSpreadsheetId)}'${plan.updateCode?'':' • คงค่าเดิมบนโหนด'})</span>`
:`<span class="text-amber-700 font-bold">👑 Master Node (MASTER_SPREADSHEET_ID = ''${plan.updateCode?'':' • คงค่าเดิมบนโหนด'})</span>`}
                        </div>
                    </div>
                    <div class="space-y-1">
                        <div class="font-extrabold text-slate-800">แผนผสานไฟล์บนโปรเจกต์ปลายทาง (รวม ${plan.filesPayload.length} ไฟล์ — ตรวจความเชื่อมโยงข้ามไฟล์ผ่านแล้ว):</div>
                        <ul class="list-disc pl-5 space-y-1 text-[11px]">
                            ${codeLine}
                            ${pushLine}
                            ${manifestConfirmLine}
                            ${thaiConsolidateLine}
                            ${extraLine}
                            ${depLine}
                        </ul>
                    </div>
                </div>
                <div class="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
                    <button type="button" onclick="window.PeaAppsScriptSync.cancelConfirmedPush()" class="px-4 py-2 rounded-xl text-xs font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 transition">ยกเลิก</button>
                    <button type="button" id="peaGasConfirmExecuteBtn" onclick="window.PeaAppsScriptSync.executeConfirmedPush()" class="px-4 py-2 rounded-xl text-xs font-extrabold bg-violet-600 hover:bg-violet-700 text-white shadow-sm transition">✅ ยืนยันอัปเดต (${escHtml(updatedSummaryLabel)})</button>
                </div>
            </div>`;
dlg.classList.remove('hidden');
}
function cancelConfirmedPush(){
pendingPushPlan = null;
document.getElementById('peaGasConfirmModal')?.classList.add('hidden');
}
async function executeConfirmedPush(){
const plan = pendingPushPlan;
if(!plan || isApiBusy)return;
pendingPushPlan = null;
document.getElementById('peaGasConfirmModal')?.classList.add('hidden');
isApiBusy = true;
const updatedLabel =(Array.isArray(plan.updatedCoreNames)&& plan.updatedCoreNames.length > 0)
?plan.updatedCoreNames.join(' + ')
:'ไฟล์โปรเจกต์';
setApiStatusFeedback('info',`⏳ กำลังอัปโหลด (${updatedLabel}) ขึ้นโปรเจกต์ "${plan.projectTitle}" โดยคงไฟล์อื่นบนโหนดไว้อัตโนมัติ...`);
try{
await callAppsScriptRestApi(
`projects/${encodeURIComponent(plan.scriptId)}/content`,
'PUT',
{files:plan.filesPayload}
);
let deploySummary = '';
if(plan.targetDeploymentId){
const verDesc = `PEA Smart Grid Sync [${updatedLabel}] (${plan.isWorkerNode?'Worker':'Master'})`;
const verRes = await callAppsScriptRestApi(
`projects/${encodeURIComponent(plan.scriptId)}/versions`,
'POST',
{description:verDesc}
);
const newVerNum = Number(verRes && verRes.versionNumber);
if(newVerNum > 0){
await callAppsScriptRestApi(
`projects/${encodeURIComponent(plan.scriptId)}/deployments/${encodeURIComponent(plan.targetDeploymentId)}`,
'PUT',
{
deploymentConfig:{
scriptId:plan.scriptId,
versionNumber:newVerNum,
manifestFileName:'appsscript',
description:verDesc
}
}
);
deploySummary = ` พร้อมเผยแพร่ Version ${newVerNum} ทับลิงก์ Web App (/exec) เดิมเรียบร้อย!`;
}
}
notifyToast(`✅ อัปเดต ${updatedLabel} ขึ้น Google Apps Script สำเร็จ!`);
isApiBusy = false;
await pullAndAuditRemoteProject();
const preservedHint =(Array.isArray(plan.preservedCoreNames)&& plan.preservedCoreNames.length > 0)
?` (คงไฟล์เดิมบนโหนด: ${plan.preservedCoreNames.join(', ')})`
:'';
setApiStatusFeedback(
'ok',
`🎉 อัปเดต ${updatedLabel} ขึ้นโปรเจกต์ "${plan.projectTitle}" สำเร็จ 100% โดยไม่มีโค้ดแหว่ง!${preservedHint}${deploySummary}`,
`<div class="mt-1.5 pt-1.5 border-t border-emerald-200 text-[11px] text-emerald-950 bg-white/80 rounded-lg p-2">💡 <b>กรณีเพิ่งเปลี่ยนหมายเลขโปรเจกต์ GCP ครั้งแรกและยังล็อกอินหน้าเว็บไม่ได้:</b> ให้เปิดหน้าโปรเจกต์ใน <code>script.google.com</code> เมนูซ้าย <b>&lt; &gt; เครื่องมือแก้ไข</b> กดปุ่ม <b>▶️ เรียกใช้ (Run)</b> ด้านบน 1 ครั้ง ➔ กด <b>ตรวจสอบสิทธิ์ ➔ ขั้นสูง ➔ ไปที่ Sam Srikacha's Apps ➔ อนุญาต</b> เพียงครั้งเดียว ลิงก์ Web App (/exec) จะกลับมาล็อกอินได้ทันทีครับ</div>`
);
}catch(err){
setApiStatusFeedback(
'error',
'❌ อัปเดตไม่สำเร็จ: ' +((err.classified && err.classified.title)?`${err.classified.title} — ${err.classified.detail}`:String(err.message || err)),
renderApiErrorHelpHtml(err.classified)
);
}finally{
isApiBusy = false;
}
}
async function copyRawLocalFile(fileName){
try{
await ensureCanonicalBundleLoaded(false);
let text = '';
if(fileName === 'Code.gs'){
text = getConfiguredLocalCodeGsOrThrow();
}else if(fileName === 'appsscript.json'){
text = normalizeAndMergeManifestJson(canonicalBundle.manifestJson,'').manifestSource;
}else{
text = canonicalBundle.pushAlertsGs;
}
if(!text)throw new Error('ไม่พบเนื้อหาไฟล์ ' + fileName);
await navigator.clipboard.writeText(text);
notifyToast(`📋 คัดลอกไฟล์ดิบ ${fileName} (100% ไม่มีอักขระแหว่ง) แล้ว`);
setApiStatusFeedback('ok',`📋 คัดลอกเนื้อไฟล์ ${fileName} ต้นฉบับแท้ 100% ลงคลิปบอร์ดแล้ว นำไปวางใน Apps Script ได้ทันที`);
}catch(err){
setApiStatusFeedback('error','❌ คัดลอกไม่สำเร็จ: ' + String(err.message || err));
}
}
async function downloadRawLocalFile(fileName){
try{
await ensureCanonicalBundleLoaded(false);
let text = '';
if(fileName === 'Code.gs'){
text = getConfiguredLocalCodeGsOrThrow();
}else if(fileName === 'appsscript.json'){
text = normalizeAndMergeManifestJson(canonicalBundle.manifestJson,'').manifestSource;
}else{
text = canonicalBundle.pushAlertsGs;
}
if(!text)throw new Error('ไม่พบเนื้อหาไฟล์ ' + fileName);
const mime = fileName.endsWith('.json')?'application/json;charset=utf-8':'text/plain;charset=utf-8';
const blob = new Blob([text],{type:mime});
const objUrl = URL.createObjectURL(blob);
const a = document.createElement('a');
a.href = objUrl;
a.download = fileName;
document.body.appendChild(a);
a.click();
a.remove();
setTimeout(()=> URL.revokeObjectURL(objUrl),2000);
notifyToast(`⬇️ ดาวน์โหลดไฟล์ ${fileName} เรียบร้อยแล้ว`);
}catch(err){
setApiStatusFeedback('error','❌ ดาวน์โหลดไม่สำเร็จ: ' + String(err.message || err));
}
}
async function copyGcpProjectNumber(){
try{
await navigator.clipboard.writeText(GCP_PROJECT_NUMBER);
notifyToast(`📋 คัดลอกหมายเลขโปรเจกต์ GCP (${GCP_PROJECT_NUMBER}) แล้ว`);
}catch(e){}
}
function ensureAppsScriptStudioModalExists(){
let modal = document.getElementById('peaGasStudioModal');
if(modal)return modal;
modal = document.createElement('div');
modal.id = 'peaGasStudioModal';
modal.setAttribute('role','dialog');
modal.setAttribute('aria-modal','true');
modal.setAttribute('aria-labelledby','peaGasStudioModalTitle');
modal.className = 'fixed inset-0 bg-slate-900/60 hidden z-[1300] flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm';
modal.innerHTML = `
            <div class="bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[92vh] border border-slate-200">
                <div class="px-4 py-3 border-b flex justify-between items-center bg-gradient-to-r from-violet-700 via-indigo-700 to-slate-900 text-white">
                    <div>
                        <h3 id="peaGasStudioModalTitle" class="font-extrabold text-sm sm:text-base flex items-center gap-2">🔧 ศูนย์ตรวจสอบและซิงค์โค้ด Google Apps Script (Multi-Node API)</h3>
                        <p class="text-[11px] text-violet-100 mt-0.5">ตรวจสอบ Syntax V8 &amp; สิทธิ์ appsscript.json สด หรืออัปเดตทั้งชุด (.ZIP) และอัปเดตไฟล์เดี่ยว (Code.gs / PushAlerts.gs / appsscript.json) ขึ้นโหนดได้ทันที</p>
                    </div>
                    <button type="button" onclick="window.PeaAppsScriptSync.closeModal()" aria-label="ปิดหน้าต่างศูนย์จัดการ Apps Script" class="text-violet-100 hover:text-white text-2xl font-bold leading-none px-1">&times;</button>
                </div>

                <div class="p-4 overflow-y-auto space-y-3.5 bg-slate-50/70 flex-1">
                    <div id="peaGasOAuthBanner"></div>

                    <input type="file" id="peaGasLocalBundleFileInput" accept=".zip,.gs,.js,.json,application/zip,text/plain,application/json" multiple class="hidden" aria-label="เลือกไฟล์ชุดโค้ด Apps Script จากเครื่องแอดมิน">
                    <div id="peaGasCanonicalSummaryBox" class="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-2 transition"></div>

                    <div class="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3 shadow-sm">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <span class="text-xs font-extrabold text-slate-800">🎯 เลือกโหนดปลายทาง (Master Node / Worker Node 40 กฟส.)</span>
                            <div class="flex flex-wrap items-center gap-1.5">
                                <button type="button" id="peaGasNewNodeBtn" onclick="window.PeaAppsScriptSync.prepareNewNode()" class="bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 px-2.5 py-1 rounded-lg text-[11px] font-bold transition">➕ เพิ่มโหนดใหม่</button>
                                <button type="button" id="peaGasSaveNodeBtn" onclick="window.PeaAppsScriptSync.saveNodeProfile()" class="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 px-2.5 py-1 rounded-lg text-[11px] font-bold transition">💾 บันทึกโหนดนี้ไว้ใช้ซ้ำ</button>
                                <button type="button" id="peaGasDeleteNodeBtn" onclick="window.PeaAppsScriptSync.deleteNodeProfile()" class="bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 px-2 py-1 rounded-lg text-[11px] font-bold transition">🗑️ ลบ</button>
                            </div>
                        </div>

                        <div id="peaGasNodeProfileFeedback" role="status" aria-live="polite" class="hidden"></div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                                <label for="peaGasSavedNodesSelect" class="block text-[11px] font-bold text-slate-600 mb-1">รายการโหนดที่บันทึกไว้</label>
                                <select id="peaGasSavedNodesSelect" onchange="window.PeaAppsScriptSync.selectSavedNode(this.value)" class="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 bg-slate-50 focus:outline-none">
                                    <option value="">📌 เลือกโหนดที่บันทึกไว้...</option>
                                </select>
                            </div>
                            <div>
                                <label for="peaGasNodeLabelInput" class="block text-[11px] font-bold text-slate-600 mb-1">ชื่อเรียกโหนด (ตั้งชื่อกันสับสน)</label>
                                <input type="text" id="peaGasNodeLabelInput" placeholder="เช่น Master Node (ชีตหลัก) หรือ Worker โหนด 2" class="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs bg-white focus:outline-none">
                            </div>
                        </div>

                        <div>
                            <label for="peaGasScriptIdInput" class="block text-[11px] font-bold text-slate-700 mb-1">รหัสสคริปต์ (Script ID) หรือวางลิงก์หน้าแก้ไขโปรเจกต์ Apps Script</label>
                            <input type="text" id="peaGasScriptIdInput" placeholder="วาง Script ID หรือลิงก์ https://script.google.com/home/projects/.../edit" class="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono bg-white focus:outline-none">
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                                <label for="peaGasNodeRoleSelect" class="block text-[11px] font-bold text-slate-700 mb-1">บทบาทของโหนดนี้</label>
                                <select id="peaGasNodeRoleSelect" onchange="window.PeaAppsScriptSync.onRoleChange()" class="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-bold text-indigo-900 bg-indigo-50/60 focus:outline-none">
                                    <option value="master">👑 Master Node (โหนดบัญชีหลัก — เว้นว่างชีตหลัก)</option>
                                    <option value="worker">🛰️ Worker Node (โหนดย่อย — ชี้ไปหา Spreadsheet ID ชีตหลัก)</option>
                                </select>
                            </div>
                            <div>
                                <label for="peaGasDeploymentSelect" class="block text-[11px] font-bold text-slate-700 mb-1">โหมดเผยแพร่ Web App หลังอัปเดตโค้ด</label>
                                <select id="peaGasDeploymentSelect" class="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 bg-white focus:outline-none">
                                    <option value="${DEPLOY_MODE_AUTO_LATEST}" selected>🚀 อัตโนมัติ: สร้าง Version ใหม่ + อัปเดตทับลิงก์ Web App (/exec) เดิมทันที</option>
                                    <option value="${DEPLOY_MODE_HEAD_ONLY}">📝 อัปเดตเฉพาะโค้ดร่าง (HEAD) — กด Deploy เองภายหลัง</option>
                                </select>
                            </div>
                        </div>

                        <div>
                            <label for="peaGasUpdateScopeSelect" class="block text-[11px] font-bold text-slate-700 mb-1">ขอบเขตไฟล์ที่ต้องการอัปเดตขึ้นโหนด (รองรับอัปเดตไฟล์เดี่ยว)</label>
                            <select id="peaGasUpdateScopeSelect" class="w-full px-3 py-2 border border-emerald-300 rounded-xl text-xs font-bold text-emerald-950 bg-emerald-50/60 focus:outline-none">
                                <option value="auto">📦 อัตโนมัติตามไฟล์ที่เลือกไว้ (โหลดไฟล์เดียวอัปเดตไฟล์เดียว • โหลดครบอัปเดตครบ)</option>
                                <option value="code_only">📄 อัปเดตเฉพาะไฟล์ Code.gs ไฟล์เดียว (คง PushAlerts.gs เดิมบนโหนด)</option>
                                <option value="push_only">🔔 อัปเดตเฉพาะไฟล์ PushAlerts.gs ไฟล์เดียว (คง Code.gs เดิมบนโหนด)</option>
                                <option value="manifest_only">⚙️ อัปเดตเฉพาะไฟล์ appsscript.json ไฟล์เดียว (คงโค้ด .gs เดิมบนโหนด)</option>
                            </select>
                        </div>

                        <div id="peaGasWorkerSheetWrap" class="hidden bg-indigo-50/70 border border-indigo-200 rounded-xl p-2.5">
                            <label for="peaGasMasterSheetInput" class="block text-[11px] font-extrabold text-indigo-900 mb-1">🔗 Spreadsheet ID หรือลิงก์ Google Sheets ของชีตหลัก (สำหรับใส่ใน MASTER_SPREADSHEET_ID อัตโนมัติเมื่ออัปเดต Code.gs)</label>
                            <input type="text" id="peaGasMasterSheetInput" placeholder="วาง Spreadsheet ID หรือลิงก์ https://docs.google.com/spreadsheets/d/.../edit ของโหนดแม่" class="w-full px-3 py-2 border border-indigo-300 rounded-lg text-xs font-mono bg-white focus:outline-none">
                        </div>

                        <div class="space-y-1.5 pt-0.5">
                            <label class="flex items-start gap-2 text-xs text-slate-700 cursor-pointer select-none">
                                <input type="checkbox" id="peaGasSyncManifestChk" checked class="mt-0.5 rounded border-slate-300 text-emerald-600">
                                <span>ตรวจและเติมสิทธิ์ <b>oauthScopes (ครบ 4 สิทธิ์) + Web App V8</b> ในไฟล์ <b>appsscript.json</b> ให้อัตโนมัติ (ป้องกัน Error <code>openById</code> / <code>UrlFetchApp</code>)</span>
                            </label>
                            <label class="flex items-start gap-2 text-xs text-slate-700 cursor-pointer select-none">
                                <input type="checkbox" id="peaGasPreserveExtraChk" checked class="mt-0.5 rounded border-slate-300 text-violet-600">
                                <span>คงไฟล์สคริปต์เสริมอื่นๆ บนโปรเจกต์ไว้ (ไม่ลบไฟล์เดิมที่ไม่ได้เลือกอัปเดต)</span>
                            </label>
                        </div>

                        <div class="flex flex-wrap items-center gap-2 pt-1">
                            <button type="button" id="peaGasPullAuditBtn" onclick="window.PeaAppsScriptSync.pullAndAudit()" class="flex-1 min-w-[200px] bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold py-2.5 px-4 rounded-xl text-xs shadow-sm transition">🔍 ดึงโค้ดสดจาก Apps Script มาตรวจความเชื่อมโยง</button>
                            <button type="button" id="peaGasPushUpdateBtn" onclick="window.PeaAppsScriptSync.requestPush()" class="flex-1 min-w-[200px] bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:from-violet-700 hover:to-fuchsia-700 text-white font-extrabold py-2.5 px-4 rounded-xl text-xs shadow-sm transition">🚀 อัปเดตโค้ดขึ้น Apps Script</button>
                        </div>
                    </div>

                    <div id="peaGasStatusFeedbackBox" class="hidden"></div>
                    <div id="peaGasRemoteAuditBox" class="hidden"></div>

                    <div class="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-[11px] text-amber-950 leading-relaxed">
                        <b>🔑 สำคัญหลังผูกหมายเลขโปรเจกต์ GCP (${GCP_PROJECT_NUMBER}) ครั้งแรกในโหนดใหม่:</b> หลังอัปเดตโค้ดเสร็จ ให้เปิดหน้าโปรเจกต์ใน <code>script.google.com</code> เมนู <b>&lt; &gt; เครื่องมือแก้ไข</b> เลือกฟังก์ชัน <code>authorizeAndInitGroupSheets</code> แล้วกด <b>▶️ เรียกใช้ (Run)</b> 1 ครั้ง ➔ กด <b>ตรวจสอบสิทธิ์ ➔ ติ๊กถูก "เลือกทั้งหมด (ทุกช่อง)" ➔ อนุญาต</b> แล้วอัปเดต Deployment เป็น <b>เวอร์ชันใหม่</b> เพียงครั้งเดียว ลิงก์ Web App (/exec) จะพร้อมใช้งานครบทุกสิทธิ์ทันที
                    </div>
                </div>

                <div class="px-4 py-2.5 border-t bg-white flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>หมายเลขโปรเจกต์ GCP สำหรับผูกโหนด: <code class="bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded font-mono font-bold">${GCP_PROJECT_NUMBER}</code></span>
                    <button type="button" onclick="window.PeaAppsScriptSync.closeModal()" class="px-4 py-1.5 text-xs font-bold bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-xl transition">ปิดหน้าต่าง</button>
                </div>
            </div>`;
document.body.appendChild(modal);
const fileInput = modal.querySelector('#peaGasLocalBundleFileInput');
if(fileInput){
fileInput.addEventListener('change',()=>{
if(fileInput.files && fileInput.files.length > 0){
ingestLocalAppsScriptFiles(fileInput.files);
}
});
}
const dropBox = modal.querySelector('#peaGasCanonicalSummaryBox');
if(dropBox){
dropBox.addEventListener('dragover',(ev)=>{
ev.preventDefault();
dropBox.classList.add('ring-2','ring-emerald-500','bg-emerald-100/70');
});
dropBox.addEventListener('dragleave',()=>{
dropBox.classList.remove('ring-2','ring-emerald-500','bg-emerald-100/70');
});
dropBox.addEventListener('drop',(ev)=>{
ev.preventDefault();
dropBox.classList.remove('ring-2','ring-emerald-500','bg-emerald-100/70');
if(ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length > 0){
ingestLocalAppsScriptFiles(ev.dataTransfer.files);
}
});
}
return modal;
}
async function openAppsScriptStudioModal(){
if(!canAccessAppsScriptStudio()){
if(typeof window.showCustomAlert === 'function'){
window.showCustomAlert('⛔ เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถจัดการโค้ด Google Apps Script ได้','🔒 จำกัดสิทธิ์การเข้าถึง');
}
return;
}
const modal = ensureAppsScriptStudioModalExists();
modal.classList.remove('hidden');
renderOAuthConnectionBanner();
renderSavedNodesDropdown();
onNodeRoleSelectChanged();
renderCanonicalBundleCard();
ensureGoogleOAuthSdk().catch(()=>{});
}
function closeAppsScriptStudioModal(){
cancelConfirmedPush();
document.getElementById('peaGasStudioModal')?.classList.add('hidden');
}
function bootAppsScriptStudio(){
syncAdminGasHeaderButtonVisibility();
window.PeaCore?.onRealtimeChange?.((keys)=>{
if(!Array.isArray(keys))return;
if(keys.includes('elec_app_logged_in')|| keys.includes('elec_app_current_role')){
syncAdminGasHeaderButtonVisibility();
if(!canAccessAppsScriptStudio()){
closeAppsScriptStudioModal();
if(cachedAccessToken)handleGoogleOAuthLogout();
}
}
});
window.addEventListener('storage',(e)=>{
if(!e.key || e.key === 'elec_app_logged_in' || e.key === 'elec_app_current_role'){
syncAdminGasHeaderButtonVisibility();
if(!canAccessAppsScriptStudio()){
closeAppsScriptStudioModal();
if(cachedAccessToken)handleGoogleOAuthLogout();
}
}
});
setInterval(()=>{
if(!document.hidden)syncAdminGasHeaderButtonVisibility();
},2500);
document.addEventListener('visibilitychange',()=>{
if(!document.hidden)syncAdminGasHeaderButtonVisibility();
});
}
Object.assign(exportedApi,{
openModal:openAppsScriptStudioModal,
closeModal:closeAppsScriptStudioModal,
signInGoogle:handleGoogleOAuthSignIn,
signOutGoogle:handleGoogleOAuthLogout,
pickLocalFiles:triggerLocalBundleFilePicker,
clearLocalFiles:clearLocalCanonicalBundle,
ingestLocalFiles:ingestLocalAppsScriptFiles,
pullAndAudit:pullAndAuditRemoteProject,
requestPush:requestPushToAppsScriptWithConfirm,
executeConfirmedPush,
cancelConfirmedPush,
prepareNewNode:prepareNewNodeForm,
saveNodeProfile:saveCurrentNodeProfile,
deleteNodeProfile:deleteCurrentSavedNodeProfile,
selectSavedNode:onSelectSavedNodeProfile,
onRoleChange:onNodeRoleSelectChanged,
copyRawLocalFile,
downloadRawLocalFile,
copyGcpProjectNumber,
syncAdminButton:syncAdminGasHeaderButtonVisibility
});
window.openAppsScriptStudioModal = openAppsScriptStudioModal;
if(document.readyState === 'loading'){
window.addEventListener('DOMContentLoaded',bootAppsScriptStudio);
}else{
bootAppsScriptStudio();
}
})(typeof globalThis !== 'undefined'?globalThis:this);
