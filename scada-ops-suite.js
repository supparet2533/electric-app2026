(function(){"use strict";const E="elec_scada_line_patrol_v1",R="elec_scada_shift_handover_v1",be="elec_scada_weather_radar_prefs_v1",X="elec_tech_locations_map",N="__LINE_PATROL_V1__",V="__SHIFT_HANDOVER_V1__",Ee="https://api.rainviewer.com/public/weather-maps.json",r={auditTab:"phase",auditSearch:"",auditOnlyIssues:!1,patrolFilterUrgency:"all",patrolFilterStatus:"open",patrolSelectedIds:new Set,patrolLayerVisible:!0,patrolLayerGroup:null,patrolPickActive:!1,patrolPickHandler:null,patrolPendingPhotoDataUrl:"",patrolEditingId:"",radarActive:!1,radarOpacity:.62,radarFrames:[],radarHost:"https://tilecache.rainviewer.com",radarFrameIdx:0,radarTileLayer:null,radarPlayTimer:null,radarLoading:!1,radarErrorMsg:"",radarLastFetchedMs:0,badgeRefreshTimer:null,pendingRefreshOnVisible:!1};function ne(){try{const e=window.frameElement;if(!e)return!1;if(e.closest?.(".hidden"))return!0;const t=e.getBoundingClientRect?.();return!!(t&&(t.width===0||t.height===0))}catch{return!1}}function p(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function y(e){return p(String(e??"").replace(/\\/g,"\\\\").replace(/'/g,"\\'").replace(/\r/g,"\\r").replace(/\n/g,"\\n"))}function B(){return window.PeaGridOpsCore||null}function k(){return window.__peaScadaHooks||window.__peascadaTestHooks||null}function P(){return k()?.getInternalState?.()?.leafletMap||null}function x(e){typeof window.showToast=="function"&&window.showToast(e)}function re(e,t,a){if(typeof window.showCustomConfirm=="function"){window.showCustomConfirm(e,t,a||"ยืนยันรายการ");return}typeof t=="function"&&t()}function I(){if(!(localStorage.getItem("elec_app_logged_in")==="true")||typeof window.isViewerRole=="function"&&window.isViewerRole())return!0;const t=String(localStorage.getItem("elec_app_current_role")||"").toLowerCase();return t==="viewer"||t==="readonly"}function w(){return!(I()||k()?.getInternalState?.()?.simState?.active||window.PeaCore?.simSandbox?.active)}function U(){const e=String(localStorage.getItem("elec_app_current_user")||"เจ้าหน้าที่เวร").trim()||"เจ้าหน้าที่เวร";return typeof window.formatTechDisplayName=="function"?window.formatTechDisplayName(e):e}function F(){let e="";typeof window.getCurrentUserGroup=="function"&&(e=window.getCurrentUserGroup()||""),e||(e=localStorage.getItem("elec_app_current_group")||""),typeof window.normalizePeaGroupName=="function"&&(e=window.normalizePeaGroupName(e)||e);const t=String(e||"").trim();return!t||t.toLowerCase()==="admin"||t==="__ADMIN_ALL__"||t.toUpperCase()==="ALL"?"":t}function j(){return F()||"กฟส.บึง"}function ge(){const e=new Date(Date.now()+252e5+864e5);return`${e.getUTCFullYear()}-${String(e.getUTCMonth()+1).padStart(2,"0")}-${String(e.getUTCDate()).padStart(2,"0")}`}function ie(e){const t=e?new Date(e):new Date;if(isNaN(t.getTime()))return"-";try{return t.toLocaleString("th-TH",{timeZone:"Asia/Bangkok",day:"2-digit",month:"2-digit",year:"2-digit",hour:"2-digit",minute:"2-digit",hour12:!1})+" น."}catch{const o=new Date(t.getTime()+252e5);return`${String(o.getUTCDate()).padStart(2,"0")}/${String(o.getUTCMonth()+1).padStart(2,"0")} ${String(o.getUTCHours()).padStart(2,"0")}:${String(o.getUTCMinutes()).padStart(2,"0")} น.`}}function Be(e){if(!e)return"--:--";const t=new Date(Number(e)*1e3);try{return t.toLocaleTimeString("th-TH",{timeZone:"Asia/Bangkok",hour:"2-digit",minute:"2-digit",hour12:!1})+" น."}catch{const o=new Date(t.getTime()+252e5);return`${String(o.getUTCHours()).padStart(2,"0")}:${String(o.getUTCMinutes()).padStart(2,"0")} น.`}}function J(){const t=k()?.getInternalState?.();let a=[];if(Array.isArray(t?.labeledPlaces)&&t.labeledPlaces.length>0)a=t.labeledPlaces;else try{const n=(typeof window.PeaCore?.rawStorageGet=="function"?window.PeaCore.rawStorageGet("elec_labeled_places_list"):localStorage.getItem("elec_labeled_places_list"))||"[]",i=JSON.parse(n);Array.isArray(i)&&(a=i)}catch{}const o=F();return o?a.filter(n=>n&&(!n.ownerGroup||String(n.ownerGroup).trim()===o)):a.filter(Boolean)}function K(){const t=k()?.getInternalState?.();return String(t?.scadaSettings?.feederFilter||"ALL").trim().toUpperCase()}function O(e){const t=Date.now(),a=Date.parse(e?.updatedAt||"")||0;return new Date(Math.max(t,a+10)).toISOString()}function Fe(){const e=String(localStorage.getItem("elec_app_current_user")||localStorage.getItem("elec_tech_name")||"").trim(),t=String(localStorage.getItem("elec_app_session_token")||localStorage.getItem("elec_app_auth_token")||localStorage.getItem("elec_tech_session_token")||"").trim();return{authUser:e,authToken:t,sessionToken:t}}function Me(e,t){const a=new Map,o=n=>{Array.isArray(n)&&n.forEach(i=>{if(!i||!i.id)return;const l=a.get(i.id);if(!l)a.set(i.id,i);else{const s=Date.parse(l.updatedAt||l.createdAt||"")||0,d=Date.parse(i.updatedAt||i.createdAt||"")||0,u=!!(i.deleted||i._deleted),m=!!(l.deleted||l._deleted);if(d>s||d===s&&(u||!m)){const b=!u&&!i.photoDataUrl&&l.photoDataUrl?{...i,photoDataUrl:l.photoDataUrl}:i;a.set(i.id,b)}else!m&&!l.photoDataUrl&&i.photoDataUrl&&a.set(i.id,{...l,photoDataUrl:i.photoDataUrl})}})};return o(e),o(t),Array.from(a.values())}function D(e,t){let a=[];try{const n=JSON.parse(localStorage.getItem(e)||"[]");Array.isArray(n)&&(a=n)}catch{}let o=[];try{const n=JSON.parse(localStorage.getItem(X)||"{}");n&&typeof n=="object"&&Object.keys(n).forEach(i=>{if(!i.startsWith(t))return;const l=n[i],s=l?.recordsJson||l?.payloadJson||"";if(typeof s=="string"&&s.trim()){const d=JSON.parse(s);Array.isArray(d)&&(o=o.concat(d))}})}catch{}return Me(a,o)}function _e(e){try{if(typeof window.getApiUrlForGroup=="function"){const t=window.getApiUrlForGroup(e);if(t)return t}if(typeof window.getActiveCloudApiUrl=="function"){const t=window.getActiveCloudApiUrl(!1);if(t)return t}}catch{}return localStorage.getItem("elec_cloud_sheet_api_url")||""}async function W(e,t,a,o){const n=Array.isArray(a)?a.slice(-250):[];try{localStorage.setItem(e,JSON.stringify(n))}catch{}if(I()||window.PeaCore?.simSandbox?.active)return;const i=String(o||j()).trim()||"กฟส.บึง",l=n.filter(b=>b&&(!b.ownerGroup||b.ownerGroup===i)).slice(-120).map(b=>{if(!b||typeof b!="object"||!b.photoDataUrl)return b;const g={...b,hasPhoto:!0};return delete g.photoDataUrl,g}),s=t+i,d=new Date().toISOString(),u={name:s,username:"",group:i,isSystemRegistry:!0,isSystemShard:!0,isOnline:!1,gpsDisabled:!0,lat:null,lon:null,lastSeenAt:d,updatedAt:d,recordsJson:JSON.stringify(l)};try{const b=JSON.parse(localStorage.getItem(X)||"{}")||{};b[s]=u,localStorage.setItem(X,JSON.stringify(b))}catch{}const m=_e(i);if(!(!m||!navigator.onLine))try{window.PeaCore?.unlockCloudWrite?.(15e3);const b=Fe();await fetch(m,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({...b,action:"patchDelta",group:i,_pmDirectShardSync:!0,forceSheetWrite:!0,upsertedJobs:[],removedJobKeys:[],techLocDelta:{id:"TECH_LOC_REGISTRY",jobType:"tech_loc",dateTimeSaved:"TECH_LOC_REGISTRY",techLocations:{[s]:u},_keepBackups:!0,_keepPins:!0,_keepDelPins:!0,_keepAuditLogs:!0,updatedAt:d}})})}catch{}}function z(e=!1){const t=D(E,N),a=F(),o={critical:0,medium:1,watch:2};return t.filter(n=>n&&(e||!n.deleted&&!n._deleted)&&(!a||!n.ownerGroup||n.ownerGroup===a)).sort((n,i)=>{const l=n.status==="scheduled"||n.status==="resolved"?1:0,s=i.status==="scheduled"||i.status==="resolved"?1:0;if(l!==s)return l-s;const d=o[n.urgency]??1,u=o[i.urgency]??1;return d!==u?d-u:(Date.parse(i.updatedAt||i.createdAt||"")||0)-(Date.parse(n.updatedAt||n.createdAt||"")||0)})}function me(){const e=D(R,V),t=F();return e.filter(a=>a&&!a.deleted&&!a._deleted&&(!t||!a.ownerGroup||a.ownerGroup===t)).sort((a,o)=>(Date.parse(o.createdAt||"")||0)-(Date.parse(a.createdAt||"")||0))}function Ne(e,t,a=""){const o=Number(e),n=Number(t);["peaScadaEngAuditModal","peaLinePatrolModal","peaShiftHandoverModal"].forEach(i=>{document.getElementById(i)?.classList.add("hidden")}),typeof window.switchTechMainTab=="function"&&window.switchTechMainTab("map"),setTimeout(()=>{if(a&&typeof window.focusSinglePinOnMap=="function"){window.focusSinglePinOnMap(a);return}const i=P();i&&isFinite(o)&&isFinite(n)&&i.flyTo([o,n],Math.max(i.getZoom(),16),{duration:.55})},120)}function Oe(){if(document.getElementById("peaScadaOpsSuiteStyles"))return;const e=document.createElement("style");e.id="peaScadaOpsSuiteStyles",e.textContent=`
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
        `,document.head.appendChild(e)}function se(){const e=document.getElementById("scadaControlToolbar");if(!e)return;const t=document.getElementById("scadaCatOpsSlot")||e,a=document.getElementById("scadaCatSafetySlot")||e,o=document.getElementById("scadaCatDisplaySlot")||e;if(!document.getElementById("btnOpenScadaPhaseFuseAudit")){const n=document.createElement("button");n.type="button",n.id="btnOpenScadaPhaseFuseAudit",n.className="bg-indigo-700 hover:bg-indigo-600 text-white border border-indigo-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0 inline-flex items-center gap-1",n.innerHTML='<span>🔍 ตรวจเฟส &amp; ฟิวส์</span><span id="scadaAuditAlertCountBadge" class="hidden pea-ops-num bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-md">0</span>',n.onclick=()=>ve("phase"),t.appendChild(n)}if(!document.getElementById("btnOpenLinePatrolModal")){const n=document.createElement("button");n.type="button",n.id="btnOpenLinePatrolModal",n.className="bg-amber-600 hover:bg-amber-500 text-white border border-amber-300/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0 inline-flex items-center gap-1",n.innerHTML='<span>🚧 จุดเสี่ยงลาดตระเวน</span><span id="scadaPatrolOpenCountBadge" class="hidden pea-ops-num bg-slate-950 text-amber-300 text-[10px] font-extrabold px-1.5 rounded-md">0</span>',n.onclick=()=>G(),t.appendChild(n)}if(!document.getElementById("btnOpenShiftHandoverModal")){const n=document.createElement("button");n.type="button",n.id="btnOpenShiftHandoverModal",n.className="bg-teal-700 hover:bg-teal-600 text-white border border-teal-400/50 px-2.5 py-1 rounded-xl text-[11px] font-extrabold shadow transition whitespace-nowrap shrink-0 inline-flex items-center gap-1",n.innerHTML='<span>📋 ส่งมอบกะ</span><span id="scadaShiftAlertCountBadge" class="hidden pea-ops-num bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-md">0</span>',n.onclick=()=>ue(),a.appendChild(n)}if(!document.getElementById("btnToggleWeatherRadarLayer")){const n=document.createElement("button");n.type="button",n.id="btnToggleWeatherRadarLayer",n.onclick=()=>ke(),o.appendChild(n),Pe()}k()?.organizeScadaToolbarCategories?.()}function le(){const e=document.getElementById("mainHeaderActionBtns");if(e){if(!document.getElementById("indexHeaderShiftHandoverBtn")){const t=document.createElement("button");t.type="button",t.id="indexHeaderShiftHandoverBtn",t.className="bg-teal-600/95 hover:bg-teal-700 text-white px-2.5 py-1.5 rounded-xl text-xs transition shadow-sm flex items-center gap-1 font-semibold border border-teal-300/50 whitespace-nowrap shrink-0",t.innerHTML='<span>📋 ส่งมอบกะ</span><span id="indexShiftAlertCountBadge" class="hidden pea-ops-num bg-rose-500 text-white text-[10px] font-extrabold px-1.5 rounded-md">0</span>',t.onclick=()=>ue();const a=document.getElementById("pmMainHeaderBtn");a&&a.parentElement===e?e.insertBefore(t,a.nextSibling):e.appendChild(t)}if(!document.getElementById("indexHeaderLinePatrolBtn")){const t=document.createElement("button");t.type="button",t.id="indexHeaderLinePatrolBtn",t.className="bg-amber-600/95 hover:bg-amber-700 text-white px-2.5 py-1.5 rounded-xl text-xs transition shadow-sm flex items-center gap-1 font-semibold border border-amber-300/50 whitespace-nowrap shrink-0",t.innerHTML='<span>🚧 จุดเสี่ยงลาดตระเวน</span><span id="indexPatrolOpenCountBadge" class="hidden pea-ops-num bg-slate-900 text-amber-300 text-[10px] font-extrabold px-1.5 rounded-md">0</span>',t.onclick=()=>G();const a=document.getElementById("indexHeaderShiftHandoverBtn");a&&a.parentElement===e?e.insertBefore(t,a.nextSibling):e.appendChild(t)}}}function xe(e){try{const t=(typeof window.PeaCore?.rawStorageGet=="function"?window.PeaCore.rawStorageGet(e):localStorage.getItem(e))||"[]",a=JSON.parse(t);return Array.isArray(a)?typeof window.canCurrentUserSeeJob=="function"?a.filter(o=>o&&window.canCurrentUserSeeJob(o)):a.filter(Boolean):[]}catch{return[]}}function he(e){try{return JSON.parse(localStorage.getItem(e)||"{}")||{}}catch{return{}}}function de(){const e=B(),t=J(),a=K(),o=z(!1),n=me();if(!e)return{phaseAudit:{totalAnomalies:0,criticalCount:0,warningCount:0,anomalies:[]},fuseAudit:{totalIssues:0,criticalCount:0,warningCount:0,totalDfAndTr:0,taggedCount:0,untaggedCount:0,equipments:[],issues:[]},gridAbnormal:{isNormalGrid:!0,totalAttentionItems:0,activeLotos:[],abnormalSwitches:[],trippedDevices:[],temporaryOpenWires:[],pendingJobs:[],openUrgentPatrols:[]},openPatrolsCount:0,unackedHandover:null};const i=e.scanPhaseContinuityAnomalies({pins:t,feederFilter:a}),l=e.scanFuseCoordinationIssues({pins:t,feederFilter:a}),s=e.analyzeAbnormalGridState({pins:t,outageJobs:xe("elecReportsComplete_all"),faultJobs:xe("fault_reports_all"),patrolDefects:o,closedRegistry:he("elec_closed_jobs_registry"),deletedRegistry:he("elec_deleted_jobs_registry")}),d=o.filter(b=>b.status!=="scheduled"&&b.status!=="resolved").length,u=n[0]||null,m=u&&!u.ackAt?u:null;return{phaseAudit:i,fuseAudit:l,gridAbnormal:s,openPatrolsCount:d,unackedHandover:m}}function S(){se(),le();const e=de(),t=(e.phaseAudit?.totalAnomalies||0)+(e.fuseAudit?.totalIssues||0),a=(n,i)=>{const l=document.getElementById(n);l&&(l.textContent=String(i),l.classList.toggle("hidden",!(i>0)))};a("scadaAuditAlertCountBadge",t),a("scadaPatrolOpenCountBadge",e.openPatrolsCount),a("indexPatrolOpenCountBadge",e.openPatrolsCount);const o=(e.gridAbnormal?.activeLotos?.length||0)+(e.gridAbnormal?.abnormalSwitches?.length||0)+(e.gridAbnormal?.trippedDevices?.length||0)+(e.unackedHandover?1:0);a("scadaShiftAlertCountBadge",o),a("indexShiftAlertCountBadge",o)}function ce(){if(ne()){r.pendingRefreshOnVisible=!0;return}r.badgeRefreshTimer&&clearTimeout(r.badgeRefreshTimer),r.badgeRefreshTimer=setTimeout(()=>{if(ne()){r.pendingRefreshOnVisible=!0;return}r.pendingRefreshOnVisible=!1,S(),H()},120)}function De(){if(document.getElementById("peaScadaEngAuditModal"))return;const e=document.createElement("div");e.id="peaScadaEngAuditModal",e.className="pea-ops-modal-backdrop fixed inset-0 bg-slate-950/75 hidden flex items-center justify-center backdrop-blur-sm",e.setAttribute("role","dialog"),e.setAttribute("aria-modal","true"),e.setAttribute("aria-labelledby","peaScadaEngAuditTitle"),e.innerHTML=`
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
        `,document.body.appendChild(e)}function ve(e="phase"){De(),r.auditTab=e==="fuse"?"fuse":"phase",document.getElementById("peaScadaEngAuditModal")?.classList.remove("hidden"),M()}function ye(){document.getElementById("peaScadaEngAuditModal")?.classList.add("hidden")}function He(e){r.auditTab=e==="fuse"?"fuse":"phase",M()}function Re(e){r.auditSearch=String(e||"").trim().toLowerCase(),M()}function Ue(){r.auditOnlyIssues=!r.auditOnlyIssues,M()}async function je(e,t,a,o,n){if(!w()){x("โหมดดูอย่างเดียวหรือโหมดซ้อม ไม่สามารถแก้ไขผังจริงได้");return}const i=String(n||"ABC").trim().toUpperCase();if(e==="edge"&&typeof window.setScadaEdgePhase=="function")await window.setScadaEdgePhase(t,Number(a),i);else if(e==="pin"&&o){const l=k();typeof l?.commitPinsUpdate=="function"&&await l.commitPinsUpdate(s=>{const d=s.find(u=>u&&u.id===o);return d?(d.scadaNode||(d.scadaNode={t:"PIN",st:"C",col:"#10b981"}),i==="ABC"?delete d.scadaNode.ph:d.scadaNode.ph=i,d.updatedAt=O(d),!0):!1},`ปรับเฟสหมุด "${o}" เป็น ${i} เรียบร้อยแล้ว`)}M(),S()}async function Ge(){if(!w()){x("โหมดดูอย่างเดียวหรือโหมดซ้อม ไม่สามารถแก้ไขผังจริงได้");return}const e=B(),t=k();if(!e||typeof t?.commitPinsUpdate!="function")return;const a=e.scanPhaseContinuityAnomalies({pins:J(),feederFilter:K()});if(!a.anomalies.length){x("ไม่พบจุดเฟสสายแยกผิดปกติในผัง");return}re(`ยืนยันปรับแก้เฟสสายแยกผิดปกติทั้งหมด ${a.anomalies.length} จุด ให้ตรงตามเฟสต้นซอยโดยอัตโนมัติหรือไม่?`,async()=>{let o=0;await t.commitPinsUpdate(n=>{const i=new Map(n.filter(Boolean).map(l=>[l.id,l]));return a.anomalies.forEach(l=>{const s=String(l.suggestedFixPhase||"ABC").toUpperCase();if(l.targetKind==="edge"){const d=i.get(l.fromId),u=d?.scadaLines?.[l.edgeIdx];if(!d||!u)return;s==="ABC"?delete u.ph:u.ph=s,d.updatedAt=O(d),o++;const m=i.get(u.to);if(m&&Array.isArray(m.scadaLines)){const b=String(u.fd||"").trim().toUpperCase(),g=u.side||0;m.scadaLines.forEach(c=>{c&&c.to===l.fromId&&String(c.fd||"").trim().toUpperCase()===b&&(c.side||0)===g&&(s==="ABC"?delete c.ph:c.ph=s,m.updatedAt=O(m))})}}else if(l.targetKind==="pin"&&l.pinId){const d=i.get(l.pinId);if(!d)return;d.scadaNode||(d.scadaNode={t:"PIN",st:"C",col:"#10b981"}),s==="ABC"?delete d.scadaNode.ph:d.scadaNode.ph=s,d.updatedAt=O(d),o++}}),o>0},`ปรับแก้ความต่อเนื่องของเฟสสำเร็จ ${a.anomalies.length} จุด`),window.onFaultConstraintChanged?.(),M(),S()},"ยืนยันแก้ไขอัตโนมัติทั้งฟีดเดอร์")}async function Ve(e,t,a){if(!w())return x("โหมดดูอย่างเดียวหรือโหมดซ้อม ไม่สามารถแก้ไขผังจริงได้"),!1;const o=B(),n=k();if(typeof n?.commitPinsUpdate!="function")return!1;const i=String(t??"").trim().toUpperCase(),l=i?o?.parseFuseRating(i):null;if(i&&!l)return x("รูปแบบพิกัดฟิวส์ไม่ถูกต้อง (ตัวอย่างเช่น 6K, 15K, 25K, 40T)"),!1;const s=l?l.normalized:"",d=a!==void 0?o?.parseTransformerKva(a)||0:null;let u=e;const m=await n.commitPinsUpdate(b=>{const g=b.find(c=>c&&c.id===e);return g?(u=g.name||e,g.scadaNode||(g.scadaNode={t:"DF",st:"C",col:"#10b981"}),s?g.scadaNode.fuse=s:delete g.scadaNode.fuse,d!==null&&(d>0?g.scadaNode.kva=d:delete g.scadaNode.kva),g.updatedAt=O(g),!0):!1},s?`บันทึกพิกัดฟิวส์ ${s} ที่ "${u}" แล้ว`:`ล้างค่าพิกัดฟิวส์ของ "${u}" แล้ว`);return m&&(document.getElementById("peaScadaEngAuditModal")?.classList.contains("hidden")||M(),S()),m}function M(){const e=document.getElementById("peaScadaEngAuditBody");if(!e)return;const t=B(),a=J(),o=K(),n=F()||"ทุกสาขา",i=document.getElementById("peaScadaEngAuditSubTitle");i&&(i.textContent=`ขอบเขต: ${n} · วงจร: ${o==="ALL"?"ทุกวงจร":o} · หมุดในผัง ${a.length} จุด`);const l=t?t.scanPhaseContinuityAnomalies({pins:a,feederFilter:o}):{totalScannedEdges:0,totalAnomalies:0,criticalCount:0,warningCount:0,anomalies:[]},s=t?t.scanFuseCoordinationIssues({pins:a,feederFilter:o}):{totalDfAndTr:0,taggedCount:0,untaggedCount:0,totalIssues:0,criticalCount:0,warningCount:0,equipments:[],issues:[]},d=document.getElementById("peaEngAuditTabBtn-phase"),u=document.getElementById("peaEngAuditTabBtn-fuse");if(d){const f=r.auditTab==="phase";d.setAttribute("aria-selected",f?"true":"false"),d.className=`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${f?"bg-white text-slate-900 shadow-sm":"text-slate-600 hover:text-slate-900"}`,d.textContent=`1. สแกนเฟสสายแยก (${l.totalAnomalies})`}if(u){const f=r.auditTab==="fuse";u.setAttribute("aria-selected",f?"true":"false"),u.className=`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap shrink-0 ${f?"bg-white text-slate-900 shadow-sm":"text-slate-600 hover:text-slate-900"}`,u.textContent=`2. พิกัดฟิวส์ DF & หม้อแปลง (${s.totalIssues>0?`เตือน ${s.totalIssues}`:`${s.taggedCount}/${s.totalDfAndTr}`})`}const m=r.auditSearch;if(r.auditTab==="phase"){const f=l.anomalies.filter(v=>m?`${v.fromName} ${v.toName} ${v.feeder} ${v.upstreamPhase} ${v.downstreamPhase} ${v.titleTh}`.toLowerCase().includes(m):!0),T=`
                <div class="grid grid-cols-3 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 pea-ops-num">
                    <div>
                        <div class="text-[11px] text-slate-500">ช่วงสายที่สแกนทั้งหมด</div>
                        <div class="text-base font-extrabold text-slate-900">${l.totalScannedEdges} ช่วง</div>
                    </div>
                    <div>
                        <div class="text-[11px] text-slate-500">เฟสข้ามกัน / เกินต้นซอย</div>
                        <div class="text-base font-extrabold ${l.criticalCount>0?"text-rose-600":"text-emerald-600"}">${l.criticalCount} จุด</div>
                    </div>
                    <div>
                        <div class="text-[11px] text-slate-500">ลืมระบุเฟสช่วงต่อท้ายซอย</div>
                        <div class="text-base font-extrabold ${l.warningCount>0?"text-amber-600":"text-slate-700"}">${l.warningCount} จุด</div>
                    </div>
                </div>
            `;if(l.anomalies.length===0){e.innerHTML=`${T}
                    <div class="p-6 text-center rounded-xl border border-emerald-200 bg-emerald-50/60 space-y-1.5">
                        <div class="text-sm font-extrabold text-emerald-800">ความต่อเนื่องของเฟสสายแยกถูกต้องครบถ้วน</div>
                        <div class="text-xs text-emerald-700">ไม่พบจุดที่ต้นซอยเป็นสาย 1–2 เฟส แล้วปลายซอยข้ามเฟสผิดปกติ (พร้อมใช้งานร่วมกับระบบตัดกิ่งค้นหาระยะฟอลต์ทันที)</div>
                    </div>`;return}const Z=w()?`
                <div class="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-indigo-50 border border-indigo-200">
                    <span class="text-indigo-950 font-semibold">พบจุดเฟสไม่สอดคล้องกับต้นซอย ${l.anomalies.length} รายการ สามารถกดแก้ทีละจุดหรือปรับอัตโนมัติทั้งฟีดเดอร์</span>
                    <button type="button" onclick="autoFixAllPhaseAnomalies()" class="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-xs whitespace-nowrap shrink-0">แก้ไขอัตโนมัติทั้งหมด (${l.anomalies.length})</button>
                </div>
            `:"",C=f.map(v=>{const Te=v.severity==="critical",Le=y(v.fromId||""),Ce=y(v.pinId||""),St=y(v.suggestedFixPhase||"ABC");return`
                    <div class="p-3 rounded-xl border ${Te?"border-rose-200 bg-rose-50/40":"border-amber-200 bg-amber-50/40"} space-y-2">
                        <div class="flex flex-wrap items-start justify-between gap-2">
                            <div class="space-y-0.5">
                                <div class="font-extrabold text-slate-900">${Te?"ผิดปกติรุนแรง":"ควรตรวจสอบ"} · ${p(v.titleTh)}</div>
                                <div class="text-[11px] text-slate-500">วงจร ${p(v.feeder)} · ต้นทาง ${p(v.fromName)} ➔ ปลายทาง ${p(v.toName)}</div>
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0">
                                <button type="button" onclick="flyToScadaAuditTarget(${Number(v.lat)}, ${Number(v.lon)}, '${Ce||Le}')" class="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg font-bold text-[11px] whitespace-nowrap shrink-0">ดูบนแผนที่</button>
                                ${w()?`<button type="button" onclick="fixSinglePhaseAnomaly('${v.targetKind}', '${Le}', ${Number(v.edgeIdx||0)}, '${Ce}', '${St}')" class="px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-lg font-extrabold text-[11px] whitespace-nowrap shrink-0">แก้เป็นเฟส ${p(v.suggestedFixPhase)}</button>`:""}
                            </div>
                        </div>
                        <div class="text-[11.5px] text-slate-700 leading-relaxed">${p(v.detailTh)}</div>
                    </div>
                `}).join("");e.innerHTML=`${T}${Z}<div class="space-y-2">${C||'<div class="text-center text-slate-500 py-4">ไม่พบรายการที่ตรงกับคำค้นหา</div>'}</div>`;return}const b=t?.FUSE_LINK_PRESETS||["6K","10K","15K","25K","30K","40K","50K","25T","40T"],g=s.issues.filter(f=>m?`${f.pinName} ${f.upstreamPinName||""} ${f.feeder} ${f.currentFuse} ${f.titleTh}`.toLowerCase().includes(m):!0),c=s.equipments.filter(f=>r.auditOnlyIssues&&f.fuseRaw?!1:m?`${f.name} ${f.feeder} ${f.fuseRaw} ${f.eqType} ${f.kva||""}`.toLowerCase().includes(m):!0),h=`
            <div class="grid grid-cols-3 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 pea-ops-num">
                <div>
                    <div class="text-[11px] text-slate-500">จุด DF &amp; หม้อแปลงที่บันทึกฟิวส์แล้ว</div>
                    <div class="text-base font-extrabold text-slate-900">${s.taggedCount} / ${s.totalDfAndTr} จุด</div>
                </div>
                <div>
                    <div class="text-[11px] text-slate-500">ฟิวส์ลูกใหญ่กว่า/ชนฟิวส์ต้นซอย</div>
                    <div class="text-base font-extrabold ${s.criticalCount>0?"text-rose-600":"text-emerald-600"}">${s.criticalCount} จุด</div>
                </div>
                <div>
                    <div class="text-[11px] text-slate-500">พิกัดฟิวส์ไม่สัมพันธ์กับ kVA</div>
                    <div class="text-base font-extrabold ${s.warningCount>0?"text-amber-600":"text-slate-700"}">${s.warningCount} จุด</div>
                </div>
            </div>
        `,$=g.length>0?`
            <div class="space-y-2">
                <div class="font-extrabold text-rose-700 text-xs">แจ้งเตือนประสานสัมพันธ์พิกัดฟิวส์ผิดปกติ (Fuse Coordination Alert)</div>
                ${g.map(f=>{const T=y(f.pinId),Z=y(f.recommendedFuse||"");return`
                        <div class="p-3 rounded-xl border ${f.severity==="critical"?"border-rose-200 bg-rose-50/50":"border-amber-200 bg-amber-50/50"} space-y-1.5">
                            <div class="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                    <div class="font-extrabold text-slate-900 pea-ops-num">${p(f.titleTh)}</div>
                                    <div class="text-[11px] text-slate-500">วงจร ${p(f.feeder)} · อุปกรณ์ ${p(f.pinName)}</div>
                                </div>
                                <div class="flex items-center gap-1.5 shrink-0">
                                    <button type="button" onclick="flyToScadaAuditTarget(${Number(f.lat)}, ${Number(f.lon)}, '${T}')" class="px-2.5 py-1 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg font-bold text-[11px] whitespace-nowrap shrink-0">ดูบนแผนที่</button>
                                    ${w()&&f.recommendedFuse?`<button type="button" onclick="saveQuickPinFuseAndKva('${T}', '${Z}')" class="px-2.5 py-1 bg-teal-600 hover:bg-teal-700 text-white rounded-lg font-extrabold text-[11px] pea-ops-num whitespace-nowrap shrink-0">ปรับเป็น ${p(f.recommendedFuse)}</button>`:""}
                                </div>
                            </div>
                            <div class="text-[11.5px] text-slate-700">${p(f.detailTh)}</div>
                        </div>
                    `}).join("")}
            </div>
        `:s.totalDfAndTr>0?`
            <div class="p-3 rounded-xl border border-emerald-200 bg-emerald-50/60 text-emerald-800 font-semibold">
                ไม่พบจุดที่ใส่ฟิวส์ลูกใหญ่กว่าฟิวส์ต้นซอย หรือพิกัดฟิวส์เกินขนาดหม้อแปลง
            </div>
        `:"",Q=s.totalDfAndTr===0?`
            <div class="p-6 text-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
                ยังไม่มีหมุดประเภทดร็อปเอาต์ฟิวส์ (DF) หรือหม้อแปลงจำหน่าย (TR) ในขอบเขตที่เลือก
            </div>
        `:`
            <div class="space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="font-extrabold text-slate-800">ตารางบันทึกพิกัดฟิวส์ลิ้งค์ประจำจุด DF และหม้อแปลง (${c.length} จุด)</span>
                    <button type="button" onclick="toggleFuseAuditOnlyIssues()" class="px-2.5 py-1 rounded-lg border text-[11px] font-bold whitespace-nowrap shrink-0 ${r.auditOnlyIssues?"bg-amber-100 border-amber-300 text-amber-900":"bg-white border-slate-300 text-slate-700"}">
                        ${r.auditOnlyIssues?"แสดงเฉพาะจุดที่ยังไม่ระบุฟิวส์":"กรองเฉพาะจุดที่ยังไม่ระบุฟิวส์"}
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
                            ${c.slice(0,80).map(f=>{const T=y(f.pinId),Z='<option value="">-- ยังไม่ระบุ --</option>'+b.map(C=>`<option value="${C}" ${f.fuseRaw===C?"selected":""}>ฟิวส์ ${C}</option>`).join("")+(f.fuseRaw&&!b.includes(f.fuseRaw)?`<option value="${p(f.fuseRaw)}" selected>ฟิวส์ ${p(f.fuseRaw)}</option>`:"");return`
                                    <tr class="hover:bg-slate-50">
                                        <td class="py-2 px-3">
                                            <div class="font-bold text-slate-900">${p(f.name)}</div>
                                            <div class="text-[10.5px] text-slate-500">${f.eqType==="TR"?"หม้อแปลง TR":"ดร็อปเอาต์ DF"} · วงจร ${p(f.feeder)} · เฟส ${p(f.phaseCode)}</div>
                                        </td>
                                        <td class="py-2 px-2 text-right">
                                            ${f.eqType==="TR"&&w()?`<select aria-label="ขนาด kVA ของ ${p(f.name)}" onchange="saveQuickPinFuseAndKva('${T}', '${y(f.fuseRaw)}', this.value)" class="px-1.5 py-1 border border-slate-300 rounded-lg text-[11px] bg-white font-semibold text-slate-800">
                                                    <option value="0" ${f.kva?"":"selected"}>-</option>
                                                    ${[30,50,100,160,250,315,400,500,630,800,1e3,1250,1500,2e3].map(C=>`<option value="${C}" ${f.kva===C?"selected":""}>${C} kVA</option>`).join("")}
                                                   </select>`:`<span class="text-slate-600">${f.kva?`${f.kva} kVA`:"-"}</span>`}
                                            ${f.recommendedFuse?`<div class="text-[10px] text-teal-700">แนะนำ ${p(f.recommendedFuse)}</div>`:""}
                                        </td>
                                        <td class="py-2 px-2">
                                            ${w()?`<select aria-label="พิกัดฟิวส์ของ ${p(f.name)}" onchange="saveQuickPinFuseAndKva('${T}', this.value)" class="px-2 py-1 border ${f.fuseRaw?"border-teal-300 bg-teal-50/50 text-teal-950 font-extrabold":"border-amber-300 bg-amber-50/50 text-amber-900 font-semibold"} rounded-lg text-[11px]">${Z}</select>`:`<span class="font-bold ${f.fuseRaw?"text-teal-800":"text-slate-400"}">${p(f.fuseRaw||"ยังไม่ระบุ")}</span>`}
                                        </td>
                                        <td class="py-2 px-3 text-right">
                                            <button type="button" onclick="flyToScadaAuditTarget(${Number(f.lat)}, ${Number(f.lon)}, '${T}')" class="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-bold text-[11px] whitespace-nowrap shrink-0">ดูจุด</button>
                                        </td>
                                    </tr>
                                `}).join("")}
                        </tbody>
                    </table>
                </div>
            </div>
        `;e.innerHTML=`${h}${$}${Q}`}function Je(e){return new Promise(t=>{if(!e)return t("");const a=new FileReader;a.onload=o=>{const n=new Image;n.onload=()=>{let l=n.width,s=n.height;(l>680||s>680)&&(l>=s?(s=Math.round(s*680/l),l=680):(l=Math.round(l*680/s),s=680));const d=document.createElement("canvas");d.width=l,d.height=s;const u=d.getContext("2d");if(!u)return t("");u.drawImage(n,0,0,l,s),t(d.toDataURL("image/jpeg",.72))},n.onerror=()=>t(""),n.src=String(o.target?.result||"")},a.onerror=()=>t(""),a.readAsDataURL(e)})}function we(){if(document.getElementById("peaLinePatrolModal"))return;const e=document.createElement("div");e.id="peaLinePatrolModal",e.className="pea-ops-modal-backdrop fixed inset-0 bg-slate-950/75 hidden flex items-center justify-center backdrop-blur-sm",e.setAttribute("role","dialog"),e.setAttribute("aria-modal","true"),e.setAttribute("aria-labelledby","peaLinePatrolModalTitle"),e.innerHTML=`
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
                                    <input type="date" id="peaPatrolPmDateInput" value="${ge()}" class="w-full px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-white font-semibold text-slate-800 pea-ops-num">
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
        `,document.body.appendChild(e)}function G(e=null){we();const t=!!P();if(document.getElementById("btnStartPatrolMapPick")?.classList.toggle("hidden",!t),document.getElementById("btnTogglePatrolMapPins")?.classList.toggle("hidden",!t),e&&typeof e=="object"){if(pe(),e.lat!=null&&e.lon!=null){const a=document.getElementById("peaPatrolCoordInput");a&&(a.value=`${Number(e.lat).toFixed(6)}, ${Number(e.lon).toFixed(6)}`)}if(e.feeder){const a=document.getElementById("peaPatrolFeederInput");a&&(a.value=String(e.feeder).toUpperCase())}if(e.poleOrEquip){const a=document.getElementById("peaPatrolPoleInput");a&&(a.value=String(e.poleOrEquip))}if(e.linkedPinId){const a=document.getElementById("peaPatrolLinkedPinIdInput");a&&(a.value=String(e.linkedPinId))}}document.getElementById("peaLinePatrolModal")?.classList.remove("hidden"),A()}function Ke(e){const a=J().find(o=>o&&o.id===e);if(P()?.closePopup?.(),!a){G();return}G({lat:a.lat,lon:a.lon,feeder:a.scadaNode?.fd||"",poleOrEquip:a.name||"",linkedPinId:a.id})}function q(){document.getElementById("peaLinePatrolModal")?.classList.add("hidden")}function We(e){e==="thermo"&&(document.getElementById("peaPatrolUrgencySelect").value="critical",document.getElementById("peaPatrolTempInput")?.focus())}async function ze(e){const t=e?.target?.files?.[0];if(!t)return;const a=document.getElementById("peaPatrolPhotoStatusText");a&&(a.textContent="กำลังย่อขนาดรูปถ่าย...");const o=await Je(t);r.patrolPendingPhotoDataUrl=o;const n=document.getElementById("peaPatrolPhotoPreviewBox");n&&(n.innerHTML=o?`<img src="${o}" alt="รูปจุดเสี่ยงลาดตระเวน" referrerPolicy="no-referrer" class="w-full h-full object-cover">`:"ไม่มีรูป"),a&&(a.textContent=o?"แนบรูปถ่ายจุดเสี่ยงเรียบร้อยแล้ว":"ไม่สามารถอ่านไฟล์รูปได้")}function pe(){r.patrolEditingId="",r.patrolPendingPhotoDataUrl="";const e=(i,l)=>{const s=document.getElementById(i);s&&(s.value=l)};e("peaPatrolTypeSelect","tree"),e("peaPatrolUrgencySelect","medium"),e("peaPatrolFeederInput",K()!=="ALL"?K():""),e("peaPatrolPoleInput",""),e("peaPatrolTempInput",""),e("peaPatrolCoordInput",""),e("peaPatrolLinkedPinIdInput",""),e("peaPatrolNoteInput","");const t=document.getElementById("peaPatrolPhotoFileInput");t&&(t.value="");const a=document.getElementById("peaPatrolPhotoPreviewBox");a&&(a.textContent="ไม่มีรูป");const o=document.getElementById("peaPatrolPhotoStatusText");o&&(o.textContent="แนบรูปประกอบเพื่อให้ทีมงาน PM ดูจุดก่อนเข้าทำ");const n=document.getElementById("peaPatrolFormHeading");n&&(n.textContent="บันทึกหมุดจุดเสี่ยงใหม่")}function Ye(){if(!navigator.geolocation){x("อุปกรณ์นี้ไม่รองรับการดึงพิกัด GPS");return}x("กำลังดึงพิกัด GPS ปัจจุบัน..."),navigator.geolocation.getCurrentPosition(e=>{const t=document.getElementById("peaPatrolCoordInput");t&&(t.value=`${e.coords.latitude.toFixed(6)}, ${e.coords.longitude.toFixed(6)}`),x("ดึงพิกัด GPS สำเร็จ")},()=>x("ไม่สามารถดึงพิกัด GPS ได้ กรุณากรอกพิกัดหรือแตะเลือกบนผัง"),{enableHighAccuracy:!0,timeout:7e3})}function ee(){if(r.patrolPickActive=!1,r.patrolPickHandler){try{P()?.off("click",r.patrolPickHandler)}catch{}r.patrolPickHandler=null}document.getElementById("labeledInteractiveMap")?.classList.remove("pea-patrol-pick-cursor"),document.getElementById("peaPatrolMapPickBanner")?.remove()}function Qe(){const e=P();if(!e){x("กรุณาเปิดหน้าแผนที่ SCADA เพื่อจิ้มเลือกตำแหน่งบนผัง");return}ee(),q(),r.patrolPickActive=!0;const t=document.getElementById("labeledInteractiveMap");if(t?.classList.add("pea-patrol-pick-cursor"),!document.getElementById("peaPatrolMapPickBanner")&&t?.parentElement){const o=document.createElement("div");o.id="peaPatrolMapPickBanner",o.className="absolute top-3 left-1/2 -translate-x-1/2 z-[520] bg-amber-500 text-slate-950 px-3.5 py-1.5 rounded-xl shadow-lg font-extrabold text-xs flex items-center gap-2",o.innerHTML='<span>แตะบนแผนที่ผังสายไฟเพื่อปักหมุดจุดเสี่ยงลาดตระเวน</span><button type="button" onclick="cancelPatrolMapPickMode()" class="px-2 py-0.5 bg-slate-900 text-white rounded-lg text-[11px] font-bold">ยกเลิก</button>',typeof L<"u"&&L.DomEvent&&L.DomEvent.disableClickPropagation(o),t.parentElement.appendChild(o)}const a=o=>{if(!r.patrolPickActive)return;ee();const n=o?.latlng?.lat,i=o?.latlng?.lng;if(we(),isFinite(n)&&isFinite(i)){const l=document.getElementById("peaPatrolCoordInput");l&&(l.value=`${n.toFixed(6)}, ${i.toFixed(6)}`)}document.getElementById("peaLinePatrolModal")?.classList.remove("hidden"),A()};r.patrolPickHandler=a,e.once("click",a)}function Ze(e){const t=String(e||"").trim();if(!t)return null;if(typeof window.deepParseCoords=="function"){const i=window.deepParseCoords(t);if(i&&isFinite(i.lat)&&isFinite(i.lon))return{lat:Number(i.lat.toFixed(6)),lon:Number(i.lon.toFixed(6))}}const a=t.match(/(-?\d{1,2}\.\d+)\s*[,\s]\s*(-?\d{2,3}\.\d+)/);if(!a)return null;const o=parseFloat(a[1]),n=parseFloat(a[2]);return!isFinite(o)||!isFinite(n)||Math.abs(o)>90||Math.abs(n)>180?null:{lat:Number(o.toFixed(6)),lon:Number(n.toFixed(6))}}async function Xe(){if(I()){x("บัญชีผู้ชม (Viewer) ไม่สามารถบันทึกหมุดจุดเสี่ยงได้");return}const e=document.getElementById("peaPatrolCoordInput")?.value||"",t=Ze(e);if(!t){x("กรุณาระบุพิกัดจุดเสี่ยง (Lat, Lon) หรือกดปุ่มดึง GPS / แตะเลือกบนผัง"),document.getElementById("peaPatrolCoordInput")?.focus();return}const a=document.getElementById("peaPatrolTypeSelect")?.value||"tree",o=document.getElementById("peaPatrolUrgencySelect")?.value||"medium",n=String(document.getElementById("peaPatrolFeederInput")?.value||"").trim().toUpperCase(),i=String(document.getElementById("peaPatrolPoleInput")?.value||"").trim(),l=parseFloat(document.getElementById("peaPatrolTempInput")?.value||""),s=String(document.getElementById("peaPatrolNoteInput")?.value||"").trim(),d=String(document.getElementById("peaPatrolLinkedPinIdInput")?.value||"").trim(),u=j(),m=new Date().toISOString(),b=D(E,N),g=r.patrolEditingId||"ptl_"+Date.now()+"_"+Math.random().toString(36).slice(2,6),c={id:g,ownerGroup:u,defectType:a,urgency:o,feeder:n,poleOrEquip:i,tempC:isFinite(l)&&l>0?Number(l.toFixed(1)):null,lat:t.lat,lon:t.lon,linkedPinId:d,note:s,photoDataUrl:r.patrolPendingPhotoDataUrl||"",status:"open",reportedBy:U(),createdAt:m,updatedAt:m},h=b.findIndex($=>$&&$.id===g);h!==-1?b[h]={...b[h],...c}:b.push(c),r.patrolSelectedIds.add(g),await W(E,N,b,u),pe(),A(),H(),S(),x("บันทึกหมุดจุดเสี่ยงลาดตระเวนสายเรียบร้อยแล้ว")}async function qe(e){I()||re("ยืนยันลบหมุดจุดเสี่ยงลาดตระเวนรายการนี้หรือไม่?",async()=>{const t=D(E,N),a=t.findIndex(n=>n&&n.id===e);if(a===-1)return;const o=t[a].ownerGroup||j();t[a]={id:e,ownerGroup:o,deleted:!0,_deleted:!0,updatedAt:new Date().toISOString()},r.patrolSelectedIds.delete(e),await W(E,N,t,o),A(),H(),S(),x("ลบหมุดจุดเสี่ยงเรียบร้อยแล้ว")},"ยืนยันลบหมุดจุดเสี่ยง")}function et(e,t){t?r.patrolSelectedIds.add(e):r.patrolSelectedIds.delete(e);const a=document.getElementById("peaPatrolSelectedCountBadge");a&&(a.textContent=`เลือกไว้ ${r.patrolSelectedIds.size} หมุด`)}function tt(e){r.patrolFilterStatus=e||"open",A()}function at(e){r.patrolFilterUrgency=e||"all",A()}function Se(){return z(!1).filter(e=>!(r.patrolFilterStatus==="open"&&(e.status==="scheduled"||e.status==="resolved")||r.patrolFilterStatus==="scheduled"&&e.status!=="scheduled"||r.patrolFilterUrgency!=="all"&&e.urgency!==r.patrolFilterUrgency))}function ot(){const e=Se(),t=e.length>0&&e.every(a=>r.patrolSelectedIds.has(a.id));e.forEach(a=>{t?r.patrolSelectedIds.delete(a.id):r.patrolSelectedIds.add(a.id)}),A()}function A(){const e=document.getElementById("peaPatrolDefectsListBox");if(!e)return;const t=B();["open","scheduled","all"].forEach(s=>{const d=s==="open"?"peaPatrolTabOpen":s==="scheduled"?"peaPatrolTabScheduled":"peaPatrolTabAll",u=document.getElementById(d);if(!u)return;const m=r.patrolFilterStatus===s;u.className=`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition ${m?"bg-indigo-600 text-white shadow-sm":"text-indigo-900/75 hover:text-indigo-950 hover:bg-white/70"}`});const a=document.getElementById("btnTogglePatrolMapPins");a&&(a.textContent=r.patrolLayerVisible?"หมุดบนผัง: เปิด":"หมุดบนผัง: ซ่อน",a.className=`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold whitespace-nowrap shrink-0 transition ${r.patrolLayerVisible?"border-emerald-300 bg-emerald-50 text-emerald-800":"border-slate-300 bg-slate-100 text-slate-600"}`);const o=Se(),n=new Set(z(!1).map(s=>s.id));Array.from(r.patrolSelectedIds).forEach(s=>{n.has(s)||r.patrolSelectedIds.delete(s)});const i=document.getElementById("peaPatrolListCountLabel");i&&(i.textContent=`รายการจุดเสี่ยง ${o.length} จุด`);const l=document.getElementById("peaPatrolSelectedCountBadge");if(l&&(l.textContent=`เลือกไว้ ${r.patrolSelectedIds.size} หมุด`),o.length===0){e.innerHTML=`
                <div class="p-6 text-center rounded-xl border border-amber-200 bg-amber-50 text-amber-900 space-y-1">
                    <div class="font-extrabold text-amber-950">ยังไม่มีหมุดจุดเสี่ยงในตัวกรองนี้</div>
                    <div class="text-[11px]">กรอกข้อมูลด้านบน/ซ้าย หรือกด "แตะเลือกบนผัง" เพื่อปักหมุดกิ่งไม้ใกล้สาย ลูกถ้วยบิ่น รังนก หรือจุดร้อนผิดปกติ</div>
                </div>
            `;return}e.innerHTML=o.map(s=>{const d=t?.PATROL_DEFECT_TYPES?.[s.defectType]||{labelTh:"จุดเสี่ยงในแนวสาย"},u=r.patrolSelectedIds.has(s.id),m=s.urgency==="critical"?"ด่วนมาก":s.urgency==="medium"?"ปานกลาง":"เฝ้าระวัง",b=s.urgency==="critical"?"text-rose-700":s.urgency==="medium"?"text-amber-800":"text-sky-800",g=u?"border-indigo-400 bg-indigo-50":s.urgency==="critical"?"border-rose-200 bg-rose-50":s.urgency==="medium"?"border-amber-200 bg-amber-50":"border-sky-200 bg-sky-50",c=y(s.id),h=s.photoDataUrl?`<img src="${s.photoDataUrl}" alt="${p(d.labelTh)}" referrerPolicy="no-referrer" class="pea-patrol-thumb rounded-lg object-cover border border-amber-200 shrink-0">`:"";return`
                <div class="p-2.5 rounded-xl border ${g} flex items-start gap-2.5 transition">
                    <input type="checkbox" aria-label="เลือกหมุด ${p(d.labelTh)}" ${u?"checked":""} onchange="togglePatrolSelectCheckbox('${c}', this.checked)" class="mt-1 w-4 h-4 accent-indigo-600 rounded shrink-0">
                    ${h}
                    <div class="flex-1 min-w-0 space-y-0.5">
                        <div class="flex flex-wrap items-center justify-between gap-1">
                            <span class="font-extrabold text-slate-900 truncate">${p(d.labelTh)}${s.poleOrEquip?` · ${p(s.poleOrEquip)}`:""}</span>
                            <span class="text-[11px] font-extrabold ${b} pea-ops-num">${m}${s.tempC?` · ${Number(s.tempC)}°C`:""}</span>
                        </div>
                        <div class="text-[11px] text-slate-600 pea-ops-num">
                            ${s.feeder?`วงจร ${p(s.feeder)} · `:""}พิกัด ${Number(s.lat).toFixed(5)}, ${Number(s.lon).toFixed(5)} · โดย ${p(s.reportedBy||"-")}
                            ${s.status==="scheduled"?` · จัดเข้าแผน PM (${p(s.pmDate||"เรียบร้อย")})`:""}
                        </div>
                        ${s.note?`<div class="text-[11px] text-slate-800 break-words">${p(s.note)}</div>`:""}
                    </div>
                    <div class="flex flex-col gap-1 shrink-0">
                        <button type="button" onclick="flyToScadaAuditTarget(${Number(s.lat)}, ${Number(s.lon)}, '${y(s.linkedPinId||"")}')" class="px-2.5 py-1 bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 rounded-lg font-bold text-[10.5px] whitespace-nowrap transition">ดูจุด</button>
                        ${I()?"":`<button type="button" onclick="deletePatrolDefect('${c}')" class="px-2.5 py-1 bg-rose-100 hover:bg-rose-200 text-rose-800 border border-rose-200 rounded-lg font-bold text-[10.5px] whitespace-nowrap transition">ลบ</button>`}
                    </div>
                </div>
            `}).join("")}async function nt(){if(I()){x("บัญชีผู้ชม (Viewer) ไม่สามารถสร้างแผน PM ได้");return}const e=B();if(!e)return;const a=z(!1).filter(g=>r.patrolSelectedIds.has(g.id));if(a.length===0){x("กรุณาติ๊กเลือกหมุดจุดเสี่ยงอย่างน้อย 1 จุดเพื่อสร้างแผน PM");return}const o=document.getElementById("peaPatrolPmDateInput")?.value||ge(),n=document.getElementById("peaPatrolPmTimeSelect")?.value||"09:00 - 12:00 น.",i=document.getElementById("peaPatrolPmSwitchingSelect")?.value||"need_off",l=e.aggregatePatrolDefectsToPmDraft(a,{date:o,timeSlot:n,requiresOutage:i!=="hotline"});if(!l)return;const s=j();let d=null;if(typeof window.createPmPlanFromLinePatrol!="function"){const g=window.ensurePmCalendarLoaded||window.PeaLazyModules?.ensurePmCalendarLoaded;if(typeof g=="function")try{await g(!1)}catch{}}if(typeof window.createPmPlanFromLinePatrol=="function")d=await window.createPmPlanFromLinePatrol({...l,ownerGroup:s});else{const g=new Date().toISOString(),c={id:"pm_"+Date.now()+"_"+Math.random().toString(36).slice(2,6),title:l.title,category:l.category||"patrol",pinColor:l.pinColor||"orange",switchingStatus:l.switchingStatus||"need_off",siteNotifyStatus:"none",equipGroups22kV:[],equipGroups115kV:[],equipChain22kV:"",equipChain115kV:"",photoIds:l.photoIds||[],oz:null,pub:!1,pubNote:"",pubPlaces:"",pubLiveState:"",pubLiveEta:"",pubLiveAt:"",pubLiveNote:"",date:l.date||o,timeSlot:l.timeSlot||n,notifyDaysBefore:l.notifyDaysBefore||3,repeatMonths:0,alertMode:"standard",customAlertTimes:[],alertBaselineAt:g,createdAt:g,linkedPinId:l.linkedPinId||"",equipCode:l.equipCode||"",feeder:l.feeder||"",note:l.note||"",lat:l.lat,lon:l.lon,gpsLink:l.gpsLink||"",status:"pending",ownerGroup:s,createdBy:U(),updatedBy:U(),updatedAt:g};try{const h=JSON.parse(localStorage.getItem("elec_pm_calendar_plans_v1")||"[]"),$=Array.isArray(h)?h:[];$.push(c),localStorage.setItem("elec_pm_calendar_plans_v1",JSON.stringify($)),d=c}catch{}}if(!d){x("ไม่สามารถบันทึกแผน PM ได้ กรุณาตรวจสอบสิทธิ์ผู้ใช้งาน");return}const u=D(E,N),m=new Set(a.map(g=>g.id)),b=new Date().toISOString();u.forEach(g=>{g&&m.has(g.id)&&(g.status="scheduled",g.pmPlanId=d.id,g.pmDate=o,g.updatedAt=b)}),r.patrolSelectedIds.clear(),await W(E,N,u,s),A(),H(),S(),q(),x(`รวบ ${a.length} หมุดจุดเสี่ยง สร้างเป็นแผน PM วันที่ ${o} สำเร็จ`),typeof window.openPmCalendarModal=="function"&&setTimeout(()=>window.openPmCalendarModal(),160)}function rt(){r.patrolLayerVisible=!r.patrolLayerVisible,H(),A()}function H(){const e=P();if(!e||typeof L>"u")return;if(r.patrolLayerGroup||(r.patrolLayerGroup=L.layerGroup()),r.patrolLayerGroup.clearLayers(),!r.patrolLayerVisible){e.hasLayer(r.patrolLayerGroup)&&e.removeLayer(r.patrolLayerGroup);return}e.hasLayer(r.patrolLayerGroup)||r.patrolLayerGroup.addTo(e);const t=B();z(!1).filter(o=>o.status!=="resolved").forEach(o=>{const n=Number(o.lat),i=Number(o.lon);if(!isFinite(n)||!isFinite(i))return;const l=o.status==="scheduled"?"#4f46e5":o.urgency==="critical"?"#dc2626":o.urgency==="medium"?"#d97706":"#0d9488",s=o.defectType==="thermo"?"🌡":o.defectType==="tree"?"🌲":"⚠",d=L.divIcon({className:"",html:`<div class="pea-patrol-map-pin" style="background:${l};">${s}</div>`,iconSize:[26,26],iconAnchor:[13,13]}),u=t?.PATROL_DEFECT_TYPES?.[o.defectType]||{labelTh:"จุดเสี่ยงลาดตระเวน"},m=y(o.id),b=L.marker([n,i],{icon:d});b.bindPopup(`
                <div style="font-family:'Prompt',sans-serif;min-width:220px;" class="space-y-1.5 text-xs">
                    <div class="font-extrabold text-slate-900">${p(u.labelTh)}</div>
                    <div class="text-[11px] text-slate-600 pea-ops-num">${o.feeder?`วงจร ${p(o.feeder)} · `:""}${o.poleOrEquip?`${p(o.poleOrEquip)} · `:""}${o.tempC?`${Number(o.tempC)}°C`:""}</div>
                    ${o.note?`<div class="text-[11px] text-slate-700">${p(o.note)}</div>`:""}
                    ${o.photoDataUrl?`<img src="${o.photoDataUrl}" alt="${p(u.labelTh)}" referrerPolicy="no-referrer" class="pea-patrol-popup-photo w-full object-cover rounded-lg border border-slate-200">`:""}
                    <div class="pt-1 flex gap-1.5">
                        <button type="button" onclick="openLinePatrolAndSelect('${m}')" class="flex-1 py-1.5 px-2 bg-indigo-600 text-white rounded-lg font-extrabold text-[10.5px]">จัดเข้าแผนดับไฟ PM</button>
                    </div>
                </div>
            `),b.addTo(r.patrolLayerGroup)})}function it(e){e&&r.patrolSelectedIds.add(e),P()?.closePopup?.(),G()}function st(){try{const e=JSON.parse(localStorage.getItem(be)||"{}");typeof e?.opacity=="number"&&e.opacity>=.2&&e.opacity<=.95&&(r.radarOpacity=e.opacity)}catch{}}function lt(){try{localStorage.setItem(be,JSON.stringify({opacity:r.radarOpacity}))}catch{}}function Pe(){const e=document.getElementById("btnToggleWeatherRadarLayer");e&&(e.textContent=r.radarActive?"🌧️ เรดาร์ฝนสด: เปิด":"🌧️ เรดาร์ฝนสด: ปิด",e.className=`bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded-xl text-[11px] font-bold transition border whitespace-nowrap shrink-0 ${r.radarActive?"text-cyan-300 border-cyan-400/70":"text-slate-400 border-slate-600"}`)}function dt(e){if(e&&!e.getPane("scadaWeatherRadarPane")){const t=e.createPane("scadaWeatherRadarPane");t.style.zIndex="355",t.style.pointerEvents="none"}}function te(){r.radarPlayTimer&&(clearInterval(r.radarPlayTimer),r.radarPlayTimer=null)}function ae(e){const t=P();if(!t||!r.radarActive||typeof L>"u"||!r.radarFrames.length)return;const a=Math.max(0,Math.min(r.radarFrames.length-1,Number(e)||0));r.radarFrameIdx=a;const o=r.radarFrames[a];if(!o||!o.path)return;dt(t);const n=`${r.radarHost}${o.path}/256/{z}/{x}/{y}/2/1_1.png`;if(r.radarTileLayer&&r.radarTileLayer.__framePath===o.path&&t.hasLayer(r.radarTileLayer))r.radarTileLayer.setOpacity(r.radarOpacity);else{const i=L.tileLayer(n,{pane:"scadaWeatherRadarPane",opacity:r.radarOpacity,maxNativeZoom:7,maxZoom:20,crossOrigin:!0,attribution:"RainViewer"});i.__framePath=o.path,i.addTo(t),r.radarTileLayer&&t.hasLayer(r.radarTileLayer)&&t.removeLayer(r.radarTileLayer),r.radarTileLayer=i}_()}async function $e(e=!1){if(!e&&r.radarFrames.length>0&&Date.now()-r.radarLastFetchedMs<18e4)return!0;r.radarLoading=!0,r.radarErrorMsg="",_();try{const t=new AbortController,a=setTimeout(()=>t.abort(),7e3),o=await fetch(Ee,{signal:t.signal,cache:"no-store"});if(clearTimeout(a),!o.ok)throw new Error(`HTTP ${o.status}`);const n=await o.json(),i=Array.isArray(n?.radar?.past)?n.radar.past:[],l=Array.isArray(n?.radar?.nowcast)?n.radar.nowcast.slice(0,2):[],s=[...i.map(d=>({time:d.time,path:d.path,isForecast:!1})),...l.map(d=>({time:d.time,path:d.path,isForecast:!0}))];if(!s.length)throw new Error("ไม่มีเฟรมเรดาร์");return r.radarHost=String(n?.host||"https://tilecache.rainviewer.com").replace(/\/+$/,""),r.radarFrames=s,r.radarLastFetchedMs=Date.now(),r.radarFrameIdx=Math.max(0,i.length-1),r.radarLoading=!1,!0}catch{return r.radarLoading=!1,r.radarErrorMsg=navigator.onLine?"เซิร์ฟเวอร์เรดาร์เมฆฝนตอบสนองช้า กรุณากดรีเฟรชอีกครั้ง":"ขณะนี้ออฟไลน์ ไม่สามารถโหลดภาพเรดาร์เมฆฝนสดได้",_(),!1}}function _(){const e=document.getElementById("labeledInteractiveMap");let t=document.getElementById("peaWeatherRadarHudBar");if(!r.radarActive||!e?.parentElement){t?.remove();return}t||(t=document.createElement("div"),t.id="peaWeatherRadarHudBar",t.className="absolute top-2.5 right-2.5 z-[440] bg-slate-900/95 text-white px-3 py-2 rounded-xl shadow-xl border border-slate-700 text-[11px] w-72 space-y-1.5",typeof L<"u"&&L.DomEvent&&(L.DomEvent.disableClickPropagation(t),L.DomEvent.disableScrollPropagation(t)),e.parentElement.appendChild(t));const a=r.radarFrames[r.radarFrameIdx]||null,o=a?`${Be(a.time)}${a.isForecast?" (พยากรณ์ล่วงหน้า)":" (เรดาร์สด)"}`:r.radarLoading?"กำลังโหลดเรดาร์...":"รอสัญญาณ";t.innerHTML=`
            <div class="flex items-center justify-between gap-2">
                <span class="font-extrabold text-cyan-300">เรดาร์กลุ่มเมฆฝนสด 22kV</span>
                <div class="flex items-center gap-1">
                    <button type="button" aria-label="รีเฟรชเรดาร์ฝน" onclick="refreshWeatherRadarLayer()" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-[10px]">รีเฟรช</button>
                    <button type="button" aria-label="ปิดเรดาร์ฝน" onclick="toggleWeatherRadarLayer(false)" class="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-rose-700 text-slate-200 font-bold text-[10px]">ปิด</button>
                </div>
            </div>
            ${r.radarErrorMsg?`<div class="text-[10.5px] text-amber-300">${p(r.radarErrorMsg)}</div>`:`
                <div class="flex items-center gap-2">
                    <button type="button" onclick="toggleWeatherRadarPlay()" class="px-2 py-0.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-extrabold text-[10.5px] whitespace-nowrap shrink-0">${r.radarPlayTimer?"หยุดเล่น":"เล่นวน"}</button>
                    <input type="range" aria-label="เลื่อนช่วงเวลาเรดาร์ฝน" min="0" max="${Math.max(0,r.radarFrames.length-1)}" value="${r.radarFrameIdx}" oninput="scrubWeatherRadarFrame(this.value)" class="flex-1 accent-cyan-400">
                    <span class="pea-ops-num text-[10.5px] font-bold text-slate-200 shrink-0">${p(o)}</span>
                </div>
                <div class="flex items-center justify-between gap-2 text-[10px] text-slate-300">
                    <span>ความเข้มเมฆ: <b class="pea-ops-num">${Math.round(r.radarOpacity*100)}%</b></span>
                    <input type="range" aria-label="ความโปร่งใสเรดาร์ฝน" min="25" max="90" value="${Math.round(r.radarOpacity*100)}" oninput="setWeatherRadarOpacityPct(this.value)" class="w-28 accent-cyan-400">
                </div>
            `}
        `}async function ke(e){const t=P(),a=typeof e=="boolean"?e:!r.radarActive;return r.radarActive=a,Pe(),a?(st(),_(),await $e(!1)&&r.radarActive&&ae(r.radarFrameIdx),r.radarActive):(te(),t&&r.radarTileLayer&&t.hasLayer(r.radarTileLayer)&&t.removeLayer(r.radarTileLayer),r.radarTileLayer=null,_(),!1)}async function ct(){await $e(!0)&&r.radarActive&&ae(r.radarFrameIdx)}function pt(e){te(),ae(Number(e)||0)}function ut(){if(r.radarPlayTimer){te(),_();return}r.radarFrames.length<=1||(r.radarPlayTimer=setInterval(()=>{if(!r.radarActive||!P()){te();return}const e=(r.radarFrameIdx+1)%r.radarFrames.length;ae(e)},850),_())}function ft(e){const t=Math.max(.25,Math.min(.9,(Number(e)||62)/100));r.radarOpacity=t,lt(),r.radarTileLayer&&r.radarTileLayer.setOpacity(t),_()}function bt(){if(document.getElementById("peaShiftHandoverModal"))return;const e=document.createElement("div");e.id="peaShiftHandoverModal",e.className="pea-ops-modal-backdrop fixed inset-0 bg-slate-950/75 hidden flex items-center justify-center backdrop-blur-sm",e.setAttribute("role","dialog"),e.setAttribute("aria-modal","true"),e.setAttribute("aria-labelledby","peaShiftHandoverTitle"),e.innerHTML=`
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
        `,document.body.appendChild(e)}function ue(){bt(),document.getElementById("btnBaselineNormalScadaGrid")?.classList.toggle("hidden",!w()),document.getElementById("peaShiftHandoverModal")?.classList.remove("hidden"),Y()}function Ie(){document.getElementById("peaShiftHandoverModal")?.classList.add("hidden")}const oe=["กะดึก (00:30 - 08:30 น.)","กะเช้า (08:30 - 16:30 น.)","กะเย็น (16:30 - 00:30 น.)"];function fe(e=Date.now()){const t=new Date(e+252e5),a=t.getUTCHours()*60+t.getUTCMinutes();return a>=30&&a<510?oe[0]:a>=510&&a<990?oe[1]:oe[2]}function gt(e){const t=[];return e.activeLotos.length>0&&t.push(`ป้าย LOTO ยังไม่ปลด (${e.activeLotos.length} จุด): ${e.activeLotos.map(a=>`${a.name} [${a.reason}]`).join(", ")}`),e.abnormalSwitches.length>0&&t.push(`สวิตช์ผิดจากผังปกติ (${e.abnormalSwitches.length} จุด): ${e.abnormalSwitches.map(a=>`${a.name} (${a.badgeTh})`).join(", ")}`),e.trippedDevices.length>0&&t.push(`อุปกรณ์ทริป/ฟิวส์ขาดค้าง (${e.trippedDevices.length} จุด): ${e.trippedDevices.map(a=>a.name).join(", ")}`),e.pendingJobs.length>0&&t.push(`ใบงานค้างส่งต่อ (${e.pendingJobs.length} งาน): ${e.pendingJobs.slice(0,4).map(a=>a.title).join(", ")}`),t.length===0&&t.push("ผังวงจรจ่ายไฟ 22kV อยู่ในสภาพปกติ ไม่มีป้าย LOTO ค้าง และไม่มีสวิตช์พ่วง N.O. สับค้าง"),t.join(`
`)}async function mt(){if(!w()){x("โหมดดูอย่างเดียวหรือโหมดซ้อม ไม่สามารถบันทึกค่าผังปกติได้");return}const e=k();if(typeof e?.commitPinsUpdate!="function"){x("กรุณาเปิดหน้าแผนที่ SCADA เพื่อตั้งค่าผังปกติ");return}re(`ยืนยันบันทึกสถานะสวิตช์ (สับ N.C. / ปลด N.O.) ทั้งหมดในสาขาปัจจุบันให้เป็น "ค่าผังจ่ายไฟปกติ (Normal Baseline)" หรือไม่?
(สวิตช์ที่ติดป้าย LOTO หรือทริปอยู่จะถูกข้ามเพื่อความปลอดภัย)`,async()=>{const t=F();let a=0;await e.commitPinsUpdate(o=>(o.forEach(n=>{if(!n||!n.scadaNode||t&&n.ownerGroup&&String(n.ownerGroup).trim()!==t)return;const i=String(n.scadaNode.t||"").toUpperCase();["CB","RC","VB","VS","VSC","S","DF"].includes(i)&&(n.scadaNode.loto||n.scadaNode.st==="F"||(n.scadaNode.normSt=n.scadaNode.st==="O"?"O":"C",n.updatedAt=O(n),a++))}),a>0),`บันทึกค่าสถานะผังปกติ (Baseline) สำเร็จ ${a} สวิตช์`),Y(),S()},"บันทึกค่าผังจ่ายไฟปกติ")}async function xt(e,t){if(!w())return;const a=k();if(typeof a?.commitPinsUpdate!="function")return;const o=t==="O"||t==="C"?t:"";await a.commitPinsUpdate(n=>{const i=n.find(l=>l&&l.id===e);return!i||!i.scadaNode?!1:(o?i.scadaNode.normSt=o:delete i.scadaNode.normSt,i.updatedAt=O(i),!0)},o==="O"?"ตั้งเป็นจุดแบ่งเขตปกติปลด (Normal-Open) แล้ว":"ตั้งเป็นสวิตช์ปกติสับ (Normal-Closed) แล้ว"),Y(),S()}async function ht(){if(I()){x("บัญชีผู้ชม (Viewer) ไม่สามารถบันทึกส่งมอบกะได้");return}const e=document.getElementById("peaHandoverShiftSelect")?.value||fe(),t=String(document.getElementById("peaHandoverNoteTextarea")?.value||"").trim();if(!t){x("กรุณาระบุรายละเอียดส่งมอบกะ"),document.getElementById("peaHandoverNoteTextarea")?.focus();return}const o=de().gridAbnormal,n=j(),i=new Date().toISOString(),l={id:"shf_"+Date.now()+"_"+Math.random().toString(36).slice(2,6),ownerGroup:n,shiftLabel:e,outgoingUser:U(),note:t,lotoCount:o.activeLotos.length,abnormalSwitchCount:o.abnormalSwitches.length,pendingJobCount:o.pendingJobs.length,snapshotItems:[...o.activeLotos.map(d=>`LOTO: ${d.name} (${d.reason})`),...o.abnormalSwitches.map(d=>`${d.badgeTh}: ${d.name}`),...o.trippedDevices.map(d=>`ทริปค้าง: ${d.name}`)].slice(0,15),ackBy:"",ackAt:"",createdAt:i,updatedAt:i},s=D(R,V);s.push(l),await W(R,V,s,n),Y(),S(),x("บันทึกส่งมอบกะเรียบร้อยแล้ว รอกะถัดไปกดรับทราบ")}async function vt(e){if(I()){x("บัญชีผู้ชม (Viewer) ไม่สามารถกดรับมอบกะได้");return}const t=D(R,V),a=t.findIndex(i=>i&&i.id===e);if(a===-1)return;const o=new Date().toISOString();t[a]={...t[a],ackBy:U(),ackAt:o,updatedAt:o};const n=t[a].ownerGroup||j();await W(R,V,t,n),Y(),S(),x("ยืนยันรับทราบการรับมอบกะเรียบร้อยแล้ว")}function yt(){const e=document.getElementById("peaHandoverShiftSelect")?.value||fe(),t=String(document.getElementById("peaHandoverNoteTextarea")?.value||"").trim(),o=`สรุปส่งมอบกะ (${F()||"ทุกสาขา"})
รอบเวร: ${e}
ผู้ส่งเวร: ${U()}
เวลา: ${ie(Date.now())}
----------------
${t}`;navigator.clipboard?.writeText&&navigator.clipboard.writeText(o).then(()=>x("คัดลอกข้อความส่งมอบกะสำหรับวางใน LINE แล้ว")).catch(()=>{})}function Y(){const e=document.getElementById("peaShiftHandoverBody");if(!e)return;const a=de().gridAbnormal,o=me(),n=!!P(),i=F()||"ทุกสาขา",l=document.getElementById("peaShiftHandoverSubTitle");l&&(l.textContent=`สังกัด: ${i} · ตรวจสอบสถานะผังจ่ายไฟ ป้าย LOTO และรายการส่งต่อเวรแบบเรียลไทม์`);const s=`
            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pea-ops-num">
                <div class="p-3 rounded-xl border ${a.activeLotos.length>0?"bg-rose-50 border-rose-300":"bg-emerald-50 border-emerald-200"}">
                    <div class="text-[11px] font-bold ${a.activeLotos.length>0?"text-rose-900":"text-emerald-900"}">ป้ายล็อก LOTO ค้าง</div>
                    <div class="text-lg font-extrabold mt-0.5 ${a.activeLotos.length>0?"text-rose-700":"text-emerald-700"}">${a.activeLotos.length} จุด</div>
                </div>
                <div class="p-3 rounded-xl border ${a.abnormalSwitches.length>0?"bg-amber-50 border-amber-300":"bg-teal-50 border-teal-200"}">
                    <div class="text-[11px] font-bold ${a.abnormalSwitches.length>0?"text-amber-950":"text-teal-900"}">สวิตช์พ่วง N.O./N.C. ผิดปกติ</div>
                    <div class="text-lg font-extrabold mt-0.5 ${a.abnormalSwitches.length>0?"text-amber-700":"text-teal-700"}">${a.abnormalSwitches.length} จุด</div>
                </div>
                <div class="p-3 rounded-xl border ${a.trippedDevices.length>0?"bg-orange-50 border-orange-300":"bg-sky-50 border-sky-200"}">
                    <div class="text-[11px] font-bold ${a.trippedDevices.length>0?"text-orange-900":"text-sky-900"}">อุปกรณ์ทริป/ฟิวส์ขาดค้าง</div>
                    <div class="text-lg font-extrabold mt-0.5 ${a.trippedDevices.length>0?"text-orange-700":"text-sky-800"}">${a.trippedDevices.length} จุด</div>
                </div>
                <div class="p-3 rounded-xl border ${a.pendingJobs.length>0?"bg-indigo-50 border-indigo-200":"bg-purple-50 border-purple-200"}">
                    <div class="text-[11px] font-bold ${a.pendingJobs.length>0?"text-indigo-950":"text-purple-900"}">ใบงานซ่อมไฟค้าง</div>
                    <div class="text-lg font-extrabold mt-0.5 ${a.pendingJobs.length>0?"text-indigo-700":"text-purple-800"}">${a.pendingJobs.length} งาน</div>
                </div>
            </div>
        `,d=[];a.activeLotos.forEach(c=>{d.push(`
                <div class="p-2.5 rounded-xl border border-rose-300 bg-rose-50 flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <div class="font-extrabold text-rose-950">ป้าย LOTO ยังไม่ปลด · ${p(c.name)} (${p(c.feeder)})</div>
                        <div class="text-[11px] text-rose-800 truncate">"${p(c.reason)}" · ผู้แขวน: ${p(c.lotoBy)} · ${p(c.lotoAt)}</div>
                    </div>
                    ${n?`<button type="button" onclick="flyToScadaAuditTarget(${Number(c.lat)}, ${Number(c.lon)}, '${y(c.pinId)}')" class="px-2.5 py-1 bg-white hover:bg-rose-100 text-rose-900 border border-rose-300 rounded-lg font-bold text-[11px] whitespace-nowrap shrink-0 transition">ดูจุด</button>`:""}
                </div>
            `)}),a.abnormalSwitches.forEach(c=>{d.push(`
                <div class="p-2.5 rounded-xl border border-amber-300 bg-amber-50 flex flex-wrap items-center justify-between gap-2">
                    <div class="min-w-0">
                        <div class="font-extrabold text-amber-950">${p(c.badgeTh)} · ${p(c.name)} (${p(c.feeder)})</div>
                        <div class="text-[11px] text-amber-900">${p(c.detailTh)}${c.swBy!=="-"?` · สั่งล่าสุดโดย ${p(c.swBy)} (${p(c.swAt)})`:""}</div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        ${n&&w()&&c.kind==="TIE_PARALLEL_CLOSED"?`<button type="button" onclick="setSingleSwitchNormalBaseline('${y(c.pinId)}', 'O')" class="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-[10.5px] whitespace-nowrap transition">บันทึกเป็นจุด N.O.</button>`:""}
                        ${n?`<button type="button" onclick="flyToScadaAuditTarget(${Number(c.lat)}, ${Number(c.lon)}, '${y(c.pinId)}')" class="px-2.5 py-1 bg-white hover:bg-amber-100 text-amber-950 border border-amber-300 rounded-lg font-bold text-[11px] whitespace-nowrap transition">ดูบนผัง</button>`:""}
                    </div>
                </div>
            `)}),a.trippedDevices.forEach(c=>{d.push(`
                <div class="p-2.5 rounded-xl border border-orange-300 bg-orange-50 flex items-center justify-between gap-2">
                    <div>
                        <div class="font-extrabold text-orange-900">ทริป/ฟิวส์ขาดค้าง · ${p(c.name)} (${p(c.feeder)})</div>
                        <div class="text-[11px] text-orange-900">อัปเดตล่าสุดโดย ${p(c.swBy)} · ${p(c.swAt)}</div>
                    </div>
                    ${n?`<button type="button" onclick="flyToScadaAuditTarget(${Number(c.lat)}, ${Number(c.lon)}, '${y(c.pinId)}')" class="px-2.5 py-1 bg-white hover:bg-orange-100 text-orange-900 border border-orange-300 rounded-lg font-bold text-[11px] whitespace-nowrap shrink-0 transition">ดูจุด</button>`:""}
                </div>
            `)});const u=d.length>0?`<div class="space-y-2"><div class="font-extrabold text-rose-950">รายการผังจ่ายไฟไม่ปกติ &amp; ป้ายความปลอดภัยที่ต้องส่งต่อกะถัดไป</div>${d.join("")}</div>`:'<div class="pea-handover-normal-box p-3.5 rounded-xl font-bold">ผังวงจรจ่ายไฟอยู่ในสถานะปกติ — ไม่มีป้าย LOTO ค้าง และไม่มีสวิตช์พ่วง (Tie Switch / N.O.) สับจ่ายชั่วคราวค้างอยู่</div>',m=fe(),b=gt(a),g=o.length===0?'<div class="p-4 text-center rounded-xl border border-teal-200 bg-teal-50 text-teal-900 font-semibold">ยังไม่มีบันทึกสมุดส่งมอบกะในสังกัดนี้</div>':o.slice(0,12).map(c=>{const h=!!c.ackAt,$=y(c.id);return`
                    <div class="p-3 rounded-xl border ${h?"border-emerald-200 bg-emerald-50":"border-amber-300 bg-amber-50"} space-y-1.5">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <span class="font-extrabold ${h?"text-teal-950":"text-amber-950"}">${p(c.shiftLabel)}</span>
                                <span class="text-slate-600"> · ผู้ส่งเวร ${p(c.outgoingUser)} · </span>
                                <span class="pea-ops-num text-slate-500">${p(ie(c.createdAt))}</span>
                            </div>
                            ${h?`<span class="text-[11px] font-extrabold text-emerald-800 pea-ops-num">รับทราบแล้วโดย ${p(c.ackBy)} (${p(ie(c.ackAt))})</span>`:`<button type="button" onclick="acknowledgeShiftHandover('${$}')" class="pea-handover-ack-btn px-3 py-1.5 rounded-lg font-extrabold text-[11px] whitespace-nowrap shrink-0 transition">รับทราบการรับมอบกะ</button>`}
                        </div>
                        <div class="text-slate-800 whitespace-pre-line leading-relaxed">${p(c.note)}</div>
                    </div>
                `}).join("");e.innerHTML=`
            ${s}
            ${u}
            <div class="pea-handover-form-box p-3.5 rounded-xl space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <span class="font-extrabold text-teal-950">ลงบันทึกส่งมอบกะใหม่</span>
                    <select id="peaHandoverShiftSelect" aria-label="เลือกรอบกะส่งมอบงาน" class="px-2.5 py-1.5 rounded-lg border border-teal-300 bg-white font-bold text-teal-950 text-xs">
                        ${oe.map(c=>`<option value="${c}" ${c===m?"selected":""}>${c}</option>`).join("")}
                    </select>
                </div>
                <textarea id="peaHandoverNoteTextarea" rows="3" class="w-full p-2.5 rounded-xl border border-teal-300 bg-white text-slate-800 leading-relaxed">${p(b)}</textarea>
                <div class="flex flex-wrap items-center justify-end gap-2">
                    <button type="button" onclick="copyShiftHandoverToLine()" class="pea-handover-line-btn px-3.5 py-2 font-extrabold rounded-xl text-xs whitespace-nowrap shrink-0 transition">คัดลอกส่ง LINE</button>
                    ${I()?"":'<button type="button" onclick="submitShiftHandoverLog()" class="pea-handover-save-btn px-4 py-2 font-extrabold rounded-xl text-xs whitespace-nowrap shrink-0 transition">บันทึกส่งมอบกะ</button>'}
                </div>
            </div>
            <div class="space-y-2">
                <div class="font-extrabold text-teal-950">ประวัติสมุดส่งมอบกะล่าสุด</div>
                ${g}
            </div>
        `}function wt(e,t){if(!e||!t||t.querySelector(".pea-ops-pin-suite-box"))return;const a=B();if(!a)return;const n=J().find(h=>h&&h.id===e);if(!n)return;const i=n.scadaNode||{},l=String(i.t||"").toUpperCase(),s=String(i.st||"C").toUpperCase(),d=i.normSt==="O"||i.normSt==="C"?i.normSt:"",u=a.extractPinFuseRaw(n),m=a.extractPinTransformerKva(n),b=m>0?a.recommendFuseForTransformerKva(m):null,g=y(n.id),c=[];if(d&&d!==s&&["CB","RC","VB","VS","VSC","S","DF"].includes(l)&&c.push(`
                <div class="p-1.5 rounded-lg bg-amber-100 border border-amber-400 text-amber-950 font-bold text-[10px]">
                    ผิดจากผังปกติ: จุดนี้ตั้งค่าปกติเป็น "${d==="O"?"ปลดแบ่งเขต (N.O.)":"สับจ่ายไฟ (N.C.)"}" กรุณาอย่าลืมคืนสภาพหลังเสร็จงาน
                </div>
            `),l==="DF"||l==="TR"||u){const h=["6K","10K","15K","25K","30K","40K","50K","40T"],$='<option value="">-- ระบุเบอร์ฟิวส์ --</option>'+(a.FUSE_LINK_PRESETS||h).map(Q=>`<option value="${Q}" ${u===Q?"selected":""}>ฟิวส์ ${Q}</option>`).join("")+(u&&!(a.FUSE_LINK_PRESETS||h).includes(u)?`<option value="${p(u)}" selected>ฟิวส์ ${p(u)}</option>`:"");c.push(`
                <div class="p-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 space-y-1">
                    <div class="flex items-center justify-between gap-1">
                        <span class="font-extrabold text-[10.5px]">พิกัดฟิวส์ลิ้งค์ประจำจุด${m?` (${m} kVA)`:""}:</span>
                        <span class="pea-ops-num font-extrabold text-xs ${u?"text-rose-700":"text-slate-500"}">${p(u||"ยังไม่ระบุ")}</span>
                    </div>
                    ${b?`<div class="text-[9.5px] text-teal-800 font-semibold pea-ops-num">เกณฑ์มาตรฐาน ${m} kVA: แนะนำฟิวส์ ${p(b.recFuse)}</div>`:""}
                    ${w()?`
                        <select aria-label="เลือกพิกัดฟิวส์ประจำจุด" onchange="saveQuickPinFuseAndKva('${g}', this.value)" class="w-full px-2 py-1 rounded bg-white border border-amber-300 font-bold text-[10.5px] text-slate-900">${$}</select>
                    `:""}
                </div>
            `)}if(I()||c.push(`
                <button type="button" onclick="openLinePatrolForScadaPin('${g}')" class="w-full py-1.5 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[10px] transition">
                    ปักหมุดจุดเสี่ยงลาดตระเวน / กล้องความร้อน ที่จุดนี้
                </button>
            `),c.length>0){const h=document.createElement("div");h.className="pea-ops-pin-suite-box space-y-1.5 pt-1",h.innerHTML=c.join(""),t.appendChild(h)}}function Ae(){Oe(),se(),le(),S(),setTimeout(()=>{se(),le(),S(),H()},450),window.addEventListener("storage",e=>{(!e.key||["elec_labeled_places_list",E,R,X,"elec_app_current_group"].includes(e.key))&&ce()}),window.addEventListener("resize",()=>{r.pendingRefreshOnVisible&&!ne()&&ce()}),document.addEventListener("keydown",e=>{if(e.key==="Escape"){if(r.patrolPickActive){ee();return}ye(),q(),Ie()}})}Object.assign(window,{openScadaEngAuditModal:ve,closeScadaEngAuditModal:ye,switchScadaEngAuditTab:He,onScadaEngAuditSearchInput:Re,toggleFuseAuditOnlyIssues:Ue,fixSinglePhaseAnomaly:je,autoFixAllPhaseAnomalies:Ge,saveQuickPinFuseAndKva:Ve,renderScadaEngAuditModalBody:M,flyToScadaAuditTarget:Ne,openLinePatrolModal:G,openLinePatrolForScadaPin:Ke,openLinePatrolAndSelect:it,closeLinePatrolModal:q,onPatrolTypeSelectChange:We,onPatrolPhotoFileSelected:ze,resetLinePatrolForm:pe,fillPatrolCurrentGps:Ye,startPatrolMapPickMode:Qe,cancelPatrolMapPickMode:ee,saveLinePatrolDefect:Xe,deletePatrolDefect:qe,togglePatrolSelectCheckbox:et,setPatrolStatusFilter:tt,setPatrolUrgencyFilter:at,selectAllVisiblePatrolDefects:ot,batchConvertSelectedPatrolToPmPlan:nt,togglePatrolMapMarkers:rt,renderPatrolMarkersOnMap:H,toggleWeatherRadarLayer:ke,refreshWeatherRadarLayer:ct,scrubWeatherRadarFrame:pt,toggleWeatherRadarPlay:ut,setWeatherRadarOpacityPct:ft,openShiftHandoverModal:ue,closeShiftHandoverModal:Ie,captureCurrentGridAsNormalBaseline:mt,setSingleSwitchNormalBaseline:xt,submitShiftHandoverLog:ht,acknowledgeShiftHandover:vt,copyShiftHandoverToLine:yt,__peaOpsEnhancePinPopup:wt,__peaOpsRefreshAll:ce}),document.readyState==="loading"?window.addEventListener("DOMContentLoaded",Ae):Ae()})();
