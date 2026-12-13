(function(){"use strict";const L="elec_kyt_zero_accident_logs_v1",B="elec_tech_locations_map",de="__KYT_ZERO_ACCIDENT__",Ke="pea_kyt_zero_accident_sync_v1",_="elec_pm_ai_vision_key_v1__",_e=["gemini-4-hydrogen","gemini-3.1-flash-lite"],x={hv_line:{key:"hv_line",label:"งานระบบจำหน่ายแรงสูง 22kV / 115kV (ซ่อมสาย / เปลี่ยนอุปกรณ์)",shortLabel:"แรงสูง 22/115kV",requiresGrounding:!0},pm_outage:{key:"pm_outage",label:"งานดับไฟบำรุงรักษาตามแผน (PM / ปรับปรุงระบบจำหน่าย)",shortLabel:"แผนงานดับไฟ PM",requiresGrounding:!0},fault_repair:{key:"fault_repair",label:"งานแก้ไขกระแสไฟฟ้าขัดข้อง / หม้อแปลง / ฟิวส์ขาด",shortLabel:"แก้ไฟขัดข้อง/หม้อแปลง",requiresGrounding:!0},tree_hotline:{key:"tree_hotline",label:"งานตัดต้นไม้ใกล้แนวสาย / งานกระเช้า / บำรุงรักษาทั่วไป",shortLabel:"ตัดต้นไม้/กระเช้า",requiresGrounding:!1}},g=[{id:"isolate_loto",stepNo:"01",title:"ปลดแหล่งจ่ายไฟและแขวนป้ายห้ามสับ (Isolate & LOTO)",detail:"ปลดสวิตช์/ดรอปเอาท์ฟิวส์เห็นจุดตัดชัดเจน แจ้งศูนย์สั่งการ และแขวนป้ายล็อก LOTO เรียบร้อย"},{id:"check_zero_voltage",stepNo:"02",title:"เช็กไฟไร้แรงดันและระวังไฟย้อนกลับ (Verify Zero Voltage)",detail:"ใช้เครื่องตรวจวัดแรงดันเช็กไร้ไฟครบทุกเฟส และระวังกระแสไฟย้อนจาก Solar Rooftop / เครื่องปั่นไฟ"},{id:"temp_grounding",stepNo:"03",title:"ติดตั้งสายดินชั่วคราว (Temporary Grounding)",detail:"ต่อกราวด์ชั่วคราวครอบคลุมด้านต้นทางและท้ายทางของจุดปฏิบัติงาน (หรือยืนยันมาตรการฉนวนงานแรงต่ำ)"},{id:"wear_full_ppe",stepNo:"04",title:"สวมอุปกรณ์ PPE ครบถ้วนพร้อมขึ้นปฏิบัติงาน",detail:"หมวกนิรภัยรัดสายคาง ถุงมือกันไฟฟ้า ชุดปฏิบัติงาน/เสื้อสะท้อนแสง เข็มขัดกันตก และรองเท้าเซฟตี้"},{id:"barricade_traffic",stepNo:"05",title:"กั้นเขตพื้นที่ปฏิบัติงานและกรวยจราจร (Workzone Safety)",detail:"วางกรวยยาง ป้ายเตือนไฟกะพริบ กันประชาชนออกจากรัศมีอันตราย และตกลงสัญญาณมือในทีม"}],j=["ระวังไฟย้อนจาก Solar Rooftop / เครื่องกำเนิดไฟลูกค้า","ทำงานบนที่สูง / เสาไฟริมทางลาดชัน ระวังพลัดตก","ติดผิวจราจรรถวิ่งเร็ว ต้องมีผู้เฝ้าระวังจราจร","ใกล้แนวสายข้างเคียงที่ยังมีไฟ (Live Adjacent Circuit)","กิ่งไม้พาดสาย / รังแมลงหรือสัตว์มีพิษบนเสา","สภาพอากาศชื้น / ลมแรง ต้องหยุดทันทีหากมีฟ้าคะนอง"],$={pass:{label:"ครบถ้วนปลอดภัย",tone:"emerald"},warning:{label:"ควรปรับปรุงให้รัดกุม",tone:"amber"},missing:{label:"ไม่พบ / ขาดอุปกรณ์สำคัญ",tone:"rose"},not_visible:{label:"มุมภาพมองไม่เห็น (ให้ตรวจซ้ำ)",tone:"slate"}},W={PASS:{label:"AI ตรวจผ่านเกณฑ์มาตรฐาน PPE",tone:"emerald"},NEEDS_FIX:{label:"AI พบจุดไม่ปลอดภัย ต้องแก้ไขก่อนเริ่มงาน",tone:"rose"},INVALID_PHOTO:{label:"ภาพไม่ชัดเจน / ไม่พบช่างในภาพ",tone:"amber"}};function c(e){return String(e??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function q(e){if(!e||typeof e!="object")return null;const t=["PASS","NEEDS_FIX","INVALID_PHOTO"].includes(e.overallStatus)?e.overallStatus:"NEEDS_FIX",n=new Set(["pass","warning","missing","not_visible"]),a=Array.isArray(e.ppeItems)?e.ppeItems.map(r=>({itemKey:String(r?.itemKey||"ppe").trim(),itemLabel:String(r?.itemLabel||"อุปกรณ์ PPE").trim(),status:n.has(String(r?.status))?String(r?.status):"warning",observation:String(r?.observation||"-").trim()})):[],o=Array.isArray(e.unsafeFindings)?e.unsafeFindings.map(r=>String(r||"").trim()).filter(Boolean):[],i=Array.isArray(e.recommendations)?e.recommendations.map(r=>String(r||"").trim()).filter(Boolean):[];return{overallStatus:t,personCount:Math.max(0,Number.isFinite(Number(e.personCount))?Math.round(Number(e.personCount)):0),summary:String(e.summary||"").trim(),ppeItems:a,unsafeFindings:o,recommendations:i,inspectedAt:String(e.inspectedAt||new Date().toISOString())}}function ce(e){const t=e&&typeof e=="object"?e:{},n=String(t.leaderName||"").trim();if(!n)return{ok:!1,error:"กรุณาระบุชื่อหัวหน้าชุดหรือช่างผู้ยืนยันความปลอดภัย"};const a=String(t.jobRef||"").trim();if(!a)return{ok:!1,error:"กรุณาระบุชื่องาน / รหัสวงจร / เลขใบงาน หรือแผน PM ก่อนบันทึก"};const o=x[t.workType]?t.workType:"hv_line",i=new Set(Array.isArray(t.checkedStepIds)?t.checkedStepIds.map(String):[]),r=g.filter(y=>!i.has(y.id));if(r.length>0)return{ok:!1,error:`กรุณากดยืนยันขั้นตอนความปลอดภัยให้ครบทั้ง 5 ข้อ (ยังขาดข้อ ${r.map(y=>y.stepNo).join(", ")})`};const s=String(t.photoDataUrl||"").trim();if(!s||!/^data:image\/(?:jpeg|png|webp);base64,/i.test(s))return{ok:!1,error:"กรุณาถ่ายหรือแนบรูปช่างสวมอุปกรณ์ PPE หน้างาน 1 ภาพ เพื่อเก็บเป็นหลักฐานมาตรฐานความปลอดภัย"};const d=q(t.aiInspection);if(!d)return{ok:!1,error:'กรุณากดปุ่ม "ให้ AI ตรวจสอบอุปกรณ์ PPE จากภาพ" ก่อนบันทึกหลักฐานเริ่มปฏิบัติงาน'};if(d.overallStatus==="INVALID_PHOTO")return{ok:!1,error:"AI ไม่พบบุคลากรช่างในภาพหรือภาพไม่ชัดเจน กรุณาถ่ายภาพช่างสวมอุปกรณ์ PPE หน้างานใหม่"};const p=!!t.correctiveConfirmed,l=String(t.correctiveNote||"").trim();if(d.overallStatus==="NEEDS_FIX"&&!p)return{ok:!1,error:"AI พบจุดที่ไม่ปลอดภัย กรุณาถ่ายภาพใหม่หลังสวม PPE ครบ หรือกดยืนยันว่าได้แก้ไขตามคำแนะนำ AI เรียบร้อยแล้วก่อนเริ่มงาน"};const u=t.lat!==""&&t.lat!==null&&t.lat!==void 0?Number(t.lat):null,m=t.lon!==""&&t.lon!==null&&t.lon!==void 0?Number(t.lon):null,k=u!==null&&m!==null&&Number.isFinite(u)&&Number.isFinite(m)&&Math.abs(u)<=90&&Math.abs(m)<=180,K=Array.isArray(t.selectedHazards)?t.selectedHazards.map(y=>String(y||"").trim()).filter(Boolean):[],f=new Date().toISOString(),O=d.overallStatus==="PASS"?"CLEARED_PASS":"CLEARED_AFTER_FIX";return{ok:!0,record:{id:String(t.id||`kyt_${Date.now()}_${Math.random().toString(36).slice(2,7)}`),createdAt:String(t.createdAt||f),updatedAt:f,ownerGroup:String(t.ownerGroup||"กฟส.บึง").trim(),leaderName:n,teamCount:Math.max(1,Math.min(50,Math.round(Number(t.teamCount)||1))),workType:o,jobRef:a,linkedSourceType:String(t.linkedSourceType||"manual").trim(),linkedSourceId:String(t.linkedSourceId||"").trim(),feeder:String(t.feeder||"").trim().toUpperCase(),lat:k?Number(u.toFixed(6)):null,lon:k?Number(m.toFixed(6)):null,checkedStepIds:g.map(y=>y.id),selectedHazards:K,correctiveConfirmed:p,correctiveNote:l,clearanceStatus:O,photoThumbDataUrl:String(t.photoThumbDataUrl||s),aiInspection:d}}}function X(e){try{const t=e?new Date(e):new Date;if(isNaN(t.getTime()))return"";const n=t.getTime()+7*3600*1e3;return new Date(n).toISOString().slice(0,10)}catch{return""}}function Z(e,t){const n=(Array.isArray(e)?e:[]).filter(s=>s&&!s._deleted),a=t||X();let o=0,i=0,r=0;for(const s of n)X(s.createdAt)===a&&o++,s.clearanceStatus==="CLEARED_PASS"||s.aiInspection?.overallStatus==="PASS"?i++:s.clearanceStatus==="CLEARED_AFTER_FIX"&&r++;return{totalCount:n.length,todayCount:o,aiDirectPassCount:i,remediatedCount:r}}function G(e){try{const t=new Date(e);return isNaN(t.getTime())?"-":t.toLocaleString("th-TH",{timeZone:"Asia/Bangkok",day:"2-digit",month:"short",year:"2-digit",hour:"2-digit",minute:"2-digit",hour12:!1})+" น."}catch{return String(e||"-")}}function Q(e){if(!e)return"";const t=x[e.workType]?.shortLabel||"งานระบบจำหน่าย",n=e.clearanceStatus==="CLEARED_PASS"?"AI ตรวจ PPE ผ่านครบถ้วน":"AI แจ้งเตือนจุดเสี่ยง -> แก้ไขครบก่อนเริ่มงานแล้ว";return["หลักฐานเช็กลิสต์ความปลอดภัยก่อนเริ่มงาน (Digital KYT / Zero Accident)",`หน่วยงาน: ${e.ownerGroup||"-"} · เวลา: ${G(e.createdAt)}`,`งาน/วงจร: ${e.jobRef||"-"}${e.feeder?` (${e.feeder})`:""} · ประเภท: ${t}`,`หัวหน้าชุด/ผู้ยืนยัน: ${e.leaderName||"-"} (ทีมงาน ${e.teamCount||1} นาย)`,"เช็กลิสต์ความปลอดภัย: ยืนยันครบ 5/5 ขั้นตอน (ปลดไฟ/LOTO · เช็กไร้ไฟ · ต่อกราวด์ · สวม PPE · กั้นพื้นที่จราจร)",`ผลตรวจภาพ PPE ด้วย AI: ${n}`,e.aiInspection?.summary?`สรุป AI: ${e.aiInspection.summary}`:"",e.correctiveNote?`การแก้ไขเพิ่มเติม: ${e.correctiveNote}`:"",e.lat!==null&&e.lon!==null?`พิกัดหน้างาน: https://www.google.com/maps?q=${Number(e.lat).toFixed(6)},${Number(e.lon).toFixed(6)}`:""].filter(Boolean).join(`
`)}function pe(e){const t=["รหัสหลักฐาน","วัน-เวลาบันทึก","สังกัด กฟส.","ประเภทงาน","อ้างอิงใบงาน/แผน PM/อุปกรณ์","วงจร/ฟีดเดอร์","หัวหน้าชุด/ช่างผู้ยืนยัน","จำนวนทีมงาน(คน)","เช็กลิสต์ 5 ขั้นตอน","ผลการตรวจ PPE ด้วย AI","สรุปผลตรวจจาก AI","จุดไม่ปลอดภัยที่ AI พบ","คำแนะนำ/การแก้ไขก่อนเริ่มงาน","ความเสี่ยงหน้างาน (KYT)","พิกัด GPS"],n=(Array.isArray(e)?e:[]).filter(a=>a&&!a._deleted).map(a=>[a.id||"-",G(a.createdAt),a.ownerGroup||"-",x[a.workType]?.shortLabel||a.workType||"-",a.jobRef||"-",a.feeder||"-",a.leaderName||"-",String(a.teamCount||1),"ครบ 5/5 ข้อ",a.clearanceStatus==="CLEARED_PASS"?"ผ่านเกณฑ์ทันที":"แก้ไขตามคำแนะนำ AI แล้ว",a.aiInspection?.summary||"-",(a.aiInspection?.unsafeFindings||[]).join("; ")||"-",[...a.aiInspection?.recommendations||[],a.correctiveNote||""].filter(Boolean).join("; ")||"-",(a.selectedHazards||[]).join("; ")||"-",a.lat!==null&&a.lon!==null?`${a.lat}, ${a.lon}`:"-"]);return{headers:t,rows:n}}function ue(e,t){const n=s=>String(s||"").replace(/[^\x21-\x7E]/g,"").trim(),a=e&&typeof e=="object"?e:{},o=String(t||"กฟส.บึง").trim();if(!(!o||o==="__ADMIN_ALL__")){const s=n(a[`${_}${o}`]);if(s)return s}const r=n(a.gemini_api_key);if(r)return r;for(const[s,d]of Object.entries(a))if(String(s).startsWith(_)){const p=n(d);if(p)return p}return""}const Ce={KYT_WORK_TYPES:x,KYT_CHECKLIST_STEPS:g,KYT_HAZARD_TAGS:j,PPE_STATUS_META:$,OVERALL_AI_META:W,SHARED_GROUP_AI_KEY_PREFIX:_,normalizeAiPpeInspectionResult:q,validateKytSubmissionInput:ce,computeKytComplianceStats:Z,formatKytLineSummary:Q,buildKytCsvRows:pe,resolveSharedVoiceApiKeyFromMap:ue};if(globalThis.__peaKytCore=Ce,typeof window>"u"||typeof document>"u")return;let N=[],U="checklist",b=new Set,P=new Set,S="",ee="",H="image/jpeg",v=null,te=!1,ae="ALL",me="",D="",ne={sourceType:"manual",sourceId:"",feeder:""},Y=null;try{typeof BroadcastChannel<"u"&&(Y=new BroadcastChannel(Ke))}catch{}function E(){try{if(typeof window.PeaCore?.getCurrentUserGroup=="function"){const e=window.PeaCore.getCurrentUserGroup();if(e)return e}if(typeof window.getCurrentUserGroup=="function"){const e=window.getCurrentUserGroup();if(e)return e}}catch{}return(localStorage.getItem("elec_app_current_group")||localStorage.getItem("elec_last_logged_group_name")||localStorage.getItem("elec_app_last_group_session")||"กฟส.บึง").trim()}function Te(){const e=a=>{try{return localStorage.getItem(a)||window.PeaCore?.rawStorageGet?.(a)||""}catch{return""}},t=E(),n={};t&&t!=="__ADMIN_ALL__"&&(n[`${_}${t}`]=e(`${_}${t}`)),n.gemini_api_key=e("gemini_api_key");try{for(let a=0;a<localStorage.length;a++){const o=localStorage.key(a)||"";o.startsWith(_)&&!(o in n)&&(n[o]=e(o))}}catch{}return ue(n,t)}function ye(){const e=(localStorage.getItem("elec_app_current_user")||localStorage.getItem("elec_app_last_user_session")||"").trim(),t=window.PeaCore?.formatTechDisplayName||window.formatTechDisplayName;return typeof t=="function"?t(e||"ผู้ปฏิบัติงาน"):(e.split("::")[0]||"").trim()||"ผู้ปฏิบัติงาน"}function oe(){try{if(typeof window.isViewerRole=="function"&&window.isViewerRole()||typeof window.PeaCore?.isViewerRole=="function"&&window.PeaCore.isViewerRole())return!0}catch{}return String(localStorage.getItem("elec_app_current_role")||"").split("::")[0].trim().toLowerCase()==="viewer"}function h(e){if(typeof window.showToast=="function"){window.showToast(e);return}const t=document.getElementById("toast");t&&(t.textContent=e,t.classList.remove("opacity-0"),setTimeout(()=>t.classList.add("opacity-0"),2800))}function Le(e){const t=String(e||"กฟส.บึง").trim();return`${de}${t==="__ADMIN_ALL__"?"กฟส.บึง":t}`}function Be(e,t){const n=new Map,a=o=>{if(Array.isArray(o))for(const i of o){if(!i||!i.id)continue;const r=n.get(i.id);if(!r)n.set(i.id,i);else{const s=Date.parse(r.updatedAt||r.createdAt||"")||0;if((Date.parse(i.updatedAt||i.createdAt||"")||0)>=s){const p={...r,...i,photoThumbDataUrl:i.photoThumbDataUrl||r.photoThumbDataUrl||""};n.set(i.id,p)}}}};return a(e),a(t),Array.from(n.values()).sort((o,i)=>(Date.parse(i.createdAt||"")||0)-(Date.parse(o.createdAt||"")||0))}function be(){let e=[];try{const a=localStorage.getItem(L);if(a){const o=JSON.parse(a);Array.isArray(o)&&(e=o)}}catch{}let t=[];try{const a=localStorage.getItem(B);if(a){const o=JSON.parse(a);if(o&&typeof o=="object"){for(const[i,r]of Object.entries(o))if(i.startsWith(de)&&r&&typeof r.recordsJson=="string")try{const s=JSON.parse(r.recordsJson);Array.isArray(s)&&t.push(...s)}catch{}}}}catch{}const n=Be(e,t).slice(0,250);return N=n,n.filter(a=>!a._deleted)}function re(){const e=be(),t=E();return!t||t==="__ADMIN_ALL__"?e:e.filter(n=>!n.ownerGroup||n.ownerGroup===t)}function A(e){if(e==null)return null;const t=String(e).trim();if(!t)return null;const n=Number(t);return Number.isFinite(n)?n:null}function $e(e){const t=String(e||"").trim(),n=window.PeaCore,a=[t&&typeof window.getApiUrlForGroup=="function"?window.getApiUrlForGroup(t):"",t&&typeof n?.getApiUrlForGroup=="function"?n.getApiUrlForGroup(t):"",t&&typeof n?.getWorkerUrlForGroupFromCache=="function"?n.getWorkerUrlForGroupFromCache(t):"",typeof window.getActiveCloudApiUrl=="function"?window.getActiveCloudApiUrl(!1):"",typeof n?.getActiveCloudApiUrl=="function"?n.getActiveCloudApiUrl(!1):"",typeof n?.getMasterCloudApiUrl=="function"?n.getMasterCloudApiUrl():"",localStorage.getItem("elec_cloud_user_api_url")||""];for(const o of a){const i=String(o||"").split("?")[0].trim();if(i&&i.includes("script.google.com"))return i}return""}function Ne(){const e=(localStorage.getItem("elec_app_current_user")||localStorage.getItem("elec_app_last_user_session")||"").trim(),t=(localStorage.getItem("elec_app_session_token")||localStorage.getItem("elec_app_auth_token")||localStorage.getItem("elec_tech_session_token")||"").trim();return{authUser:e,authToken:t,sessionToken:t}}async function De(e,t){if(oe()||window.PeaCore?.simSandbox?.active)return;const n=String(e||E()||"กฟส.บึง").trim(),a=!n||n==="__ADMIN_ALL__"?"กฟส.บึง":n,o=Le(a),i=new Date().toISOString(),r=t.slice(0,60).map(p=>{const l={...p};return delete l.photoThumbDataUrl,l}),s={name:o,username:"",group:a,isSystemRegistry:!0,isSystemShard:!0,isOnline:!1,gpsDisabled:!0,lat:null,lon:null,lastSeenAt:i,updatedAt:i,recordsJson:JSON.stringify(r)};try{const p=localStorage.getItem(B),l=p?JSON.parse(p):{};l&&typeof l=="object"&&(l[o]=s,localStorage.setItem(B,JSON.stringify(l)))}catch{}const d=$e(a);if(!(!d||!navigator.onLine))try{typeof window.PeaCore?.unlockCloudWrite=="function"&&window.PeaCore.unlockCloudWrite(15e3);const p=Ne();await fetch(d,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({...p,action:"patchDelta",group:a,_pmDirectShardSync:!0,forceSheetWrite:!0,upsertedJobs:[],removedJobKeys:[],techLocDelta:{id:"TECH_LOC_REGISTRY",jobType:"tech_loc",dateTimeSaved:"TECH_LOC_REGISTRY",techLocations:{[o]:s},_keepBackups:!0,_keepPins:!0,_keepDelPins:!0,_keepAuditLogs:!0,updatedAt:i}})})}catch{}}function Re(e,t){N=(Array.isArray(e)?e:[]).slice(0,250);try{localStorage.setItem(L,JSON.stringify(N))}catch{try{const r=N.map((s,d)=>d<40?s:{...s,photoThumbDataUrl:""});localStorage.setItem(L,JSON.stringify(r))}catch{}}const n=String(t||E()||"กฟส.บึง").trim(),a=n==="__ADMIN_ALL__"?"กฟส.บึง":n,o=N.filter(i=>!i.ownerGroup||i.ownerGroup===a);De(a,o).catch(()=>{});try{Y?.postMessage({type:"KYT_LOGS_UPDATED",ts:Date.now()});const i=window.location.origin&&window.location.origin!=="null"?window.location.origin:"*";window.PeaCore?.isEmbeddedIframe&&window.parent&&window.parent!==window&&window.parent.postMessage({type:"KYT_LOGS_UPDATED",ts:Date.now()},i);const r=document.getElementById("leftBrowserIframe");r?.contentWindow&&r.contentWindow.postMessage({type:"KYT_LOGS_UPDATED",ts:Date.now()},i)}catch{}T()}function Me(e){return new Promise((t,n)=>{if(!e||!/^image\//i.test(e.type||"")){n(new Error("กรุณาเลือกไฟล์รูปภาพเท่านั้น"));return}const a=new FileReader;a.onerror=()=>n(new Error("ไม่สามารถอ่านไฟล์รูปภาพได้")),a.onload=()=>{const o=String(a.result||""),i=new Image;i.onerror=()=>n(new Error("ไฟล์รูปภาพเสียหายหรือไม่รองรับ")),i.onload=()=>{try{const r=i.naturalWidth||i.width||800,s=i.naturalHeight||i.height||600,p=Math.min(1,1024/Math.max(r,s)),l=document.createElement("canvas");l.width=Math.max(1,Math.round(r*p)),l.height=Math.max(1,Math.round(s*p)),l.getContext("2d").drawImage(i,0,0,l.width,l.height);const m=l.toDataURL("image/jpeg",.84),K=Math.min(1,420/Math.max(r,s)),f=document.createElement("canvas");f.width=Math.max(1,Math.round(r*K)),f.height=Math.max(1,Math.round(s*K)),f.getContext("2d").drawImage(i,0,0,f.width,f.height);const y=f.toDataURL("image/jpeg",.72);t({fullDataUrl:m,thumbDataUrl:y,mimeType:"image/jpeg"})}catch(r){n(r)}},i.src=o},a.readAsDataURL(e)})}function fe(){if(document.getElementById("peaKytGuardStyles"))return;const e=document.createElement("style");e.id="peaKytGuardStyles",e.textContent=`
            #peaKytModal { z-index: 1478 !important; }
            .pea-kyt-tabular { font-variant-numeric: tabular-nums; }
            .pea-kyt-step-btn {
                min-height: 52px;
                transition: background-color 140ms ease, border-color 140ms ease, transform 140ms ease;
            }
            .pea-kyt-step-btn:active {
                transform: scale(0.992);
            }
            .pea-kyt-archive-scroll {
                max-height: 58dvh;
            }
            .pea-kyt-photo-preview {
                max-height: 240px;
                object-fit: cover;
            }
            .pea-kyt-tablist {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
            }
            .pea-kyt-tab-btn {
                min-width: 0;
                width: 100%;
                white-space: normal;
                overflow-wrap: break-word;
                text-align: center;
                line-height: 1.3;
                padding: 0.45rem 0.5rem;
                font-size: 11.5px;
                display: flex;
                align-items: center;
                justify-content: center;
            }
            @media (min-width: 640px) {
                .pea-kyt-tablist {
                    display: inline-flex;
                    width: auto;
                }
                .pea-kyt-tab-btn {
                    width: auto;
                    white-space: nowrap;
                    padding: 0.375rem 0.875rem;
                    font-size: 0.75rem;
                }
            }
            .pea-kyt-archive-toolbar {
                display: flex;
                flex-direction: column;
                align-items: stretch;
                gap: 0.5rem;
            }
            .pea-kyt-archive-controls {
                display: flex;
                flex-direction: column;
                align-items: stretch;
                gap: 0.5rem;
                width: 100%;
            }
            .pea-kyt-archive-controls input,
            .pea-kyt-archive-controls select {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
            }
            @media (min-width: 640px) {
                .pea-kyt-archive-toolbar {
                    flex-direction: row;
                    flex-wrap: wrap;
                    align-items: center;
                    justify-content: space-between;
                }
                .pea-kyt-archive-controls {
                    flex-direction: row;
                    flex: 1 1 320px;
                    width: auto;
                    align-items: center;
                }
                .pea-kyt-archive-controls input {
                    flex: 1 1 180px;
                    width: auto;
                }
                .pea-kyt-archive-controls select {
                    width: auto;
                }
            }
            .pea-kyt-header-grad {
                background: linear-gradient(135deg, #047857 0%, #0f766e 48%, #1d4ed8 100%);
                color: #ffffff;
            }
            .pea-kyt-nav-strip {
                background: linear-gradient(90deg, #f0fdf4 0%, #eff6ff 100%);
                border-bottom: 1px solid #bae6fd;
            }
            .pea-kyt-tablist-vibrant {
                background: linear-gradient(90deg, #d1fae5 0%, #dbeafe 100%);
                border: 1px solid #99f6e4;
            }
            .pea-kyt-tab-chk-active {
                background: linear-gradient(135deg, #059669 0%, #047857 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(5, 150, 105, 0.28);
            }
            .pea-kyt-tab-chk-idle {
                background: rgba(255, 255, 255, 0.68);
                color: #065f46;
            }
            .pea-kyt-tab-chk-idle:hover {
                background: #ffffff;
                color: #047857;
            }
            .pea-kyt-tab-arc-active {
                background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(37, 99, 235, 0.28);
            }
            .pea-kyt-tab-arc-idle {
                background: rgba(255, 255, 255, 0.68);
                color: #1e40af;
            }
            .pea-kyt-tab-arc-idle:hover {
                background: #ffffff;
                color: #1d4ed8;
            }
            .pea-kyt-btn-emerald {
                background: linear-gradient(135deg, #059669 0%, #047857 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(5, 150, 105, 0.24);
            }
            .pea-kyt-btn-emerald:hover {
                filter: brightness(1.06);
            }
            .pea-kyt-btn-royal {
                background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(37, 99, 235, 0.24);
            }
            .pea-kyt-btn-royal:hover {
                filter: brightness(1.06);
            }
            .pea-kyt-btn-ai {
                background: linear-gradient(135deg, #7c3aed 0%, #4338ca 100%);
                color: #ffffff;
                box-shadow: 0 4px 12px rgba(109, 40, 217, 0.24);
            }
            .pea-kyt-btn-ai:hover:not(:disabled) {
                filter: brightness(1.07);
            }
            .pea-kyt-btn-ai:disabled {
                background: #e0e7ff;
                color: #4338ca;
                border: 1px dashed #a5b4fc;
                box-shadow: none;
                opacity: 0.92;
            }
            .pea-kyt-btn-sky {
                background: linear-gradient(135deg, #e0f2fe 0%, #dbeafe 100%);
                color: #1d4ed8;
                border: 1px solid #93c5fd;
            }
            .pea-kyt-btn-sky:hover {
                background: #dbeafe;
                color: #1e3a8a;
            }
            .pea-kyt-btn-reset {
                background: #fff1f2;
                color: #be123c;
                border: 1px solid #fecdd3;
            }
            .pea-kyt-btn-reset:hover {
                background: #ffe4e6;
            }
            .pea-kyt-photo-panel {
                background: linear-gradient(180deg, #f0f9ff 0%, #eef2ff 100%);
                border: 1px solid #bae6fd;
            }
            .pea-kyt-step-checked {
                background: linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%);
                border-color: #10b981;
            }
            .pea-kyt-step-idle {
                background: #ffffff;
                border-color: #cbd5e1;
            }
            .pea-kyt-step-idle:hover {
                background: #f0f9ff;
                border-color: #7dd3fc;
            }
            .pea-kyt-hazard-active {
                background: linear-gradient(135deg, #ea580c 0%, #c2410c 100%);
                color: #ffffff;
                border-color: #c2410c;
                box-shadow: 0 2px 8px rgba(234, 88, 12, 0.22);
            }
            .pea-kyt-hazard-idle {
                background: #fffbeb;
                color: #9a3412;
                border-color: #fcd34d;
            }
            .pea-kyt-hazard-idle:hover {
                background: #fef3c7;
            }
            .pea-kyt-stat-blue {
                background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%);
                border: 1px solid #93c5fd;
            }
            .pea-kyt-stat-teal {
                background: linear-gradient(135deg, #ecfeff 0%, #ccfbf1 100%);
                border: 1px solid #5eead4;
            }
            .pea-kyt-stat-emerald {
                background: linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%);
                border: 1px solid #6ee7b7;
            }
            .pea-kyt-stat-amber {
                background: linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%);
                border: 1px solid #fcd34d;
            }
            .pea-kyt-empty-card {
                background: linear-gradient(180deg, #f0fdf4 0%, #eff6ff 100%);
                border: 1px dashed #6ee7b7;
            }
        `,document.head.appendChild(e)}function Fe(){if(document.getElementById("peaKytModal"))return;fe();const e=document.createElement("div");e.id="peaKytModal",e.setAttribute("role","dialog"),e.setAttribute("aria-modal","true"),e.setAttribute("aria-labelledby","peaKytModalTitle"),e.className="fixed inset-0 bg-slate-950/75 hidden flex items-center justify-center p-2 sm:p-4";const t=Object.values(x).map(n=>`<option value="${c(n.key)}">${c(n.label)}</option>`).join("");e.innerHTML=`
            <div class="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92dvh] overflow-hidden border border-teal-200 flex flex-col text-slate-900">
                <!-- Header -->
                <div class="pea-kyt-header-grad px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 border-b border-teal-700 shrink-0">
                    <div class="min-w-0">
                        <h2 id="peaKytModalTitle" class="text-sm sm:text-base font-bold tracking-wide truncate text-white">เช็กลิสต์ความปลอดภัยก่อนปฏิบัติงาน 30 วินาที (Digital KYT / Zero Accident)</h2>
                        <p class="text-[11px] text-teal-100 truncate">ยืนยัน 5 ขั้นตอนความปลอดภัยระบบแรงสูง/PM พร้อมให้ AI ตรวจอุปกรณ์ PPE จากภาพถ่ายหน้างาน</p>
                    </div>
                    <button type="button" id="peaKytCloseModalBtn" aria-label="ปิดหน้าต่างเช็กลิสต์ความปลอดภัย KYT" class="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white border border-white/30 text-xs font-bold transition whitespace-nowrap shrink-0">ปิดหน้าต่าง</button>
                </div>

                <!-- Segmented Navigation Bar -->
                <div class="pea-kyt-nav-strip px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                    <div class="pea-kyt-tablist pea-kyt-tablist-vibrant items-center gap-1 p-1 rounded-xl" role="tablist" aria-label="สลับหน้าเช็กลิสต์และทะเบียนหลักฐาน">
                        <button type="button" id="peaKytTabChecklistBtn" role="tab" aria-selected="true" class="pea-kyt-tab-btn pea-kyt-tab-chk-active rounded-lg font-bold transition">
                            <span>เช็กลิสต์ก่อนเริ่มงาน <span class="whitespace-nowrap">30 วินาที</span></span>
                        </button>
                        <button type="button" id="peaKytTabArchiveBtn" role="tab" aria-selected="false" class="pea-kyt-tab-btn pea-kyt-tab-arc-idle rounded-lg font-bold transition">
                            <span>ทะเบียนหลักฐาน <span class="whitespace-nowrap">Zero Accident (<span id="peaKytArchiveCountNum" class="pea-kyt-tabular">0</span>)</span></span>
                        </button>
                    </div>

                    <div id="peaKytStepProgressSummary" class="text-xs font-bold text-teal-800 pea-kyt-tabular">
                        ยืนยันแล้ว 0 / 5 ขั้นตอน
                    </div>
                    <button type="button" id="peaKytNewEntryQuickBtn" class="hidden pea-kyt-btn-emerald px-3.5 py-1.5 rounded-lg text-xs font-bold transition max-w-full">
                        + บันทึกเช็กลิสต์ KYT งานใหม่
                    </button>
                </div>

                <!-- Body: Tab 1 (30-Second Checklist + Photo AI PPE Inspection) -->
                <div id="peaKytChecklistPane" class="flex-1 overflow-y-auto p-4 sm:p-6">
                    <form id="peaKytForm" novalidate class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                        <!-- Left Column: Work Context + 5-Step Safety Checklist -->
                        <div class="lg:col-span-7 space-y-4">
                            <div id="peaKytFormErrorBox" role="alert" class="hidden p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-semibold"></div>

                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label for="peaKytWorkTypeSelect" class="block text-xs font-bold text-indigo-900 mb-1">ประเภทงานที่จะเริ่มปฏิบัติ</label>
                                    <select id="peaKytWorkTypeSelect" class="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs font-semibold text-slate-900 focus:border-indigo-500">
                                        ${t}
                                    </select>
                                </div>
                                <div>
                                    <label for="peaKytJobRefInput" class="block text-xs font-bold text-teal-800 mb-1">อ้างอิงใบงาน / แผน PM / อุปกรณ์ *</label>
                                    <input type="text" id="peaKytJobRefInput" required placeholder="เช่น แผน PM วงจร F1 หรือ สับเปลี่ยนดรอปเอาท์หม้อแปลง..." class="w-full px-3 py-2 rounded-lg border border-teal-300 bg-white text-xs font-medium text-slate-900 focus:border-teal-500">
                                </div>
                            </div>

                            <div class="grid grid-cols-1 sm:grid-cols-12 gap-3">
                                <div class="sm:col-span-5">
                                    <label for="peaKytLeaderInput" class="block text-xs font-bold text-indigo-900 mb-1">หัวหน้าชุด / ช่างผู้ยืนยัน *</label>
                                    <input type="text" id="peaKytLeaderInput" required placeholder="ชื่อ-สกุล ช่างผู้รับผิดชอบ" class="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white text-xs font-medium text-slate-900 focus:border-indigo-500">
                                </div>
                                <div class="sm:col-span-3">
                                    <label for="peaKytTeamCountInput" class="block text-xs font-bold text-teal-800 mb-1">จำนวนทีม (คน)</label>
                                    <input type="number" id="peaKytTeamCountInput" min="1" max="50" value="2" class="w-full px-3 py-2 rounded-lg border border-teal-200 bg-white text-xs font-bold text-teal-900 text-center pea-kyt-tabular">
                                </div>
                                <div class="sm:col-span-4">
                                    <label for="peaKytFeederInput" class="block text-xs font-bold text-blue-800 mb-1">วงจร / ฟีดเดอร์</label>
                                    <input type="text" id="peaKytFeederInput" placeholder="เช่น F1, BNG6" class="w-full px-3 py-2 rounded-lg border border-blue-200 bg-white text-xs font-bold text-blue-900 uppercase pea-kyt-tabular">
                                </div>
                            </div>

                            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-teal-100">
                                <div>
                                    <h3 class="text-xs sm:text-sm font-bold text-emerald-800">ยืนยัน 5 ขั้นตอนความปลอดภัยสำคัญก่อนเริ่มงาน</h3>
                                    <p class="text-[11px] text-teal-700">แตะยืนยันทีละข้อหลังจากตรวจสอบหน้างานจริงครบถ้วน</p>
                                </div>
                                <button type="button" id="peaKytCheckAllBtn" class="pea-kyt-btn-sky px-3 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap shrink-0">เลือกยืนยันครบทุกข้อ</button>
                            </div>

                            <div id="peaKytStepsContainer" class="space-y-2"></div>

                            <div class="pt-2 border-t border-amber-200/70 space-y-2">
                                <div class="flex items-center justify-between gap-2">
                                    <span class="text-xs font-bold text-amber-800">คาดการณ์ความเสี่ยงหน้างาน (KYT Hazard Focus — เลือกได้หลายข้อ)</span>
                                </div>
                                <div id="peaKytHazardTagsContainer" class="flex flex-wrap gap-1.5"></div>
                            </div>

                            <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-sky-100 text-xs">
                                <div class="flex items-center gap-2 min-w-0">
                                    <span class="font-bold text-blue-800 shrink-0">พิกัดหน้างาน:</span>
                                    <span id="peaKytCoordsLabel" class="pea-kyt-tabular font-semibold text-teal-800 truncate">ยังไม่ได้ระบุพิกัด GPS</span>
                                    <input type="hidden" id="peaKytLatInput" value="">
                                    <input type="hidden" id="peaKytLonInput" value="">
                                </div>
                                <button type="button" id="peaKytCaptureGpsBtn" class="pea-kyt-btn-sky px-3 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap shrink-0">ดึงพิกัด GPS ปัจจุบัน</button>
                            </div>
                        </div>

                        <!-- Right Column: 1-Photo Upload + AI PPE Safety Verification + Submit -->
                        <div class="lg:col-span-5 space-y-4 p-4 rounded-xl pea-kyt-photo-panel">
                            <div class="space-y-1">
                                <h3 class="text-xs sm:text-sm font-bold text-indigo-950">แนบรูปช่างสวมอุปกรณ์ PPE หน้างาน (1 ภาพ) *</h3>
                                <p class="text-[11px] text-indigo-800/90">ถ่ายภาพช่างขณะสวมหมวกนิรภัย ถุงมือ ชุดปฏิบัติงาน เข็มขัดกันตก และรองเท้าเซฟตี้ ให้ AI ตรวจความพร้อมก่อนเริ่มงาน</p>
                            </div>

                            <div class="space-y-2.5">
                                <input type="file" id="peaKytPhotoInput" accept="image/*" capture="environment" class="sr-only">
                                <div class="flex flex-wrap gap-2">
                                    <label for="peaKytPhotoInput" id="peaKytPickPhotoLabel" class="pea-kyt-btn-royal flex-1 min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer flex items-center justify-center text-center leading-snug transition">
                                        ถ่ายภาพ / เลือกรูปช่างสวม PPE
                                    </label>
                                    <button type="button" id="peaKytClearPhotoBtn" class="hidden pea-kyt-btn-reset px-3 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0">ลบรูป</button>
                                </div>

                                <div id="peaKytPhotoPreviewWrap" class="hidden rounded-xl overflow-hidden border border-indigo-200 bg-white">
                                    <img id="peaKytPhotoPreviewImg" src="" alt="ภาพถ่ายช่างสวมอุปกรณ์ PPE หน้างาน" referrerPolicy="no-referrer" class="w-full pea-kyt-photo-preview">
                                </div>

                                <button type="button" id="peaKytRunAiBtn" disabled class="pea-kyt-btn-ai w-full min-h-[42px] py-2.5 px-4 rounded-xl text-xs font-bold leading-snug text-center transition">
                                    ให้ AI ตรวจสอบอุปกรณ์ PPE จากภาพ
                                </button>
                            </div>

                            <!-- AI PPE Inspection Result Card -->
                            <div id="peaKytAiResultBox" class="hidden space-y-3 pt-2 border-t border-indigo-200/70 text-xs"></div>

                            <!-- Remediation Confirmation when AI detects missing/unsafe PPE -->
                            <div id="peaKytRemediationBox" class="hidden p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-2 text-xs text-amber-950">
                                <label class="flex items-start gap-2 cursor-pointer font-bold">
                                    <input type="checkbox" id="peaKytCorrectiveAckChk" class="mt-0.5 rounded border-amber-400 text-amber-700">
                                    <span>ยืนยันว่าทีมช่างได้สวมอุปกรณ์เพิ่มเติมและแก้ไขจุดไม่ปลอดภัยตามคำแนะนำ AI เรียบร้อยแล้วก่อนเริ่มปฏิบัติงาน</span>
                                </label>
                                <div>
                                    <label for="peaKytCorrectiveNoteInput" class="block text-[11px] font-semibold text-amber-900 mb-1">บันทึกการแก้ไขเพิ่มเติม (ถ้ามี)</label>
                                    <input type="text" id="peaKytCorrectiveNoteInput" placeholder="เช่น รัดสายรัดคางหมวกนิรภัยและสวมถุงมือยางกันไฟฟ้าครบแล้ว" class="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-xs text-slate-900">
                                </div>
                            </div>

                            <div class="pt-2 border-t border-indigo-200/70 space-y-2">
                                <button type="submit" id="peaKytSubmitBtn" class="pea-kyt-btn-emerald w-full min-h-[44px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold leading-snug text-center transition">
                                    ยืนยันผ่าน KYT และบันทึกหลักฐานก่อนเริ่มงาน
                                </button>
                                <button type="button" id="peaKytResetFormBtn" class="pea-kyt-btn-reset w-full py-1.5 px-3 rounded-lg text-xs font-bold transition">
                                    ล้างข้อมูลฟอร์มเริ่มต้นใหม่
                                </button>
                            </div>
                        </div>
                    </form>
                </div>

                <!-- Body: Tab 2 (Zero Accident Compliance Evidence Archive) -->
                <div id="peaKytArchivePane" class="hidden flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                    <!-- Summary Metrics Strip -->
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div class="p-3 rounded-xl pea-kyt-stat-blue">
                            <div class="text-[11px] text-blue-800 font-bold">หลักฐานสะสมทั้งหมด</div>
                            <div id="peaKytStatTotal" class="text-lg font-extrabold text-blue-900 pea-kyt-tabular mt-0.5">0</div>
                        </div>
                        <div class="p-3 rounded-xl pea-kyt-stat-teal">
                            <div class="text-[11px] text-teal-800 font-bold">บันทึกวันนี้</div>
                            <div id="peaKytStatToday" class="text-lg font-extrabold text-teal-900 pea-kyt-tabular mt-0.5">0</div>
                        </div>
                        <div class="p-3 rounded-xl pea-kyt-stat-emerald">
                            <div class="text-[11px] text-emerald-800 font-bold">AI ตรวจ PPE ผ่านทันที</div>
                            <div id="peaKytStatPass" class="text-lg font-extrabold text-emerald-800 pea-kyt-tabular mt-0.5">0</div>
                        </div>
                        <div class="p-3 rounded-xl pea-kyt-stat-amber">
                            <div class="text-[11px] text-amber-900 font-bold">ตรวจพบจุดเสี่ยงและแก้ไขแล้ว</div>
                            <div id="peaKytStatFixed" class="text-lg font-extrabold text-amber-800 pea-kyt-tabular mt-0.5">0</div>
                        </div>
                    </div>

                    <!-- Search, Filter & Export Controls -->
                    <div class="pea-kyt-archive-toolbar pb-3 border-b border-blue-100">
                        <div class="pea-kyt-archive-controls">
                            <input type="search" id="peaKytArchiveSearchInput" placeholder="ค้นหาชื่องาน, วงจร, ชื่อช่าง, สังกัด กฟส...." aria-label="ค้นหาทะเบียนหลักฐานความปลอดภัย" class="px-3 py-2 sm:py-1.5 rounded-lg border border-blue-200 bg-white text-xs text-slate-900 focus:border-blue-500">
                            <select id="peaKytArchiveFilterSelect" aria-label="กรองตามผลการตรวจ PPE" class="px-2.5 py-2 sm:py-1.5 rounded-lg border border-blue-200 bg-blue-50/50 text-xs font-bold text-blue-900">
                                <option value="ALL">แสดงทุกสถานะหลักฐาน</option>
                                <option value="CLEARED_PASS">AI ตรวจ PPE ผ่านเกณฑ์ทันที</option>
                                <option value="CLEARED_AFTER_FIX">พบจุดเสี่ยงและแก้ไขก่อนเริ่มงานแล้ว</option>
                            </select>
                        </div>
                        <button type="button" id="peaKytExportCsvBtn" class="pea-kyt-btn-royal px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-bold text-center transition shrink-0">
                            ส่งออกรายงานหลักฐาน CSV
                        </button>
                    </div>

                    <!-- Selected Record Evidence Detail View -->
                    <div id="peaKytDetailCardWrap" class="hidden p-4 rounded-xl bg-blue-50/50 border border-blue-200 space-y-3 text-xs"></div>

                    <!-- Archive List -->
                    <div id="peaKytArchiveListWrap" class="pea-kyt-archive-scroll overflow-y-auto space-y-2 pr-0.5"></div>
                </div>
            </div>
        `,document.body.appendChild(e),e.addEventListener("click",n=>{n.target===e&&V()}),document.getElementById("peaKytCloseModalBtn")?.addEventListener("click",V),document.getElementById("peaKytTabChecklistBtn")?.addEventListener("click",()=>C("checklist")),document.getElementById("peaKytTabArchiveBtn")?.addEventListener("click",()=>C("archive")),document.getElementById("peaKytNewEntryQuickBtn")?.addEventListener("click",()=>C("checklist")),document.getElementById("peaKytCheckAllBtn")?.addEventListener("click",()=>{b.size===g.length?b.clear():g.forEach(n=>b.add(n.id)),z()}),document.getElementById("peaKytCaptureGpsBtn")?.addEventListener("click",()=>he(!0)),document.getElementById("peaKytPhotoInput")?.addEventListener("change",Oe),document.getElementById("peaKytClearPhotoBtn")?.addEventListener("click",xe),document.getElementById("peaKytRunAiBtn")?.addEventListener("click",ve),document.getElementById("peaKytForm")?.addEventListener("submit",Ge),document.getElementById("peaKytResetFormBtn")?.addEventListener("click",()=>se()),document.getElementById("peaKytArchiveSearchInput")?.addEventListener("input",n=>{me=String(n.target?.value||""),F()}),document.getElementById("peaKytArchiveFilterSelect")?.addEventListener("change",n=>{ae=String(n.target?.value||"ALL"),F()}),document.getElementById("peaKytExportCsvBtn")?.addEventListener("click",He)}function C(e){U=e==="archive"?"archive":"checklist";const t=document.getElementById("peaKytTabChecklistBtn"),n=document.getElementById("peaKytTabArchiveBtn"),a=document.getElementById("peaKytChecklistPane"),o=document.getElementById("peaKytArchivePane"),i=document.getElementById("peaKytStepProgressSummary"),r=document.getElementById("peaKytNewEntryQuickBtn");U==="checklist"?(t?.setAttribute("aria-selected","true"),n?.setAttribute("aria-selected","false"),t&&(t.className="pea-kyt-tab-btn pea-kyt-tab-chk-active rounded-lg font-bold transition"),n&&(n.className="pea-kyt-tab-btn pea-kyt-tab-arc-idle rounded-lg font-bold transition"),i?.classList.remove("hidden"),r?.classList.add("hidden"),a?.classList.remove("hidden"),o?.classList.add("hidden")):(t?.setAttribute("aria-selected","false"),n?.setAttribute("aria-selected","true"),n&&(n.className="pea-kyt-tab-btn pea-kyt-tab-arc-active rounded-lg font-bold transition"),t&&(t.className="pea-kyt-tab-btn pea-kyt-tab-chk-idle rounded-lg font-bold transition"),i?.classList.add("hidden"),r?.classList.remove("hidden"),a?.classList.add("hidden"),o?.classList.remove("hidden"),F())}function z(){const e=document.getElementById("peaKytStepsContainer");if(!e)return;e.innerHTML=g.map(a=>{const o=b.has(a.id);return`
                <button type="button"
                    data-kyt-step-id="${c(a.id)}"
                    aria-pressed="${o?"true":"false"}"
                    class="pea-kyt-step-btn w-full text-left p-3 rounded-xl border flex items-start justify-between gap-3 ${o?"pea-kyt-step-checked":"pea-kyt-step-idle"}">
                    <div class="min-w-0 space-y-0.5">
                        <div class="text-xs font-bold ${o?"text-emerald-950":"text-slate-900"}">
                            <span class="pea-kyt-tabular ${o?"text-emerald-700":"text-blue-600"} font-extrabold mr-1">${c(a.stepNo)}.</span>${c(a.title)}
                        </div>
                        <div class="text-[11px] ${o?"text-emerald-800":"text-slate-600"} leading-snug">${c(a.detail)}</div>
                    </div>
                    <span class="shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${o?"pea-kyt-btn-emerald":"pea-kyt-btn-sky"}">
                        ${o?"ยืนยันแล้ว":"แตะยืนยัน"}
                    </span>
                </button>
            `}).join(""),e.querySelectorAll("[data-kyt-step-id]").forEach(a=>{a.addEventListener("click",()=>{const o=a.getAttribute("data-kyt-step-id");o&&(b.has(o)?b.delete(o):b.add(o),M(),z())})});const t=document.getElementById("peaKytStepProgressSummary");if(t){const a=b.size;t.textContent=a===g.length?`ยืนยันครบ ${a} / ${g.length} ขั้นตอน`:`ยืนยันแล้ว ${a} / ${g.length} ขั้นตอน`,t.className=`${U==="checklist"?"":"hidden "}text-xs font-bold pea-kyt-tabular ${a===g.length?"text-emerald-700":"text-blue-800"}`}const n=document.getElementById("peaKytCheckAllBtn");n&&(n.textContent=b.size===g.length?"ยกเลิกการเลือกทั้งหมด":"เลือกยืนยันครบทุกข้อ")}function ge(){const e=document.getElementById("peaKytHazardTagsContainer");e&&(e.innerHTML=j.map((t,n)=>{const a=P.has(t);return`
                <button type="button"
                    data-kyt-hazard-idx="${n}"
                    aria-pressed="${a?"true":"false"}"
                    class="px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${a?"pea-kyt-hazard-active":"pea-kyt-hazard-idle"}">
                    ${c(t)}
                </button>
            `}).join(""),e.querySelectorAll("[data-kyt-hazard-idx]").forEach(t=>{t.addEventListener("click",()=>{const n=Number(t.getAttribute("data-kyt-hazard-idx")),a=j[n];a&&(P.has(a)?P.delete(a):P.add(a),ge())})}))}function R(e){const t=document.getElementById("peaKytFormErrorBox");t&&(t.textContent=e,t.classList.remove("hidden"),t.scrollIntoView({behavior:"smooth",block:"nearest"}))}function M(){document.getElementById("peaKytFormErrorBox")?.classList.add("hidden")}function ie(e,t){const n=document.getElementById("peaKytLatInput"),a=document.getElementById("peaKytLonInput"),o=document.getElementById("peaKytCoordsLabel"),i=A(e),r=A(t);if(i!==null&&r!==null){const s=i.toFixed(6),d=r.toFixed(6);n&&(n.value=s),a&&(a.value=d),o&&(o.textContent=`${s}, ${d}`)}else n&&(n.value=""),a&&(a.value=""),o&&(o.textContent="ยังไม่ได้ระบุพิกัด GPS")}function he(e=!1){if(!navigator.geolocation){e&&h("เบราว์เซอร์ไม่รองรับการดึงพิกัด GPS");return}const t=document.getElementById("peaKytCaptureGpsBtn");t&&(t.disabled=!0,t.textContent="กำลังจับพิกัด..."),navigator.geolocation.getCurrentPosition(n=>{t&&(t.disabled=!1,t.textContent="ดึงพิกัด GPS ปัจจุบัน"),ie(n.coords.latitude,n.coords.longitude),e&&h("บันทึกพิกัด GPS หน้างานเรียบร้อยแล้ว")},()=>{t&&(t.disabled=!1,t.textContent="ดึงพิกัด GPS ปัจจุบัน"),e&&h("ไม่สามารถดึงพิกัด GPS ได้ในขณะนี้")},{enableHighAccuracy:!0,timeout:6500,maximumAge:6e4})}function xe(){S="",ee="",H="image/jpeg",v=null;const e=document.getElementById("peaKytPhotoInput");e&&(e.value=""),document.getElementById("peaKytPhotoPreviewWrap")?.classList.add("hidden"),document.getElementById("peaKytClearPhotoBtn")?.classList.add("hidden");const t=document.getElementById("peaKytRunAiBtn");t&&(t.disabled=!0,t.textContent="ให้ AI ตรวจสอบอุปกรณ์ PPE จากภาพ");const n=document.getElementById("peaKytPickPhotoLabel");n&&(n.textContent="ถ่ายภาพ / เลือกรูปช่างสวม PPE"),document.getElementById("peaKytAiResultBox")?.classList.add("hidden"),document.getElementById("peaKytRemediationBox")?.classList.add("hidden");const a=document.getElementById("peaKytCorrectiveAckChk");a&&(a.checked=!1)}async function Oe(e){const t=e.target?.files?.[0];if(t){M();try{const n=await Me(t);S=n.fullDataUrl,ee=n.thumbDataUrl,H=n.mimeType,v=null;const a=document.getElementById("peaKytPhotoPreviewImg");a&&(a.src=S),document.getElementById("peaKytPhotoPreviewWrap")?.classList.remove("hidden"),document.getElementById("peaKytClearPhotoBtn")?.classList.remove("hidden");const o=document.getElementById("peaKytPickPhotoLabel");o&&(o.textContent="เปลี่ยนรูปถ่ายหน้างานใหม่");const i=document.getElementById("peaKytRunAiBtn");i&&(i.disabled=!1,i.textContent="ให้ AI ตรวจสอบอุปกรณ์ PPE จากภาพ"),document.getElementById("peaKytAiResultBox")?.classList.add("hidden"),document.getElementById("peaKytRemediationBox")?.classList.add("hidden"),await ve()}catch(n){R(n?.message||"ไม่สามารถประมวลผลรูปภาพได้ กรุณาลองใหม่")}}}function je(e){const t=document.getElementById("peaKytAiResultBox"),n=document.getElementById("peaKytRemediationBox");if(!t)return;if(!e){t.classList.add("hidden"),n?.classList.add("hidden");return}const a=W[e.overallStatus]||W.NEEDS_FIX,o=a.tone==="emerald"?"bg-emerald-50 border-emerald-300 text-emerald-950":a.tone==="amber"?"bg-amber-50 border-amber-300 text-amber-950":"bg-rose-50 border-rose-300 text-rose-950",i=(e.ppeItems||[]).map(d=>{const p=$[d.status]||$.warning,l=p.tone==="emerald"?"text-emerald-800":p.tone==="rose"?"text-rose-700":p.tone==="amber"?"text-amber-800":"text-slate-600";return`
                    <div class="py-1.5 border-b border-slate-200/80 last:border-b-0 flex flex-col gap-0.5">
                        <div class="flex items-center justify-between gap-2">
                            <span class="font-bold text-slate-900">${c(d.itemLabel)}</span>
                            <span class="font-bold text-[11px] whitespace-nowrap ${l}">${c(p.label)}</span>
                        </div>
                        <div class="text-[11px] text-slate-600">${c(d.observation)}</div>
                    </div>
                `}).join(""),r=e.unsafeFindings&&e.unsafeFindings.length>0?`
                    <div class="p-2.5 rounded-xl bg-rose-50 border border-rose-200 space-y-1">
                        <div class="font-bold text-rose-900">จุดที่ไม่ปลอดภัย / ต้องแก้ไข:</div>
                        <ul class="list-disc pl-4 space-y-0.5 text-[11px] text-rose-900">
                            ${e.unsafeFindings.map(d=>`<li>${c(d)}</li>`).join("")}
                        </ul>
                    </div>
                `:"",s=e.recommendations&&e.recommendations.length>0?`
                    <div class="p-2.5 rounded-xl bg-white border border-slate-200 space-y-1">
                        <div class="font-bold text-slate-900">คำแนะนำตามมาตรฐานความปลอดภัย กฟภ.:</div>
                        <ul class="list-disc pl-4 space-y-0.5 text-[11px] text-slate-700">
                            ${e.recommendations.map(d=>`<li>${c(d)}</li>`).join("")}
                        </ul>
                    </div>
                `:"";t.innerHTML=`
            <div class="p-3 rounded-xl border ${o} space-y-1">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <span class="font-bold">${c(a.label)}</span>
                    <span class="text-[11px] font-semibold pea-kyt-tabular">พบช่างในภาพ ${e.personCount} คน</span>
                </div>
                <p class="text-[11.5px] leading-relaxed">${c(e.summary)}</p>
            </div>
            ${i?`<div class="p-2.5 rounded-xl bg-white border border-slate-200">${i}</div>`:""}
            ${r}
            ${s}
        `,t.classList.remove("hidden"),e.overallStatus==="NEEDS_FIX"?n?.classList.remove("hidden"):n?.classList.add("hidden")}async function ve(){if(te)return;if(oe()){R("บัญชีผู้สำรวจข้อมูล (Viewer) ไม่สามารถสั่งตรวจสอบและบันทึกหลักฐานปฏิบัติงานได้");return}if(!S){R("กรุณาแนบรูปช่างหน้างานก่อนกดตรวจสอบด้วย AI");return}M(),te=!0;const e=document.getElementById("peaKytRunAiBtn"),t=document.getElementById("peaKytAiResultBox");e&&(e.disabled=!0,e.textContent="AI กำลังตรวจอุปกรณ์ PPE และจุดเสี่ยง..."),t&&(t.innerHTML=`
                <div class="p-3 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-medium">
                    กำลังวิเคราะห์หมวกนิรภัย ถุงมือกันไฟฟ้า ชุดปฏิบัติงาน เข็มขัดกันตก รองเท้าเซฟตี้ และสภาพแวดล้อมหน้างาน...
                </div>
            `,t.classList.remove("hidden"));const n=document.getElementById("peaKytWorkTypeSelect")?.value||"hv_line",a=x[n]?.label||"",o=document.getElementById("peaKytJobRefInput")?.value||"",i=Te();async function r(s){const d=String(S||"").replace(/^data:image\/[a-z0-9.+-]+;base64,/i,"").replace(/\s+/g,""),p="คุณคือวิศวกรความปลอดภัยอาวุโส (Safety Officer — Zero Accident) ของการไฟฟ้าส่วนภูมิภาค (กฟภ. / PEA) ตรวจภาพถ่ายช่างไฟฟ้าหน้างานก่อนเริ่มงาน 6 หมวดเสมอ: helmet (หมวกนิรภัยและสายรัดคาง), gloves (ถุงมือกันไฟฟ้า), attire_vest (ชุดปฏิบัติงาน/เสื้อสะท้อนแสง), harness (เข็มขัดกันตก), footwear (รองเท้าเซฟตี้กันไฟฟ้า), workzone (กรวยจราจร/พื้นที่ปลอดภัย). หากมุมกล้องมองไม่เห็นส่วนใดให้ระบุ status เป็น not_visible, หากในภาพไม่มีคนเลยให้ตั้ง overallStatus เป็น INVALID_PHOTO, หากขาด PPE หรือใส่ไม่รัดกุมให้ตั้ง overallStatus เป็น NEEDS_FIX พร้อมชี้จุดไม่ปลอดภัยใน unsafeFindings และคำแนะนำแก้ไขตามมาตรฐานความปลอดภัยใน recommendations.",l=`ตรวจสอบความพร้อมอุปกรณ์ PPE และความปลอดภัยหน้างานจากภาพถ่ายนี้:
- ประเภทงาน: ${a||"งานระบบจำหน่ายแรงสูง / แผน PM"}
- อ้างอิงใบงาน / วงจร: ${o||"-"}
ตรวจครบทั้ง 6 หมวด (helmet, gloves, attire_vest, harness, footwear, workzone) เป็นภาษาไทยกระชับชัดเจน`,u={type:"OBJECT",properties:{overallStatus:{type:"STRING"},personCount:{type:"INTEGER"},summary:{type:"STRING"},ppeItems:{type:"ARRAY",items:{type:"OBJECT",properties:{itemKey:{type:"STRING"},itemLabel:{type:"STRING"},status:{type:"STRING"},observation:{type:"STRING"}},required:["itemKey","itemLabel","status","observation"]}},unsafeFindings:{type:"ARRAY",items:{type:"STRING"}},recommendations:{type:"ARRAY",items:{type:"STRING"}}},required:["overallStatus","personCount","summary","ppeItems","unsafeFindings","recommendations"]};let m=null;for(const k of _e){const K={responseMimeType:"application/json",responseSchema:u},f={...K,thinkingConfig:{thinkingLevel:"LOW"}};for(const O of[f,K]){const y=typeof AbortController<"u"?new AbortController:null,Ee=y?setTimeout(()=>y.abort(),24e3):null;try{const I=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${k}:generateContent`,{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":s},body:JSON.stringify({systemInstruction:{parts:[{text:p}]},contents:[{parts:[{inlineData:{mimeType:H||"image/jpeg",data:d}},{text:l}]}],generationConfig:O}),signal:y?y.signal:void 0}),le=await I.json().catch(()=>null);if(I.ok&&le){const Pe=(le?.candidates?.[0]?.content?.parts||[]).filter(J=>!J?.thought&&typeof J?.text=="string").map(J=>J.text).join(`
`).trim();if(Pe)return JSON.parse(Pe)}const Ae=String(le?.error?.message||`HTTP ${I.status}`);if(I.status===401||/API_KEY_INVALID|API key not valid|key expired|UNAUTHENTICATED|API_KEY_HTTP_REFERRER_BLOCKED|Requests from referer/i.test(Ae))throw new Error("คีย์ AI ประจำกลุ่มไม่ถูกต้อง ถูกจำกัดสิทธิ์โดเมน หรือหมดอายุ กรุณาตรวจสอบคีย์ในระบบผู้ช่วยเสียงสด/แผนงาน PM");if(I.status===400&&O===f)continue;m=new Error(Ae);break}catch(I){if(/คีย์ AI ประจำกลุ่มไม่ถูกต้อง/.test(String(I?.message||"")))throw I;m=I;break}finally{Ee&&clearTimeout(Ee)}}}throw m||new Error("ไม่สามารถเชื่อมต่อบริการ AI ตรวจอุปกรณ์ PPE ได้ในขณะนี้")}try{const s={"Content-Type":"application/json"};i&&(s["x-pea-group-ai-key"]=i);let d=null,p=!1,l="";try{const u=await fetch("./api/kyt-ppe-inspect",{method:"POST",headers:s,body:JSON.stringify({imageBase64:S,mimeType:H,workTypeLabel:a,jobRef:o,checkedSteps:Array.from(b)})}),m=await u.json().catch(()=>({}));u.ok&&m?.status!=="error"?d=m.result||m:(u.status===404||u.status===405||u.status===502||u.status===503)&&i?p=!0:l=m?.message||(u.status===404?"ยังไม่ได้ตั้งค่าคีย์ AI ประจำกลุ่ม (ใช้คีย์เดียวกับผู้ช่วยเสียงสด pea-live-voice.js / ปฏิทินแผนงาน PM ได้ทันที)":`ไม่สามารถวิเคราะห์รูปภาพได้ (HTTP ${u.status})`)}catch(u){i?p=!0:l=u?.message||"ไม่สามารถเชื่อมต่อระบบ AI ตรวจ PPE ได้"}if(!d&&p&&i&&(d=await r(i)),!d)throw new Error(l||"ยังไม่ได้ตั้งค่าคีย์ AI ประจำกลุ่ม (สามารถใช้คีย์เดียวกับผู้ช่วยเสียงสด pea-live-voice.js / ปฏิทินแผนงาน PM ได้ทันที)");v=q(d),je(v),v?.overallStatus==="PASS"?(b.add("wear_full_ppe"),z(),h("AI ตรวจสอบอุปกรณ์ PPE ผ่านเกณฑ์ความปลอดภัย")):v?.overallStatus==="NEEDS_FIX"&&h("AI พบจุดที่ควรแก้ไขตามมาตรฐานความปลอดภัย กรุณาตรวจสอบรายละเอียด")}catch(s){v=null,t&&(t.innerHTML=`
                    <div class="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-semibold">
                        ${c(s?.message||"เกิดข้อผิดพลาดในการเชื่อมต่อระบบ AI ตรวจ PPE")}
                    </div>
                `,t.classList.remove("hidden"))}finally{te=!1,e&&(e.disabled=!S,e.textContent=v?"ให้ AI ตรวจสอบรูปภาพนี้อีกครั้ง":"ให้ AI ตรวจสอบอุปกรณ์ PPE จากภาพ")}}function se(e=null){M(),b.clear(),P.clear(),xe();const t=e&&typeof e=="object"?e:{};ne={sourceType:String(t.sourceType||"manual"),sourceId:String(t.sourceId||""),feeder:String(t.feeder||"")};const n=document.getElementById("peaKytWorkTypeSelect");n&&(n.value=x[t.workType]?t.workType:"hv_line");const a=document.getElementById("peaKytJobRefInput");a&&(a.value=String(t.jobRef||""));const o=document.getElementById("peaKytFeederInput");o&&(o.value=String(t.feeder||""));const i=document.getElementById("peaKytLeaderInput");i&&(i.value=String(t.leaderName||ye()));const r=document.getElementById("peaKytTeamCountInput");r&&(r.value=String(t.teamCount||2));const s=document.getElementById("peaKytCorrectiveNoteInput");s&&(s.value=""),Array.isArray(t.defaultHazards)&&t.defaultHazards.forEach(l=>{j.includes(l)&&P.add(l)});const d=A(t.lat),p=A(t.lon);d!==null&&p!==null?ie(d,p):(ie(null,null),he(!1)),z(),ge()}function Ge(e){if(e.preventDefault(),oe()){R("บัญชีผู้สำรวจข้อมูล (Viewer) ไม่สามารถบันทึกหลักฐานปฏิบัติงานได้");return}M();const t=ce({ownerGroup:E()==="__ADMIN_ALL__"?"กฟส.บึง":E(),leaderName:document.getElementById("peaKytLeaderInput")?.value,teamCount:document.getElementById("peaKytTeamCountInput")?.value,workType:document.getElementById("peaKytWorkTypeSelect")?.value,jobRef:document.getElementById("peaKytJobRefInput")?.value,linkedSourceType:ne.sourceType,linkedSourceId:ne.sourceId,feeder:document.getElementById("peaKytFeederInput")?.value,lat:document.getElementById("peaKytLatInput")?.value,lon:document.getElementById("peaKytLonInput")?.value,checkedStepIds:Array.from(b),selectedHazards:Array.from(P),photoDataUrl:S,photoThumbDataUrl:ee,aiInspection:v,correctiveConfirmed:document.getElementById("peaKytCorrectiveAckChk")?.checked,correctiveNote:document.getElementById("peaKytCorrectiveNoteInput")?.value});if(!t.ok){R(t.error);return}const n=t.record,a=be(),o=[n,...a];Re(o,n.ownerGroup),D=n.id,se(),C("archive"),h("บันทึกหลักฐานเช็กลิสต์ความปลอดภัย KYT / Zero Accident เรียบร้อยแล้ว")}function we(e,t){if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(e).then(()=>h(t),()=>ke(e,t));return}ke(e,t)}function ke(e,t){try{const n=document.createElement("textarea");n.value=e,n.style.position="fixed",n.style.opacity="0",document.body.appendChild(n),n.select(),document.execCommand("copy"),n.remove(),h(t)}catch{}}function Ue(e){const t=document.getElementById("peaKytDetailCardWrap");if(!t)return;if(!e){t.classList.add("hidden");return}const n=x[e.workType]?.label||e.workType,a=e.clearanceStatus==="CLEARED_PASS"?"AI ตรวจอุปกรณ์ PPE ผ่านเกณฑ์ครบถ้วน":"ตรวจพบจุดเสี่ยงและยืนยันแก้ไขครบถ้วนก่อนเริ่มงาน",o=(e.aiInspection?.ppeItems||[]).map(s=>{const d=$[s.status]||$.warning;return`<div class="flex items-start justify-between gap-2 py-1 border-b border-slate-200/70 last:border-b-0"><span class="font-semibold text-slate-800">${c(s.itemLabel)}: <span class="font-normal text-slate-600">${c(s.observation)}</span></span><span class="font-bold text-[11px] shrink-0 text-slate-800">${c(d.label)}</span></div>`}).join(""),i=e.aiInspection?.recommendations||[],r=e.selectedHazards||[];t.innerHTML=`
            <div class="flex items-start justify-between gap-3 pb-2 border-b border-slate-200">
                <div class="min-w-0">
                    <div class="font-bold text-sm text-slate-900">${c(e.jobRef)}</div>
                    <div class="text-[11px] text-slate-600 pea-kyt-tabular mt-0.5">
                        ${c(e.ownerGroup||"-")} · ${c(G(e.createdAt))} · หัวหน้าชุด ${c(e.leaderName)} (ทีม ${e.teamCount||1} คน)${e.feeder?` · วงจร ${c(e.feeder)}`:""}
                    </div>
                </div>
                <button type="button" id="peaKytCloseDetailBtn" class="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-[11px] font-semibold shrink-0">ย่อรายละเอียด</button>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div class="md:col-span-4">
                    ${e.photoThumbDataUrl?`<img src="${c(e.photoThumbDataUrl)}" alt="หลักฐานภาพถ่าย PPE หน้างาน" referrerPolicy="no-referrer" class="w-full rounded-xl border border-slate-300 object-cover max-h-56">`:'<div class="p-6 rounded-xl bg-slate-200/70 border border-slate-300 text-center text-slate-600 text-xs font-medium">บันทึกซิงค์จากคลาวด์ (รูปต้นฉบับเก็บในเครื่องที่ถ่าย)</div>'}
                </div>
                <div class="md:col-span-8 space-y-2.5">
                    <div class="text-xs">
                        <span class="font-bold text-slate-800">ประเภทงาน:</span> ${c(n)}
                    </div>
                    <div class="text-xs">
                        <span class="font-bold text-slate-800">สถานะมาตรฐานความปลอดภัย:</span>
                        <span class="font-bold ${e.clearanceStatus==="CLEARED_PASS"?"text-emerald-700":"text-amber-800"}">${c(a)}</span>
                    </div>
                    ${e.aiInspection?.summary?`<div class="p-2.5 rounded-lg bg-white border border-slate-200 text-slate-800">${c(e.aiInspection.summary)}</div>`:""}
                    ${o?`<div class="p-2.5 rounded-lg bg-white border border-slate-200">${o}</div>`:""}
                    ${i.length>0?`<div class="text-[11px] text-slate-700"><span class="font-bold">คำแนะนำ AI:</span> ${c(i.join(" | "))}</div>`:""}
                    ${e.correctiveNote?`<div class="text-[11px] text-amber-900 font-semibold">บันทึกการแก้ไขก่อนเริ่มงาน: ${c(e.correctiveNote)}</div>`:""}
                    ${r.length>0?`<div class="text-[11px] text-slate-600"><span class="font-bold">ความเสี่ยงหน้างานที่เฝ้าระวัง:</span> ${c(r.join(" · "))}</div>`:""}
                    <div class="flex flex-wrap gap-2 pt-1">
                        <button type="button" id="peaKytCopyLineDetailBtn" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition">คัดลอกสรุปหลักฐานส่ง LINE</button>
                        ${e.lat!==null&&e.lon!==null?`<a href="https://www.google.com/maps?q=${Number(e.lat).toFixed(6)},${Number(e.lon).toFixed(6)}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-semibold no-underline">ดูพิกัดหน้างานบนแผนที่</a>`:""}
                    </div>
                </div>
            </div>
        `,t.classList.remove("hidden"),document.getElementById("peaKytCloseDetailBtn")?.addEventListener("click",()=>{D="",t.classList.add("hidden")}),document.getElementById("peaKytCopyLineDetailBtn")?.addEventListener("click",()=>{we(Q(e),"คัดลอกหลักฐาน KYT สำหรับส่งห้อง LINE เรียบร้อยแล้ว")})}function F(){const e=re(),t=Z(e),n=document.getElementById("peaKytStatTotal"),a=document.getElementById("peaKytStatToday"),o=document.getElementById("peaKytStatPass"),i=document.getElementById("peaKytStatFixed");n&&(n.textContent=String(t.totalCount)),a&&(a.textContent=String(t.todayCount)),o&&(o.textContent=String(t.aiDirectPassCount)),i&&(i.textContent=String(t.remediatedCount));const r=me.trim().toLowerCase(),s=e.filter(l=>ae!=="ALL"&&l.clearanceStatus!==ae?!1:r?`${l.jobRef||""} ${l.feeder||""} ${l.leaderName||""} ${l.ownerGroup||""} ${l.aiInspection?.summary||""}`.toLowerCase().includes(r):!0),d=D&&e.find(l=>String(l.id)===String(D))||null;Ue(d);const p=document.getElementById("peaKytArchiveListWrap");if(p){if(s.length===0){p.innerHTML=`
                <div class="pea-kyt-empty-card p-8 rounded-xl text-center space-y-2.5">
                    <div class="text-sm font-bold text-teal-900">ยังไม่มีหลักฐานเช็กลิสต์ความปลอดภัย KYT ในหมวดที่เลือก</div>
                    <p class="text-xs text-teal-800/90">ก่อนเริ่มปฏิบัติงานระบบแรงสูงหรือแผน PM ให้ทีมช่างกดยืนยัน 5 ขั้นตอนและถ่ายภาพตรวจ PPE ด้วย AI เพื่อบันทึกเป็นหลักฐาน</p>
                    <button type="button" id="peaKytEmptyStartBtn" class="pea-kyt-btn-emerald px-4 py-2 rounded-xl text-xs font-bold transition">เริ่มทำเช็กลิสต์ KYT รายการแรก</button>
                </div>
            `,document.getElementById("peaKytEmptyStartBtn")?.addEventListener("click",()=>C("checklist"));return}p.innerHTML=s.map(l=>{const u=x[l.workType]?.shortLabel||"งานระบบจำหน่าย",m=l.clearanceStatus==="CLEARED_PASS"?"AI ตรวจ PPE ผ่านเกณฑ์":"แก้ไขตามคำแนะนำ AI แล้ว",k=l.clearanceStatus==="CLEARED_PASS"?"text-emerald-700":"text-amber-800";return`
                    <div class="p-3 rounded-xl bg-white border border-blue-200 hover:border-blue-400 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition">
                        <div class="flex items-start gap-3 min-w-0">
                            ${l.photoThumbDataUrl?`<img src="${c(l.photoThumbDataUrl)}" alt="รูป PPE ช่าง ${c(l.leaderName)}" referrerPolicy="no-referrer" class="w-14 h-14 rounded-lg object-cover border border-blue-200 shrink-0">`:'<div class="w-14 h-14 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-[10px] font-extrabold text-blue-700 shrink-0">KYT</div>'}
                            <div class="min-w-0 space-y-0.5">
                                <div class="font-bold text-xs sm:text-sm text-indigo-950 truncate">${c(l.jobRef)}</div>
                                <div class="text-[11px] text-blue-800/90 pea-kyt-tabular">
                                    ${c(G(l.createdAt))} · ${c(l.ownerGroup||"-")} · ${c(u)}${l.feeder?` · วงจร ${c(l.feeder)}`:""}
                                </div>
                                <div class="text-[11px] text-slate-700">
                                    ผู้ยืนยัน: <span class="font-bold text-teal-900">${c(l.leaderName)}</span> (ทีม ${l.teamCount||1} คน) · ยืนยันครบ 5/5 ข้อ · <span class="font-bold ${k}">${c(m)}</span>
                                </div>
                            </div>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                            <button type="button" data-kyt-view-id="${c(l.id)}" class="pea-kyt-btn-sky px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap">ดูหลักฐาน</button>
                            <button type="button" data-kyt-copy-id="${c(l.id)}" class="pea-kyt-btn-emerald px-2.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap">คัดลอก LINE</button>
                        </div>
                    </div>
                `}).join(""),p.querySelectorAll("[data-kyt-view-id]").forEach(l=>{l.addEventListener("click",()=>{D=l.getAttribute("data-kyt-view-id")||"",F(),document.getElementById("peaKytDetailCardWrap")?.scrollIntoView({behavior:"smooth",block:"nearest"})})}),p.querySelectorAll("[data-kyt-copy-id]").forEach(l=>{l.addEventListener("click",()=>{const u=l.getAttribute("data-kyt-copy-id"),m=e.find(k=>String(k.id)===String(u));m&&we(Q(m),"คัดลอกหลักฐาน KYT สำหรับส่งห้อง LINE เรียบร้อยแล้ว")})})}}function He(){const e=re();if(e.length===0){h("ยังไม่มีข้อมูลหลักฐานความปลอดภัยสำหรับส่งออก");return}const{headers:t,rows:n}=pe(e),o=`PEA_ZeroAccident_KYT_${(E()==="__ADMIN_ALL__"?"ทุกสาขา":E()).replace(/[\\/:*?"<>|\s]+/g,"_")}_${X()}.csv`;if(typeof window.PeaCore?.downloadCsvFallback=="function")window.PeaCore.downloadCsvFallback(t,n,o);else{const i=[t,...n].map(d=>d.map(p=>`"${String(p??"").replace(/"/g,'""')}"`).join(",")).join(`\r
`),r=new Blob(["\uFEFF"+i],{type:"text/csv;charset=utf-8;"}),s=document.createElement("a");s.href=URL.createObjectURL(r),s.download=o,document.body.appendChild(s),s.click(),setTimeout(()=>{URL.revokeObjectURL(s.href),s.remove()},1e3)}h("ส่งออกไฟล์ทะเบียนหลักฐานความปลอดภัย Zero Accident (.CSV) สำเร็จ")}function w(e=null){Fe();const t=e&&typeof e=="object"?e:{},n=t.tab==="archive"?"archive":"checklist";(t.prefill||!document.getElementById("peaKytJobRefInput")?.value)&&se(t.prefill||null),T(),C(n),document.getElementById("peaKytModal")?.classList.remove("hidden")}function V(){document.getElementById("peaKytModal")?.classList.add("hidden")}function Ie(){fe();const e=document.getElementById("openMatSummaryTopBtn");if(e?.parentElement&&!document.getElementById("btnOpenPeaKytTechHeader")){const r=document.createElement("button");r.type="button",r.id="btnOpenPeaKytTechHeader",r.className="bg-teal-900/90 hover:bg-teal-950 text-white px-2.5 py-1.5 rounded-xl text-xs font-bold transition shadow-sm flex items-center gap-1 border border-teal-200/40 whitespace-nowrap shrink-0 pea-kyt-tabular",r.textContent="เช็กลิสต์ KYT (0)",r.addEventListener("click",()=>w({tab:"checklist"})),e.parentElement.insertBefore(r,e)}const t=document.getElementById("scadaControlToolbar");if(t&&!document.getElementById("btnOpenPeaKytScadaToolbar")){const r=document.getElementById("scadaCatSafetySlot")||t.querySelector(".flex.items-center.gap-1\\.5.flex-wrap:last-child");if(r){const s=document.createElement("button");s.type="button",s.id="btnOpenPeaKytScadaToolbar",s.className="bg-teal-700 hover:bg-teal-600 text-white border border-teal-300/50 px-2.5 py-1 rounded-xl text-[11px] font-bold shadow transition whitespace-nowrap shrink-0 pea-kyt-tabular",s.textContent="เช็กลิสต์ KYT (0)",s.addEventListener("click",()=>w({tab:"checklist"})),r.insertBefore(s,r.firstChild)}}const n=document.getElementById("modalJobSummary");if(n?.parentElement&&!document.getElementById("peaInspectModalKytQuickBar")){const r=document.createElement("div");r.id="peaInspectModalKytQuickBar",r.className="p-2.5 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-between gap-2 text-xs",r.innerHTML=`
                <div class="min-w-0">
                    <div class="font-bold text-teal-950">ความปลอดภัยก่อนขึ้นปฏิบัติงาน (Zero Accident)</div>
                    <div class="text-[11px] text-teal-800 truncate">ยืนยันเช็กลิสต์ 30 วินาที และถ่ายรูปตรวจ PPE ด้วย AI</div>
                </div>
                <button type="button" id="btnLaunchKytFromInspectModal" class="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold transition whitespace-nowrap shrink-0">เช็กลิสต์ KYT + ตรวจ PPE</button>
            `,n.insertAdjacentElement("afterend",r),document.getElementById("btnLaunchKytFromInspectModal")?.addEventListener("click",()=>{const s=(document.getElementById("modalJobSummary")?.textContent||"").replace(/\s+/g," ").trim(),d=(document.getElementById("techInspectorInput")?.value||"").trim();w({tab:"checklist",prefill:{workType:"fault_repair",jobRef:s.slice(0,120)||"งานตรวจสอบแก้ไขกระแสไฟฟ้าขัดข้อง",leaderName:d||ye(),sourceType:"tech_job"}})})}const a=document.getElementById("peaGroupCallLeftHeroBtn");if(a?.parentElement&&!document.getElementById("btnOpenPeaKytHero")){const r=document.createElement("button");r.type="button",r.id="btnOpenPeaKytHero",r.className="flex items-center gap-1 bg-teal-700 hover:bg-teal-800 text-white px-3 py-1.5 rounded-lg shadow-sm transition whitespace-nowrap shrink-0 pea-kyt-tabular",r.textContent="เช็กลิสต์ KYT (0)",r.addEventListener("click",()=>w({tab:"checklist"})),a.parentElement.appendChild(r)}const o=document.getElementById("tab1ScadaActionBtns");if(o&&!document.getElementById("btnOpenPeaKytTab1")){const r=document.createElement("button");r.type="button",r.id="btnOpenPeaKytTab1",r.className="bg-teal-700 hover:bg-teal-800 text-white px-2.5 py-1 rounded-lg text-[11px] font-bold shadow-sm transition whitespace-nowrap shrink-0 pea-kyt-tabular",r.textContent="เช็กลิสต์ KYT (0)",r.addEventListener("click",()=>{const s=(document.getElementById("circuitSelect")?.value||"").trim(),d=(document.getElementById("deviceInput")?.value||"").trim();w({tab:"checklist",prefill:{workType:"hv_line",jobRef:s?`งานแก้ไขเหตุวงจร ${s}${d?` (${d})`:""}`:d||"",feeder:s,sourceType:"tab1_fault"}})}),o.appendChild(r)}const i=document.getElementById("pmPlanFormScrollBody");if(i&&!document.getElementById("peaPmKytQuickLaunchBar")){const r=document.createElement("div");r.id="peaPmKytQuickLaunchBar",r.className="p-3 rounded-xl bg-teal-50 border border-teal-200 flex flex-wrap items-center justify-between gap-2 text-xs",r.innerHTML=`
                <div class="min-w-0">
                    <div class="font-bold text-teal-950">เช็กลิสต์ความปลอดภัยก่อนเริ่มงาน PM (Digital KYT 30 วินาที)</div>
                    <div class="text-[11px] text-teal-800">ให้ทีมช่างยืนยันเช็กไร้ไฟ ต่อกราวด์ และถ่ายรูปให้ AI ตรวจอุปกรณ์ PPE เก็บเป็นหลักฐานแผนงานนี้</div>
                </div>
                <button type="button" id="btnLaunchKytFromPmForm" class="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold transition whitespace-nowrap shrink-0">เปิดเช็กลิสต์ KYT + ตรวจ PPE</button>
            `,i.insertBefore(r,i.firstChild),document.getElementById("btnLaunchKytFromPmForm")?.addEventListener("click",()=>{const s=(document.getElementById("pmTitleInput")?.value||"").trim(),d=(document.getElementById("pmDateInput")?.value||"").trim();w({tab:"checklist",prefill:{workType:"pm_outage",jobRef:s?`แผน PM: ${s}${d?` (${d})`:""}`:"งานบำรุงรักษาตามแผน PM",sourceType:"pm_plan"}})})}}function T(){Ie();const e=re(),t=Z(e),n=`เช็กลิสต์ KYT (${t.todayCount>0?`วันนี้ ${t.todayCount}`:t.totalCount})`;["btnOpenPeaKytTechHeader","btnOpenPeaKytScadaToolbar","btnOpenPeaKytHero","btnOpenPeaKytTab1"].forEach(o=>{const i=document.getElementById(o);i&&(i.textContent=n)});const a=document.getElementById("peaKytArchiveCountNum");a&&(a.textContent=String(e.length))}window.openPeaKytForScadaPin=function(e,t,n,a=null,o=null){w({tab:"checklist",prefill:{workType:"hv_line",jobRef:t?`ปฏิบัติงานที่อุปกรณ์ ${t}`:`ปฏิบัติงานหมุด ${e||""}`,feeder:n||"",lat:a,lon:o,sourceType:"scada_pin",sourceId:e||"",defaultHazards:["ระวังไฟย้อนจาก Solar Rooftop / เครื่องกำเนิดไฟลูกค้า"]}})},window.openPeaKytForScadaPinById=function(e){let t=null;try{const i=JSON.parse(localStorage.getItem("elec_labeled_places_list")||"[]");Array.isArray(i)&&(t=i.find(r=>r&&String(r.id)===String(e))||null)}catch{}const n=t?.scadaNode?.fd||t?.feeder||"",a=A(t?.lat),o=A(t?.lon??t?.lng);window.openPeaKytForScadaPin(e,t?.name||"",n,a,o)},window.openPeaKytForPmPlan=function(e,t,n,a=null,o=null){w({tab:"checklist",prefill:{workType:"pm_outage",jobRef:t?`แผน PM: ${t}${n?` (${n})`:""}`:"งานตามแผนดับไฟ PM",lat:a,lon:o,sourceType:"pm_plan",sourceId:e||""}})},window.openPeaKytForPmPlanById=function(e){let t=null;try{const o=JSON.parse(localStorage.getItem("elec_pm_calendar_plans_v1")||"[]");Array.isArray(o)&&(t=o.find(i=>i&&String(i.id)===String(e))||null)}catch{}const n=A(t?.lat),a=A(t?.lon);window.openPeaKytForPmPlan(e,t?.title||"",t?.date||"",n,a)},window.openPeaKytModal=w,window.closePeaKytModal=V,window.refreshPeaKytBadges=T;function Se(){Ie(),T(),document.addEventListener("keydown",a=>{if(a.key!=="Escape"||document.querySelector("#customConfirmModal:not(.hidden), #customAlertModal:not(.hidden), #customPromptModal:not(.hidden), #peaCriticalImpactAlertModal:not(.hidden), #pmAiKeyConfigModal:not(.hidden)"))return;const o=document.getElementById("peaKytModal");o&&!o.classList.contains("hidden")&&(a.preventDefault(),a.stopImmediatePropagation(),V())},!0);const e=()=>{T();const a=document.getElementById("peaKytModal");a&&!a.classList.contains("hidden")&&U==="archive"&&F()};window.addEventListener("storage",a=>{(!a.key||a.key===L||a.key===B||a.key==="elec_app_current_group")&&e()}),window.addEventListener("message",a=>{a.data&&a.data.type==="KYT_LOGS_UPDATED"&&e()}),Y&&(Y.onmessage=a=>{a.data&&a.data.type==="KYT_LOGS_UPDATED"&&e()}),typeof window.PeaCore?.onRealtimeChange=="function"&&window.PeaCore.onRealtimeChange(a=>{(!Array.isArray(a)||a.some(o=>o===L||o===B||o==="elec_app_current_group"))&&e()});let t=null;new MutationObserver(()=>{t||(t=setTimeout(()=>{t=null,(document.getElementById("pmPlanFormScrollBody")&&!document.getElementById("peaPmKytQuickLaunchBar")||document.getElementById("scadaControlToolbar")&&!document.getElementById("btnOpenPeaKytScadaToolbar"))&&T()},150))}).observe(document.body,{childList:!0,subtree:!0})}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",Se):Se()})();
