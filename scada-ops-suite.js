(function(){"use strict";const STORAGE_KEY_PATROL="elec_scada_line_patrol_v1",STORAGE_KEY_HANDOVER="elec_scada_shift_handover_v1",STORAGE_KEY_RADAR_PREFS="elec_scada_weather_radar_prefs_v1",TECH_LOC_MAP_KEY="elec_tech_locations_map",SHARD_PREFIX_PATROL="__LINE_PATROL_V1__",SHARD_PREFIX_HANDOVER="__SHIFT_HANDOVER_V1__",RAINVIEWER_API_URL="https://api.rainviewer.com/public/weather-maps.json",state={auditTab:"phase",auditSearch:"",auditOnlyIssues:!1,patrolFilterUrgency:"all",patrolFilterStatus:"open",patrolSelectedIds:new Set,patrolLayerVisible:!0,patrolLayerGroup:null,patrolPickActive:!1,patrolPickHandler:null,patrolPendingPhotoDataUrl:"",patrolEditingId:"",radarActive:!1,radarOpacity:.62,radarFrames:[],radarHost:"https://tilecache.rainviewer.com",radarFrameIdx:0,radarTileLayer:null,radarPlayTimer:null,radarLoading:!1,radarErrorMsg:"",radarLastFetchedMs:0,badgeRefreshTimer:null,pendingRefreshOnVisible:!1};function isOpsFrameHiddenInParent(){try{const fe=window.frameElement;if(!fe)return!1;if(fe.closest?.(".hidden"))return!0;const r=fe.getBoundingClientRect?.();return!!(r&&(r.width===0||r.height===0))}catch{return!1}}function escHtml(v){return String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function escJsAttr(v){return escHtml(String(v??"").replace(/\\/g,"\\\\").replace(/'/g,"\\'").replace(/\r/g,"\\r").replace(/\n/g,"\\n"))}function getCore(){return window.PeaGridOpsCore||null}function getScadaHooks(){return window.__peaScadaHooks||window.__peascadaTestHooks||null}function getLeafletMap(){return getScadaHooks()?.getInternalState?.()?.leafletMap||null}function showToastSafe(msg){typeof window.showToast=="function"&&window.showToast(msg)}function confirmSafe(msg,onYes,title){if(typeof window.showCustomConfirm=="function"){window.showCustomConfirm(msg,onYes,title||"ยืนยันรายการ");return}typeof onYes=="function"&&onYes()}function isViewerReadOnly(){if(!(localStorage.getItem("elec_app_logged_in")==="true")||typeof window.isViewerRole=="function"&&window.isViewerRole())return!0;const role=String(localStorage.getItem("elec_app_current_role")||"").toLowerCase();return role==="viewer"||role==="readonly"}function canEditScadaSafe(){return!(isViewerReadOnly()||getScadaHooks()?.getInternalState?.()?.simState?.active||window.PeaCore?.simSandbox?.active)}function getCurrentUserDisplay(){const raw=String(localStorage.getItem("elec_app_current_user")||"เจ้าหน้าที่เวร").trim()||"เจ้าหน้าที่เวร";return typeof window.formatTechDisplayName=="function"?window.formatTechDisplayName(raw):raw}function getActiveBranchGroup(){let raw="";typeof window.getCurrentUserGroup=="function"&&(raw=window.getCurrentUserGroup()||""),raw||(raw=localStorage.getItem("elec_app_current_group")||""),typeof window.normalizePeaGroupName=="function"&&(raw=window.normalizePeaGroupName(raw)||raw);const clean=String(raw||"").trim();return!clean||clean.toLowerCase()==="admin"||clean==="__ADMIN_ALL__"||clean.toUpperCase()==="ALL"?"":clean}function getWriteBranchGroup(){return getActiveBranchGroup()||"กฟส.บึง"}function getTomorrowLocalIso(){const bkk=new Date(Date.now()+252e5+864e5);return`${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth()+1).padStart(2,"0")}-${String(bkk.getUTCDate()).padStart(2,"0")}`}function formatBkkStamp(isoOrMs){const d=isoOrMs?new Date(isoOrMs):new Date;if(isNaN(d.getTime()))return"-";try{return d.toLocaleString("th-TH",{timeZone:"Asia/Bangkok",day:"2-digit",month:"2-digit",year:"2-digit",hour:"2-digit",minute:"2-digit",hour12:!1})+" น."}catch{const b=new Date(d.getTime()+252e5);return`${String(b.getUTCDate()).padStart(2,"0")}/${String(b.getUTCMonth()+1).padStart(2,"0")} ${String(b.getUTCHours()).padStart(2,"0")}:${String(b.getUTCMinutes()).padStart(2,"0")} น.`}}function formatRadarEpochTh(sec){if(!sec)return"--:--";const d=new Date(Number(sec)*1e3);try{return d.toLocaleTimeString("th-TH",{timeZone:"Asia/Bangkok",hour:"2-digit",minute:"2-digit",hour12:!1})+" น."}catch{const b=new Date(d.getTime()+252e5);return`${String(b.getUTCHours()).padStart(2,"0")}:${String(b.getUTCMinutes()).padStart(2,"0")} น.`}}function getScopedScadaPins(){const st=getScadaHooks()?.getInternalState?.();let list=[];if(Array.isArray(st?.labeledPlaces)&&st.labeledPlaces.length>0)list=st.labeledPlaces;else try{const raw=(typeof window.PeaCore?.rawStorageGet=="function"?window.PeaCore.rawStorageGet("elec_labeled_places_list"):localStorage.getItem("elec_labeled_places_list"))||"[]",parsed=JSON.parse(raw);Array.isArray(parsed)&&(list=parsed)}catch{}const grp=getActiveBranchGroup();return grp?list.filter(p=>p&&(!p.ownerGroup||String(p.ownerGroup).trim()===grp)):list.filter(Boolean)}function getActiveFeederFilter(){const st=getScadaHooks()?.getInternalState?.();return String(st?.scadaSettings?.feederFilter||"ALL").trim().toUpperCase()}function bumpPinUpdatedIso(pin){const nowMs=Date.now(),prevMs=Date.parse(pin?.updatedAt||"")||0;return new Date(Math.max(nowMs,prevMs+10)).toISOString()}function getOpsCloudAuthFields(){const authUser=String(localStorage.getItem("elec_app_current_user")||localStorage.getItem("elec_tech_name")||"").trim(),tokenVal=String(localStorage.getItem("elec_app_session_token")||localStorage.getItem("elec_app_auth_token")||localStorage.getItem("elec_tech_session_token")||"").trim();return{authUser,authToken:tokenVal,sessionToken:tokenVal}}function mergeByIdAndUpdatedAt(listA,listB){const map=new Map,ingest=arr=>{Array.isArray(arr)&&arr.forEach(it=>{if(!it||!it.id)return;const prev=map.get(it.id);if(!prev)map.set(it.id,it);else{const tPrev=Date.parse(prev.updatedAt||prev.createdAt||"")||0,tNext=Date.parse(it.updatedAt||it.createdAt||"")||0,nextDeleted=!!(it.deleted||it._deleted),prevDeleted=!!(prev.deleted||prev._deleted);if(tNext>tPrev||tNext===tPrev&&(nextDeleted||!prevDeleted)){const merged=nextDeleted?it:{...it,photoDataUrl:it.photoDataUrl||prev.photoDataUrl||"",photoDriveUrl:it.photoDriveUrl||prev.photoDriveUrl||"",photoFileId:it.photoFileId||prev.photoFileId||""};map.set(it.id,merged)}else prevDeleted||map.set(it.id,{...prev,photoDataUrl:prev.photoDataUrl||it.photoDataUrl||"",photoDriveUrl:prev.photoDriveUrl||it.photoDriveUrl||"",photoFileId:prev.photoFileId||it.photoFileId||""})}})};return ingest(listA),ingest(listB),Array.from(map.values())}function readShardedRecords(localStorageKey,shardPrefix){let localArr=[];try{const parsed=JSON.parse(localStorage.getItem(localStorageKey)||"[]");Array.isArray(parsed)&&(localArr=parsed)}catch{}let cloudArr=[];try{const locMap=JSON.parse(localStorage.getItem(TECH_LOC_MAP_KEY)||"{}");locMap&&typeof locMap=="object"&&Object.keys(locMap).forEach(k=>{if(!k.startsWith(shardPrefix))return;const entry=locMap[k],jsonStr=entry?.recordsJson||entry?.payloadJson||"";if(typeof jsonStr=="string"&&jsonStr.trim()){const arr=JSON.parse(jsonStr);Array.isArray(arr)&&(cloudArr=cloudArr.concat(arr))}})}catch{}return mergeByIdAndUpdatedAt(localArr,cloudArr)}function resolveBranchCloudUrl(branchGrp){try{if(typeof window.getApiUrlForGroup=="function"){const u=window.getApiUrlForGroup(branchGrp);if(u)return u}if(typeof window.getActiveCloudApiUrl=="function"){const u=window.getActiveCloudApiUrl(!1);if(u)return u}}catch{}return localStorage.getItem("elec_cloud_sheet_api_url")||""}async function uploadOpsPhotoToDriveIfOnline(dataUrl,branchGrp,jobLabel){if(isViewerReadOnly()||window.PeaCore?.simSandbox?.active||navigator.onLine===!1)return null;const m=String(dataUrl||"").match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);if(!m)return null;const auth=getAuthPayload();if(!auth.authUser||!auth.authToken)return null;const safeGrp=String(branchGrp||getWriteBranchGroup()).trim()||"กฟส.บึง";let apiUrl=String(resolveBranchCloudUrl(safeGrp)||"").split("?")[0].trim();if(!apiUrl||!apiUrl.includes("script.google.com"))return null;const bodyStr=JSON.stringify({...auth,action:"uploadJobPhoto",group:safeGrp,jobLabel:String(jobLabel||"ลาดตระเวนสาย").slice(0,80),mimeType:m[1],base64Data:m[2]});for(let hop=0;hop<2;hop++)try{window.PeaCore?.unlockCloudWrite?.(15e3);const ctrl=typeof AbortController<"u"?new AbortController:null,timer=ctrl?setTimeout(()=>ctrl.abort(),14e3):null,res=await fetch(`${apiUrl}?group=${encodeURIComponent(safeGrp)}`,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:bodyStr,signal:ctrl?ctrl.signal:void 0});timer&&clearTimeout(timer);const json=await res.json().catch(()=>null);if(json?.wrongNode===!0&&json?.targetApiUrl&&hop===0){const redir=String(json.targetApiUrl).split("?")[0].trim();if(redir.includes("script.google.com")){apiUrl=redir;continue}}const driveUrl=String(json?.thumbUrl||json?.viewUrl||json?.directUrl||"").trim();if(json?.status==="ok"&&/^https?:\/\//i.test(driveUrl))return{driveUrl,fileId:String(json.fileId||"").trim()};break}catch{break}return null}async function writeAndSyncShardedRecords(localStorageKey,shardPrefix,allRecords,targetBranchGroup){const trimmed=Array.isArray(allRecords)?allRecords.slice(-250):[];try{localStorage.setItem(localStorageKey,JSON.stringify(trimmed))}catch{}if(isViewerReadOnly()||window.PeaCore?.simSandbox?.active)return;const safeGrp=String(targetBranchGroup||getWriteBranchGroup()).trim()||"กฟส.บึง",branchSubset=trimmed.filter(r=>r&&(!r.ownerGroup||r.ownerGroup===safeGrp)).slice(-120).map(r=>{if(!r||typeof r!="object"||!r.photoDataUrl)return r;const compact={...r,hasPhoto:!0};return delete compact.photoDataUrl,compact}),shardKey=shardPrefix+safeGrp,nowIso=new Date().toISOString(),shardPayload={name:shardKey,username:"",group:safeGrp,isSystemRegistry:!0,isSystemShard:!0,isOnline:!1,gpsDisabled:!0,lat:null,lon:null,lastSeenAt:nowIso,updatedAt:nowIso,recordsJson:JSON.stringify(branchSubset)};try{const locMap=JSON.parse(localStorage.getItem(TECH_LOC_MAP_KEY)||"{}")||{};locMap[shardKey]=shardPayload,localStorage.setItem(TECH_LOC_MAP_KEY,JSON.stringify(locMap))}catch{}const sheetUrl=resolveBranchCloudUrl(safeGrp);if(!(!sheetUrl||!navigator.onLine))try{window.PeaCore?.unlockCloudWrite?.(15e3);const authFields=getOpsCloudAuthFields();await fetch(sheetUrl,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({...authFields,action:"patchDelta",group:safeGrp,_pmDirectShardSync:!0,forceSheetWrite:!0,upsertedJobs:[],removedJobKeys:[],techLocDelta:{id:"TECH_LOC_REGISTRY",jobType:"tech_loc",dateTimeSaved:"TECH_LOC_REGISTRY",techLocations:{[shardKey]:shardPayload},_keepBackups:!0,_keepPins:!0,_keepDelPins:!0,_keepAuditLogs:!0,updatedAt:nowIso}})})}catch{}}function getScopedPatrolDefects(includeDeleted=!1){const all=readShardedRecords(STORAGE_KEY_PATROL,SHARD_PREFIX_PATROL),grp=getActiveBranchGroup(),urgRank={critical:0,medium:1,watch:2};return all.filter(r=>r&&(includeDeleted||!r.deleted&&!r._deleted)&&(!grp||!r.ownerGroup||r.ownerGroup===grp)).sort((a,b)=>{const statusA=a.status==="scheduled"||a.status==="resolved"?1:0,statusB=b.status==="scheduled"||b.status==="resolved"?1:0;if(statusA!==statusB)return statusA-statusB;const rA=urgRank[a.urgency]??1,rB=urgRank[b.urgency]??1;return rA!==rB?rA-rB:(Date.parse(b.updatedAt||b.createdAt||"")||0)-(Date.parse(a.updatedAt||a.createdAt||"")||0)})}function getScopedHandoverLogs(){const all=readShardedRecords(STORAGE_KEY_HANDOVER,SHARD_PREFIX_HANDOVER),grp=getActiveBranchGroup();return all.filter(r=>r&&!r.deleted&&!r._deleted&&(!grp||!r.ownerGroup||r.ownerGroup===grp)).sort((a,b)=>(Date.parse(b.createdAt||"")||0)-(Date.parse(a.createdAt||"")||0))}function flyToMapLocation(lat,lon,optPinId=""){const la=Number(lat),lo=Number(lon);["peaScadaEngAuditModal","peaLinePatrolModal","peaShiftHandoverModal"].forEach(id=>{document.getElementById(id)?.classList.add("hidden")}),typeof window.switchTechMainTab=="function"&&window.switchTechMainTab("map"),setTimeout(()=>{if(optPinId&&typeof window.focusSinglePinOnMap=="function"){window.focusSinglePinOnMap(optPinId);return}const map=getLeafletMap();map&&isFinite(la)&&isFinite(lo)&&map.flyTo([la,lo],Math.max(map.getZoom(),16),{duration:.55})},120)}function injectSuiteStyles(){if(document.getElementById("peaScadaOpsSuiteStyles"))return;const st=document.createElement("style");st.id="peaScadaOpsSuiteStyles",st.textContent=`
            .pea-ops-num { font-variant-numeric: tabular-nums; }
            .pea-patrol-map-pin {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                width: 26px;
                height: 26px;
                border-radius: 8px;
                font-size: 13px;
                font-weight: 800;
                color: #ffffff;
                border: 2px solid #ffffff;
                box-shadow: 0 2px 6px rgba(15, 23, 42, 0.45);
                font-family: 'Prompt', sans-serif;
            }
            #labeledInteractiveMap.pea-patrol-pick-cursor {
                cursor: crosshair !important;
            }
            .pea-ops-modal-backdrop {
                z-index: 1470 !important;
                padding: 10px 10px 76px 10px !important;
            }
            .pea-ops-modal-card {
                max-height: calc(100dvh - 90px) !important;
            }
            @media (min-width: 640px) {
                .pea-ops-modal-backdrop {
                    padding: 16px !important;
                }
                .pea-ops-modal-card {
                    max-height: 90dvh !important;
                }
            }
            .pea-ops-close-btn {
                min-width: 44px;
                min-height: 44px;
                border-radius: 12px;
                background: rgba(255, 255, 255, 0.18);
                border: 1px solid rgba(255, 255, 255, 0.28);
                color: #ffffff;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                transition: background-color 150ms ease;
            }
            .pea-ops-close-btn:hover {
                background: rgba(255, 255, 255, 0.3);
            }
            /* Line Patrol Modal Colorful Theme */
            .pea-patrol-header {
                background: linear-gradient(135deg, #b45309 0%, #c2410c 52%, #be123c 100%);
                color: #ffffff;
                border-bottom: 1px solid rgba(124, 45, 18, 0.35);
            }
            .pea-patrol-form-pane {
                background: linear-gradient(180deg, #fffbeb 0%, #fff7ed 58%, #ffffff 100%);
            }
            .pea-patrol-list-pane {
                background: linear-gradient(180deg, #f8fafc 0%, #ffffff 48%, #eef2ff 100%);
            }
            .pea-patrol-upload-box {
                background: linear-gradient(135deg, #fffbeb 0%, #ffedd5 55%, #ffe4e6 100%);
                border: 1px solid #fcd34d;
            }
            .pea-patrol-photo-btn {
                min-height: 40px;
                background: linear-gradient(135deg, #ea580c 0%, #e11d48 100%);
                color: #ffffff;
                box-shadow: 0 2px 6px rgba(225, 29, 72, 0.25);
            }
            .pea-patrol-photo-btn:hover {
                filter: brightness(0.94);
            }
            .pea-patrol-save-btn {
                min-height: 44px;
                background: linear-gradient(135deg, #d97706 0%, #ea580c 52%, #e11d48 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(234, 88, 12, 0.28);
            }
            .pea-patrol-save-btn:hover {
                filter: brightness(0.94);
            }
            .pea-patrol-pm-box {
                background: linear-gradient(135deg, #eef2ff 0%, #f5f3ff 55%, #e0f2fe 100%);
                border: 1px solid #c7d2fe;
            }
            .pea-patrol-pm-btn {
                min-height: 44px;
                background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(79, 70, 229, 0.28);
            }
            .pea-patrol-pm-btn:hover {
                filter: brightness(0.94);
            }
            /* Shift Handover Modal Colorful Theme */
            .pea-handover-header {
                background: linear-gradient(135deg, #115e59 0%, #047857 52%, #155e75 100%);
                color: #ffffff;
                border-bottom: 1px solid rgba(19, 78, 74, 0.35);
            }
            .pea-handover-body-bg {
                background: linear-gradient(180deg, #f0fdfa 0%, #ffffff 42%, #f8fafc 100%);
            }
            .pea-handover-normal-box {
                background: linear-gradient(135deg, #ecfdf5 0%, #f0fdfa 52%, #ecfeff 100%);
                border: 1px solid #6ee7b7;
                color: #064e3b;
            }
            .pea-handover-form-box {
                background: linear-gradient(135deg, #f0fdfa 0%, #ecfeff 55%, #f0f9ff 100%);
                border: 1px solid #99f6e4;
            }
            .pea-handover-line-btn {
                min-height: 44px;
                background: linear-gradient(135deg, #06c755 0%, #059669 100%);
                color: #ffffff;
                box-shadow: 0 3px 8px rgba(6, 199, 85, 0.28);
            }
            .pea-handover-line-btn:hover {
                filter: brightness(0.94);
            }
            .pea-handover-save-btn {
                min-height: 44px;
                background: linear-gradient(135deg, #0d9488 0%, #059669 100%);
                color: #ffffff;
                box-shadow: 0 4px 10px rgba(13, 148, 136, 0.28);
            }
            .pea-handover-save-btn:hover {
                filter: brightness(0.94);
            }
            .pea-handover-ack-btn {
                min-height: 40px;
                background: linear-gradient(135deg, #f59e0b 0%, #ea580c 100%);
                color: #ffffff;
                box-shadow: 0 2px 6px rgba(234, 88, 12, 0.25);
            }
            .pea-handover-ack-btn:hover {
                filter: brightness(0.94);
            }
            .pea-handover-footer {
                background: linear-gradient(90deg, #f0fdfa 0%, #f8fafc 50%, #eef2ff 100%);
                border-top: 1px solid #99f6e4;
            }
            .pea-eng-search-input { width: 11rem; }
            @media (min-width: 640px) { .pea-eng-search-input { width: 14rem; } }
            .pea-patrol-split-grid > :not(:first-child) { border-top: 1px solid #fde68a; }
            @media (min-width: 1024px) {
                .pea-patrol-split-grid > :not(:first-child) { border-top: 0; border-left: 1px solid #fde68a; }
            }
            .pea-patrol-list-scroll { max-height: 38vh; }
            .pea-patrol-thumb { width: 48px; height: 48px; }
            .pea-patrol-popup-photo { height: 112px; }
        `,document.head.appendChild(st)}function injectScadaToolbarButtons(){const tb=document.getElementById("scadaControlToolbar");if(!tb)return;const opsSlot=document.getElementById("scadaCatOpsSlot")||tb,safetySlot=document.getElementById("scadaCatSafetySlot")||tb,displaySlot=document.getElementById("scadaCatDisplaySlot")||tb;if(!document.getElementById("btnOpenScadaPhaseFuseAudit")){const btnAudit=document.createElement("button");btnAudit.type="button",btnAudit.id="btnOpenScadaPhaseFuseAudit",btnAudit.className="bg-indigo-700 hover:bg-indigo-600 text-white border border-indigo-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0 inline-flex items-center gap-1",btnAudit.innerHTML='<span>🔍 ตรวจเฟส &amp; ฟิวส์</span><span id="scadaAuditAlertCountBadge" class="hidden pea-ops-num bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-md">0</span>',btnAudit.onclick=()=>openScadaEngAuditModal("phase"),opsSlot.appendChild(btnAudit)}if(!document.getElementById("btnOpenLinePatrolModal")){const btnPatrol=document.createElement("button");btnPatrol.type="button",btnPatrol.id="btnOpenLinePatrolModal",btnPatrol.className="bg-amber-600 hover:bg-amber-500 text-white border border-amber-300/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0 inline-flex items-center gap-1",btnPatrol.innerHTML='<span>🚧 จุดเสี่ยงลาดตระเวน</span><span id="scadaPatrolOpenCountBadge" class="hidden pea-ops-num bg-slate-950 text-amber-300 text-[10px] font-extrabold px-1.5 rounded-md">0</span>',btnPatrol.onclick=()=>openLinePatrolModal(),opsSlot.appendChild(btnPatrol)}if(!document.getElementById("btnOpenShiftHandoverModal")){const btnShift=document.createElement("button");btnShift.type="button",btnShift.id="btnOpenShiftHandoverModal",btnShift.className="bg-teal-700 hover:bg-teal-600 text-white border border-teal-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0 inline-flex items-center gap-1",btnShift.innerHTML='<span>📋 ส่งมอบกะ</span><span id="scadaShiftAlertCountBadge" class="hidden pea-ops-num bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-md">0</span>',btnShift.onclick=()=>openShiftHandoverModal(),safetySlot.appendChild(btnShift)}if(!document.getElementById("btnToggleWeatherRadarLayer")){const btnRadar=document.createElement("button");btnRadar.type="button",btnRadar.id="btnToggleWeatherRadarLayer",btnRadar.onclick=()=>toggleWeatherRadarLayer(),displaySlot.appendChild(btnRadar),syncRadarToolbarButtonUI()}getScadaHooks()?.organizeScadaToolbarCategories?.()}function injectIndexHeaderButtons(){const headerBtns=document.getElementById("mainHeaderActionBtns");if(headerBtns){if(!document.getElementById("indexHeaderShiftHandoverBtn")){const btnShift=document.createElement("button");btnShift.type="button",btnShift.id="indexHeaderShiftHandoverBtn",btnShift.className="bg-teal-600/95 hover:bg-teal-700 text-white px-2.5 py-1.5 rounded-xl text-xs transition shadow-sm flex items-center gap-1 font-semibold border border-teal-300/50 whitespace-nowrap shrink-0",btnShift.innerHTML='<span>📋 ส่งมอบกะ</span><span id="indexShiftAlertCountBadge" class="hidden pea-ops-num bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-md">0</span>',btnShift.onclick=()=>openShiftHandoverModal();const pmBtn=document.getElementById("pmMainHeaderBtn");pmBtn&&pmBtn.parentElement===headerBtns?headerBtns.insertBefore(btnShift,pmBtn.nextSibling):headerBtns.appendChild(btnShift)}if(!document.getElementById("indexHeaderLinePatrolBtn")){const btnPatrol=document.createElement("button");btnPatrol.type="button",btnPatrol.id="indexHeaderLinePatrolBtn",btnPatrol.className="bg-amber-600/95 hover:bg-amber-700 text-white px-2.5 py-1.5 rounded-xl text-xs transition shadow-sm flex items-center gap-1 font-semibold border border-amber-300/50 whitespace-nowrap shrink-0",btnPatrol.innerHTML='<span>🚧 จุดเสี่ยงลาดตระเวน</span><span id="indexPatrolOpenCountBadge" class="hidden pea-ops-num bg-slate-900 text-amber-300 text-[10px] font-extrabold px-1.5 rounded-md">0</span>',btnPatrol.onclick=()=>openLinePatrolModal();const shiftBtn=document.getElementById("indexHeaderShiftHandoverBtn");shiftBtn&&shiftBtn.parentElement===headerBtns?headerBtns.insertBefore(btnPatrol,shiftBtn.nextSibling):headerBtns.appendChild(btnPatrol)}}}function readJobsArraySafe(key){try{const raw=(typeof window.PeaCore?.rawStorageGet=="function"?window.PeaCore.rawStorageGet(key):localStorage.getItem(key))||"[]",parsed=JSON.parse(raw);return Array.isArray(parsed)?typeof window.canCurrentUserSeeJob=="function"?parsed.filter(j=>j&&window.canCurrentUserSeeJob(j)):parsed.filter(Boolean):[]}catch{return[]}}function readRegistryObjSafe(key){try{return JSON.parse(localStorage.getItem(key)||"{}")||{}}catch{return{}}}function computeCurrentGridSummary(){const Core=getCore(),pins=getScopedScadaPins(),feederFilter=getActiveFeederFilter(),patrols=getScopedPatrolDefects(!1),handovers=getScopedHandoverLogs();if(!Core)return{phaseAudit:{totalAnomalies:0,criticalCount:0,warningCount:0,anomalies:[]},fuseAudit:{totalIssues:0,criticalCount:0,warningCount:0,totalDfAndTr:0,taggedCount:0,untaggedCount:0,equipments:[],issues:[]},gridAbnormal:{isNormalGrid:!0,totalAttentionItems:0,activeLotos:[],abnormalSwitches:[],trippedDevices:[],temporaryOpenWires:[],pendingJobs:[],openUrgentPatrols:[]},openPatrolsCount:0,unackedHandover:null};const phaseAudit=Core.scanPhaseContinuityAnomalies({pins,feederFilter}),fuseAudit=Core.scanFuseCoordinationIssues({pins,feederFilter}),gridAbnormal=Core.analyzeAbnormalGridState({pins,outageJobs:readJobsArraySafe("elecReportsComplete_all"),faultJobs:readJobsArraySafe("fault_reports_all"),patrolDefects:patrols,closedRegistry:readRegistryObjSafe("elec_closed_jobs_registry"),deletedRegistry:readRegistryObjSafe("elec_deleted_jobs_registry")}),openPatrolsCount=patrols.filter(d=>d.status!=="scheduled"&&d.status!=="resolved").length,latestHandover=handovers[0]||null,unackedHandover=latestHandover&&!latestHandover.ackAt?latestHandover:null;return{phaseAudit,fuseAudit,gridAbnormal,openPatrolsCount,unackedHandover}}function updateLiveOpsBadges(){injectScadaToolbarButtons(),injectIndexHeaderButtons();const sum=computeCurrentGridSummary(),auditTotal=(sum.phaseAudit?.totalAnomalies||0)+(sum.fuseAudit?.totalIssues||0),setBadge=(id,count)=>{const el=document.getElementById(id);el&&(el.textContent=String(count),el.classList.toggle("hidden",!(count>0)))};setBadge("scadaAuditAlertCountBadge",auditTotal),setBadge("scadaPatrolOpenCountBadge",sum.openPatrolsCount),setBadge("indexPatrolOpenCountBadge",sum.openPatrolsCount);const shiftAlertCount=(sum.gridAbnormal?.activeLotos?.length||0)+(sum.gridAbnormal?.abnormalSwitches?.length||0)+(sum.gridAbnormal?.trippedDevices?.length||0)+(sum.unackedHandover?1:0);setBadge("scadaShiftAlertCountBadge",shiftAlertCount),setBadge("indexShiftAlertCountBadge",shiftAlertCount)}function scheduleLiveOpsBadgesRefresh(){if(isOpsFrameHiddenInParent()){state.pendingRefreshOnVisible=!0;return}state.badgeRefreshTimer&&clearTimeout(state.badgeRefreshTimer),state.badgeRefreshTimer=setTimeout(()=>{if(isOpsFrameHiddenInParent()){state.pendingRefreshOnVisible=!0;return}state.pendingRefreshOnVisible=!1,updateLiveOpsBadges(),renderPatrolMarkersOnMap()},120)}function ensureEngAuditModalDom(){if(document.getElementById("peaScadaEngAuditModal"))return;const modal=document.createElement("div");modal.id="peaScadaEngAuditModal",modal.className="pea-ops-modal-backdrop fixed inset-0 bg-slate-950/75 hidden flex items-center justify-center backdrop-blur-sm",modal.setAttribute("role","dialog"),modal.setAttribute("aria-modal","true"),modal.setAttribute("aria-labelledby","peaScadaEngAuditTitle"),modal.innerHTML=`
            <div class="pea-ops-modal-card bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden border border-slate-200 flex flex-col">
                <div class="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-2 border-b border-slate-800">
                    <div>
                        <h3 id="peaScadaEngAuditTitle" class="font-bold text-sm">ตรวจสอบความถูกต้องทางวิศวกรรมผัง SCADA (เฟสสายแยก &amp; พิกัดฟิวส์)</h3>
                        <p id="peaScadaEngAuditSubTitle" class="text-[11px] text-slate-300 mt-0.5">สแกนความต่อเนื่องของเฟส A/B/C และพิกัดฟิวส์ DF / หม้อแปลงอัตโนมัติ</p>
                    </div>
                    <button type="button" aria-label="ปิดหน้าต่างตรวจสอบผัง" onclick="closeScadaEngAuditModal()" class="text-slate-300 hover:text-white text-xl font-bold leading-none px-1">&times;</button>
                </div>
                <div class="px-4 pt-3 pb-2 bg-slate-50 border-b border-slate-200 space-y-2.5">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="inline-flex p-1 bg-slate-200/80 rounded-xl gap-1" role="tablist">
                            <button type="button" id="peaEngAuditTabBtn-phase" role="tab" onclick="switchScadaEngAuditTab('phase')" class="px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0">1. สแกนเฟสสายแยกผิดปกติ</button>
                            <button type="button" id="peaEngAuditTabBtn-fuse" role="tab" onclick="switchScadaEngAuditTab('fuse')" class="px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0">2. พิกัดฟิวส์ DF &amp; หม้อแปลง</button>
                        </div>
                        <div class="flex items-center gap-1.5">
                            <input type="text" id="peaEngAuditSearchInput" oninput="onScadaEngAuditSearchInput(this.value)" placeholder="ค้นหาชื่อรหัส, วงจร, เบอร์ฟิวส์..." class="px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl text-slate-800 pea-eng-search-input">
                            <button type="button" onclick="renderScadaEngAuditModalBody()" class="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold whitespace-nowrap shrink-0">สแกนใหม่</button>
                        </div>
                    </div>
                </div>
                <div id="peaScadaEngAuditBody" class="p-4 overflow-y-auto flex-1 space-y-3 bg-white text-xs"></div>
                <div class="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
                    <span class="text-[11px] text-slate-500">การแก้ไขจากหน้าต่างนี้จะอัปเดตลงผัง SCADA และซิงค์ Cloud ของสาขาทันที</span>
                    <button type="button" onclick="closeScadaEngAuditModal()" class="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded-xl text-xs whitespace-nowrap shrink-0">ปิดหน้าต่าง</button>
                </div>
            </div>
        `,document.body.appendChild(modal)}function openScadaEngAuditModal(tab="phase"){ensureEngAuditModalDom(),state.auditTab=tab==="fuse"?"fuse":"phase",document.getElementById("peaScadaEngAuditModal")?.classList.remove("hidden"),renderScadaEngAuditModalBody()}function closeScadaEngAuditModal(){document.getElementById("peaScadaEngAuditModal")?.classList.add("hidden")}function switchScadaEngAuditTab(tab){state.auditTab=tab==="fuse"?"fuse":"phase",renderScadaEngAuditModalBody()}function onScadaEngAuditSearchInput(val){state.auditSearch=String(val||"").trim().toLowerCase(),renderScadaEngAuditModalBody()}function toggleFuseAuditOnlyIssues(){state.auditOnlyIssues=!state.auditOnlyIssues,renderScadaEngAuditModalBody()}async function fixSinglePhaseAnomaly(targetKind,fromId,edgeIdx,pinId,fixPhase){if(!canEditScadaSafe()){showToastSafe("โหมดดูอย่างเดียวหรือโหมดซ้อม ไม่สามารถแก้ไขผังจริงได้");return}const ph=String(fixPhase||"ABC").trim().toUpperCase();if(targetKind==="edge"&&typeof window.setScadaEdgePhase=="function")await window.setScadaEdgePhase(fromId,Number(edgeIdx),ph);else if(targetKind==="pin"&&pinId){const hooks=getScadaHooks();typeof hooks?.commitPinsUpdate=="function"&&await hooks.commitPinsUpdate(pins=>{const tg=pins.find(p=>p&&p.id===pinId);return tg?(tg.scadaNode||(tg.scadaNode={t:"PIN",st:"C",col:"#10b981"}),ph==="ABC"?delete tg.scadaNode.ph:tg.scadaNode.ph=ph,tg.updatedAt=bumpPinUpdatedIso(tg),!0):!1},`ปรับเฟสหมุด "${pinId}" เป็น ${ph} เรียบร้อยแล้ว`)}renderScadaEngAuditModalBody(),updateLiveOpsBadges()}async function autoFixAllPhaseAnomalies(){if(!canEditScadaSafe()){showToastSafe("โหมดดูอย่างเดียวหรือโหมดซ้อม ไม่สามารถแก้ไขผังจริงได้");return}const Core=getCore(),hooks=getScadaHooks();if(!Core||typeof hooks?.commitPinsUpdate!="function")return;const res=Core.scanPhaseContinuityAnomalies({pins:getScopedScadaPins(),feederFilter:getActiveFeederFilter()});if(!res.anomalies.length){showToastSafe("ไม่พบจุดเฟสสายแยกผิดปกติในผัง");return}confirmSafe(`ยืนยันปรับแก้เฟสสายแยกผิดปกติทั้งหมด ${res.anomalies.length} จุด ให้ตรงตามเฟสต้นซอยโดยอัตโนมัติหรือไม่?`,async()=>{let fixedCount=0;await hooks.commitPinsUpdate(pins=>{const pinMap=new Map(pins.filter(Boolean).map(p=>[p.id,p]));return res.anomalies.forEach(a=>{const ph=String(a.suggestedFixPhase||"ABC").toUpperCase();if(a.targetKind==="edge"){const p=pinMap.get(a.fromId),e=p?.scadaLines?.[a.edgeIdx];if(!p||!e)return;ph==="ABC"?delete e.ph:e.ph=ph,p.updatedAt=bumpPinUpdatedIso(p),fixedCount++;const rev=pinMap.get(e.to);if(rev&&Array.isArray(rev.scadaLines)){const eFd=String(e.fd||"").trim().toUpperCase(),eSide=e.side||0;rev.scadaLines.forEach(rl=>{rl&&rl.to===a.fromId&&String(rl.fd||"").trim().toUpperCase()===eFd&&(rl.side||0)===eSide&&(ph==="ABC"?delete rl.ph:rl.ph=ph,rev.updatedAt=bumpPinUpdatedIso(rev))})}}else if(a.targetKind==="pin"&&a.pinId){const tp=pinMap.get(a.pinId);if(!tp)return;tp.scadaNode||(tp.scadaNode={t:"PIN",st:"C",col:"#10b981"}),ph==="ABC"?delete tp.scadaNode.ph:tp.scadaNode.ph=ph,tp.updatedAt=bumpPinUpdatedIso(tp),fixedCount++}}),fixedCount>0},`ปรับแก้ความต่อเนื่องของเฟสสำเร็จ ${res.anomalies.length} จุด`),window.onFaultConstraintChanged?.(),renderScadaEngAuditModalBody(),updateLiveOpsBadges()},"ยืนยันแก้ไขอัตโนมัติทั้งฟีดเดอร์")}async function saveQuickPinFuseAndKva(pinId,rawFuse,rawKvaOpt){if(!canEditScadaSafe())return showToastSafe("โหมดดูอย่างเดียวหรือโหมดซ้อม ไม่สามารถแก้ไขผังจริงได้"),!1;const Core=getCore(),hooks=getScadaHooks();if(typeof hooks?.commitPinsUpdate!="function")return!1;const cleanFuseInput=String(rawFuse??"").trim().toUpperCase(),parsedFuse=cleanFuseInput?Core?.parseFuseRating(cleanFuseInput):null;if(cleanFuseInput&&!parsedFuse)return showToastSafe("รูปแบบพิกัดฟิวส์ไม่ถูกต้อง (ตัวอย่างเช่น 6K, 15K, 25K, 40T)"),!1;const finalFuse=parsedFuse?parsedFuse.normalized:"",parsedKva=rawKvaOpt!==void 0?Core?.parseTransformerKva(rawKvaOpt)||0:null;let targetName=pinId;const ok=await hooks.commitPinsUpdate(pins=>{const tg=pins.find(p=>p&&p.id===pinId);return tg?(targetName=tg.name||pinId,tg.scadaNode||(tg.scadaNode={t:"DF",st:"C",col:"#10b981"}),finalFuse?tg.scadaNode.fuse=finalFuse:delete tg.scadaNode.fuse,parsedKva!==null&&(parsedKva>0?tg.scadaNode.kva=parsedKva:delete tg.scadaNode.kva),tg.updatedAt=bumpPinUpdatedIso(tg),!0):!1},finalFuse?`บันทึกพิกัดฟิวส์ ${finalFuse} ที่ "${targetName}" แล้ว`:`ล้างค่าพิกัดฟิวส์ของ "${targetName}" แล้ว`);return ok&&(document.getElementById("peaScadaEngAuditModal")?.classList.contains("hidden")||renderScadaEngAuditModalBody(),updateLiveOpsBadges()),ok}function renderScadaEngAuditModalBody(){const body=document.getElementById("peaScadaEngAuditBody");if(!body)return;const Core=getCore(),pins=getScopedScadaPins(),feederFilter=getActiveFeederFilter(),branchLabel=getActiveBranchGroup()||"ทุกสาขา",subTitle=document.getElementById("peaScadaEngAuditSubTitle");subTitle&&(subTitle.textContent=`ขอบเขต: ${branchLabel} · วงจร: ${feederFilter==="ALL"?"ทุกวงจร":feederFilter} · หมุดในผัง ${pins.length} จุด`);const phaseAudit=Core?Core.scanPhaseContinuityAnomalies({pins,feederFilter}):{totalScannedEdges:0,totalAnomalies:0,criticalCount:0,warningCount:0,anomalies:[]},fuseAudit=Core?Core.scanFuseCoordinationIssues({pins,feederFilter}):{totalDfAndTr:0,taggedCount:0,untaggedCount:0,totalIssues:0,criticalCount:0,warningCount:0,equipments:[],issues:[]},tabPhase=document.getElementById("peaEngAuditTabBtn-phase"),tabFuse=document.getElementById("peaEngAuditTabBtn-fuse");if(tabPhase){const act=state.auditTab==="phase";tabPhase.setAttribute("aria-selected",act?"true":"false"),tabPhase.className=`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${act?"bg-white text-slate-900 shadow-sm":"text-slate-600 hover:text-slate-900"}`,tabPhase.textContent=`1. สแกนเฟสสายแยก (${phaseAudit.totalAnomalies})`}if(tabFuse){const act=state.auditTab==="fuse";tabFuse.setAttribute("aria-selected",act?"true":"false"),tabFuse.className=`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${act?"bg-white text-slate-900 shadow-sm":"text-slate-600 hover:text-slate-900"}`,tabFuse.textContent=`2. พิกัดฟิวส์ DF & หม้อแปลง (${fuseAudit.totalIssues>0?`เตือน ${fuseAudit.totalIssues}`:`${fuseAudit.taggedCount}/${fuseAudit.totalDfAndTr}`})`}const q=state.auditSearch;if(state.auditTab==="phase"){const filtered=phaseAudit.anomalies.filter(a=>q?`${a.fromName} ${a.toName} ${a.feeder} ${a.upstreamPhase} ${a.downstreamPhase} ${a.titleTh}`.toLowerCase().includes(q):!0),summaryStrip=`
                <div class="grid grid-cols-3 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 pea-ops-num">
                    <div>
                        <div class="text-[11px] text-slate-500">ช่วงสายที่สแกนทั้งหมด</div>
                        <div class="text-base font-extrabold text-slate-900">${phaseAudit.totalScannedEdges} ช่วง</div>
                    </div>
                    <div>
                        <div class="text-[11px] text-slate-500">เฟสข้ามกัน / เกินต้นซอย</div>
                        <div class="text-base font-extrabold ${phaseAudit.criticalCount>0?"text-rose-600":"text-emerald-600"}">${phaseAudit.criticalCount} จุด</div>
                    </div>
                    <div>
                        <div class="text-[11px] text-slate-500">ลืมระบุเฟสช่วงต่อท้ายซอย</div>
                        <div class="text-base font-extrabold ${phaseAudit.warningCount>0?"text-amber-600":"text-slate-700"}">${phaseAudit.warningCount} จุด</div>
                    </div>
                </div>
            `;if(phaseAudit.anomalies.length===0){body.innerHTML=`${summaryStrip}
                    <div class="p-6 text-center rounded-xl border border-emerald-200 bg-emerald-50/60 space-y-1.5">
                        <div class="text-sm font-extrabold text-emerald-800">ความต่อเนื่องของเฟสสายแยกถูกต้องครบถ้วน</div>
                        <div class="text-xs text-emerald-700">ไม่พบจุดที่ต้นซอยเป็นสาย 1–2 เฟส แล้วปลายซอยข้ามเฟสผิดปกติ (พร้อมใช้งานร่วมกับระบบตัดกิ่งค้นหาระยะฟอลต์ทันที)</div>
                    </div>`;return}const batchFixBar=canEditScadaSafe()?`
                <div class="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-indigo-50 border border-indigo-200">
                    <span class="text-indigo-950 font-semibold">พบจุดเฟสไม่สอดคล้องกับต้นซอย ${phaseAudit.anomalies.length} รายการ สามารถกดแก้ทีละจุดหรือปรับอัตโนมัติทั้งฟีดเดอร์</span>
                    <button type="button" onclick="autoFixAllPhaseAnomalies()" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-xs whitespace-nowrap shrink-0">แก้ไขอัตโนมัติทั้งหมด (${phaseAudit.anomalies.length})</button>
                </div>
            `:"",rowsHtml=filtered.map(a=>{const isCrit=a.severity==="critical",sFrom=escJsAttr(a.fromId||""),sPin=escJsAttr(a.pinId||""),sFix=escJsAttr(a.suggestedFixPhase||"ABC");return`
                    <div class="p-3 rounded-xl border ${isCrit?"border-rose-200 bg-rose-50/40":"border-amber-200 bg-amber-50/40"} space-y-2">
                        <div class="flex flex-wrap items-start justify-between gap-2">
                            <div class="space-y-0.5">
                                <div class="font-extrabold text-slate-900">${isCrit?"ผิดปกติรุนแรง":"ควรตรวจสอบ"} · ${escHtml(a.titleTh)}</div>
                                <div class="text-[11px] text-slate-500">วงจร ${escHtml(a.feeder)} · ต้นทาง ${escHtml(a.fromName)} ➔ ปลายทาง ${escHtml(a.toName)}</div>
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0">
                                <button type="button" onclick="flyToScadaAuditTarget(${Number(a.lat)}, ${Number(a.lon)}, '${sPin||sFrom}')" class="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg font-bold text-[11px] whitespace-nowrap shrink-0">ดูบนแผนที่</button>
                                ${canEditScadaSafe()?`<button type="button" onclick="fixSinglePhaseAnomaly('${a.targetKind}', '${sFrom}', ${Number(a.edgeIdx||0)}, '${sPin}', '${sFix}')" class="px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-lg font-extrabold text-[11px] whitespace-nowrap shrink-0">แก้เป็นเฟส ${escHtml(a.suggestedFixPhase)}</button>`:""}
                            </div>
                        </div>
                        <div class="text-[11.5px] text-slate-700 leading-relaxed">${escHtml(a.detailTh)}</div>
                    </div>
                `}).join("");body.innerHTML=`${summaryStrip}${batchFixBar}<div class="space-y-2">${rowsHtml||'<div class="text-center text-slate-500 py-4">ไม่พบรายการที่ตรงกับคำค้นหา</div>'}</div>`;return}const presetOptions=Core?.FUSE_LINK_PRESETS||["6K","10K","15K","25K","30K","40K","50K","25T","40T"],filteredIssues=fuseAudit.issues.filter(iss=>q?`${iss.pinName} ${iss.upstreamPinName||""} ${iss.feeder} ${iss.currentFuse} ${iss.titleTh}`.toLowerCase().includes(q):!0),filteredEquips=fuseAudit.equipments.filter(eq=>state.auditOnlyIssues&&eq.fuseRaw?!1:q?`${eq.name} ${eq.feeder} ${eq.fuseRaw} ${eq.eqType} ${eq.kva||""}`.toLowerCase().includes(q):!0),fuseSummaryStrip=`
            <div class="grid grid-cols-3 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 pea-ops-num">
                <div>
                    <div class="text-[11px] text-slate-500">จุด DF &amp; หม้อแปลงที่บันทึกฟิวส์แล้ว</div>
                    <div class="text-base font-extrabold text-slate-900">${fuseAudit.taggedCount} / ${fuseAudit.totalDfAndTr} จุด</div>
                </div>
                <div>
                    <div class="text-[11px] text-slate-500">ฟิวส์ลูกใหญ่กว่า/ชนฟิวส์ต้นซอย</div>
                    <div class="text-base font-extrabold ${fuseAudit.criticalCount>0?"text-rose-600":"text-emerald-600"}">${fuseAudit.criticalCount} จุด</div>
                </div>
                <div>
                    <div class="text-[11px] text-slate-500">พิกัดฟิวส์ไม่สัมพันธ์กับ kVA</div>
                    <div class="text-base font-extrabold ${fuseAudit.warningCount>0?"text-amber-600":"text-slate-700"}">${fuseAudit.warningCount} จุด</div>
                </div>
            </div>
        `,issuesHtml=filteredIssues.length>0?`
            <div class="space-y-2">
                <div class="font-extrabold text-rose-700 text-xs">แจ้งเตือนประสานสัมพันธ์พิกัดฟิวส์ผิดปกติ (Fuse Coordination Alert)</div>
                ${filteredIssues.map(iss=>{const sPid=escJsAttr(iss.pinId),sRec=escJsAttr(iss.recommendedFuse||"");return`
                        <div class="p-3 rounded-xl border ${iss.severity==="critical"?"border-rose-200 bg-rose-50/50":"border-amber-200 bg-amber-50/50"} space-y-1.5">
                            <div class="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                    <div class="font-extrabold text-slate-900 pea-ops-num">${escHtml(iss.titleTh)}</div>
                                    <div class="text-[11px] text-slate-500">วงจร ${escHtml(iss.feeder)} · อุปกรณ์ ${escHtml(iss.pinName)}</div>
                                </div>
                                <div class="flex items-center gap-1.5 shrink-0">
                                    <button type="button" onclick="flyToScadaAuditTarget(${Number(iss.lat)}, ${Number(iss.lon)}, '${sPid}')" class="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg font-bold text-[11px] whitespace-nowrap shrink-0">ดูบนแผนที่</button>
                                    ${canEditScadaSafe()&&iss.recommendedFuse?`<button type="button" onclick="saveQuickPinFuseAndKva('${sPid}', '${sRec}')" class="px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-lg font-extrabold text-[11px] pea-ops-num whitespace-nowrap shrink-0">ปรับเป็น ${escHtml(iss.recommendedFuse)}</button>`:""}
                                </div>
                            </div>
                            <div class="text-[11.5px] text-slate-700">${escHtml(iss.detailTh)}</div>
                        </div>
                    `}).join("")}
            </div>
        `:fuseAudit.totalDfAndTr>0?`
            <div class="p-3 rounded-xl border border-emerald-200 bg-emerald-50/60 text-emerald-800 font-semibold">
                ไม่พบจุดที่ใส่ฟิวส์ลูกใหญ่กว่าฟิวส์ต้นซอย หรือพิกัดฟิวส์เกินขนาดหม้อแปลง
            </div>
        `:"",equipTableHtml=fuseAudit.totalDfAndTr===0?`
            <div class="p-6 text-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
                ยังไม่มีหมุดประเภทดร็อปเอาต์ฟิวส์ (DF) หรือหม้อแปลงจำหน่าย (TR) ในขอบเขตที่เลือก
            </div>
        `:`
            <div class="space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="font-extrabold text-slate-800">ตารางบันทึกพิกัดฟิวส์ลิ้งค์ประจำจุด DF และหม้อแปลง (${filteredEquips.length} จุด)</span>
                    <button type="button" onclick="toggleFuseAuditOnlyIssues()" class="px-2.5 py-1 rounded-lg border text-[11px] font-bold whitespace-nowrap shrink-0 ${state.auditOnlyIssues?"bg-amber-100 border-amber-300 text-amber-900":"bg-white border-slate-300 text-slate-700"}">
                        ${state.auditOnlyIssues?"แสดงเฉพาะจุดที่ยังไม่ระบุฟิวส์":"กรองเฉพาะจุดที่ยังไม่ระบุฟิวส์"}
                    </button>
                </div>
                <div class="border border-slate-200 rounded-xl overflow-hidden">
                    <table class="w-full text-left border-collapse">
                        <thead class="bg-slate-100 text-[11px] text-slate-600 border-b border-slate-200">
                            <tr>
                                <th class="py-2 px-3 font-bold">รหัสอุปกรณ์ / วงจร</th>
                                <th class="py-2 px-2 font-bold text-right">ขนาด kVA</th>
                                <th class="py-2 px-2 font-bold">พิกัดฟิวส์ลิ้งค์</th>
                                <th class="py-2 px-3 font-bold text-right">จัดการ</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-slate-100 pea-ops-num">
                            ${filteredEquips.slice(0,80).map(eq=>{const sPid=escJsAttr(eq.pinId),opts='<option value="">-- ยังไม่ระบุ --</option>'+presetOptions.map(f=>`<option value="${f}" ${eq.fuseRaw===f?"selected":""}>ฟิวส์ ${f}</option>`).join("")+(eq.fuseRaw&&!presetOptions.includes(eq.fuseRaw)?`<option value="${escHtml(eq.fuseRaw)}" selected>ฟิวส์ ${escHtml(eq.fuseRaw)}</option>`:"");return`
                                    <tr class="hover:bg-slate-50">
                                        <td class="py-2 px-3">
                                            <div class="font-bold text-slate-900">${escHtml(eq.name)}</div>
                                            <div class="text-[10.5px] text-slate-500">${eq.eqType==="TR"?"หม้อแปลง TR":"ดร็อปเอาต์ DF"} · วงจร ${escHtml(eq.feeder)} · เฟส ${escHtml(eq.phaseCode)}</div>
                                        </td>
                                        <td class="py-2 px-2 text-right">
                                            ${eq.eqType==="TR"&&canEditScadaSafe()?`<select aria-label="ขนาด kVA ของ ${escHtml(eq.name)}" onchange="saveQuickPinFuseAndKva('${sPid}', '${escJsAttr(eq.fuseRaw)}', this.value)" class="px-1.5 py-1 border border-slate-300 rounded-lg text-[11px] bg-white font-semibold text-slate-800">
                                                    <option value="0" ${eq.kva?"":"selected"}>-</option>
                                                    ${[30,50,100,160,250,315,400,500,630,800,1e3,1250,1500,2e3].map(kv=>`<option value="${kv}" ${eq.kva===kv?"selected":""}>${kv} kVA</option>`).join("")}
                                                   </select>`:`<span class="text-slate-600">${eq.kva?`${eq.kva} kVA`:"-"}</span>`}
                                            ${eq.recommendedFuse?`<div class="text-[10px] text-teal-700">แนะนำ ${escHtml(eq.recommendedFuse)}</div>`:""}
                                        </td>
                                        <td class="py-2 px-2">
                                            ${canEditScadaSafe()?`<select aria-label="พิกัดฟิวส์ของ ${escHtml(eq.name)}" onchange="saveQuickPinFuseAndKva('${sPid}', this.value)" class="px-2 py-1 border ${eq.fuseRaw?"border-teal-300 bg-teal-50/50 text-teal-950 font-extrabold":"border-amber-300 bg-amber-50/50 text-amber-900 font-semibold"} rounded-lg text-[11px]">${opts}</select>`:`<span class="font-bold ${eq.fuseRaw?"text-teal-800":"text-slate-400"}">${escHtml(eq.fuseRaw||"ยังไม่ระบุ")}</span>`}
                                        </td>
                                        <td class="py-2 px-3 text-right">
                                            <button type="button" onclick="flyToScadaAuditTarget(${Number(eq.lat)}, ${Number(eq.lon)}, '${sPid}')" class="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-bold text-[11px] whitespace-nowrap shrink-0">ดูจุด</button>
                                        </td>
                                    </tr>
                                `}).join("")}
                        </tbody>
                    </table>
                </div>
            </div>
        `;body.innerHTML=`${fuseSummaryStrip}${issuesHtml}${equipTableHtml}`}function compressPatrolPhotoFile(file){return new Promise(resolve=>{if(!file)return resolve("");const reader=new FileReader;reader.onload=ev=>{const img=new Image;img.onload=()=>{let w=img.width,h=img.height;(w>680||h>680)&&(w>=h?(h=Math.round(h*680/w),w=680):(w=Math.round(w*680/h),h=680));const canvas=document.createElement("canvas");canvas.width=w,canvas.height=h;const ctx=canvas.getContext("2d");if(!ctx)return resolve("");ctx.drawImage(img,0,0,w,h),resolve(canvas.toDataURL("image/jpeg",.72))},img.onerror=()=>resolve(""),img.src=String(ev.target?.result||"")},reader.onerror=()=>resolve(""),reader.readAsDataURL(file)})}function ensureLinePatrolModalDom(){if(document.getElementById("peaLinePatrolModal"))return;const modal=document.createElement("div");modal.id="peaLinePatrolModal",modal.className="pea-ops-modal-backdrop fixed inset-0 bg-slate-950/75 hidden flex items-center justify-center backdrop-blur-sm",modal.setAttribute("role","dialog"),modal.setAttribute("aria-modal","true"),modal.setAttribute("aria-labelledby","peaLinePatrolModalTitle"),modal.innerHTML=`
            <div class="pea-ops-modal-card bg-white rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden border border-amber-200 flex flex-col">
                <div class="pea-patrol-header px-4 py-3 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <h3 id="peaLinePatrolModalTitle" class="font-extrabold text-sm text-white">โหมดปักหมุดจุดเสี่ยงลาดตระเวนสาย &amp; กล้องความร้อน (Line Patrol ➔ แผนดับไฟ PM)</h3>
                        <p class="text-[11px] text-amber-100 mt-0.5">บันทึกจุดเสี่ยงล่วงหน้า จัดลำดับความเร่งด่วน แล้วรวบหลายหมุดสร้างเป็นแผนดับไฟในปฏิทิน PM ได้ทันที</p>
                    </div>
                    <button type="button" aria-label="ปิดหน้าต่างลาดตระเวนสาย" onclick="closeLinePatrolModal()" class="pea-ops-close-btn text-xl font-bold leading-none shrink-0">&times;</button>
                </div>
                <div class="pea-patrol-split-grid grid grid-cols-1 lg:grid-cols-12 flex-1 overflow-y-auto text-xs">
                    <div class="pea-patrol-form-pane lg:col-span-5 p-4 space-y-3">
                        <div class="flex items-center justify-between gap-2">
                            <span id="peaPatrolFormHeading" class="font-extrabold text-amber-950 text-xs">บันทึกหมุดจุดเสี่ยงใหม่</span>
                            <button type="button" onclick="resetLinePatrolForm()" class="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 border border-rose-200 text-[11px] font-bold whitespace-nowrap shrink-0 transition">ล้างฟอร์ม</button>
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                                <label for="peaPatrolTypeSelect" class="block font-bold text-amber-950 mb-1">ประเภทจุดเสี่ยง</label>
                                <select id="peaPatrolTypeSelect" onchange="onPatrolTypeSelectChange(this.value)" class="w-full px-2.5 py-2 rounded-xl border border-amber-300 bg-white font-semibold text-slate-800">
                                    <option value="tree">กิ่งไม้/ต้นไม้ใกล้สาย 22kV</option>
                                    <option value="thermo">จุดร้อนผิดปกติ (กล้องความร้อน)</option>
                                    <option value="insulator">ลูกถ้วยบิ่น/แตก/รอยแฟลช</option>
                                    <option value="bird_nest">รังนก/สัตว์/เถาวัลย์พาดเสา</option>
                                    <option value="conductor">สายหย่อน/แคลมป์หลวม/จุดต่อ</option>
                                    <option value="arrester_df">ล่อฟ้า/ดร็อปเอาต์ฟิวส์ชำรุด</option>
                                </select>
                            </div>
                            <div>
                                <label for="peaPatrolUrgencySelect" class="block font-bold text-amber-950 mb-1">ระดับความเร่งด่วน</label>
                                <select id="peaPatrolUrgencySelect" class="w-full px-2.5 py-2 rounded-xl border border-amber-300 bg-white font-semibold text-slate-800">
                                    <option value="critical">ด่วนมาก (เสี่ยงฟอลต์ทันที)</option>
                                    <option value="medium" selected>ปานกลาง (เก็บในรอบ PM)</option>
                                    <option value="watch">เฝ้าระวังตามรอบตรวจ</option>
                                </select>
                            </div>
                        </div>
                        <div class="grid grid-cols-3 gap-2">
                            <div class="col-span-1">
                                <label for="peaPatrolFeederInput" class="block font-bold text-indigo-950 mb-1">วงจร/ฟีดเดอร์</label>
                                <input type="text" id="peaPatrolFeederInput" placeholder="เช่น BNF05" class="w-full px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-white font-bold uppercase text-indigo-950">
                            </div>
                            <div class="col-span-1">
                                <label for="peaPatrolPoleInput" class="block font-bold text-amber-950 mb-1">รหัสเสา / อุปกรณ์</label>
                                <input type="text" id="peaPatrolPoleInput" placeholder="เช่น เสา 14 / DF-09" class="w-full px-2.5 py-1.5 rounded-xl border border-amber-300 bg-white font-semibold text-slate-800">
                            </div>
                            <div class="col-span-1">
                                <label for="peaPatrolTempInput" class="block font-bold text-rose-900 mb-1">อุณหภูมิ (°C)</label>
                                <input type="number" id="peaPatrolTempInput" step="0.1" min="0" max="500" placeholder="เช่น 92.5" class="w-full px-2.5 py-1.5 rounded-xl border border-rose-200 bg-white font-semibold text-rose-900 pea-ops-num">
                            </div>
                        </div>
                        <div>
                            <div class="flex flex-wrap items-center justify-between gap-1 mb-1">
                                <label for="peaPatrolCoordInput" class="font-bold text-amber-950">พิกัดจุดเสี่ยง (Lat, Lon) *</label>
                                <div class="flex items-center gap-1.5">
                                    <button type="button" onclick="fillPatrolCurrentGps()" class="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white shadow-sm text-[10.5px] font-bold whitespace-nowrap shrink-0 transition">ดึง GPS มือถือ</button>
                                    <button type="button" id="btnStartPatrolMapPick" onclick="startPatrolMapPickMode()" class="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 shadow-sm text-[10.5px] font-extrabold whitespace-nowrap shrink-0 transition">แตะเลือกบนผัง</button>
                                </div>
                            </div>
                            <input type="text" id="peaPatrolCoordInput" placeholder="เช่น 13.136500, 101.032400" class="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white font-mono text-slate-800 pea-ops-num">
                            <input type="hidden" id="peaPatrolLinkedPinIdInput" value="">
                        </div>
                        <div>
                            <label for="peaPatrolNoteInput" class="block font-bold text-amber-950 mb-1">อาการที่พบ / รายละเอียดหน้างาน</label>
                            <textarea id="peaPatrolNoteInput" rows="2" placeholder="เช่น กิ่งยูคาลิปตัสพาดใกล้เฟส C ระยะ 30 ซม. ต้องใช้รถกระเช้า..." class="w-full px-3 py-2 rounded-xl border border-amber-300 bg-white text-slate-800"></textarea>
                        </div>
                        <div class="pea-patrol-upload-box flex items-center justify-between gap-2 p-2.5 rounded-xl">
                            <div class="flex items-center gap-2.5 min-w-0">
                                <div id="peaPatrolPhotoPreviewBox" class="w-11 h-11 rounded-lg bg-white border border-amber-300 flex items-center justify-center overflow-hidden shrink-0 text-[10px] font-semibold text-amber-700">ไม่มีรูป</div>
                                <div class="min-w-0">
                                    <div class="font-extrabold text-amber-950 truncate">ถ่ายรูปหน้างาน / ภาพความร้อน</div>
                                    <div id="peaPatrolPhotoStatusText" class="text-[10.5px] text-amber-800 truncate">แนบรูปประกอบให้ทีม PM ดูจุดก่อนเข้าทำ</div>
                                </div>
                            </div>
                            <label class="pea-patrol-photo-btn px-3 py-1.5 rounded-xl text-[11px] font-extrabold cursor-pointer whitespace-nowrap shrink-0 flex items-center transition">
                                เลือกรูปถ่าย
                                <input type="file" id="peaPatrolPhotoFileInput" accept="image/*" capture="environment" class="hidden" onchange="onPatrolPhotoFileSelected(event)">
                            </label>
                        </div>
                        <button type="button" id="btnSavePatrolDefect" onclick="saveLinePatrolDefect()" class="pea-patrol-save-btn w-full py-2.5 font-extrabold rounded-xl text-xs whitespace-nowrap transition">บันทึกปักหมุดจุดเสี่ยง</button>
                    </div>

                    <div class="pea-patrol-list-pane lg:col-span-7 p-4 flex flex-col justify-between space-y-3">
                        <div class="space-y-2.5">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <div class="inline-flex p-1 bg-indigo-50 border border-indigo-200 rounded-xl gap-1">
                                    <button type="button" id="peaPatrolTabOpen" onclick="setPatrolStatusFilter('open')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition">รอเข้าแผน PM</button>
                                    <button type="button" id="peaPatrolTabScheduled" onclick="setPatrolStatusFilter('scheduled')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition">จัดเข้าแผนแล้ว</button>
                                    <button type="button" id="peaPatrolTabAll" onclick="setPatrolStatusFilter('all')" class="px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition">ทั้งหมด</button>
                                </div>
                                <div class="flex items-center gap-1.5">
                                    <select id="peaPatrolUrgencyFilter" aria-label="กรองความเร่งด่วนจุดเสี่ยง" onchange="setPatrolUrgencyFilter(this.value)" class="px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-white text-[11px] font-bold text-indigo-950">
                                        <option value="all">ทุกระดับความเร่งด่วน</option>
                                        <option value="critical">เฉพาะด่วนมาก</option>
                                        <option value="medium">ปานกลาง</option>
                                        <option value="watch">เฝ้าระวัง</option>
                                    </select>
                                    <button type="button" id="btnTogglePatrolMapPins" onclick="togglePatrolMapMarkers()" class="px-2.5 py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 text-[11px] font-bold whitespace-nowrap shrink-0 transition">หมุดบนผัง: เปิด</button>
                                </div>
                            </div>
                            <div class="flex items-center justify-between text-[11px] text-slate-600 px-0.5">
                                <span id="peaPatrolListCountLabel" class="pea-ops-num font-semibold text-slate-700">รายการจุดเสี่ยง 0 จุด</span>
                                <button type="button" onclick="selectAllVisiblePatrolDefects()" class="text-indigo-700 hover:underline font-extrabold whitespace-nowrap">เลือกทั้งหมดในหน้านี้</button>
                            </div>
                            <div id="peaPatrolDefectsListBox" class="pea-patrol-list-scroll space-y-2 overflow-y-auto pr-0.5"></div>
                        </div>

                        <div class="pea-patrol-pm-box p-3.5 rounded-xl space-y-2.5">
                            <div class="flex flex-wrap items-center justify-between gap-1">
                                <span class="font-extrabold text-indigo-950 text-xs">รวบหมุดที่เลือก ➔ สร้างแผนดับไฟในปฏิทิน PM ทันที</span>
                                <span id="peaPatrolSelectedCountBadge" class="pea-ops-num text-[11px] font-extrabold text-indigo-800">เลือกไว้ 0 หมุด</span>
                            </div>
                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div>
                                    <label for="peaPatrolPmDateInput" class="block text-[10.5px] font-bold text-indigo-950 mb-0.5">วันที่แผนปฏิบัติงาน PM</label>
                                    <input type="date" id="peaPatrolPmDateInput" value="${getTomorrowLocalIso()}" class="w-full px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white font-semibold text-slate-800 pea-ops-num">
                                </div>
                                <div>
                                    <label for="peaPatrolPmTimeSelect" class="block text-[10.5px] font-bold text-indigo-950 mb-0.5">ช่วงเวลาดับไฟ / ปฏิบัติงาน</label>
                                    <select id="peaPatrolPmTimeSelect" class="w-full px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white font-semibold text-slate-800">
                                        <option value="09:00 - 12:00 น.">09:00 - 12:00 น.</option>
                                        <option value="13:00 - 16:00 น.">13:00 - 16:00 น.</option>
                                        <option value="08:30 - 16:30 น.">08:30 - 16:30 น. (เต็มวัน)</option>
                                        <option value="09:00 - 15:00 น.">09:00 - 15:00 น.</option>
                                    </select>
                                </div>
                                <div>
                                    <label for="peaPatrolPmSwitchingSelect" class="block text-[10.5px] font-bold text-indigo-950 mb-0.5">ลักษณะการดับไฟ</label>
                                    <select id="peaPatrolPmSwitchingSelect" class="w-full px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white font-semibold text-slate-800">
                                        <option value="need_off">ต้องขอดับไฟปฏิบัติงาน</option>
                                        <option value="hotline">ทีม Hotline (ไม่ดับไฟ)</option>
                                    </select>
                                </div>
                            </div>
                            <button type="button" onclick="batchConvertSelectedPatrolToPmPlan()" class="pea-patrol-pm-btn w-full py-2.5 font-extrabold rounded-xl text-xs whitespace-nowrap transition">สร้างแผนดับไฟในปฏิทิน PM จากหมุดที่เลือก</button>
                        </div>
                    </div>
                </div>
            </div>
        `,document.body.appendChild(modal)}function openLinePatrolModal(prefill=null){ensureLinePatrolModalDom();const hasMap=!!getLeafletMap();if(document.getElementById("btnStartPatrolMapPick")?.classList.toggle("hidden",!hasMap),document.getElementById("btnTogglePatrolMapPins")?.classList.toggle("hidden",!hasMap),prefill&&typeof prefill=="object"){if(resetLinePatrolForm(),prefill.lat!=null&&prefill.lon!=null){const cInp=document.getElementById("peaPatrolCoordInput");cInp&&(cInp.value=`${Number(prefill.lat).toFixed(6)}, ${Number(prefill.lon).toFixed(6)}`)}if(prefill.feeder){const fInp=document.getElementById("peaPatrolFeederInput");fInp&&(fInp.value=String(prefill.feeder).toUpperCase())}if(prefill.poleOrEquip){const pInp=document.getElementById("peaPatrolPoleInput");pInp&&(pInp.value=String(prefill.poleOrEquip))}if(prefill.linkedPinId){const lInp=document.getElementById("peaPatrolLinkedPinIdInput");lInp&&(lInp.value=String(prefill.linkedPinId))}}document.getElementById("peaLinePatrolModal")?.classList.remove("hidden"),renderLinePatrolList()}function openLinePatrolForScadaPin(pinId){const p=getScopedScadaPins().find(x=>x&&x.id===pinId);if(getLeafletMap()?.closePopup?.(),!p){openLinePatrolModal();return}openLinePatrolModal({lat:p.lat,lon:p.lon,feeder:p.scadaNode?.fd||"",poleOrEquip:p.name||"",linkedPinId:p.id})}function closeLinePatrolModal(){document.getElementById("peaLinePatrolModal")?.classList.add("hidden")}function onPatrolTypeSelectChange(val){val==="thermo"&&(document.getElementById("peaPatrolUrgencySelect").value="critical",document.getElementById("peaPatrolTempInput")?.focus())}async function onPatrolPhotoFileSelected(ev){const file=ev?.target?.files?.[0];if(!file)return;const statusEl=document.getElementById("peaPatrolPhotoStatusText");statusEl&&(statusEl.textContent="กำลังย่อขนาดรูปถ่าย...");const dataUrl=await compressPatrolPhotoFile(file);state.patrolPendingPhotoDataUrl=dataUrl;const box=document.getElementById("peaPatrolPhotoPreviewBox");box&&(box.innerHTML=dataUrl?`<img src="${dataUrl}" alt="รูปจุดเสี่ยงลาดตระเวน" referrerPolicy="no-referrer" class="w-full h-full object-cover">`:"ไม่มีรูป"),statusEl&&(statusEl.textContent=dataUrl?"แนบรูปถ่ายจุดเสี่ยงเรียบร้อยแล้ว":"ไม่สามารถอ่านไฟล์รูปได้")}function resetLinePatrolForm(){state.patrolEditingId="",state.patrolPendingPhotoDataUrl="";const setVal=(id,v)=>{const el=document.getElementById(id);el&&(el.value=v)};setVal("peaPatrolTypeSelect","tree"),setVal("peaPatrolUrgencySelect","medium"),setVal("peaPatrolFeederInput",getActiveFeederFilter()!=="ALL"?getActiveFeederFilter():""),setVal("peaPatrolPoleInput",""),setVal("peaPatrolTempInput",""),setVal("peaPatrolCoordInput",""),setVal("peaPatrolLinkedPinIdInput",""),setVal("peaPatrolNoteInput","");const fInp=document.getElementById("peaPatrolPhotoFileInput");fInp&&(fInp.value="");const box=document.getElementById("peaPatrolPhotoPreviewBox");box&&(box.textContent="ไม่มีรูป");const stTxt=document.getElementById("peaPatrolPhotoStatusText");stTxt&&(stTxt.textContent="แนบรูปประกอบเพื่อให้ทีมงาน PM ดูจุดก่อนเข้าทำ");const head=document.getElementById("peaPatrolFormHeading");head&&(head.textContent="บันทึกหมุดจุดเสี่ยงใหม่")}function fillPatrolCurrentGps(){if(!navigator.geolocation){showToastSafe("อุปกรณ์นี้ไม่รองรับการดึงพิกัด GPS");return}showToastSafe("กำลังดึงพิกัด GPS ปัจจุบัน..."),navigator.geolocation.getCurrentPosition(pos=>{const cInp=document.getElementById("peaPatrolCoordInput");cInp&&(cInp.value=`${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`),showToastSafe("ดึงพิกัด GPS สำเร็จ")},()=>showToastSafe("ไม่สามารถดึงพิกัด GPS ได้ กรุณากรอกพิกัดหรือแตะเลือกบนผัง"),{enableHighAccuracy:!0,timeout:7e3})}function stopPatrolMapPickMode(){if(state.patrolPickActive=!1,state.patrolPickHandler){try{getLeafletMap()?.off("click",state.patrolPickHandler)}catch{}state.patrolPickHandler=null}document.getElementById("labeledInteractiveMap")?.classList.remove("pea-patrol-pick-cursor"),document.getElementById("peaPatrolMapPickBanner")?.remove()}function startPatrolMapPickMode(){const map=getLeafletMap();if(!map){showToastSafe("กรุณาเปิดหน้าแผนที่ SCADA เพื่อจิ้มเลือกตำแหน่งบนผัง");return}stopPatrolMapPickMode(),closeLinePatrolModal(),state.patrolPickActive=!0;const mapEl=document.getElementById("labeledInteractiveMap");if(mapEl?.classList.add("pea-patrol-pick-cursor"),!document.getElementById("peaPatrolMapPickBanner")&&mapEl?.parentElement){const banner=document.createElement("div");banner.id="peaPatrolMapPickBanner",banner.className="absolute top-3 left-1/2 -translate-x-1/2 z-[520] bg-amber-500 text-slate-950 px-3.5 py-1.5 rounded-xl shadow-lg font-extrabold text-xs flex items-center gap-2",banner.innerHTML='<span>แตะบนแผนที่ผังสายไฟเพื่อปักหมุดจุดเสี่ยงลาดตระเวน</span><button type="button" onclick="cancelPatrolMapPickMode()" class="px-2 py-0.5 bg-slate-900 text-white rounded-lg text-[11px] font-bold">ยกเลิก</button>',typeof L<"u"&&L.DomEvent&&L.DomEvent.disableClickPropagation(banner),mapEl.parentElement.appendChild(banner)}const onceClick=ev=>{if(!state.patrolPickActive)return;stopPatrolMapPickMode();const la=ev?.latlng?.lat,lo=ev?.latlng?.lng;if(ensureLinePatrolModalDom(),isFinite(la)&&isFinite(lo)){const cInp=document.getElementById("peaPatrolCoordInput");cInp&&(cInp.value=`${la.toFixed(6)}, ${lo.toFixed(6)}`)}document.getElementById("peaLinePatrolModal")?.classList.remove("hidden"),renderLinePatrolList()};state.patrolPickHandler=onceClick,map.once("click",onceClick)}function parseLatLonInput(rawStr){const s=String(rawStr||"").trim();if(!s)return null;if(typeof window.deepParseCoords=="function"){const c=window.deepParseCoords(s);if(c&&isFinite(c.lat)&&isFinite(c.lon))return{lat:Number(c.lat.toFixed(6)),lon:Number(c.lon.toFixed(6))}}const m=s.match(/(-?\d{1,2}\.\d+)\s*[,\s]\s*(-?\d{2,3}\.\d+)/);if(!m)return null;const la=parseFloat(m[1]),lo=parseFloat(m[2]);return!isFinite(la)||!isFinite(lo)||Math.abs(la)>90||Math.abs(lo)>180?null:{lat:Number(la.toFixed(6)),lon:Number(lo.toFixed(6))}}async function saveLinePatrolDefect(){if(isViewerReadOnly()){showToastSafe("บัญชีผู้ชม (Viewer) ไม่สามารถบันทึกหมุดจุดเสี่ยงได้");return}const coordRaw=document.getElementById("peaPatrolCoordInput")?.value||"",coord=parseLatLonInput(coordRaw);if(!coord){showToastSafe("กรุณาระบุพิกัดจุดเสี่ยง (Lat, Lon) หรือกดปุ่มดึง GPS / แตะเลือกบนผัง"),document.getElementById("peaPatrolCoordInput")?.focus();return}const defectType=document.getElementById("peaPatrolTypeSelect")?.value||"tree",urgency=document.getElementById("peaPatrolUrgencySelect")?.value||"medium",feeder=String(document.getElementById("peaPatrolFeederInput")?.value||"").trim().toUpperCase(),poleOrEquip=String(document.getElementById("peaPatrolPoleInput")?.value||"").trim(),tempVal=parseFloat(document.getElementById("peaPatrolTempInput")?.value||""),note=String(document.getElementById("peaPatrolNoteInput")?.value||"").trim(),linkedPinId=String(document.getElementById("peaPatrolLinkedPinIdInput")?.value||"").trim(),ownerGroup=getWriteBranchGroup(),nowIso=new Date().toISOString(),all=readShardedRecords(STORAGE_KEY_PATROL,SHARD_PREFIX_PATROL),newId=state.patrolEditingId||"ptl_"+Date.now()+"_"+Math.random().toString(36).slice(2,6),idx=all.findIndex(x=>x&&x.id===newId),existingRec=idx!==-1?all[idx]:null,pendingDataUrl=state.patrolPendingPhotoDataUrl||"",isNewBase64Photo=pendingDataUrl.startsWith("data:image/")&&pendingDataUrl!==(existingRec?.photoDataUrl||""),record={id:newId,ownerGroup,defectType,urgency,feeder,poleOrEquip,tempC:isFinite(tempVal)&&tempVal>0?Number(tempVal.toFixed(1)):null,lat:coord.lat,lon:coord.lon,linkedPinId,note,photoDataUrl:pendingDataUrl,photoDriveUrl:pendingDataUrl?isNewBase64Photo?"":existingRec?.photoDriveUrl||"":"",photoFileId:pendingDataUrl?isNewBase64Photo?"":existingRec?.photoFileId||"":"",status:existingRec?.status||"open",reportedBy:existingRec?.reportedBy||getCurrentUserDisplay(),createdAt:existingRec?.createdAt||nowIso,updatedAt:nowIso};idx!==-1?all[idx]={...all[idx],...record}:all.push(record),state.patrolSelectedIds.add(newId),await writeAndSyncShardedRecords(STORAGE_KEY_PATROL,SHARD_PREFIX_PATROL,all,ownerGroup),resetLinePatrolForm(),renderLinePatrolList(),renderPatrolMarkersOnMap(),updateLiveOpsBadges(),showToastSafe("บันทึกหมุดจุดเสี่ยงลาดตระเวนสายเรียบร้อยแล้ว"),pendingDataUrl.startsWith("data:image/")&&!record.photoDriveUrl&&navigator.onLine!==!1&&uploadOpsPhotoToDriveIfOnline(pendingDataUrl,ownerGroup,`ลาดตระเวน_${feeder||defectType}_${poleOrEquip||newId}`).then(async uploaded=>{if(!uploaded?.driveUrl)return;const latestAll=readShardedRecords(STORAGE_KEY_PATROL,SHARD_PREFIX_PATROL),tIdx=latestAll.findIndex(x=>x&&x.id===newId&&!x.deleted&&!x._deleted);tIdx!==-1&&(latestAll[tIdx]={...latestAll[tIdx],photoDriveUrl:uploaded.driveUrl,photoFileId:uploaded.fileId||"",updatedAt:new Date().toISOString()},await writeAndSyncShardedRecords(STORAGE_KEY_PATROL,SHARD_PREFIX_PATROL,latestAll,ownerGroup),renderLinePatrolList(),renderPatrolMarkersOnMap())}).catch(()=>{})}async function deletePatrolDefect(defectId){isViewerReadOnly()||confirmSafe("ยืนยันลบหมุดจุดเสี่ยงลาดตระเวนรายการนี้หรือไม่?",async()=>{const all=readShardedRecords(STORAGE_KEY_PATROL,SHARD_PREFIX_PATROL),idx=all.findIndex(x=>x&&x.id===defectId);if(idx===-1)return;const grp=all[idx].ownerGroup||getWriteBranchGroup();all[idx]={id:defectId,ownerGroup:grp,deleted:!0,_deleted:!0,updatedAt:new Date().toISOString()},state.patrolSelectedIds.delete(defectId),await writeAndSyncShardedRecords(STORAGE_KEY_PATROL,SHARD_PREFIX_PATROL,all,grp),renderLinePatrolList(),renderPatrolMarkersOnMap(),updateLiveOpsBadges(),showToastSafe("ลบหมุดจุดเสี่ยงเรียบร้อยแล้ว")},"ยืนยันลบหมุดจุดเสี่ยง")}function togglePatrolSelectCheckbox(defectId,checked){checked?state.patrolSelectedIds.add(defectId):state.patrolSelectedIds.delete(defectId);const bdg=document.getElementById("peaPatrolSelectedCountBadge");bdg&&(bdg.textContent=`เลือกไว้ ${state.patrolSelectedIds.size} หมุด`)}function setPatrolStatusFilter(st){state.patrolFilterStatus=st||"open",renderLinePatrolList()}function setPatrolUrgencyFilter(urg){state.patrolFilterUrgency=urg||"all",renderLinePatrolList()}function getFilteredPatrolList(){return getScopedPatrolDefects(!1).filter(d=>!(state.patrolFilterStatus==="open"&&(d.status==="scheduled"||d.status==="resolved")||state.patrolFilterStatus==="scheduled"&&d.status!=="scheduled"||state.patrolFilterUrgency!=="all"&&d.urgency!==state.patrolFilterUrgency))}function selectAllVisiblePatrolDefects(){const visible=getFilteredPatrolList(),allSelected=visible.length>0&&visible.every(d=>state.patrolSelectedIds.has(d.id));visible.forEach(d=>{allSelected?state.patrolSelectedIds.delete(d.id):state.patrolSelectedIds.add(d.id)}),renderLinePatrolList()}function renderLinePatrolList(){const box=document.getElementById("peaPatrolDefectsListBox");if(!box)return;const Core=getCore();["open","scheduled","all"].forEach(k=>{const btnId=k==="open"?"peaPatrolTabOpen":k==="scheduled"?"peaPatrolTabScheduled":"peaPatrolTabAll",btn=document.getElementById(btnId);if(!btn)return;const act=state.patrolFilterStatus===k;btn.className=`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition ${act?"bg-indigo-600 text-white shadow-sm":"text-indigo-900/75 hover:text-indigo-950 hover:bg-white/70"}`});const toggleBtn=document.getElementById("btnTogglePatrolMapPins");toggleBtn&&(toggleBtn.textContent=state.patrolLayerVisible?"หมุดบนผัง: เปิด":"หมุดบนผัง: ซ่อน",toggleBtn.className=`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold whitespace-nowrap shrink-0 transition ${state.patrolLayerVisible?"border-emerald-300 bg-emerald-50 text-emerald-800":"border-slate-300 bg-slate-100 text-slate-600"}`);const list=getFilteredPatrolList(),allActiveIds=new Set(getScopedPatrolDefects(!1).map(d=>d.id));Array.from(state.patrolSelectedIds).forEach(id=>{allActiveIds.has(id)||state.patrolSelectedIds.delete(id)});const cntLbl=document.getElementById("peaPatrolListCountLabel");cntLbl&&(cntLbl.textContent=`รายการจุดเสี่ยง ${list.length} จุด`);const selBdg=document.getElementById("peaPatrolSelectedCountBadge");if(selBdg&&(selBdg.textContent=`เลือกไว้ ${state.patrolSelectedIds.size} หมุด`),list.length===0){box.innerHTML=`
                <div class="p-6 text-center rounded-xl border border-amber-200 bg-amber-50 text-amber-900 space-y-1">
                    <div class="font-extrabold text-amber-950">ยังไม่มีหมุดจุดเสี่ยงในตัวกรองนี้</div>
                    <div class="text-[11px]">กรอกข้อมูลด้านบน/ซ้าย หรือกด "แตะเลือกบนผัง" เพื่อปักหมุดกิ่งไม้ใกล้สาย ลูกถ้วยบิ่น รังนก หรือจุดร้อนผิดปกติ</div>
                </div>
            `;return}box.innerHTML=list.map(d=>{const tMeta=Core?.PATROL_DEFECT_TYPES?.[d.defectType]||{labelTh:"จุดเสี่ยงในแนวสาย"},checked=state.patrolSelectedIds.has(d.id),urgText=d.urgency==="critical"?"ด่วนมาก":d.urgency==="medium"?"ปานกลาง":"เฝ้าระวัง",urgColor=d.urgency==="critical"?"text-rose-700":d.urgency==="medium"?"text-amber-800":"text-sky-800",cardTone=checked?"border-indigo-400 bg-indigo-50":d.urgency==="critical"?"border-rose-200 bg-rose-50":d.urgency==="medium"?"border-amber-200 bg-amber-50":"border-sky-200 bg-sky-50",sId=escJsAttr(d.id),photoSrc=d.photoDataUrl||d.photoDriveUrl||"",thumb=photoSrc?`<img src="${escHtml(photoSrc)}" alt="${escHtml(tMeta.labelTh)}" referrerPolicy="no-referrer" class="pea-patrol-thumb rounded-lg object-cover border border-amber-200 shrink-0">`:"";return`
                <div class="p-2.5 rounded-xl border ${cardTone} flex items-start gap-2.5 transition">
                    <input type="checkbox" aria-label="เลือกหมุด ${escHtml(tMeta.labelTh)}" ${checked?"checked":""} onchange="togglePatrolSelectCheckbox('${sId}', this.checked)" class="mt-1 w-4 h-4 accent-indigo-600 rounded shrink-0">
                    ${thumb}
                    <div class="flex-1 min-w-0 space-y-0.5">
                        <div class="flex flex-wrap items-center justify-between gap-1">
                            <span class="font-extrabold text-slate-900 truncate">${escHtml(tMeta.labelTh)}${d.poleOrEquip?` · ${escHtml(d.poleOrEquip)}`:""}</span>
                            <span class="text-[11px] font-extrabold ${urgColor} pea-ops-num">${urgText}${d.tempC?` · ${Number(d.tempC)}°C`:""}</span>
                        </div>
                        <div class="text-[11px] text-slate-600 pea-ops-num">
                            ${d.feeder?`วงจร ${escHtml(d.feeder)} · `:""}พิกัด ${Number(d.lat).toFixed(5)}, ${Number(d.lon).toFixed(5)} · โดย ${escHtml(d.reportedBy||"-")}
                            ${d.status==="scheduled"?` · จัดเข้าแผน PM (${escHtml(d.pmDate||"เรียบร้อย")})`:""}
                        </div>
                        ${d.note?`<div class="text-[11px] text-slate-800 break-words">${escHtml(d.note)}</div>`:""}
                    </div>
                    <div class="flex flex-col gap-1 shrink-0">
                        <button type="button" onclick="flyToScadaAuditTarget(${Number(d.lat)}, ${Number(d.lon)}, '${escJsAttr(d.linkedPinId||"")}')" class="px-2.5 py-1 bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 rounded-lg font-bold text-[10.5px] whitespace-nowrap transition">ดูจุด</button>
                        ${isViewerReadOnly()?"":`<button type="button" onclick="deletePatrolDefect('${sId}')" class="px-2.5 py-1 bg-rose-100 hover:bg-rose-200 text-rose-800 border border-rose-200 rounded-lg font-bold text-[10.5px] whitespace-nowrap transition">ลบ</button>`}
                    </div>
                </div>
            `}).join("")}async function batchConvertSelectedPatrolToPmPlan(){if(isViewerReadOnly()){showToastSafe("บัญชีผู้ชม (Viewer) ไม่สามารถสร้างแผน PM ได้");return}const Core=getCore();if(!Core)return;const selected=getScopedPatrolDefects(!1).filter(d=>state.patrolSelectedIds.has(d.id));if(selected.length===0){showToastSafe("กรุณาติ๊กเลือกหมุดจุดเสี่ยงอย่างน้อย 1 จุดเพื่อสร้างแผน PM");return}const dateIso=document.getElementById("peaPatrolPmDateInput")?.value||getTomorrowLocalIso(),timeSlot=document.getElementById("peaPatrolPmTimeSelect")?.value||"09:00 - 12:00 น.",swMode=document.getElementById("peaPatrolPmSwitchingSelect")?.value||"need_off",draft=Core.aggregatePatrolDefectsToPmDraft(selected,{date:dateIso,timeSlot,requiresOutage:swMode!=="hotline"});if(!draft)return;const ownerGroup=getWriteBranchGroup();let createdPlan=null;if(typeof window.createPmPlanFromLinePatrol!="function"){const lazyLoader=window.ensurePmCalendarLoaded||window.PeaLazyModules?.ensurePmCalendarLoaded;if(typeof lazyLoader=="function")try{await lazyLoader(!1)}catch{}}if(typeof window.createPmPlanFromLinePatrol=="function")createdPlan=await window.createPmPlanFromLinePatrol({...draft,ownerGroup});else{const nowIso2=new Date().toISOString(),fallbackRecord={id:"pm_"+Date.now()+"_"+Math.random().toString(36).slice(2,6),title:draft.title,category:draft.category||"patrol",pinColor:draft.pinColor||"orange",switchingStatus:draft.switchingStatus||"need_off",siteNotifyStatus:"none",equipGroups22kV:[],equipGroups115kV:[],equipChain22kV:"",equipChain115kV:"",photoIds:draft.photoIds||[],oz:null,pub:!1,pubNote:"",pubPlaces:"",pubLiveState:"",pubLiveEta:"",pubLiveAt:"",pubLiveNote:"",date:draft.date||dateIso,timeSlot:draft.timeSlot||timeSlot,notifyDaysBefore:draft.notifyDaysBefore||3,repeatMonths:0,alertMode:"standard",customAlertTimes:[],alertBaselineAt:nowIso2,createdAt:nowIso2,linkedPinId:draft.linkedPinId||"",equipCode:draft.equipCode||"",feeder:draft.feeder||"",note:draft.note||"",lat:draft.lat,lon:draft.lon,gpsLink:draft.gpsLink||"",status:"pending",ownerGroup,createdBy:getCurrentUserDisplay(),updatedBy:getCurrentUserDisplay(),updatedAt:nowIso2};try{const existingPlans=JSON.parse(localStorage.getItem("elec_pm_calendar_plans_v1")||"[]"),arr=Array.isArray(existingPlans)?existingPlans:[];arr.push(fallbackRecord),localStorage.setItem("elec_pm_calendar_plans_v1",JSON.stringify(arr)),createdPlan=fallbackRecord}catch{}}if(!createdPlan){showToastSafe("ไม่สามารถบันทึกแผน PM ได้ กรุณาตรวจสอบสิทธิ์ผู้ใช้งาน");return}const allStored=readShardedRecords(STORAGE_KEY_PATROL,SHARD_PREFIX_PATROL),selSet=new Set(selected.map(d=>d.id)),nowIso=new Date().toISOString();allStored.forEach(item=>{item&&selSet.has(item.id)&&(item.status="scheduled",item.pmPlanId=createdPlan.id,item.pmDate=dateIso,item.updatedAt=nowIso)}),state.patrolSelectedIds.clear(),await writeAndSyncShardedRecords(STORAGE_KEY_PATROL,SHARD_PREFIX_PATROL,allStored,ownerGroup),renderLinePatrolList(),renderPatrolMarkersOnMap(),updateLiveOpsBadges(),closeLinePatrolModal(),showToastSafe(`รวบ ${selected.length} หมุดจุดเสี่ยง สร้างเป็นแผน PM วันที่ ${dateIso} สำเร็จ`),typeof window.openPmCalendarModal=="function"&&setTimeout(()=>window.openPmCalendarModal(),160)}function togglePatrolMapMarkers(){state.patrolLayerVisible=!state.patrolLayerVisible,renderPatrolMarkersOnMap(),renderLinePatrolList()}function renderPatrolMarkersOnMap(){const map=getLeafletMap();if(!map||typeof L>"u")return;if(state.patrolLayerGroup||(state.patrolLayerGroup=L.layerGroup()),state.patrolLayerGroup.clearLayers(),!state.patrolLayerVisible){map.hasLayer(state.patrolLayerGroup)&&map.removeLayer(state.patrolLayerGroup);return}map.hasLayer(state.patrolLayerGroup)||state.patrolLayerGroup.addTo(map);const Core=getCore();getScopedPatrolDefects(!1).filter(d=>d.status!=="resolved").forEach(d=>{const la=Number(d.lat),lo=Number(d.lon);if(!isFinite(la)||!isFinite(lo))return;const bg=d.status==="scheduled"?"#4f46e5":d.urgency==="critical"?"#dc2626":d.urgency==="medium"?"#d97706":"#0d9488",sym=d.defectType==="thermo"?"🌡":d.defectType==="tree"?"🌲":"⚠",icon=L.divIcon({className:"",html:`<div class="pea-patrol-map-pin" style="background:${bg};">${sym}</div>`,iconSize:[26,26],iconAnchor:[13,13]}),tMeta=Core?.PATROL_DEFECT_TYPES?.[d.defectType]||{labelTh:"จุดเสี่ยงลาดตระเวน"},sId=escJsAttr(d.id),mk=L.marker([la,lo],{icon});mk.bindPopup(`
                <div style="font-family:'Prompt',sans-serif;min-width:220px;" class="space-y-1.5 text-xs">
                    <div class="font-extrabold text-slate-900">${escHtml(tMeta.labelTh)}</div>
                    <div class="text-[11px] text-slate-600 pea-ops-num">${d.feeder?`วงจร ${escHtml(d.feeder)} · `:""}${d.poleOrEquip?`${escHtml(d.poleOrEquip)} · `:""}${d.tempC?`${Number(d.tempC)}°C`:""}</div>
                    ${d.note?`<div class="text-[11px] text-slate-700">${escHtml(d.note)}</div>`:""}
                    ${d.photoDataUrl||d.photoDriveUrl?`<img src="${escHtml(d.photoDataUrl||d.photoDriveUrl)}" alt="${escHtml(tMeta.labelTh)}" referrerPolicy="no-referrer" class="pea-patrol-popup-photo w-full object-cover rounded-lg border border-slate-200">`:""}
                    <div class="pt-1 flex gap-1.5">
                        <button type="button" onclick="openLinePatrolAndSelect('${sId}')" class="flex-1 py-1.5 px-2 bg-indigo-600 text-white rounded-lg font-extrabold text-[10.5px]">จัดเข้าแผนดับไฟ PM</button>
                    </div>
                </div>
            `),mk.addTo(state.patrolLayerGroup)})}function openLinePatrolAndSelect(defectId){defectId&&state.patrolSelectedIds.add(defectId),getLeafletMap()?.closePopup?.(),openLinePatrolModal()}function loadRadarPrefs(){try{const p=JSON.parse(localStorage.getItem(STORAGE_KEY_RADAR_PREFS)||"{}");typeof p?.opacity=="number"&&p.opacity>=.2&&p.opacity<=.95&&(state.radarOpacity=p.opacity)}catch{}}function saveRadarPrefs(){try{localStorage.setItem(STORAGE_KEY_RADAR_PREFS,JSON.stringify({opacity:state.radarOpacity}))}catch{}}function syncRadarToolbarButtonUI(){const btn=document.getElementById("btnToggleWeatherRadarLayer");btn&&(btn.textContent=state.radarActive?"🌧️ เรดาร์ฝนสด: เปิด":"🌧️ เรดาร์ฝนสด: ปิด",btn.className=`bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded-xl text-[11px] font-bold transition border whitespace-nowrap shrink-0 ${state.radarActive?"text-cyan-300 border-cyan-400/70":"text-slate-400 border-slate-600"}`)}function ensureRadarPane(map){if(map&&!map.getPane("scadaWeatherRadarPane")){const pane=map.createPane("scadaWeatherRadarPane");pane.style.zIndex="355",pane.style.pointerEvents="none"}}function stopRadarPlayLoop(){state.radarPlayTimer&&(clearInterval(state.radarPlayTimer),state.radarPlayTimer=null)}function applyRadarFrameOnMap(frameIndex){const map=getLeafletMap();if(!map||!state.radarActive||typeof L>"u"||!state.radarFrames.length)return;const safeIdx=Math.max(0,Math.min(state.radarFrames.length-1,Number(frameIndex)||0));state.radarFrameIdx=safeIdx;const frame=state.radarFrames[safeIdx];if(!frame||!frame.path)return;ensureRadarPane(map);const tileUrl=`${state.radarHost}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`;if(state.radarTileLayer&&state.radarTileLayer.__framePath===frame.path&&map.hasLayer(state.radarTileLayer))state.radarTileLayer.setOpacity(state.radarOpacity);else{const nextLayer=L.tileLayer(tileUrl,{pane:"scadaWeatherRadarPane",opacity:state.radarOpacity,maxNativeZoom:7,maxZoom:20,crossOrigin:!0,attribution:"RainViewer"});nextLayer.__framePath=frame.path,nextLayer.addTo(map),state.radarTileLayer&&map.hasLayer(state.radarTileLayer)&&map.removeLayer(state.radarTileLayer),state.radarTileLayer=nextLayer}renderWeatherRadarHudBar()}async function fetchRainViewerFrames(force=!1){if(!force&&state.radarFrames.length>0&&Date.now()-state.radarLastFetchedMs<18e4)return!0;state.radarLoading=!0,state.radarErrorMsg="",renderWeatherRadarHudBar();try{const ctrl=new AbortController,tm=setTimeout(()=>ctrl.abort(),7e3),res=await fetch(RAINVIEWER_API_URL,{signal:ctrl.signal,cache:"no-store"});if(clearTimeout(tm),!res.ok)throw new Error(`HTTP ${res.status}`);const data=await res.json(),past=Array.isArray(data?.radar?.past)?data.radar.past:[],nowcast=Array.isArray(data?.radar?.nowcast)?data.radar.nowcast.slice(0,2):[],combined=[...past.map(f=>({time:f.time,path:f.path,isForecast:!1})),...nowcast.map(f=>({time:f.time,path:f.path,isForecast:!0}))];if(!combined.length)throw new Error("ไม่มีเฟรมเรดาร์");return state.radarHost=String(data?.host||"https://tilecache.rainviewer.com").replace(/\/+$/,""),state.radarFrames=combined,state.radarLastFetchedMs=Date.now(),state.radarFrameIdx=Math.max(0,past.length-1),state.radarLoading=!1,!0}catch{return state.radarLoading=!1,state.radarErrorMsg=navigator.onLine?"เซิร์ฟเวอร์เรดาร์เมฆฝนตอบสนองช้า กรุณากดรีเฟรชอีกครั้ง":"ขณะนี้ออฟไลน์ ไม่สามารถโหลดภาพเรดาร์เมฆฝนสดได้",renderWeatherRadarHudBar(),!1}}function renderWeatherRadarHudBar(){const mapEl=document.getElementById("labeledInteractiveMap");let hud=document.getElementById("peaWeatherRadarHudBar");if(!state.radarActive||!mapEl?.parentElement){hud?.remove();return}hud||(hud=document.createElement("div"),hud.id="peaWeatherRadarHudBar",hud.className="absolute top-2.5 right-2.5 z-[440] bg-slate-900/95 text-white px-3 py-2 rounded-xl shadow-xl border border-slate-700 text-[11px] w-72 space-y-1.5",typeof L<"u"&&L.DomEvent&&(L.DomEvent.disableClickPropagation(hud),L.DomEvent.disableScrollPropagation(hud)),mapEl.parentElement.appendChild(hud));const curFrame=state.radarFrames[state.radarFrameIdx]||null,timeStr=curFrame?`${formatRadarEpochTh(curFrame.time)}${curFrame.isForecast?" (พยากรณ์ล่วงหน้า)":" (เรดาร์สด)"}`:state.radarLoading?"กำลังโหลดเรดาร์...":"รอสัญญาณ";hud.innerHTML=`
            <div class="flex items-center justify-between gap-2">
                <span class="font-extrabold text-cyan-300">เรดาร์กลุ่มเมฆฝนสด 22kV</span>
                <div class="flex items-center gap-1">
                    <button type="button" aria-label="รีเฟรชเรดาร์ฝน" onclick="refreshWeatherRadarLayer()" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[10px]">รีเฟรช</button>
                    <button type="button" aria-label="ปิดเรดาร์ฝน" onclick="toggleWeatherRadarLayer(false)" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-rose-700 text-slate-200 font-bold text-[10px]">ปิด</button>
                </div>
            </div>
            ${state.radarErrorMsg?`<div class="text-[10.5px] text-amber-300">${escHtml(state.radarErrorMsg)}</div>`:`
                <div class="flex items-center gap-2">
                    <button type="button" onclick="toggleWeatherRadarPlay()" class="px-2 py-0.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-[10.5px] whitespace-nowrap shrink-0">${state.radarPlayTimer?"หยุดเล่น":"เล่นวน"}</button>
                    <input type="range" aria-label="เลื่อนช่วงเวลาเรดาร์ฝน" min="0" max="${Math.max(0,state.radarFrames.length-1)}" value="${state.radarFrameIdx}" oninput="scrubWeatherRadarFrame(this.value)" class="flex-1 accent-cyan-400">
                    <span class="pea-ops-num text-[10.5px] font-bold text-slate-200 shrink-0">${escHtml(timeStr)}</span>
                </div>
                <div class="flex items-center justify-between gap-2 text-[10px] text-slate-300">
                    <span>ความเข้มเมฆ: <b class="pea-ops-num">${Math.round(state.radarOpacity*100)}%</b></span>
                    <input type="range" aria-label="ความโปร่งใสเรดาร์ฝน" min="25" max="90" value="${Math.round(state.radarOpacity*100)}" oninput="setWeatherRadarOpacityPct(this.value)" class="w-28 accent-cyan-400">
                </div>
            `}
        `}async function toggleWeatherRadarLayer(forceState){const map=getLeafletMap(),next=typeof forceState=="boolean"?forceState:!state.radarActive;return state.radarActive=next,syncRadarToolbarButtonUI(),next?(loadRadarPrefs(),renderWeatherRadarHudBar(),await fetchRainViewerFrames(!1)&&state.radarActive&&applyRadarFrameOnMap(state.radarFrameIdx),state.radarActive):(stopRadarPlayLoop(),map&&state.radarTileLayer&&map.hasLayer(state.radarTileLayer)&&map.removeLayer(state.radarTileLayer),state.radarTileLayer=null,renderWeatherRadarHudBar(),!1)}async function refreshWeatherRadarLayer(){await fetchRainViewerFrames(!0)&&state.radarActive&&applyRadarFrameOnMap(state.radarFrameIdx)}function scrubWeatherRadarFrame(idxVal){stopRadarPlayLoop(),applyRadarFrameOnMap(Number(idxVal)||0)}function toggleWeatherRadarPlay(){if(state.radarPlayTimer){stopRadarPlayLoop(),renderWeatherRadarHudBar();return}state.radarFrames.length<=1||(state.radarPlayTimer=setInterval(()=>{if(!state.radarActive||!getLeafletMap()){stopRadarPlayLoop();return}const nextIdx=(state.radarFrameIdx+1)%state.radarFrames.length;applyRadarFrameOnMap(nextIdx)},850),renderWeatherRadarHudBar())}function setWeatherRadarOpacityPct(pctVal){const op=Math.max(.25,Math.min(.9,(Number(pctVal)||62)/100));state.radarOpacity=op,saveRadarPrefs(),state.radarTileLayer&&state.radarTileLayer.setOpacity(op),renderWeatherRadarHudBar()}function ensureShiftHandoverModalDom(){if(document.getElementById("peaShiftHandoverModal"))return;const modal=document.createElement("div");modal.id="peaShiftHandoverModal",modal.className="pea-ops-modal-backdrop fixed inset-0 bg-slate-950/75 hidden flex items-center justify-center backdrop-blur-sm",modal.setAttribute("role","dialog"),modal.setAttribute("aria-modal","true"),modal.setAttribute("aria-labelledby","peaShiftHandoverTitle"),modal.innerHTML=`
            <div class="pea-ops-modal-card bg-white rounded-2xl shadow-2xl w-full max-w-4xl overflow-hidden border border-teal-200 flex flex-col">
                <div class="pea-handover-header px-4 py-3 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <h3 id="peaShiftHandoverTitle" class="font-extrabold text-sm text-white">สมุดส่งมอบกะดิจิทัล &amp; แจ้งเตือนผังจ่ายไฟไม่ปกติ (Shift Handover &amp; Abnormal N.O. Alert)</h3>
                        <p id="peaShiftHandoverSubTitle" class="text-[11px] text-teal-100 mt-0.5">สรุปป้าย LOTO ค้าง สวิตช์พ่วง N.O. ที่ยังสับจ่ายชั่วคราว และงานค้าง เพื่อให้กะถัดไปกดรับทราบ</p>
                    </div>
                    <button type="button" aria-label="ปิดหน้าต่างส่งมอบกะ" onclick="closeShiftHandoverModal()" class="pea-ops-close-btn text-xl font-bold leading-none shrink-0">&times;</button>
                </div>
                <div id="peaShiftHandoverBody" class="pea-handover-body-bg p-4 overflow-y-auto flex-1 space-y-3.5 text-xs"></div>
                <div class="pea-handover-footer px-4 py-2.5 flex items-center justify-between gap-2">
                    <button type="button" id="btnBaselineNormalScadaGrid" onclick="captureCurrentGridAsNormalBaseline()" class="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition">ตั้งผังปัจจุบันเป็นค่าปกติ (Baseline)</button>
                    <button type="button" onclick="closeShiftHandoverModal()" class="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-xl text-xs whitespace-nowrap shrink-0 ml-auto transition">ปิดหน้าต่าง</button>
                </div>
            </div>
        `,document.body.appendChild(modal)}function openShiftHandoverModal(){ensureShiftHandoverModalDom(),document.getElementById("btnBaselineNormalScadaGrid")?.classList.toggle("hidden",!canEditScadaSafe()),document.getElementById("peaShiftHandoverModal")?.classList.remove("hidden"),renderShiftHandoverModalBody()}function closeShiftHandoverModal(){document.getElementById("peaShiftHandoverModal")?.classList.add("hidden")}const SHIFT_HANDOVER_SLOTS=["กะดึก (00:30 - 08:30 น.)","กะเช้า (08:30 - 16:30 น.)","กะเย็น (16:30 - 00:30 น.)"];function detectCurrentShiftName(nowMs=Date.now()){const bkk=new Date(nowMs+252e5),totalMin=bkk.getUTCHours()*60+bkk.getUTCMinutes();return totalMin>=30&&totalMin<510?SHIFT_HANDOVER_SLOTS[0]:totalMin>=510&&totalMin<990?SHIFT_HANDOVER_SLOTS[1]:SHIFT_HANDOVER_SLOTS[2]}function buildAutoHandoverSummaryText(gridAbnormal){const lines=[];return gridAbnormal.activeLotos.length>0&&lines.push(`ป้าย LOTO ยังไม่ปลด (${gridAbnormal.activeLotos.length} จุด): ${gridAbnormal.activeLotos.map(x=>`${x.name} [${x.reason}]`).join(", ")}`),gridAbnormal.abnormalSwitches.length>0&&lines.push(`สวิตช์ผิดจากผังปกติ (${gridAbnormal.abnormalSwitches.length} จุด): ${gridAbnormal.abnormalSwitches.map(x=>`${x.name} (${x.badgeTh})`).join(", ")}`),gridAbnormal.trippedDevices.length>0&&lines.push(`อุปกรณ์ทริป/ฟิวส์ขาดค้าง (${gridAbnormal.trippedDevices.length} จุด): ${gridAbnormal.trippedDevices.map(x=>x.name).join(", ")}`),gridAbnormal.pendingJobs.length>0&&lines.push(`ใบงานค้างส่งต่อ (${gridAbnormal.pendingJobs.length} งาน): ${gridAbnormal.pendingJobs.slice(0,4).map(j=>j.title).join(", ")}`),lines.length===0&&lines.push("ผังวงจรจ่ายไฟ 22kV อยู่ในสภาพปกติ ไม่มีป้าย LOTO ค้าง และไม่มีสวิตช์พ่วง N.O. สับค้าง"),lines.join(`
`)}async function captureCurrentGridAsNormalBaseline(){if(!canEditScadaSafe()){showToastSafe("โหมดดูอย่างเดียวหรือโหมดซ้อม ไม่สามารถบันทึกค่าผังปกติได้");return}const hooks=getScadaHooks();if(typeof hooks?.commitPinsUpdate!="function"){showToastSafe("กรุณาเปิดหน้าแผนที่ SCADA เพื่อตั้งค่าผังปกติ");return}confirmSafe(`ยืนยันบันทึกสถานะสวิตช์ (สับ N.C. / ปลด N.O.) ทั้งหมดในสาขาปัจจุบันให้เป็น "ค่าผังจ่ายไฟปกติ (Normal Baseline)" หรือไม่?
(สวิตช์ที่ติดป้าย LOTO หรือทริปอยู่จะถูกข้ามเพื่อความปลอดภัย)`,async()=>{const grp=getActiveBranchGroup();let count=0;await hooks.commitPinsUpdate(pins=>(pins.forEach(p=>{if(!p||!p.scadaNode||grp&&p.ownerGroup&&String(p.ownerGroup).trim()!==grp)return;const t=String(p.scadaNode.t||"").toUpperCase();["CB","RC","VB","VS","VSC","S","DF"].includes(t)&&(p.scadaNode.loto||p.scadaNode.st==="F"||(p.scadaNode.normSt=p.scadaNode.st==="O"?"O":"C",p.updatedAt=bumpPinUpdatedIso(p),count++))}),count>0),`บันทึกค่าสถานะผังปกติ (Baseline) สำเร็จ ${count} สวิตช์`),renderShiftHandoverModalBody(),updateLiveOpsBadges()},"บันทึกค่าผังจ่ายไฟปกติ")}async function setSingleSwitchNormalBaseline(pinId,normState){if(!canEditScadaSafe())return;const hooks=getScadaHooks();if(typeof hooks?.commitPinsUpdate!="function")return;const cleanNorm=normState==="O"||normState==="C"?normState:"";await hooks.commitPinsUpdate(pins=>{const tg=pins.find(p=>p&&p.id===pinId);return!tg||!tg.scadaNode?!1:(cleanNorm?tg.scadaNode.normSt=cleanNorm:delete tg.scadaNode.normSt,tg.updatedAt=bumpPinUpdatedIso(tg),!0)},cleanNorm==="O"?"ตั้งเป็นจุดแบ่งเขตปกติปลด (Normal-Open) แล้ว":"ตั้งเป็นสวิตช์ปกติสับ (Normal-Closed) แล้ว"),renderShiftHandoverModalBody(),updateLiveOpsBadges()}async function submitShiftHandoverLog(){if(isViewerReadOnly()){showToastSafe("บัญชีผู้ชม (Viewer) ไม่สามารถบันทึกส่งมอบกะได้");return}const shiftLabel=document.getElementById("peaHandoverShiftSelect")?.value||detectCurrentShiftName(),note=String(document.getElementById("peaHandoverNoteTextarea")?.value||"").trim();if(!note){showToastSafe("กรุณาระบุรายละเอียดส่งมอบกะ"),document.getElementById("peaHandoverNoteTextarea")?.focus();return}const ab=computeCurrentGridSummary().gridAbnormal,ownerGroup=getWriteBranchGroup(),nowIso=new Date().toISOString(),record={id:"shf_"+Date.now()+"_"+Math.random().toString(36).slice(2,6),ownerGroup,shiftLabel,outgoingUser:getCurrentUserDisplay(),note,lotoCount:ab.activeLotos.length,abnormalSwitchCount:ab.abnormalSwitches.length,pendingJobCount:ab.pendingJobs.length,snapshotItems:[...ab.activeLotos.map(x=>`LOTO: ${x.name} (${x.reason})`),...ab.abnormalSwitches.map(x=>`${x.badgeTh}: ${x.name}`),...ab.trippedDevices.map(x=>`ทริปค้าง: ${x.name}`)].slice(0,15),ackBy:"",ackAt:"",createdAt:nowIso,updatedAt:nowIso},all=readShardedRecords(STORAGE_KEY_HANDOVER,SHARD_PREFIX_HANDOVER);all.push(record),await writeAndSyncShardedRecords(STORAGE_KEY_HANDOVER,SHARD_PREFIX_HANDOVER,all,ownerGroup),renderShiftHandoverModalBody(),updateLiveOpsBadges(),showToastSafe("บันทึกส่งมอบกะเรียบร้อยแล้ว รอกะถัดไปกดรับทราบ")}async function acknowledgeShiftHandover(handoverId){if(isViewerReadOnly()){showToastSafe("บัญชีผู้ชม (Viewer) ไม่สามารถกดรับมอบกะได้");return}const all=readShardedRecords(STORAGE_KEY_HANDOVER,SHARD_PREFIX_HANDOVER),idx=all.findIndex(x=>x&&x.id===handoverId);if(idx===-1)return;const nowIso=new Date().toISOString();all[idx]={...all[idx],ackBy:getCurrentUserDisplay(),ackAt:nowIso,updatedAt:nowIso};const grp=all[idx].ownerGroup||getWriteBranchGroup();await writeAndSyncShardedRecords(STORAGE_KEY_HANDOVER,SHARD_PREFIX_HANDOVER,all,grp),renderShiftHandoverModalBody(),updateLiveOpsBadges(),showToastSafe("ยืนยันรับทราบการรับมอบกะเรียบร้อยแล้ว")}function copyShiftHandoverToLine(){const shiftLabel=document.getElementById("peaHandoverShiftSelect")?.value||detectCurrentShiftName(),note=String(document.getElementById("peaHandoverNoteTextarea")?.value||"").trim(),text=`สรุปส่งมอบกะ (${getActiveBranchGroup()||"ทุกสาขา"})
รอบเวร: ${shiftLabel}
ผู้ส่งเวร: ${getCurrentUserDisplay()}
เวลา: ${formatBkkStamp(Date.now())}
----------------
${note}`;navigator.clipboard?.writeText&&navigator.clipboard.writeText(text).then(()=>showToastSafe("คัดลอกข้อความส่งมอบกะสำหรับวางใน LINE แล้ว")).catch(()=>{})}function renderShiftHandoverModalBody(){const body=document.getElementById("peaShiftHandoverBody");if(!body)return;const ab=computeCurrentGridSummary().gridAbnormal,logs=getScopedHandoverLogs(),hasMap=!!getLeafletMap(),grpLabel=getActiveBranchGroup()||"ทุกสาขา",subTitle=document.getElementById("peaShiftHandoverSubTitle");subTitle&&(subTitle.textContent=`สังกัด: ${grpLabel} · ตรวจสอบสถานะผังจ่ายไฟ ป้าย LOTO และรายการส่งต่อเวรแบบเรียลไทม์`);const kpiStrip=`
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pea-ops-num">
                <div class="p-3 rounded-xl border ${ab.activeLotos.length>0?"bg-rose-50 border-rose-300":"bg-emerald-50 border-emerald-200"}">
                    <div class="text-[11px] font-bold ${ab.activeLotos.length>0?"text-rose-900":"text-emerald-900"}">ป้ายล็อก LOTO ค้าง</div>
                    <div class="text-lg font-extrabold mt-0.5 ${ab.activeLotos.length>0?"text-rose-700":"text-emerald-700"}">${ab.activeLotos.length} จุด</div>
                </div>
                <div class="p-3 rounded-xl border ${ab.abnormalSwitches.length>0?"bg-amber-50 border-amber-300":"bg-teal-50 border-teal-200"}">
                    <div class="text-[11px] font-bold ${ab.abnormalSwitches.length>0?"text-amber-950":"text-teal-900"}">สวิตช์พ่วง N.O./N.C. ผิดปกติ</div>
                    <div class="text-lg font-extrabold mt-0.5 ${ab.abnormalSwitches.length>0?"text-amber-700":"text-teal-700"}">${ab.abnormalSwitches.length} จุด</div>
                </div>
                <div class="p-3 rounded-xl border ${ab.trippedDevices.length>0?"bg-orange-50 border-orange-300":"bg-sky-50 border-sky-200"}">
                    <div class="text-[11px] font-bold ${ab.trippedDevices.length>0?"text-orange-900":"text-sky-900"}">อุปกรณ์ทริป/ฟิวส์ขาดค้าง</div>
                    <div class="text-lg font-extrabold mt-0.5 ${ab.trippedDevices.length>0?"text-orange-700":"text-sky-800"}">${ab.trippedDevices.length} จุด</div>
                </div>
                <div class="p-3 rounded-xl border ${ab.pendingJobs.length>0?"bg-indigo-50 border-indigo-200":"bg-purple-50 border-purple-200"}">
                    <div class="text-[11px] font-bold ${ab.pendingJobs.length>0?"text-indigo-950":"text-purple-900"}">ใบงานซ่อมไฟค้าง</div>
                    <div class="text-lg font-extrabold mt-0.5 ${ab.pendingJobs.length>0?"text-indigo-700":"text-purple-800"}">${ab.pendingJobs.length} งาน</div>
                </div>
            </div>
        `,abnormalCards=[];ab.activeLotos.forEach(lt=>{abnormalCards.push(`
                <div class="p-2.5 rounded-xl border border-rose-300 bg-rose-50 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <div class="font-extrabold text-rose-950">ป้าย LOTO ยังไม่ปลด · ${escHtml(lt.name)} (${escHtml(lt.feeder)})</div>
                        <div class="text-[11px] text-rose-800 truncate">"${escHtml(lt.reason)}" · ผู้แขวน: ${escHtml(lt.lotoBy)} · ${escHtml(lt.lotoAt)}</div>
                    </div>
                    ${hasMap?`<button type="button" onclick="flyToScadaAuditTarget(${Number(lt.lat)}, ${Number(lt.lon)}, '${escJsAttr(lt.pinId)}')" class="px-2.5 py-1 bg-white hover:bg-rose-100 text-rose-900 border border-rose-300 rounded-lg font-bold text-[11px] whitespace-nowrap shrink-0 transition">ดูจุด</button>`:""}
                </div>
            `)}),ab.abnormalSwitches.forEach(sw=>{abnormalCards.push(`
                <div class="p-2.5 rounded-xl border border-amber-300 bg-amber-50 flex flex-wrap items-center justify-between gap-2">
                    <div class="min-w-0">
                        <div class="font-extrabold text-amber-950">${escHtml(sw.badgeTh)} · ${escHtml(sw.name)} (${escHtml(sw.feeder)})</div>
                        <div class="text-[11px] text-amber-900">${escHtml(sw.detailTh)}${sw.swBy!=="-"?` · สั่งล่าสุดโดย ${escHtml(sw.swBy)} (${escHtml(sw.swAt)})`:""}</div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        ${hasMap&&canEditScadaSafe()&&sw.kind==="TIE_PARALLEL_CLOSED"?`<button type="button" onclick="setSingleSwitchNormalBaseline('${escJsAttr(sw.pinId)}', 'O')" class="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-[10.5px] whitespace-nowrap transition">บันทึกเป็นจุด N.O.</button>`:""}
                        ${hasMap?`<button type="button" onclick="flyToScadaAuditTarget(${Number(sw.lat)}, ${Number(sw.lon)}, '${escJsAttr(sw.pinId)}')" class="px-2.5 py-1 bg-white hover:bg-amber-100 text-amber-950 border border-amber-300 rounded-lg font-bold text-[11px] whitespace-nowrap transition">ดูบนผัง</button>`:""}
                    </div>
                </div>
            `)}),ab.trippedDevices.forEach(tr=>{abnormalCards.push(`
                <div class="p-2.5 rounded-xl border border-orange-300 bg-orange-50 flex items-center justify-between gap-2">
                    <div>
                        <div class="font-extrabold text-orange-900">ทริป/ฟิวส์ขาดค้าง · ${escHtml(tr.name)} (${escHtml(tr.feeder)})</div>
                        <div class="text-[11px] text-orange-900">อัปเดตล่าสุดโดย ${escHtml(tr.swBy)} · ${escHtml(tr.swAt)}</div>
                    </div>
                    ${hasMap?`<button type="button" onclick="flyToScadaAuditTarget(${Number(tr.lat)}, ${Number(tr.lon)}, '${escJsAttr(tr.pinId)}')" class="px-2.5 py-1 bg-white hover:bg-orange-100 text-orange-900 border border-orange-300 rounded-lg font-bold text-[11px] whitespace-nowrap shrink-0 transition">ดูจุด</button>`:""}
                </div>
            `)});const gridStatusSection=abnormalCards.length>0?`<div class="space-y-2"><div class="font-extrabold text-rose-950">รายการผังจ่ายไฟไม่ปกติ &amp; ป้ายความปลอดภัยที่ต้องส่งต่อกะถัดไป</div>${abnormalCards.join("")}</div>`:'<div class="pea-handover-normal-box p-3.5 rounded-xl font-bold">ผังวงจรจ่ายไฟอยู่ในสถานะปกติ — ไม่มีป้าย LOTO ค้าง และไม่มีสวิตช์พ่วง (Tie Switch / N.O.) สับจ่ายชั่วคราวค้างอยู่</div>',defaultShift=detectCurrentShiftName(),autoSummary=buildAutoHandoverSummaryText(ab),logsHtml=logs.length===0?'<div class="p-4 text-center rounded-xl border border-teal-200 bg-teal-50 text-teal-900 font-semibold">ยังไม่มีบันทึกสมุดส่งมอบกะในสังกัดนี้</div>':logs.slice(0,12).map(lg=>{const isAcked=!!lg.ackAt,sHid=escJsAttr(lg.id);return`
                    <div class="p-3 rounded-xl border ${isAcked?"border-emerald-200 bg-emerald-50":"border-amber-300 bg-amber-50"} space-y-1.5">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <span class="font-extrabold ${isAcked?"text-teal-950":"text-amber-950"}">${escHtml(lg.shiftLabel)}</span>
                                <span class="text-slate-600"> · ผู้ส่งเวร ${escHtml(lg.outgoingUser)} · </span>
                                <span class="pea-ops-num text-slate-500">${escHtml(formatBkkStamp(lg.createdAt))}</span>
                            </div>
                            ${isAcked?`<span class="text-[11px] font-extrabold text-emerald-800 pea-ops-num">รับทราบแล้วโดย ${escHtml(lg.ackBy)} (${escHtml(formatBkkStamp(lg.ackAt))})</span>`:`<button type="button" onclick="acknowledgeShiftHandover('${sHid}')" class="pea-handover-ack-btn px-3 py-1.5 rounded-lg font-extrabold text-[11px] whitespace-nowrap shrink-0 transition">รับทราบการรับมอบกะ</button>`}
                        </div>
                        <div class="text-slate-800 whitespace-pre-line leading-relaxed">${escHtml(lg.note)}</div>
                    </div>
                `}).join("");body.innerHTML=`
            ${kpiStrip}
            ${gridStatusSection}
            <div class="pea-handover-form-box p-3.5 rounded-xl space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="font-extrabold text-teal-950">ลงบันทึกส่งมอบกะใหม่</span>
                    <select id="peaHandoverShiftSelect" aria-label="เลือกรอบกะส่งมอบงาน" class="px-2.5 py-1.5 rounded-lg border border-teal-300 bg-white font-bold text-teal-950 text-xs">
                        ${SHIFT_HANDOVER_SLOTS.map(sh=>`<option value="${sh}" ${sh===defaultShift?"selected":""}>${sh}</option>`).join("")}
                    </select>
                </div>
                <textarea id="peaHandoverNoteTextarea" rows="3" class="w-full p-2.5 rounded-xl border border-teal-300 bg-white text-slate-800 leading-relaxed">${escHtml(autoSummary)}</textarea>
                <div class="flex flex-wrap items-center justify-end gap-2">
                    <button type="button" onclick="copyShiftHandoverToLine()" class="pea-handover-line-btn px-3.5 py-2 font-extrabold rounded-xl text-xs whitespace-nowrap shrink-0 transition">คัดลอกส่ง LINE</button>
                    ${isViewerReadOnly()?"":'<button type="button" onclick="submitShiftHandoverLog()" class="pea-handover-save-btn px-4 py-2 font-extrabold rounded-xl text-xs whitespace-nowrap shrink-0 transition">บันทึกส่งมอบกะ</button>'}
                </div>
            </div>
            <div class="space-y-2">
                <div class="font-extrabold text-teal-950">ประวัติสมุดส่งมอบกะล่าสุด</div>
                ${logsHtml}
            </div>
        `}function enhanceScadaPinPopupWithOps(pinId,popupPanelEl){if(!pinId||!popupPanelEl||popupPanelEl.querySelector(".pea-ops-pin-suite-box"))return;const Core=getCore();if(!Core)return;const pin=getScopedScadaPins().find(p=>p&&p.id===pinId);if(!pin)return;const nd=pin.scadaNode||{},eqT=String(nd.t||"").toUpperCase(),curSt=String(nd.st||"C").toUpperCase(),normSt=nd.normSt==="O"||nd.normSt==="C"?nd.normSt:"",fuseRaw=Core.extractPinFuseRaw(pin),kva=Core.extractPinTransformerKva(pin),rec=kva>0?Core.recommendFuseForTransformerKva(kva):null,sPid=escJsAttr(pin.id),parts=[];if(normSt&&normSt!==curSt&&["CB","RC","VB","VS","VSC","S","DF"].includes(eqT)&&parts.push(`
                <div class="p-1.5 rounded-lg bg-amber-100 border border-amber-400 text-amber-950 font-bold text-[10px]">
                    ผิดจากผังปกติ: จุดนี้ตั้งค่าปกติเป็น "${normSt==="O"?"ปลดแบ่งเขต (N.O.)":"สับจ่ายไฟ (N.C.)"}" กรุณาอย่าลืมคืนสภาพหลังเสร็จงาน
                </div>
            `),eqT==="DF"||eqT==="TR"||fuseRaw){const quickFuses=["6K","10K","15K","25K","30K","40K","50K","40T"],selOpts='<option value="">-- ระบุเบอร์ฟิวส์ --</option>'+(Core.FUSE_LINK_PRESETS||quickFuses).map(f=>`<option value="${f}" ${fuseRaw===f?"selected":""}>ฟิวส์ ${f}</option>`).join("")+(fuseRaw&&!(Core.FUSE_LINK_PRESETS||quickFuses).includes(fuseRaw)?`<option value="${escHtml(fuseRaw)}" selected>ฟิวส์ ${escHtml(fuseRaw)}</option>`:"");parts.push(`
                <div class="p-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 space-y-1">
                    <div class="flex items-center justify-between gap-1">
                        <span class="font-extrabold text-[10.5px]">พิกัดฟิวส์ลิ้งค์ประจำจุด${kva?` (${kva} kVA)`:""}:</span>
                        <span class="pea-ops-num font-extrabold text-xs ${fuseRaw?"text-rose-700":"text-slate-500"}">${escHtml(fuseRaw||"ยังไม่ระบุ")}</span>
                    </div>
                    ${rec?`<div class="text-[9.5px] text-teal-800 font-semibold pea-ops-num">เกณฑ์มาตรฐาน ${kva} kVA: แนะนำฟิวส์ ${escHtml(rec.recFuse)}</div>`:""}
                    ${canEditScadaSafe()?`
                        <select aria-label="เลือกพิกัดฟิวส์ประจำจุด" onchange="saveQuickPinFuseAndKva('${sPid}', this.value)" class="w-full px-2 py-1 rounded bg-white border border-amber-300 font-bold text-[10.5px] text-slate-900">${selOpts}</select>
                    `:""}
                </div>
            `)}if(isViewerReadOnly()||parts.push(`
                <button type="button" onclick="openLinePatrolForScadaPin('${sPid}')" class="w-full py-1.5 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] transition">
                    ปักหมุดจุดเสี่ยงลาดตระเวน / กล้องความร้อน ที่จุดนี้
                </button>
            `),parts.length>0){const box=document.createElement("div");box.className="pea-ops-pin-suite-box space-y-1.5 pt-1",box.innerHTML=parts.join(""),popupPanelEl.appendChild(box)}}function bootstrapScadaOpsSuite(){injectSuiteStyles(),injectScadaToolbarButtons(),injectIndexHeaderButtons(),updateLiveOpsBadges(),setTimeout(()=>{injectScadaToolbarButtons(),injectIndexHeaderButtons(),updateLiveOpsBadges(),renderPatrolMarkersOnMap()},450),window.addEventListener("storage",ev=>{(!ev.key||["elec_labeled_places_list",STORAGE_KEY_PATROL,STORAGE_KEY_HANDOVER,TECH_LOC_MAP_KEY,"elec_app_current_group"].includes(ev.key))&&scheduleLiveOpsBadgesRefresh()}),window.addEventListener("resize",()=>{state.pendingRefreshOnVisible&&!isOpsFrameHiddenInParent()&&scheduleLiveOpsBadgesRefresh()}),document.addEventListener("keydown",ev=>{if(ev.key==="Escape"){if(state.patrolPickActive){stopPatrolMapPickMode();return}closeScadaEngAuditModal(),closeLinePatrolModal(),closeShiftHandoverModal()}})}Object.assign(window,{openScadaEngAuditModal,closeScadaEngAuditModal,switchScadaEngAuditTab,onScadaEngAuditSearchInput,toggleFuseAuditOnlyIssues,fixSinglePhaseAnomaly,autoFixAllPhaseAnomalies,saveQuickPinFuseAndKva,renderScadaEngAuditModalBody,flyToScadaAuditTarget:flyToMapLocation,openLinePatrolModal,openLinePatrolForScadaPin,openLinePatrolAndSelect,closeLinePatrolModal,onPatrolTypeSelectChange,onPatrolPhotoFileSelected,resetLinePatrolForm,fillPatrolCurrentGps,startPatrolMapPickMode,cancelPatrolMapPickMode:stopPatrolMapPickMode,saveLinePatrolDefect,deletePatrolDefect,togglePatrolSelectCheckbox,setPatrolStatusFilter,setPatrolUrgencyFilter,selectAllVisiblePatrolDefects,batchConvertSelectedPatrolToPmPlan,togglePatrolMapMarkers,renderPatrolMarkersOnMap,toggleWeatherRadarLayer,refreshWeatherRadarLayer,scrubWeatherRadarFrame,toggleWeatherRadarPlay,setWeatherRadarOpacityPct,openShiftHandoverModal,closeShiftHandoverModal,captureCurrentGridAsNormalBaseline,setSingleSwitchNormalBaseline,submitShiftHandoverLog,acknowledgeShiftHandover,copyShiftHandoverToLine,__peaOpsEnhancePinPopup:enhanceScadaPinPopupWithOps,__peaOpsRefreshAll:scheduleLiveOpsBadgesRefresh}),document.readyState==="loading"?window.addEventListener("DOMContentLoaded",bootstrapScadaOpsSuite):bootstrapScadaOpsSuite()})();
