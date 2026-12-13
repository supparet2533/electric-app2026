(function(){"use strict";const lt="elec_duty_roster_schedules_v1",ct="elec_tech_locations_map",St="__SYSTEM_DUTY_ROSTER__",Wt="pea_duty_roster_sync_v1",rt="elec_pm_ai_vision_key_v1__",ut="elec_shared_group_ai_key_v1_",Jt=["gemini-4-hydrogen","gemini-3.1-flash-lite"],z="เบอร์แจ้งไฟฟ้าขัดข้องใช้งานได้ปกติ",V="วิทยุสื่อสาร ใช้งานได้ปกติ",Ct="2026-11-01T00:00:00.000Z",M={1:{shift:"1",label:"กะ 1",timeRange:"00.30-08.30น.",shortRange:"00.30-08.30"},2:{shift:"2",label:"กะ 2",timeRange:"08.30-16.30น.",shortRange:"08.30-16.30"},3:{shift:"3",label:"กะ 3",timeRange:"16.30-00.30น.",shortRange:"16.30-00.30"}},tt=["มกราคม","กุมภาพันธ์","มีนาคม","เมษายน","พฤษภาคม","มิถุนายน","กรกฎาคม","สิงหาคม","กันยายน","ตุลาคม","พฤศจิกายน","ธันวาคม"],Et=["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."],Kt={มกราคม:1,"ม.ค.":1,มค:1,กุมภาพันธ์:2,"ก.พ.":2,กพ:2,มีนาคม:3,"มี.ค.":3,มีค:3,เมษายน:4,"เม.ย.":4,เมย:4,พฤษภาคม:5,"พ.ค.":5,พค:5,มิถุนายน:6,"มิ.ย.":6,มิย:6,กรกฎาคม:7,"ก.ค.":7,กค:7,สิงหาคม:8,"ส.ค.":8,สค:8,กันยายน:9,"ก.ย.":9,กย:9,ตุลาคม:10,"ต.ค.":10,ตค:10,พฤศจิกายน:11,"พ.ย.":11,พย:11,ธันวาคม:12,"ธ.ค.":12,ธค:12};function v(t){return String(t??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function yt(t){return String(t??"").replace(/[๐-๙]/g,e=>String(e.charCodeAt(0)-3664))}function et(t,e){const s=Number(t);if(!Number.isFinite(s)||s<=0)return e;let o=Math.round(s);return o>=2400?o-=543:o<100&&(o=o>=55?o+2500-543:2e3+o),o<1990||o>2100?e:o}function Q(t,e,s){if(e<1||e>12||s<1||s>31)return!1;const o=new Date(Date.UTC(t,e-1,s));return o.getUTCFullYear()===t&&o.getUTCMonth()===e-1&&o.getUTCDate()===s}function nt(t){const e=Number.isFinite(t)?t:Date.now(),s=new Date(e+7*3600*1e3),o=s.getUTCHours()*60+s.getUTCMinutes();let a="3";o>=30&&o<510?a="1":o>=510&&o<990?a="2":(a="3",o<30&&s.setUTCDate(s.getUTCDate()-1));const r=s.getUTCFullYear(),n=String(s.getUTCMonth()+1).padStart(2,"0"),i=String(s.getUTCDate()).padStart(2,"0");return{dateIso:`${r}-${n}-${i}`,shift:a}}function Dt(t,e){const s=nt(),o=String(e||"").match(/^(\d{4})-(\d{2})$/),a=Number(o?o[1]:s.dateIso.slice(0,4)),r=o?`${o[1]}-${o[2]}`:s.dateIso.slice(0,7),n=yt(t).slice(0,4e3);if(!n.trim())return r;const i=[...tt.map((d,m)=>[d,m+1]),...Et.map((d,m)=>[d,m+1])];for(const[d,m]of i){const p=d.replace(/\./g,"\\."),f=new RegExp(`${p}(?:\\s*(?:พ\\.ศ\\.|ค\\.ศ\\.)?\\s*(\\d{2,4}))?`,"i"),l=n.match(f);if(l)return`${l[1]?et(l[1],a):a}-${String(m).padStart(2,"0")}`}return r}function R(t,e){const s=nt(),o=String(e||"").match(/^(\d{4})-(\d{2})$/),a=Number(o?o[1]:s.dateIso.slice(0,4)),r=Number(o?o[2]:s.dateIso.slice(5,7));if(t instanceof Date&&!Number.isNaN(t.getTime())){const l=t.getUTCHours()===0&&t.getUTCMinutes()===0&&t.getUTCSeconds()===0&&t.getUTCMilliseconds()===0,u=l?t:new Date(t.getTime()+1800*1e3),b=l?u.getUTCFullYear():u.getFullYear(),c=l?u.getUTCMonth()+1:u.getMonth()+1,y=l?u.getUTCDate():u.getDate(),x=et(b,a);return Q(x,c,y)?`${x}-${String(c).padStart(2,"0")}-${String(y).padStart(2,"0")}`:""}if(typeof t=="number"&&Number.isFinite(t)){if(t>=2e4&&t<=3e5){const u=Math.round((t-25569)*864e5),b=new Date(u+12*3600*1e3),c=et(b.getUTCFullYear(),a),y=b.getUTCMonth()+1,x=b.getUTCDate();if(Q(c,y,x))return`${c}-${String(y).padStart(2,"0")}-${String(x).padStart(2,"0")}`}const l=Math.round(t);return Q(a,r,l)?`${a}-${String(r).padStart(2,"0")}-${String(l).padStart(2,"0")}`:""}const n=yt(t).trim();if(!n||/(?:รวมชั่วโมง|ค่าตอบแทน|หมายเหตุ|ลงชื่อ|ผู้อนุมัติ)/.test(n))return"";const i=n.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);if(i){const l=et(i[1],a),u=Number(i[2]),b=Number(i[3]);if(Q(l,u,b))return`${l}-${String(u).padStart(2,"0")}-${String(b).padStart(2,"0")}`}const d=n.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);if(d){const l=Number(d[1]),u=Number(d[2]),b=et(d[3],a);if(Q(b,u,l))return`${b}-${String(u).padStart(2,"0")}-${String(l).padStart(2,"0")}`}const m=n.match(/^(\d{1,2})[-/.](\d{1,2})$/);if(m){const l=Number(m[1]),u=Number(m[2]);if(Q(a,u,l))return`${a}-${String(u).padStart(2,"0")}-${String(l).padStart(2,"0")}`}const p=n.replace(/^(?:วัน(?:จันทร์|อังคาร|พุธ|พฤหัสบดี|พฤหัส|ศุกร์|เสาร์|อาทิตย์)?(?:ที่)?|วันที่)\s*/i,"").trim();for(const[l,u]of Object.entries(Kt))if(p.includes(l)){const b=Array.from(p.matchAll(/\d+/g)).map(c=>Number(c[0]));if(b.length>=1){const c=b[0],y=b.length>=2?et(b[1],a):a;if(Q(y,u,c))return`${y}-${String(u).padStart(2,"0")}-${String(c).padStart(2,"0")}`}}const f=p.match(/^(\d{1,2})(?:\s+(?:จ\.?|อ\.?|พ\.?|พฤ\.?|ศ\.?|ส\.?|อา\.?))?$/);if(f){const l=Number(f[1]);if(Q(a,r,l))return`${a}-${String(r).padStart(2,"0")}-${String(l).padStart(2,"0")}`}return""}function Xt(t){const e=String(t||"").match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!e)return"";const s=Number(e[1])+543;return`${e[3]}/${e[2]}/${s}`}function P(t){const e=String(t||"").match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!e)return"";const s=Number(e[3]),o=Number(e[2]),a=String((Number(e[1])+543)%100).padStart(2,"0");return`${s}/${o}/${a}`}function $t(t){const e=String(t||"").match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!e)return"";const s=Number(e[3]),o=Number(e[2])-1,a=Number(e[1])+543;return`${s} ${Et[o]||""} ${a}`}function pt(t){const e=yt(t).trim().toLowerCase();if(!e)return"";if(e==="1"||/(?:กะ\s*1|ช่วง(?:ที่)?\s*1|ผลัด\s*1|ดึก|00[.:]30\s*-\s*08[.:]30|00[.:]00\s*-\s*08[.:]00|shift\s*1)/.test(e))return"1";if(e==="2"||/(?:กะ\s*2|ช่วง(?:ที่)?\s*2|ผลัด\s*2|เช้า|กลางวัน|08[.:]30\s*-\s*16[.:]30|08[.:]00\s*-\s*16[.:]00|shift\s*2)/.test(e))return"2";if(e==="3"||/(?:กะ\s*3|ช่วง(?:ที่)?\s*3|ผลัด\s*3|บ่าย|เย็น|ค่ำ|16[.:]30\s*-\s*00[.:]30|16[.:]00\s*-\s*24[.:]00|16[.:]00\s*-\s*00[.:]00|shift\s*3)/.test(e))return"3";const s=parseInt(e,10);return s===1||s===2||s===3?String(s):""}function $(t){const e=Array.isArray(t)?t.map(a=>String(a??"")):[String(t??"")],s=new Set,o=[];for(const a of e){const r=a.split(/[\r\n,;/|]+/).map(n=>n.replace(/^[👷‍♂️👷•\-*+\d.)\s]+/u,"").replace(/\s+/g," ").trim()).filter(n=>n&&n!=="-"&&n!=="ไม่มี"&&n!=="ว่าง"&&!/^n\/?a$/i.test(n)&&!/^\d+(?:\.\d+)?$/.test(n));for(const n of r){const i=n.slice(0,90);s.has(i)||(s.add(i),o.push(i))}}return o.slice(0,12)}function bt(t){const e=$(t);return e.length>=3?{eoNames:[e[0]],repairNames:e.slice(1,-1),supervisorNames:[e[e.length-1]]}:e.length===2?{eoNames:[e[0]],repairNames:[e[1]],supervisorNames:[]}:e.length===1?{eoNames:[],repairNames:[e[0]],supervisorNames:[]}:{eoNames:[],repairNames:[],supervisorNames:[]}}function F(t){return{shift:M[t]?t:"1",eoNames:[],repairNames:[],supervisorNames:[]}}function O(){return{1:F("1"),2:F("2"),3:F("3")}}function L(t){return!t||typeof t!="object"?!1:Array.isArray(t.eoNames)&&t.eoNames.length>0||Array.isArray(t.repairNames)&&t.repairNames.length>0||Array.isArray(t.supervisorNames)&&t.supervisorNames.length>0}function it(t){const e=t&&typeof t=="object"?t:{},s=M[e.shift]?String(e.shift):"2",o=M[s],a=R(e.dateIso||e.reportDate)||nt().dateIso,r=P(a),n=$(e.eoNames),i=$(e.repairNames),d=$(e.supervisorNames),m=String(e.phoneStatus||z).trim()||z,p=String(e.radioStatus||V).trim()||V,f=l=>l.length?l.map(u=>`👷‍♂️${u}`).join(`
`):"👷‍♂️-";return[`📃เวรแก้กระแสไฟฟ้าขัดข้องประจำวันที่ ${r}`,`⏱️เวลา ${o.timeRange}`,"",`⚡พนักงาน E/O กะ ${s}`,f(n),"",`⚡พนักงานซ่อมไฟ กะ ${s}`,f(i),"","⚡ชชง.",f(d),"",`☎️${m}`,`📻${p}`].join(`
`)}function It(t){const e=String(t||"").replace(/^\uFEFF/,""),s=[];let o=[],a="",r=!1;for(let n=0;n<e.length;n++){const i=e[n],d=e[n+1];r?i==='"'&&d==='"'?(a+='"',n++):i==='"'?r=!1:a+=i:i==='"'?r=!0:i===","?(o.push(a.trim()),a=""):i===`
`||i==="\r"&&d===`
`?(i==="\r"&&n++,o.push(a.trim()),o.some(m=>m!=="")&&s.push(o),o=[],a=""):i==="\r"?(o.push(a.trim()),o.some(m=>m!=="")&&s.push(o),o=[],a=""):a+=i}return o.push(a.trim()),o.some(n=>n!=="")&&s.push(o),s}function zt(t){const e=yt(t).trim().toLowerCase();return e?/(?:ช่วง(?:ที่)?\s*1|กะ\s*1|ผลัด\s*1|00[.:]30\s*-\s*08[.:]30|00[.:]00\s*-\s*08[.:]00|shift\s*1)/.test(e)?"1":/(?:ช่วง(?:ที่)?\s*2|กะ\s*2|ผลัด\s*2|08[.:]30\s*-\s*16[.:]30|08[.:]00\s*-\s*16[.:]00|shift\s*2)/.test(e)?"2":/(?:ช่วง(?:ที่)?\s*3|กะ\s*3|ผลัด\s*3|16[.:]30\s*-\s*00[.:]30|16[.:]00\s*-\s*24[.:]00|shift\s*3)/.test(e)?"3":"":""}function ht(t,e){if(!Array.isArray(t)||t.length<2)return null;const s=t.slice(0,8).map(c=>Array.isArray(c)?c.join(" "):String(c??"")).join(`
`),o=Dt(s,e),[a,r]=o.split("-"),n=`${tt[Number(r)-1]||r} ${Number(a)+543}`,i=new Map;let d=-1,m=-1;const p={1:-1,2:-1,3:-1},f=c=>{let y=-1;const x={1:-1,2:-1,3:-1};for(let h=0;h<c.length;h++){const g=String(c[h]??"").trim();if(!g)continue;const w=g.toLowerCase();if(y===-1&&/(?:วันที่|^date$)/.test(w)&&(y=h),!R(g,o)){const S=zt(g);S&&x[S]===-1&&(x[S]=h)}}const D=["1","2","3"].filter(h=>x[h]!==-1).length;return{dCol:y,sCols:x,shiftCount:D}};for(let c=0;c<Math.min(t.length,15);c++){const y=Array.isArray(t[c])?t[c]:[],x=Array.isArray(t[c+1])?t[c+1]:[];if(Math.max(y.length,x.length)<3)continue;const D=y.map(S=>String(S??"").trim().toLowerCase()).join(" ");if(/(?:e\/o|\beo\b|ซ่อมไฟ|ชชง)/.test(D))continue;const h=f(y),g=x.length>0&&!!R(x[0],o),w=g?{dCol:-1,sCols:{1:-1,2:-1,3:-1},shiftCount:0}:f(x);if(w.shiftCount>=2&&(h.shiftCount>=1||w.dCol!==-1)){m=w.dCol!==-1?w.dCol:h.dCol!==-1?h.dCol:0;for(const S of["1","2","3"])p[S]=w.sCols[S]!==-1?w.sCols[S]:y.length===x.length?h.sCols[S]:-1;d=c+1;break}if(h.shiftCount>=2){const S=!g&&w.dCol!==-1,U=S&&x.length>y.length?x.length-y.length:0;m=S?w.dCol:h.dCol!==-1?h.dCol:0;for(const A of["1","2","3"])p[A]=h.sCols[A]!==-1?h.sCols[A]+U:-1;d=S?c+1:c;break}}if(d!==-1)for(let c=d+1;c<t.length;c++){const y=Array.isArray(t[c])?t[c]:[],x=y[m],D=R(x,o);if(!D)continue;i.has(D)||i.set(D,O());const h=i.get(D);for(const g of["1","2","3"]){const w=p[g];if(w===-1||w>=y.length)continue;const S=bt(y[w]);!S.eoNames.length&&!S.repairNames.length&&!S.supervisorNames.length||(h[g].eoNames=$([...h[g].eoNames,...S.eoNames]),h[g].repairNames=$([...h[g].repairNames,...S.repairNames]),h[g].supervisorNames=$([...h[g].supervisorNames,...S.supervisorNames]))}}if(i.size===0){let c=-1,y=-1,x=-1,D=-1,h=-1,g=-1,w=-1;for(let S=0;S<Math.min(t.length,15);S++){const U=Array.isArray(t[S])?t[S].map(H=>String(H??"").trim().toLowerCase()):[];if(U.length<3)continue;let A=-1,N=-1,B=-1,G=-1,q=-1,at=-1;if(U.forEach((H,X)=>{A===-1&&/(?:วันที่|วัน|date)/.test(H)?A=X:N===-1&&/(?:^กะ|ช่วง|ผลัด|ช่วงเวลา|shift)/.test(H)?N=X:B===-1&&/(?:e\/o|\beo\b|โอเปอเรเตอร์|สั่งการ|รับแจ้ง)/.test(H)?B=X:G===-1&&/(?:ซ่อมไฟ|แก้ไฟ|ช่างซ่อม|ช่างแก้|repair)/.test(H)?G=X:G!==-1&&q===-1&&/(?:ซ่อมไฟ|แก้ไฟ|ช่างซ่อม|คนที่\s*2)/.test(H)?q=X:at===-1&&/(?:ชชง|หัวหน้า|ผู้ควบคุม|คุมงาน|supervisor)/.test(H)&&(at=X)}),A!==-1&&(B!==-1||G!==-1)){c=S,y=A,x=N,D=B,h=G,g=q,w=at;break}}if(c!==-1){let S="",U="";for(let A=c+1;A<t.length;A++){const N=Array.isArray(t[A])?t[A]:[],B=N[y],G=R(B,o),q=G||S;if(!q)continue;G&&G!==S&&(S=G,U="");const at=x!==-1?pt(N[x]):"2",H=at||U;if(!H)continue;at&&(U=at);const X=D!==-1?$(N[D]):[],Ht=$([h!==-1?N[h]:"",g!==-1?N[g]:""]),Gt=w!==-1?$(N[w]):[];if(!X.length&&!Ht.length&&!Gt.length)continue;i.has(q)||i.set(q,O());const dt=i.get(q)[H];dt.eoNames=$([...dt.eoNames,...X]),dt.repairNames=$([...dt.repairNames,...Ht]),dt.supervisorNames=$([...dt.supervisorNames,...Gt])}}}if(i.size===0)return null;const l=Array.from(i.keys()).sort();let u=0;const b=[];for(const c of l){const y=i.get(c),x=["1","2","3"].map(D=>y[D]);x.some(L)&&(x.forEach(D=>{L(D)&&u++}),b.push({dateIso:c,shifts:x}))}return b.length?{detectedMonthLabel:n,targetYearMonth:o,totalDays:b.length,totalAssignedShifts:u,days:b,notes:`อ่านตารางเวรครบทั้งเดือน ${b.length} วัน (${u} กะ)`,parsedAt:new Date().toISOString()}:null}const gt=[["ของ กฟส.บึง ประจำเดือน ธันวาคม พ.ศ. 2569 ดังต่อไปนี้","","","",""],["ชื่อ","","ช่วงที่ 1","ช่วงที่ 2","ช่วงที่ 3"],["วันที่","วัน","เวลา 00.30 - 08.30 น.","เวลา 08.30 - 16.30 น.","เวลา 16.30 - 00.30 น."],["1","อ.","ศุภเรศ,ชาติ,เจตต์นิวัฒน์,ชาญชัย,","สุพจน์,อาภากร,พัชรพล,อรรถพล,","ภาณุวัฒน์ ค.,ปวีณ,สุทธิพงศ์,พิมพ์ขวัญ,ไกรวิชญ์,"],["2","พ.","สุพจน์,พัชรพล,ธนากร,อรรถพล,","ภาณุวัฒน์ ค.,ปวีณ,อาภากร,คมสันต์,","เพชร,บูรพันธ์,สุทธิพงศ์,ติณณภพ,ณัฐวุฒิ,"],["3","พฤ.","สุพจน์,อาภากร,ยุทธนา,ไกรวิชญ์,","ภาณุวัฒน์ ค.,ปวีณ,ศรายุทธ,ชาญชัย,","เพชร,เมธาวิน,ศิระ,จิรวัฒน์,ภาณุวัฒน์ ห.,"],["4","ศ.","ภาณุวัฒน์ ค.,ปวีณ,ฐาปนา,ณัฐวุฒิ,","เพชร,เมธาวิน,สุเมธ,ภาณุวัฒน์ ห.,","ศุภเรศ,ศรายุทธ,กฤษฎา,ศิระ,สิริชัย,"],["5","ส.","ภาณุวัฒน์ ค.,บูรพันธ์,สุทธิพงศ์,ภาณุวัฒน์ ห.,","เพชร,ศรายุทธ,เมธาวิน,บุญเกิด,","ศุภเรศ,สุเมธ,กฤษฎา,ธานินทร์,ชาญชัย,"],["6","อา.","เพชร,เมธาวิน,เกิดชัย,บุญเกิด,","ศุภเรศ,ศรายุทธ,สุเมธ,ชาญชัย,","สุพจน์,ชาติ,สุทธิพงศ์,ธนากร,คมสันต์,"],["7","จ.","เพชร,ศรายุทธ,ติณณภพ,ชาญชัย,","ศุภเรศ,ชาติ,สุเมธ,คมสันต์,","สุพจน์,พัชรพล,ศิระ,พงศธร,ไกรวิชญ์,"],["8","อ.","ศุภเรศ,สุเมธ,บวรณัฐ,คมสันต์,","สุพจน์,เมธาวิน,พัชรพล,ภาณุวัฒน์ ห.,","ภาณุวัฒน์ ค.,อาภากร,ศิระ,เกิดชัย,อรรถพล,"],["9","พ.","ศุภเรศ,ชาติ,วสันต์,ไกรวิชญ์,","สุพจน์,อาภากร,พัชรพล,อรรถพล,","ภาณุวัฒน์ ค.,ปวีณ,กฤษฎา,กฤษณ์,สิริชัย,"],["10","พฤ.","สุพจน์,พัชรพล,ศิระ,อรรถพล,","ภาณุวัฒน์ ค.,ปวีณ,อาภากร,ภาณุวัฒน์ ห.,","เพชร,บูรพันธ์,เจตต์นิวัฒน์,ชณัฐตา,ณัฐวุฒิ,"],["11","ศ.","สุพจน์,อาภากร,ธานินทร์,ภาณุวัฒน์ ห.,","ภาณุวัฒน์ ค.,ปวีณ,พัชรพล,คมสันต์,","เพชร,เมธาวิน,สุทธิพงศ์,ยุทธนา,ชาญชัย,"],["12","ส.","ภาณุวัฒน์ ค.,ปวีณ,กฤษฎา,ณัฐวุฒิ,","เพชร,เมธาวิน,บูรพันธ์,ชาญชัย,","ศุภเรศ,ศรายุทธ,ศิระ,พิมพ์ขวัญ,คมสันต์,"],["13","อา.","ภาณุวัฒน์ ค.,บูรพันธ์,กฤษณ์,ชาญชัย,","เพชร,ศรายุทธ,เมธาวิน,คมสันต์,","ศุภเรศ,สุเมธ,เจตต์นิวัฒน์,วสันต์,บุญเกิด,"],["14","จ.","เพชร,เมธาวิน,ฐาปนา,คมสันต์,","ศุภเรศ,ศรายุทธ,สุเมธ,บุญเกิด,","สุพจน์,ชาติ,ศิระ,ติณณภพ,อรรถพล,"],["15","อ.","เพชร,ศรายุทธ,เกิดชัย,บุญเกิด,","ศุภเรศ,อาภากร,สุเมธ,อรรถพล,","สุพจน์,พัชรพล,สุทธิพงศ์,ศิระ,ณัฐวุฒิ,"],["16","พ.","ศุภเรศ,สุเมธ,จิรวัฒน์,อรรถพล,","สุพจน์,ปวีณ,พัชรพล,ภาณุวัฒน์ ห.,","ภาณุวัฒน์ ค.,อาภากร,กฤษฎา,บวรณัฐ,ไกรวิชญ์,"],["17","พฤ.","ศุภเรศ,ชาติ,ศิระ,ณัฐวุฒิ,","สุพจน์,อาภากร,พัชรพล,บุญเกิด,","ภาณุวัฒน์ ค.,ปวีณ,กฤษฎา,ชณัฐตา,คมสันต์,"],["18","ศ.","สุพจน์,พัชรพล,พงศธร,ไกรวิชญ์,","ภาณุวัฒน์ ค.,ปวีณ,อาภากร,คมสันต์,","เพชร,บูรพันธ์,สุทธิพงศ์,วสันต์,ภาณุวัฒน์ ห.,"],["19","ส.","สุพจน์,อาภากร,ศิระ,คมสันต์,","ภาณุวัฒน์ ค.,ปวีณ,บูรพันธ์,ภาณุวัฒน์ ห.,","เพชร,เมธาวิน,กฤษฎา,ฐาปนา,อรรถพล,"],["20","อา.","ภาณุวัฒน์ ค.,ปวีณ,สุทธิพงศ์,ภาณุวัฒน์ ห.,","เพชร,เมธาวิน,บูรพันธ์,อรรถพล,","ศุภเรศ,ศรายุทธ,เจตต์นิวัฒน์,พิมพ์ขวัญ,ชาญชัย,"],["21","จ.","ภาณุวัฒน์ ค.,บูรพันธ์,ธนากร,อรรถพล,","เพชร,ศรายุทธ,เมธาวิน,ชาญชัย,","ศุภเรศ,สุเมธ,กฤษฎา,ธานินทร์,บุญเกิด,"],["22","อ.","เพชร,เมธาวิน,กฤษณ์,ชาญชัย,","ศุภเรศ,ศรายุทธ,สุเมธ,บุญเกิด,","สุพจน์,ชาติ,กฤษฎา,สุทธิพงศ์,ไกรวิชญ์,"],["23","พ.","เพชร,ศรายุทธ,ยุทธนา,บุญเกิด,","ศุภเรศ,ปวีณ,สุเมธ,อรรถพล,","สุพจน์,พัชรพล,ศิระ,จิรวัฒน์,ณัฐวุฒิ,"],["24","พฤ.","ศุภเรศ,สุเมธ,วสันต์,ไกรวิชญ์,","สุพจน์,ศรายุทธ,พัชรพล,ชาญชัย,","ภาณุวัฒน์ ค.,อาภากร,ศิระ,เกิดชัย,ภาณุวัฒน์ ห.,"],["25","ศ.","ศุภเรศ,ชาติ,ธานินทร์,ณัฐวุฒิ,","สุพจน์,อาภากร,พัชรพล,ภาณุวัฒน์ ห.,","ภาณุวัฒน์ ค.,ปวีณ,สุทธิพงศ์,กฤษฎา,คมสันต์,"],["26","ส.","สุพจน์,พัชรพล,ติณณภพ,ภาณุวัฒน์ ห.,","ภาณุวัฒน์ ค.,ปวีณ,อาภากร,คมสันต์,","เพชร,บูรพันธ์,สุทธิพงศ์,พงศธร,บุญเกิด,"],["27","อา.","สุพจน์,อาภากร,ฐาปนา,คมสันต์,","ภาณุวัฒน์ ค.,ปวีณ,บูรพันธ์,บุญเกิด,","เพชร,เมธาวิน,กฤษฎา,บวรณัฐ,อรรถพล,"],["28","จ.","ภาณุวัฒน์ ค.,ปวีณ,เจตต์นิวัฒน์,บุญเกิด,","เพชร,เมธาวิน,อาภากร,อรรถพล,","ศุภเรศ,ศรายุทธ,กฤษฎา,ชณัฐตา,สิริชัย,"],["29","อ.","ภาณุวัฒน์ ค.,บูรพันธ์,บวรณัฐ,อรรถพล,","เพชร,ศรายุทธ,เมธาวิน,ชาญชัย,","ศุภเรศ,สุเมธ,สุทธิพงศ์,พิมพ์ขวัญ,ณัฐวุฒิ,"],["30","พ.","เพชร,เมธาวิน,พงศธร,ชาญชัย,","ศุภเรศ,ศรายุทธ,สุเมธ,บุญเกิด,","สุพจน์,ชาติ,สุทธิพงศ์,ศิระ,ไกรวิชญ์,"],["31","พฤ.","เพชร,ศรายุทธ,กฤษฎา,ณัฐวุฒิ,","ศุภเรศ,ชาติ,สุเมธ,ไกรวิชญ์,","สุพจน์,พัชรพล,ศิระ,ธนากร,คมสันต์,"],["รวมชั่วโมงได้ค่าตอบแทน","","240","72","240"]];function st(t){const e=t&&typeof t=="object"?t:{},s=e.days&&typeof e.days=="object"?e.days:{},o={};for(const[a,r]of Object.entries(s)){const n=R(a);if(!n||!r||typeof r!="object")continue;const i=O();for(const d of["1","2","3"]){const m=r[d]||(Array.isArray(r.shifts)?r.shifts.find(p=>String(p?.shift)===d):null);m&&typeof m=="object"&&(i[d]={shift:d,eoNames:$(m.eoNames),repairNames:$(m.repairNames),supervisorNames:$(m.supervisorNames)})}["1","2","3"].some(d=>L(i[d]))&&(o[n]=i)}return{phoneStatus:String(e.phoneStatus||z).trim()||z,radioStatus:String(e.radioStatus||V).trim()||V,updatedAt:String(e.updatedAt||""),days:o}}function Nt(t,e,s){const o=st(t),a={...o.days};if(s&&/^\d{4}-\d{2}$/.test(String(s)))for(const n of Object.keys(a))n.startsWith(s+"-")&&delete a[n];const r=Array.isArray(e)?e:[];for(const n of r){if(!n||typeof n!="object")continue;const i=R(n.dateIso||n.date);if(!i)continue;const d=a[i]?{1:{...a[i][1]},2:{...a[i][2]},3:{...a[i][3]}}:O(),m=Array.isArray(n.shifts)?n.shifts:["1","2","3"].map(p=>n[p]?{...n[p],shift:p}:null).filter(Boolean);for(const p of m){if(!p||typeof p!="object")continue;const f=pt(p.shift);if(!f)continue;const l=$(p.eoNames),u=$(p.repairNames),b=$(p.supervisorNames);(l.length||u.length||b.length)&&(d[f]={shift:f,eoNames:l.length?l:d[f].eoNames,repairNames:u.length?u:d[f].repairNames,supervisorNames:b.length?b:d[f].supervisorNames})}["1","2","3"].some(p=>L(d[p]))&&(a[i]=d)}return{...o,updatedAt:new Date().toISOString(),days:a}}function At(t){const e=/^\d{4}-\d{2}$/.test(String(t||""))?t:nt().dateIso.slice(0,7),[s,o]=e.split("-"),a=Number(s)||2026,r=Number(o)||12,n=a+543,i=tt[r-1]||"ธันวาคม",d=new Date(Date.UTC(a,r,0)).getUTCDate(),m=["อา.","จ.","อ.","พ.","พฤ.","ศ.","ส."],p=l=>{const u=String(l??"");return/[",\r\n]/.test(u)?`"${u.replace(/"/g,'""')}"`:u},f=[[`ของ กฟส.บึง ประจำเดือน ${i} พ.ศ. ${n} ดังต่อไปนี้`,"","","",""],["ชื่อ","","ช่วงที่ 1","ช่วงที่ 2","ช่วงที่ 3"],["วันที่","วัน","เวลา 00.30 - 08.30 น.","เวลา 08.30 - 16.30 น.","เวลา 16.30 - 00.30 น."]];for(let l=1;l<=d;l++){const u=gt[2+l]||gt[3+(l-1)%31],b=m[new Date(Date.UTC(a,r-1,l)).getUTCDay()];f.push([String(l),b,u[2],u[3],u[4]])}return f.map(l=>l.map(p).join(",")).join(`
`)}function Rt(t,e,s){const o=st(t),a=st(e),r=Object.keys(o.days),n=Object.keys(a.days).sort(),i=Date.parse(a.updatedAt||s||"")||0,d=Date.parse(o.updatedAt||"")||0;if(n.length===0&&i===0)return o;if(r.length===0&&d===0)return a;if(i>d){const m={};if(n.length>=120){const p=n[0];for(const f of r)f<p&&(m[f]=o.days[f])}return Object.assign(m,a.days),{...a,days:m}}return o}function kt(t,e){const s=i=>{const d=String(i||"").replace(/[^\x21-\x7E]/g,"").trim();return d.length>=20&&d.length<=200?d:""},o=t&&typeof t=="object"?t:{},a=String(e||"กฟส.บึง").trim();if(!(!a||a==="__ADMIN_ALL__")){const i=s(o[`${rt}${a}`]);if(i)return i;const d=s(o[`${ut}${a}`]);if(d)return d}const n=s(o.gemini_api_key);if(n)return n;for(const[i,d]of Object.entries(o))if(String(i).startsWith(rt)){const m=s(d);if(m)return m}for(const[i,d]of Object.entries(o))if(String(i).startsWith(ut)){const m=s(d);if(m)return m}return""}function Tt(t){if(!t||typeof t!="object")return!1;const e=Number(t.totalDays)||0,s=Number(t.totalAssignedShifts)||0;return e>=25&&s>=e*2}const Vt={SHIFT_META:M,SHARED_GROUP_AI_KEY_PREFIX:rt,DEFAULT_PHONE_STATUS:z,DEFAULT_RADIO_STATUS:V,SEED_BASELINE_UPDATED_AT:Ct,BUENG_DEC_2569_TABLE_ROWS:gt,getRealtimeThailandShiftAndIso:nt,detectYearMonthFromHeaderText:Dt,parseAnyDateToIso:R,isoToThaiFullDate:Xt,isoToShortLineDate:P,isoToReadableThaiDate:$t,normalizeShiftId:pt,splitCleanStaffNames:$,splitCombinedShiftCellToRoles:bt,buildDutyRosterLineReport:it,parseCsvTextToRows:It,parseDeterministicRosterRows:ht,normalizeBranchRosterObject:st,mergeImportedDaysIntoBranchRoster:Nt,mergeCloudAndLocalBranchRoster:Rt,buildSampleDutyRosterCsv:At,resolveSharedBranchAiKeyFromMap:kt,shouldShortCircuitRosterAiCall:Tt};if(globalThis.__peaDutyRosterCore=Vt,typeof window>"u"||typeof document>"u")return;let j="daily",C="",I="",ft=!1,_=null,xt="",W=!1,Y="",wt=null;try{typeof BroadcastChannel<"u"&&(wt=new BroadcastChannel(Wt))}catch{}function J(){try{if(typeof window.PeaCore?.getCurrentUserGroup=="function"){const e=window.PeaCore.getCurrentUserGroup();if(e&&e!=="__ADMIN_ALL__")return e}if(typeof window.getCurrentUserGroup=="function"){const e=window.getCurrentUserGroup();if(e&&e!=="__ADMIN_ALL__")return e}}catch{}const t=(localStorage.getItem("elec_app_current_group")||localStorage.getItem("elec_last_logged_group_name")||localStorage.getItem("elec_app_last_group_session")||"กฟส.บึง").trim();return!t||t==="__ADMIN_ALL__"?"กฟส.บึง":t}function ot(){try{if(typeof window.isViewerRole=="function"&&window.isViewerRole()||typeof window.PeaCore?.isViewerRole=="function"&&window.PeaCore.isViewerRole())return!0}catch{}return String(localStorage.getItem("elec_app_current_role")||"").split("::")[0].trim().toLowerCase()==="viewer"}function k(t){if(typeof window.showToast=="function"){window.showToast(t);return}const e=document.getElementById("toast");e&&(e.textContent=t,e.classList.remove("opacity-0"),setTimeout(()=>e.classList.add("opacity-0"),2800))}function Mt(t,e){if(typeof window.copyTextToClipboard=="function"){window.copyTextToClipboard(t,e);return}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(()=>k(e||"คัดลอกข้อความเรียบร้อยแล้ว")).catch(()=>Pt(t,e));return}Pt(t,e)}function Pt(t,e){try{const s=document.createElement("textarea");s.value=t,s.style.position="fixed",s.style.opacity="0",document.body.appendChild(s),s.select(),document.execCommand("copy"),s.remove(),k(e||"คัดลอกข้อความเรียบร้อยแล้ว")}catch{k("ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาคัดลอกจากช่องตัวอย่างข้อความ")}}function Qt(t){if(typeof window.openLineAppWithFallback=="function"){window.openLineAppWithFallback(t);return}Mt(t,"คัดลอกรายงานเวรแล้ว กำลังเปิดแอป LINE...");const e="https://line.me/R/share?text="+encodeURIComponent(t),s=document.createElement("a");s.href=e,s.rel="noopener noreferrer",document.body.appendChild(s),s.click(),s.remove()}function Zt(){try{const t=J(),e={},s=o=>window.PeaCore&&typeof window.PeaCore.rawStorageGet=="function"?window.PeaCore.rawStorageGet(o):localStorage.getItem(o);e[`${rt}${t}`]=s(`${rt}${t}`),e[`${ut}${t}`]=s(`${ut}${t}`),e.gemini_api_key=s("gemini_api_key");for(let o=0;o<localStorage.length;o++){const a=localStorage.key(o);a&&(a.startsWith(rt)||a.startsWith(ut))&&(e[a]=s(a))}return kt(e,t)}catch{}return""}function qt(t){const e=String(t||J()||"กฟส.บึง").trim();return`${St}${e==="__ADMIN_ALL__"?"กฟส.บึง":e}`}function Lt(){let t={};try{const e=localStorage.getItem(lt);if(e){const s=JSON.parse(e);s&&typeof s=="object"&&(t=s)}}catch{}try{const e=localStorage.getItem(ct);if(e){const s=JSON.parse(e);if(s&&typeof s=="object")for(const[o,a]of Object.entries(s)){if(!o.startsWith(St)||!a||typeof a.recordsJson!="string")continue;const r=o.slice(St.length).trim();if(r)try{const n=JSON.parse(a.recordsJson);t[r]=Rt(t[r],n,a.updatedAt)}catch{}}}}catch{}try{const e=!!(window.PeaIdbStore&&typeof window.PeaIdbStore.isHydrating=="function"&&window.PeaIdbStore.isHydrating()),s="elec_duty_roster_bueng_dec2569_seeded_v1",o=st(t["กฟส.บึง"]);if(!Object.keys(o.days).some(r=>r.startsWith("2026-12-"))&&localStorage.getItem(s)!=="done"){const r=ht(gt,"2026-12");if(r&&r.days.length===31){const n={...Nt(o,r.days,""),updatedAt:o.updatedAt||Ct};t["กฟส.บึง"]=n,e||(localStorage.setItem(s,"done"),localStorage.setItem(lt,JSON.stringify(t)))}}}catch{}return t}function Z(){const t=J(),e=Lt();return st(e[t])}function te(t){const e=String(t||"").trim(),s=window.PeaCore,o=[e&&typeof window.getApiUrlForGroup=="function"?window.getApiUrlForGroup(e):"",e&&typeof s?.getApiUrlForGroup=="function"?s.getApiUrlForGroup(e):"",e&&typeof s?.getWorkerUrlForGroupFromCache=="function"?s.getWorkerUrlForGroupFromCache(e):"",typeof window.getActiveCloudApiUrl=="function"?window.getActiveCloudApiUrl(!1):"",typeof s?.getActiveCloudApiUrl=="function"?s.getActiveCloudApiUrl(!1):"",typeof s?.getMasterCloudApiUrl=="function"?s.getMasterCloudApiUrl():"",localStorage.getItem("elec_cloud_user_api_url")||""];for(const a of o){const r=String(a||"").split("?")[0].trim();if(r&&r.includes("script.google.com"))return r}return""}async function ee(t,e){if(ot()||window.PeaCore?.simSandbox?.active)return;const s=!t||t==="__ADMIN_ALL__"?"กฟส.บึง":t,o=qt(s),a=new Date().toISOString(),n=Object.keys(e.days||{}).sort().slice(-120),i={};n.forEach(f=>{i[f]=e.days[f]});const d={phoneStatus:e.phoneStatus||z,radioStatus:e.radioStatus||V,updatedAt:e.updatedAt||a,days:i},m={name:o,username:"",group:s,isSystemRegistry:!0,isSystemShard:!0,isOnline:!1,gpsDisabled:!0,lat:null,lon:null,lastSeenAt:a,updatedAt:a,recordsJson:JSON.stringify(d)};try{const f=localStorage.getItem(ct),l=f?JSON.parse(f):{};l&&typeof l=="object"&&(l[o]=m,localStorage.setItem(ct,JSON.stringify(l)))}catch{}const p=te(s);if(!(!p||!navigator.onLine))try{typeof window.PeaCore?.unlockCloudWrite=="function"&&window.PeaCore.unlockCloudWrite(15e3);const f=(localStorage.getItem("elec_app_current_user")||localStorage.getItem("elec_app_last_user_session")||"").trim(),l=(localStorage.getItem("elec_app_session_token")||localStorage.getItem("elec_app_auth_token")||localStorage.getItem("elec_tech_session_token")||"").trim();await fetch(p,{method:"POST",headers:{"Content-Type":"text/plain;charset=utf-8"},body:JSON.stringify({authUser:f,authToken:l,sessionToken:l,action:"patchDelta",group:s,_pmDirectShardSync:!0,forceSheetWrite:!0,upsertedJobs:[],removedJobKeys:[],techLocDelta:{id:"TECH_LOC_REGISTRY",jobType:"tech_loc",dateTimeSaved:"TECH_LOC_REGISTRY",techLocations:{[o]:m},_keepBackups:!0,_keepPins:!0,_keepDelPins:!0,_keepAuditLogs:!0,updatedAt:a}})})}catch{}}function jt(t,e){const s=!t||t==="__ADMIN_ALL__"?"กฟส.บึง":t,o=st({...e,updatedAt:new Date().toISOString()}),a=Lt();a[s]=o;try{localStorage.setItem(lt,JSON.stringify(a))}catch{}ee(s,o).catch(()=>{});try{wt?.postMessage({type:"DUTY_ROSTER_UPDATED",branch:s,ts:Date.now()})}catch{}}function K(){const t=nt(),e=(document.getElementById("reportDate")?.value||"").trim(),s=(document.getElementById("shift")?.value||"").trim(),o=R(e)||t.dateIso,a=M[s]?s:pt(s)||t.shift;return{dateIso:o,shift:a}}function se(t){if(!M[t])return;const e=document.getElementById("shift");e&&String(e.value).trim()!==t&&(e.value=t,e.dispatchEvent(new Event("input",{bubbles:!0})),e.dispatchEvent(new Event("change",{bubbles:!0}))),E()}function oe(t){const e=String(t||"").trim();if(!e)return;const s=document.getElementById("workerName");s&&(s.value=e,s.dispatchEvent(new Event("input",{bubbles:!0})),s.dispatchEvent(new Event("change",{bubbles:!0})),s.classList.remove("scada-filled-flash"),s.offsetWidth,s.classList.add("scada-filled-flash"),k(`ใส่ชื่อผู้ปฏิบัติงาน: ${e}`))}function Ut(){if(document.getElementById("peaDutyRosterStyles"))return;const t=document.createElement("style");t.id="peaDutyRosterStyles",t.textContent=`
            .pea-duty-tabular { font-variant-numeric: tabular-nums; }
            body.role-viewer-readonly .duty-edit-only { display: none !important; }

            /* Colorful PEA Smart Grid Duty Roster Card */
            .pea-duty-card {
                background: linear-gradient(180deg, #f5f8ff 0%, #ffffff 52%, #f8fafc 100%);
                border: 1.5px solid #c7d2fe;
                border-radius: 1rem;
                box-shadow: 0 10px 26px -10px rgba(37, 99, 235, 0.2), 0 2px 6px -1px rgba(30, 58, 138, 0.06);
                overflow: hidden;
            }
            .pea-duty-header {
                background: linear-gradient(135deg, #4c1d95 0%, #3730a3 36%, #1d4ed8 74%, #0284c7 100%);
                border-bottom: 1px solid rgba(253, 224, 71, 0.35);
                color: #ffffff;
            }
            .pea-duty-emblem {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                width: 1.65rem;
                height: 1.65rem;
                border-radius: 9999px;
                background: rgba(15, 23, 42, 0.45);
                border: 1px solid rgba(253, 224, 71, 0.72);
                box-shadow: 0 2px 6px rgba(15, 23, 42, 0.25);
                flex-shrink: 0;
            }
            .pea-duty-hdr-btn-ai {
                background: linear-gradient(135deg, #fde047 0%, #f59e0b 100%);
                color: #1e1b4b;
                border: 1px solid #fef08a;
                box-shadow: 0 2px 8px rgba(245, 158, 11, 0.32);
                transition: transform 0.15s ease, filter 0.15s ease;
            }
            .pea-duty-hdr-btn-ai:hover {
                filter: brightness(1.05);
                transform: translateY(-0.5px);
            }
            .pea-duty-hdr-btn-edit {
                background: rgba(255, 255, 255, 0.18);
                color: #ffffff;
                border: 1px solid rgba(191, 219, 254, 0.55);
                transition: background-color 0.15s ease;
            }
            .pea-duty-hdr-btn-edit:hover {
                background: rgba(255, 255, 255, 0.28);
            }
            .pea-duty-hdr-btn-month {
                background: linear-gradient(135deg, rgba(16, 185, 129, 0.34) 0%, rgba(13, 148, 136, 0.42) 100%);
                color: #ecfdf5;
                border: 1px solid rgba(110, 231, 183, 0.58);
                transition: filter 0.15s ease, background-color 0.15s ease;
            }
            .pea-duty-hdr-btn-month:hover {
                filter: brightness(1.08);
            }

            /* 3-Shift Time-of-Day Segmented Selector */
            .pea-duty-shift-track {
                background: linear-gradient(90deg, #eef2ff 0%, #fffbeb 50%, #f5f3ff 100%);
                border: 1px solid #c7d2fe;
                border-radius: 0.85rem;
                padding: 0.275rem;
            }
            .pea-duty-shift-tab {
                border-radius: 0.65rem;
                border: 1px solid transparent;
                color: #334155;
                transition: background-color 0.16s ease, color 0.16s ease, transform 0.16s ease;
            }
            .pea-duty-shift-tab[data-shift="1"]:not([data-active="true"]):hover {
                background: rgba(219, 234, 254, 0.8);
                color: #1e3a8a;
            }
            .pea-duty-shift-tab[data-shift="2"]:not([data-active="true"]):hover {
                background: rgba(254, 243, 199, 0.88);
                color: #92400e;
            }
            .pea-duty-shift-tab[data-shift="3"]:not([data-active="true"]):hover {
                background: rgba(237, 233, 254, 0.88);
                color: #5b21b6;
            }
            .pea-duty-shift-tab[data-shift="1"][data-active="true"] {
                background: linear-gradient(135deg, #2563eb 0%, #4338ca 100%);
                color: #ffffff;
                border-color: rgba(191, 219, 254, 0.45);
                box-shadow: 0 3px 10px rgba(37, 99, 235, 0.3);
            }
            .pea-duty-shift-tab[data-shift="2"][data-active="true"] {
                background: linear-gradient(135deg, #ea580c 0%, #c2410c 100%);
                color: #ffffff;
                border-color: rgba(253, 186, 116, 0.45);
                box-shadow: 0 3px 10px rgba(234, 88, 12, 0.3);
            }
            .pea-duty-shift-tab[data-shift="3"][data-active="true"] {
                background: linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%);
                color: #ffffff;
                border-color: rgba(221, 214, 254, 0.45);
                box-shadow: 0 3px 10px rgba(109, 40, 217, 0.3);
            }
            .pea-duty-shift-has-tag {
                color: #047857;
                font-weight: 700;
            }
            .pea-duty-shift-tab[data-active="true"] .pea-duty-shift-has-tag {
                color: #fef08a;
            }
            .pea-duty-shift-time {
                color: #64748b;
            }
            .pea-duty-shift-tab[data-active="true"] .pea-duty-shift-time {
                color: rgba(255, 255, 255, 0.9);
            }

            /* 3 Color-Coded Role Panels (E/O = Royal Blue, Repair = Warm Amber, Supervisor = Royal Violet) */
            #peaDutyRosterCard .duty-role-grid {
                display: grid;
                grid-template-columns: 1fr;
                gap: 0.625rem;
            }
            @media (min-width: 640px) {
                #peaDutyRosterCard .duty-role-grid {
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                }
            }
            .pea-duty-role-panel {
                border-radius: 0.85rem;
                padding: 0.7rem;
            }
            .pea-duty-role-eo {
                background: linear-gradient(180deg, #eff6ff 0%, #f8fbff 100%);
                border: 1.5px solid #93c5fd;
            }
            .pea-duty-role-eo .pea-duty-role-title { color: #1e40af; }
            .pea-duty-staff-btn-eo {
                background: #ffffff;
                border: 1px solid #93c5fd;
                color: #1e3a8a;
                box-shadow: 0 1px 2px rgba(37, 99, 235, 0.06);
                transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
            }
            .pea-duty-staff-btn-eo:hover {
                background: #dbeafe;
                border-color: #2563eb;
                color: #1d4ed8;
            }

            .pea-duty-role-repair {
                background: linear-gradient(180deg, #fffbeb 0%, #fffdf7 100%);
                border: 1.5px solid #fcd34d;
            }
            .pea-duty-role-repair .pea-duty-role-title { color: #92400e; }
            .pea-duty-staff-btn-repair {
                background: #ffffff;
                border: 1px solid #fbbf24;
                color: #78350f;
                box-shadow: 0 1px 2px rgba(217, 119, 6, 0.07);
                transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
            }
            .pea-duty-staff-btn-repair:hover {
                background: #fef3c7;
                border-color: #d97706;
                color: #92400e;
            }
            .pea-duty-combine-btn {
                background: rgba(245, 158, 11, 0.14);
                border: 1px dashed #d97706;
                color: #92400e;
                border-radius: 0.5rem;
                padding: 0.35rem 0.6rem;
                transition: background-color 0.15s ease, border-color 0.15s ease;
            }
            .pea-duty-combine-btn:hover {
                background: #fef3c7;
                border-style: solid;
                color: #78350f;
            }

            .pea-duty-role-sup {
                background: linear-gradient(180deg, #f5f3ff 0%, #fcfaff 100%);
                border: 1.5px solid #c4b5fd;
            }
            .pea-duty-role-sup .pea-duty-role-title { color: #5b21b6; }
            .pea-duty-staff-btn-sup {
                background: #ffffff;
                border: 1px solid #c4b5fd;
                color: #4c1d95;
                box-shadow: 0 1px 2px rgba(124, 58, 237, 0.07);
                transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
            }
            .pea-duty-staff-btn-sup:hover {
                background: #ede9fe;
                border-color: #7c3aed;
                color: #5b21b6;
            }

            /* Status Strip & Action Buttons */
            .pea-duty-status-strip {
                background: linear-gradient(90deg, #f0f9ff 0%, #ecfdf5 100%);
                border: 1px solid #bae6fd;
                border-radius: 0.7rem;
                padding: 0.45rem 0.7rem;
            }
            .pea-duty-status-hint { color: #0369a1; }
            .pea-duty-status-comms { color: #047857; }
            .pea-duty-btn-copy {
                background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
                color: #ffffff;
                border: 1px solid rgba(191, 219, 254, 0.35);
                box-shadow: 0 3px 10px rgba(37, 99, 235, 0.24);
                transition: filter 0.15s ease, transform 0.15s ease;
            }
            .pea-duty-btn-copy:hover { filter: brightness(1.07); transform: translateY(-0.5px); }
            .pea-duty-btn-line {
                background: linear-gradient(135deg, #16a34a 0%, #009900 100%);
                color: #ffffff;
                border: 1px solid rgba(134, 239, 172, 0.35);
                box-shadow: 0 3px 10px rgba(0, 153, 0, 0.25);
                transition: filter 0.15s ease, transform 0.15s ease;
            }
            .pea-duty-btn-line:hover { filter: brightness(1.07); transform: translateY(-0.5px); }
            .pea-duty-btn-preview {
                background: #eef2ff;
                color: #3730a3;
                border: 1px solid #c7d2fe;
                transition: background-color 0.15s ease, color 0.15s ease;
            }
            .pea-duty-btn-preview:hover {
                background: #e0e7ff;
                color: #312e81;
            }
            .pea-duty-preview-box {
                background: linear-gradient(180deg, #fffbeb 0%, #fefce8 100%);
                border: 1.5px solid #fde68a;
                border-radius: 0.8rem;
            }
            .pea-duty-empty-box {
                background: linear-gradient(180deg, #eff6ff 0%, #f8fafc 100%);
                border: 1.5px dashed #93c5fd;
                border-radius: 0.85rem;
            }

            /* Modal Matching Accents */
            #peaDutyRosterModal .duty-modal-shifts-grid {
                display: grid;
                grid-template-columns: 1fr;
                gap: 0.875rem;
            }
            @media (min-width: 960px) {
                #peaDutyRosterModal .duty-modal-shifts-grid {
                    grid-template-columns: repeat(3, minmax(0, 1fr));
                }
            }
            .pea-duty-modal-tab-active {
                background: linear-gradient(135deg, #4338ca 0%, #1d4ed8 100%);
                color: #ffffff;
                box-shadow: 0 2px 8px rgba(37, 99, 235, 0.26);
            }
            .pea-duty-modal-shift-1 { border-color: #93c5fd; background: linear-gradient(180deg, #eff6ff 0%, #ffffff 36%); }
            .pea-duty-modal-shift-2 { border-color: #fcd34d; background: linear-gradient(180deg, #fffbeb 0%, #ffffff 36%); }
            .pea-duty-modal-shift-3 { border-color: #c4b5fd; background: linear-gradient(180deg, #f5f3ff 0%, #ffffff 36%); }
            .pea-duty-modal-shift-title-1 { color: #1e40af; }
            .pea-duty-modal-shift-title-2 { color: #92400e; }
            .pea-duty-modal-shift-title-3 { color: #5b21b6; }
        `,document.head.appendChild(t)}function E(){const t=document.getElementById("peaDutyRosterCard");if(!t)return;Ut();const e=J(),{dateIso:s,shift:o}=K(),a=M[o]||M[2],r=Z(),n=r.days[s]||O(),i=n[o]||F(o),d=L(i),m=P(s),p=$t(s),f=it({dateIso:s,shift:o,eoNames:i.eoNames,repairNames:i.repairNames,supervisorNames:i.supervisorNames,phoneStatus:r.phoneStatus,radioStatus:r.radioStatus}),l=(h,g,w,S)=>{if(!Array.isArray(h)||h.length===0)return`<span class="text-xs text-slate-500">${v(g)}</span>`;const U=h.map(N=>`<button type="button" onclick="window.__peaDutyFillWorkerDecode('${encodeURIComponent(N)}')" title="แตะเพื่อใส่ชื่อในช่องผู้ปฏิบัติงาน" class="w-full text-left text-xs font-bold ${S} rounded-lg px-2.5 py-1.5 break-words leading-snug">👷‍♂️ ${v(N)}</button>`).join(""),A=w&&h.length>1?`<button type="button" onclick="window.__peaDutyFillWorkerDecode('${encodeURIComponent(h.join(" / "))}')" class="pea-duty-combine-btn w-full text-[11px] font-bold text-center mt-0.5 leading-snug">+ ใส่ชื่อคู่สายทุกคนลงฟอร์ม</button>`:"";return`<div class="flex flex-col gap-1.5 items-stretch">${U}${A}</div>`},u=["1","2","3"].map(h=>{const g=M[h],w=h===o,S=L(n[h]);return`
                    <button
                        type="button"
                        data-shift="${h}"
                        data-active="${w?"true":"false"}"
                        onclick="window.selectPeaDutyRosterShift('${h}')"
                        aria-pressed="${w?"true":"false"}"
                        class="pea-duty-shift-tab min-w-0 px-2 py-2 pea-duty-tabular flex flex-col items-center justify-center text-center leading-tight"
                    >
                        <span class="text-xs font-bold whitespace-nowrap">${v(g.label)}${S?' <span class="pea-duty-shift-has-tag">· มีเวร</span>':""}</span>
                        <span class="pea-duty-shift-time text-[10px] font-medium whitespace-nowrap mt-0.5">${v(g.shortRange)} น.</span>
                    </button>
                `}).join(""),b=s.slice(0,7),[c,y]=b.split("-").map(Number),x=new Date(Date.UTC(c||2026,y||12,0)).getUTCDate(),D=Object.keys(r.days).filter(h=>h.startsWith(b+"-")).length;t.innerHTML=`
            <section aria-label="ตารางเวรแก้กระแสไฟฟ้าขัดข้อง" class="pea-duty-card">
                <div class="pea-duty-header px-3.5 py-3 flex flex-wrap items-center justify-between gap-2.5">
                    <div class="min-w-0">
                        <h3 class="text-sm font-bold text-white flex items-center gap-2 leading-snug">
                            <span class="pea-duty-emblem" aria-hidden="true">
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" class="w-3.5 h-3.5"><path d="M19 3L8 17h7l-2 12 11-14h-7z" fill="#fde047"/></svg>
                            </span>
                            <span class="truncate">ตารางเวรแก้กระแสไฟฟ้าขัดข้อง</span>
                        </h3>
                        <div class="text-[11px] text-blue-100 pea-duty-tabular flex items-center gap-1.5 flex-wrap mt-1">
                            <span class="font-semibold text-white">${v(e)}</span>
                            <span aria-hidden="true">·</span>
                            <span>วันที่ ${v(m)} (${v(p)})</span>
                            <span aria-hidden="true">·</span>
                            <span class="text-amber-300 font-bold">${v(a.label)} เวลา ${v(a.timeRange)}</span>
                        </div>
                    </div>
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <button
                            type="button"
                            onclick="window.openPeaDutyRosterModal('import')"
                            class="duty-edit-only pea-duty-hdr-btn-ai px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0"
                        >
                            📄 นำเข้า PDF / Excel (AI)
                        </button>
                        <button
                            type="button"
                            onclick="window.openPeaDutyRosterModal('daily')"
                            class="duty-edit-only pea-duty-hdr-btn-edit px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
                        >
                            ✏️ แก้ไขรายชื่อเวร
                        </button>
                        <button
                            type="button"
                            onclick="window.openPeaDutyRosterModal('monthly')"
                            class="pea-duty-hdr-btn-month px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 pea-duty-tabular"
                        >
                            📅 ดูทั้งเดือน${D>0?` (${D}/${x} วัน)`:""}
                        </button>
                    </div>
                </div>

                <div class="p-3 space-y-3">
                    <div class="pea-duty-shift-track grid grid-cols-3 gap-1" role="group" aria-label="เลือกกะปฏิบัติงาน">
                        ${u}
                    </div>

                    ${d?`
                        <div class="duty-role-grid">
                            <div class="pea-duty-role-panel pea-duty-role-eo space-y-2">
                                <div class="pea-duty-role-title text-xs font-bold">⚡ พนักงาน E/O ${v(a.label)}</div>
                                ${l(i.eoNames,"ยังไม่ได้ระบุรายชื่อ",!1,"pea-duty-staff-btn-eo")}
                            </div>
                            <div class="pea-duty-role-panel pea-duty-role-repair space-y-2">
                                <div class="pea-duty-role-title text-xs font-bold">⚡ พนักงานซ่อมไฟ ${v(a.label)}</div>
                                ${l(i.repairNames,"ยังไม่ได้ระบุรายชื่อ",!0,"pea-duty-staff-btn-repair")}
                            </div>
                            <div class="pea-duty-role-panel pea-duty-role-sup space-y-2">
                                <div class="pea-duty-role-title text-xs font-bold">⚡ ชชง.</div>
                                ${l(i.supervisorNames,"ยังไม่ได้ระบุรายชื่อ",!1,"pea-duty-staff-btn-sup")}
                            </div>
                        </div>
                        <div class="pea-duty-status-strip text-[11px] flex items-center justify-between gap-2 flex-wrap">
                            <span class="pea-duty-status-hint font-semibold">แตะที่ชื่อพนักงานเวรเพื่อกรอกลงช่อง "ผู้ปฏิบัติงาน" อัตโนมัติ</span>
                            <span class="pea-duty-status-comms pea-duty-tabular font-semibold">☎️ ${v(r.phoneStatus)} · 📻 ${v(r.radioStatus)}</span>
                        </div>
                    `:`
                        <div class="pea-duty-empty-box p-4 text-center space-y-2.5">
                            <div class="text-xs font-bold text-blue-900 pea-duty-tabular">
                                ยังไม่มีรายชื่อเวรของวันที่ ${v(m)} (${v(a.label)} · เวลา ${v(a.timeRange)})
                            </div>
                            <p class="text-[11px] text-slate-600">
                                อัปโหลดไฟล์ตารางเวร PDF หรือ Excel ให้ AI อ่านรายชื่อทั้งเดือนอัตโนมัติ หรือกดกรอกรายชื่อกะนี้ด้วยตนเอง
                            </p>
                            <div class="duty-edit-only flex flex-wrap items-center justify-center gap-2 pt-0.5">
                                <button
                                    type="button"
                                    onclick="window.openPeaDutyRosterModal('import')"
                                    class="pea-duty-btn-copy px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0"
                                >
                                    📄 อัปโหลดไฟล์ PDF / Excel ให้ AI อ่าน
                                </button>
                                <button
                                    type="button"
                                    onclick="window.openPeaDutyRosterModal('daily')"
                                    class="pea-duty-btn-preview px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0"
                                >
                                    ✏️ กรอก / แก้ไขรายชื่อกะนี้
                                </button>
                            </div>
                        </div>
                    `}

                    <div class="pt-1 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-1.5">
                            <button
                                type="button"
                                id="btnCopyDutyRosterLine"
                                onclick="window.copyCurrentPeaDutyRosterLine()"
                                class="pea-duty-btn-copy px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0"
                            >
                                📋 คัดลอกรายงานเวร
                            </button>
                            <button
                                type="button"
                                id="btnSendDutyRosterLine"
                                onclick="window.sendCurrentPeaDutyRosterToLine()"
                                class="pea-duty-btn-line px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap shrink-0"
                            >
                                💬 ส่งรายงานเข้า LINE
                            </button>
                        </div>
                        <button
                            type="button"
                            onclick="window.togglePeaDutyRosterPreview()"
                            aria-expanded="${ft?"true":"false"}"
                            class="pea-duty-btn-preview px-2.5 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0"
                        >
                            ${ft?"ซ่อนตัวอย่างรายงาน LINE":"ดูตัวอย่างรายงาน LINE"}
                        </button>
                    </div>

                    ${ft?`
                        <div class="pea-duty-preview-box p-3">
                            <pre id="peaDutyRosterLinePreviewBox" class="text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed pea-duty-tabular">${v(f)}</pre>
                        </div>
                    `:""}
                </div>
            </section>
        `}function ae(){const{dateIso:t,shift:e}=K(),s=Z(),a=(s.days[t]||O())[e]||F(e),r=it({dateIso:t,shift:e,eoNames:a.eoNames,repairNames:a.repairNames,supervisorNames:a.supervisorNames,phoneStatus:s.phoneStatus,radioStatus:s.radioStatus});Mt(r,`คัดลอกรายงานเวร ${M[e]?.label||""} (${P(t)}) สำเร็จ`)}function re(){const{dateIso:t,shift:e}=K(),s=Z(),a=(s.days[t]||O())[e]||F(e),r=it({dateIso:t,shift:e,eoNames:a.eoNames,repairNames:a.repairNames,supervisorNames:a.supervisorNames,phoneStatus:s.phoneStatus,radioStatus:s.radioStatus});Qt(r)}function ne(){let t=document.getElementById("peaDutyRosterModal");return t||(t=document.createElement("div"),t.id="peaDutyRosterModal",t.className="hidden fixed inset-0 z-[1350] bg-slate-950/75 flex items-center justify-center p-2 sm:p-4",t.setAttribute("role","dialog"),t.setAttribute("aria-modal","true"),t.setAttribute("aria-labelledby","peaDutyRosterModalTitle"),t.addEventListener("click",e=>{e.target===t&&Bt()}),document.body.appendChild(t),t)}function ie(t,e){Ut();const s=ne(),o=K();C=R(e)||o.dateIso,I=C.slice(0,7),j=["daily","import","monthly"].includes(t)?t:"daily",ot()&&j==="import"&&(j="monthly"),s.classList.remove("hidden"),T()}function Bt(){const t=document.getElementById("peaDutyRosterModal");t&&t.classList.add("hidden")}function de(t){["daily","import","monthly"].includes(t)&&(j=t,T())}function le(t){const s=(C||K().dateIso).match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!s)return;const o=new Date(Date.UTC(Number(s[1]),Number(s[2])-1,Number(s[3])));o.setUTCDate(o.getUTCDate()+t);const a=o.getUTCFullYear(),r=String(o.getUTCMonth()+1).padStart(2,"0"),n=String(o.getUTCDate()).padStart(2,"0");C=`${a}-${r}-${n}`,I=`${a}-${r}`,T()}function ce(){if(ot())return;const t=String(C||"").match(/^(\d{4})-(\d{2})-(\d{2})$/);if(!t)return;const e=new Date(Date.UTC(Number(t[1]),Number(t[2])-1,Number(t[3])-1)),s=`${e.getUTCFullYear()}-${String(e.getUTCMonth()+1).padStart(2,"0")}-${String(e.getUTCDate()).padStart(2,"0")}`,a=Z().days[s];if(!a){k(`ไม่พบข้อมูลเวรของวันก่อนหน้า (${P(s)})`);return}["1","2","3"].forEach(r=>{const n=document.getElementById(`dutyEditEo_${r}`),i=document.getElementById(`dutyEditRepair_${r}`),d=document.getElementById(`dutyEditSup_${r}`);n&&(n.value=(a[r]?.eoNames||[]).join(`
`)),i&&(i.value=(a[r]?.repairNames||[]).join(`
`)),d&&(d.value=(a[r]?.supervisorNames||[]).join(`
`))}),_t(),k(`คัดลอกรายชื่อจากวันที่ ${P(s)} มาใส่ในฟอร์มแล้ว กดบันทึกเพื่อยืนยัน`)}function ue(t){const e=document.getElementById(`dutyEditSup_${t}`);if(!e)return;const s=e.value.trim();if(!s){k("กรุณาพิมพ์ชื่อ ชชง. ก่อนกดคัดลอกไปทุกกะ");return}["1","2","3"].forEach(o=>{const a=document.getElementById(`dutyEditSup_${o}`);a&&(a.value=s)}),_t(),k("ใช้ชื่อ ชชง. เดียวกันครบทั้ง 3 กะแล้ว")}function pe(){if(ot()){k("บัญชีผู้สำรวจข้อมูลไม่สามารถแก้ไขตารางเวรได้");return}const t=document.getElementById("dutyModalDateInput")?.value||C,e=R(t);if(!e){k("กรุณาเลือกวันที่ให้ถูกต้อง");return}const s=J(),o=Z(),a=O();["1","2","3"].forEach(d=>{a[d]={shift:d,eoNames:$(document.getElementById(`dutyEditEo_${d}`)?.value||""),repairNames:$(document.getElementById(`dutyEditRepair_${d}`)?.value||""),supervisorNames:$(document.getElementById(`dutyEditSup_${d}`)?.value||"")}});const r=(document.getElementById("dutyEditPhoneStatus")?.value||"").trim()||z,n=(document.getElementById("dutyEditRadioStatus")?.value||"").trim()||V,i={...o.days};["1","2","3"].some(d=>L(a[d]))?i[e]=a:delete i[e],jt(s,{phoneStatus:r,radioStatus:n,days:i}),C=e,E(),T(),k(`บันทึกตารางเวรวันที่ ${P(e)} เรียบร้อยแล้ว`)}function _t(){const t=document.getElementById("dutyModalDailyLinePreview");if(!t)return;const s=K().shift||"2",o=$(document.getElementById(`dutyEditEo_${s}`)?.value||""),a=$(document.getElementById(`dutyEditRepair_${s}`)?.value||""),r=$(document.getElementById(`dutyEditSup_${s}`)?.value||""),n=(document.getElementById("dutyEditPhoneStatus")?.value||"").trim()||z,i=(document.getElementById("dutyEditRadioStatus")?.value||"").trim()||V;t.textContent=it({dateIso:C,shift:s,eoNames:o,repairNames:a,supervisorNames:r,phoneStatus:n,radioStatus:i})}function fe(t){return new Promise((e,s)=>{const o=new FileReader;o.onload=()=>e(String(o.result||"")),o.onerror=()=>s(new Error("ไม่สามารถอ่านไฟล์ที่เลือกได้")),o.readAsDataURL(t)})}function Ft(t){return new Promise((e,s)=>{const o=new FileReader;o.onload=()=>e(o.result),o.onerror=()=>s(new Error("ไม่สามารถอ่านไฟล์ Excel ได้")),o.readAsArrayBuffer(t)})}function me(t){return new Promise((e,s)=>{const o=new FileReader;o.onload=()=>e(String(o.result||"")),o.onerror=()=>s(new Error("ไม่สามารถอ่านไฟล์ข้อความได้")),o.readAsText(t,"utf-8")})}let mt=null;function ye(){return typeof window.pdfjsLib<"u"?Promise.resolve(window.pdfjsLib):mt||(mt=new Promise((t,e)=>{const s=document.createElement("script");s.src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",s.async=!0,s.onload=()=>{window.pdfjsLib&&window.pdfjsLib.GlobalWorkerOptions&&(window.pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js"),t(window.pdfjsLib)},s.onerror=()=>{mt=null,e(new Error("ไม่สามารถโหลดตัวอ่าน PDF ออฟไลน์ได้"))},document.head.appendChild(s)}),mt)}async function be(t){try{const e=await ye();if(!e)return null;const s=await Ft(t),o=await e.getDocument({data:s}).promise,a=[],r=Math.min(o.numPages,12);for(let n=1;n<=r;n++){const d=await(await o.getPage(n)).getTextContent(),m=[];for(const p of d.items||[]){const f=String(p?.str||"");if(!f.trim()||!Array.isArray(p.transform))continue;const l=Number(p.transform[4])||0,u=Number(p.transform[5])||0;let b=null;for(let c=0;c<m.length;c++)if(Math.abs(m[c].y-u)<=4){b=m[c];break}b||(b={y:u,segs:[]},m.push(b)),b.segs.push({x:l,width:Number(p.width)||f.trim().length*4.5,str:f.trim()})}m.sort((p,f)=>f.y-p.y);for(const p of m){const f=p.segs.sort((c,y)=>c.x-y.x),l=[];let u="",b=null;for(const c of f){const y=b!==null?c.x-b:0;b!==null&&y>14?(l.push(u.trim()),u=c.str):b!==null&&y>3.5?u=u?`${u} ${c.str}`:c.str:u=u?`${u}${c.str}`:c.str,b=c.x+Math.max(c.width,3)}u.trim()&&l.push(u.trim()),l.length>0&&a.push(l)}}return a.length>=3?a:null}catch{return null}}let vt=null;async function he(){if(typeof window.XLSX<"u")return window.XLSX;if(typeof window.ensureXlsxLoaded=="function"){try{await window.ensureXlsxLoaded()}catch{}if(typeof window.XLSX<"u")return window.XLSX}return vt||(vt=new Promise((t,e)=>{const s=document.createElement("script");s.src="https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js",s.async=!0,s.onload=()=>t(window.XLSX),s.onerror=()=>{vt=null,e(new Error("ไม่สามารถโหลดไลบรารีอ่านไฟล์ Excel ได้ กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่"))},document.head.appendChild(s)})),vt}async function ge(t,e){if(String(t.name||"").toLowerCase().endsWith(".csv")){const m=await me(t),p=It(m);return{spreadsheetText:m.slice(0,25e4),allSheetRows:[p]}}if(await he(),typeof window.XLSX>"u")throw new Error("กำลังโหลดไลบรารีอ่านไฟล์ Excel กรุณาลองกดอ่านไฟล์อีกครั้ง");const o=await Ft(t),a=window.XLSX.read(o,{type:"array",cellDates:!0}),r=[],n=[],i=m=>{const p=String(m??"");return/[",\r\n]/.test(p)?`"${p.replace(/"/g,'""')}"`:p};for(const m of a.SheetNames.slice(0,6)){const p=a.Sheets[m];if(!p)continue;const f=window.XLSX.utils.sheet_to_json(p,{header:1,defval:"",blankrows:!1});if(!Array.isArray(f)||!f.length)continue;const l=f.map(b=>Array.isArray(b)?b.map(c=>c instanceof Date?R(c,e)||"":c):[]);n.push(l);const u=l.filter(b=>b.some(c=>String(c??"").trim()!=="")).map(b=>b.map(i).join(",")).join(`
`);u.trim()&&r.push(`--- ชีต: ${m} ---
${u.trim()}`)}const d=r.join(`

`).slice(0,25e4);if(!d.trim())throw new Error("ไม่พบข้อมูลตารางในไฟล์ Excel ที่เลือก");return{spreadsheetText:d,allSheetRows:n}}function Ot(t,e){if(!t||typeof t!="object")return null;const s=p=>{const f=String(p||"").trim().match(/^(\d{4})-(\d{1,2})$/);if(!f)return"";const l=et(Number(f[1]),Number(String(e||"2026-12").slice(0,4))||2026),u=Number(f[2]);return u>=1&&u<=12?`${l}-${String(u).padStart(2,"0")}`:""},o=s(t.targetYearMonth)||s(t.detectedYearMonth)||(t.detectedMonthLabel?Dt(t.detectedMonthLabel,e):e),a=Array.isArray(t.days)?t.days:[],r=new Map;for(const p of a){if(!p||typeof p!="object")continue;const f=R(p.dateIso||p.date||p.day,o);if(!f)continue;r.has(f)||r.set(f,O());const l=r.get(f),u=$(p.daySupervisorNames||p.supervisorNames||[]),b=Array.isArray(p.shifts)?p.shifts:[];for(const c of b){const y=pt(c?.shift);if(!y)continue;let x=$(c.eoNames),D=$(c.repairNames),h=$(c.supervisorNames);if(!x.length&&!h.length&&D.length>=3){const g=bt(D);x=g.eoNames,D=g.repairNames,h=g.supervisorNames}else if(!D.length&&!h.length&&x.length>=3){const g=bt(x);x=g.eoNames,D=g.repairNames,h=g.supervisorNames}l[y].eoNames=$([...l[y].eoNames,...x]),l[y].repairNames=$([...l[y].repairNames,...D]),l[y].supervisorNames=$([...l[y].supervisorNames,...h])}u.length&&["1","2","3"].forEach(c=>{l[c].supervisorNames.length||(l[c].supervisorNames=[...u])})}const n=Array.from(r.keys()).sort();let i=0;const d=[];for(const p of n){const f=r.get(p),l=["1","2","3"].map(u=>f[u]);l.some(L)&&(l.forEach(u=>{L(u)&&i++}),d.push({dateIso:p,shifts:l}))}if(!d.length)return null;const m=d[0].dateIso.slice(0,7);return{detectedMonthLabel:String(t.detectedMonthLabel||m),targetYearMonth:m,totalDays:d.length,totalAssignedShifts:i,days:d,notes:String(t.notes||`อ่านตารางเวรครบทั้งเดือน ${d.length} วัน (${i} กะ)`)}}async function xe(t,e,s){const[o,a]=String(e||"2026-12").split("-"),r=(Number(o)||2026)+543,n='คุณคือผู้เชี่ยวชาญการอ่านเอกสารตารางเวรแก้กระแสไฟฟ้าขัดข้องประจำเดือนของการไฟฟ้าส่วนภูมิภาค (กฟภ. / PEA) สกัดรายชื่อผู้ปฏิบัติงานครบทั้งเดือนทุกวัน (ตั้งแต่วันที่ 1 ถึงวันสิ้นเดือน ห้ามข้ามวัน) และครบทั้ง 3 กะ: กะ "1" (00.30-08.30 น.), กะ "2" (08.30-16.30 น.), กะ "3" (16.30-00.30 น.). หากในช่องกะเขียนรายชื่อรวมคั่นด้วยลูกน้ำ (,) เช่น 4 หรือ 5 คน ให้แยก คนแรกสุด = eoNames, คนกลางทั้งหมด = repairNames, และคนสุดท้าย = supervisorNames (รักษาตัวย่อนามสกุลที่มีจุด เช่น "ภาณุวัฒน์ ค." / "ภาณุวัฒน์ ห." ตามต้นฉบับ) และข้ามแถวรวมชั่วโมงได้ค่าตอบแทนท้ายตาราง.',i=`โปรดอ่านตารางเวรแก้กระแสไฟฟ้าขัดข้องนี้และสกัดข้อมูลครบทั้งเดือนทุกวัน (วันที่ 1 ถึงวันสิ้นเดือน ครบทั้ง 3 กะ) ออกมาเป็น JSON:
- หน่วยงาน: ${t.branchGroup||"กฟส.บึง"}
- ชื่อไฟล์: ${t.fileName||"duty-roster"}
- เดือน/ปีอ้างอิงเริ่มต้น (หากในหัวเอกสารระบุเดือน/ปี พ.ศ. ไว้ชัดเจน ให้ยึดตามหัวเอกสารเป็นหลักและแปลง พ.ศ. เป็น ค.ศ.): ${e} (เดือน ${Number(a)||12} พ.ศ. ${r})`;let d=[];if(typeof t.spreadsheetText=="string"&&t.spreadsheetText.trim())d=[{text:`${i}

=== ข้อมูลจากตารางเวร ===
${t.spreadsheetText.trim()}`}];else{const f=String(t.fileBase64||"").replace(/^data:[a-z0-9.+/-]+;base64,/i,"").replace(/\s+/g,"");d=[{inlineData:{mimeType:t.mimeType||"application/pdf",data:f}},{text:i}]}const m={type:"OBJECT",properties:{detectedMonthLabel:{type:"STRING"},detectedYearMonth:{type:"STRING"},notes:{type:"STRING"},days:{type:"ARRAY",items:{type:"OBJECT",properties:{dateIso:{type:"STRING"},daySupervisorNames:{type:"ARRAY",items:{type:"STRING"}},shifts:{type:"ARRAY",items:{type:"OBJECT",properties:{shift:{type:"STRING"},eoNames:{type:"ARRAY",items:{type:"STRING"}},repairNames:{type:"ARRAY",items:{type:"STRING"}},supervisorNames:{type:"ARRAY",items:{type:"STRING"}}},required:["shift","eoNames","repairNames","supervisorNames"]}}},required:["dateIso","shifts"]}}},required:["detectedMonthLabel","detectedYearMonth","notes","days"]};let p=null;for(const f of Jt){const l={responseMimeType:"application/json",responseSchema:m},u={...l,thinkingConfig:{thinkingLevel:"LOW"}};for(const b of[u,l]){const c=typeof AbortController<"u"?new AbortController:null,y=c?setTimeout(()=>c.abort(),36e3):null;try{const x=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${f}:generateContent`,{method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":s},body:JSON.stringify({systemInstruction:{parts:[{text:n}]},contents:[{parts:d}],generationConfig:b}),signal:c?c.signal:void 0}),D=await x.json().catch(()=>null);if(x.ok&&D){const w=(D?.candidates?.[0]?.content?.parts||[]).filter(S=>!S?.thought&&typeof S?.text=="string").map(S=>S.text).join(`
`).trim();if(w)return JSON.parse(w)}const h=String(D?.error?.message||`HTTP ${x.status}`);if(x.status===401||/API_KEY_INVALID|API key not valid|key expired|UNAUTHENTICATED|API_KEY_HTTP_REFERRER_BLOCKED|Requests from referer/i.test(h))throw new Error("คีย์ AI ประจำกลุ่มไม่ถูกต้อง ถูกจำกัดสิทธิ์โดเมน หรือหมดอายุ กรุณาตรวจสอบคีย์ในระบบผู้ช่วยเสียงสด/แผนงาน PM");if(x.status===400&&b===u)continue;p=new Error(h);break}catch(x){if(/คีย์ AI ประจำกลุ่มไม่ถูกต้อง/.test(String(x?.message||"")))throw x;p=x;break}finally{y&&clearTimeout(y)}}}throw p||new Error("ไม่สามารถเชื่อมต่อบริการ AI อ่านตารางเวรได้ในขณะนี้")}async function we(t){if(W||ot())return;const e=t?.files?.[0];if(!e)return;const s=document.getElementById("dutyImportMonthSelect")?.value||I.slice(5,7),o=Number(document.getElementById("dutyImportYearBeSelect")?.value||Number(I.slice(0,4))+543),r=`${o>=2400?o-543:o}-${String(Number(s)).padStart(2,"0")}`;I=r,W=!0,_=null,xt=e.name,T();const n=document.getElementById("dutyImportStatusBox"),i=d=>{n&&(n.className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800",n.textContent=d)};try{const d=e.name.toLowerCase(),m=/\.(?:xlsx|xls|csv)$/i.test(d),p=/\.pdf$/i.test(d)||e.type==="application/pdf",f=p||/\.(?:png|jpe?g|webp)$/i.test(d)||/^image\//i.test(e.type);if(!m&&!f)throw new Error("รองรับเฉพาะไฟล์ PDF (.pdf), Excel (.xlsx, .xls, .csv) หรือรูปถ่ายตารางเวร (.jpg, .png)");const l=J(),u=Zt();let b={fileName:e.name,targetYearMonth:r,branchGroup:l},c=null;if(m){const D=await ge(e,r);b.spreadsheetText=D.spreadsheetText;for(const h of D.allSheetRows||[]){const g=ht(h,r);g&&(!c||g.totalDays>c.totalDays)&&(c=g)}}else{const D=await fe(e);if(b.fileBase64=D,b.mimeType=e.type||(p?"application/pdf":"image/jpeg"),p){const h=await be(e);h&&(c=ht(h,r))}}let y=null,x="";if(Tt(c))y=c;else{const D={"Content-Type":"application/json"};u&&(D["x-pea-group-ai-key"]=u);let h=!1,g=!1;try{const w=await fetch("./api/duty-roster-parse",{method:"POST",headers:D,body:JSON.stringify(b)}),S=await w.json().catch(()=>({}));w.ok&&S?.status==="ok"&&S?.result?y=Ot(S.result,r):(w.status===404||w.status===405||w.status===502||w.status===503)&&u?h=!0:((w.status===404||w.status===405)&&(g=!0),x=S?.message||`อ่านไฟล์ตารางเวรไม่สำเร็จ (HTTP ${w.status})`)}catch(w){u?h=!0:x=w?.message||"ไม่สามารถเชื่อมต่อระบบ AI อ่านตารางเวรได้"}if(!y&&h&&u&&!c){const w=await xe(b,r,u);y=Ot(w,r)}else!y&&g&&!c&&(x="การอ่านรูปถ่ายหรือ PDF สแกนบนเว็บ Static (เช่น GitHub Pages) ต้องตั้งค่าคีย์ AI ประจำกลุ่มก่อน (ใช้คีย์เดียวกับผู้ช่วยเสียงสด / ปฏิทินแผนงาน PM ได้ทันที) หรืออัปโหลดเป็นไฟล์ Excel (.xlsx / .csv) และ PDF ตารางดิจิทัล");c&&(!y||c.totalDays>y.totalDays)&&(y=c)}if(!y||!y.days||y.days.length===0)throw new Error(x||"ไม่พบข้อมูลรายชื่อเวรในไฟล์ที่เลือก กรุณาตรวจสอบรูปแบบตารางเวร");y.targetYearMonth&&/^\d{4}-\d{2}$/.test(y.targetYearMonth)&&(I=y.targetYearMonth),_=y,W=!1,T(),k(`อ่านตารางเวรครบทั้งเดือนสำเร็จ ${y.totalDays} วัน (${y.totalAssignedShifts} กะ)`)}catch(d){W=!1,T(),i(d?.message||"ไม่สามารถอ่านไฟล์ตารางเวรได้")}finally{t&&(t.value="")}}function ve(){if(ot()||!_)return;const t=!!document.getElementById("dutyImportReplaceMonthChk")?.checked,e=J(),s=Z(),o=Nt(s,_.days,t?_.targetYearMonth:"");if(jt(e,o),_.days.length>0){const r=K();C=_.days.some(i=>i.dateIso===r.dateIso)?r.dateIso:_.days[0].dateIso,I=C.slice(0,7)}const a=_.totalDays;_=null,xt="",j="monthly",E(),T(),k(`บันทึกตารางเวรที่ AI อ่านได้ทั้งหมด ${a} วัน เรียบร้อยแล้ว`)}function Se(){const t="\uFEFF"+At(I),e=new Blob([t],{type:"text/csv;charset=utf-8;"}),s=URL.createObjectURL(e),o=document.createElement("a");o.href=s,o.download=`ตัวอย่างตารางเวร_${I}.csv`,document.body.appendChild(o),o.click(),o.remove(),setTimeout(()=>URL.revokeObjectURL(s),1500)}function T(){const t=document.getElementById("peaDutyRosterModal");if(!t||t.classList.contains("hidden"))return;const e=J(),s=Z(),o=ot(),a=K();C||(C=a.dateIso),I||(I=C.slice(0,7));let r="";if(j==="daily"){const n=s.days[C]||O(),i=a.shift||"2",d=n[i]||F(i),m=it({dateIso:C,shift:i,eoNames:d.eoNames,repairNames:d.repairNames,supervisorNames:d.supervisorNames,phoneStatus:s.phoneStatus,radioStatus:s.radioStatus}),p=["1","2","3"].map(f=>{const l=M[f],u=n[f]||F(f);return`
                        <div class="p-3.5 rounded-xl border pea-duty-modal-shift-${f} space-y-2.5">
                            <div class="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                                <span class="text-sm font-bold ${f==="1"?"pea-duty-modal-shift-title-1":f==="2"?"pea-duty-modal-shift-title-2":"pea-duty-modal-shift-title-3"}">${v(l.label)}</span>
                                <span class="text-xs font-semibold text-slate-600 pea-duty-tabular">เวลา ${v(l.timeRange)}</span>
                            </div>
                            <div>
                                <label for="dutyEditEo_${f}" class="block text-xs font-bold text-slate-700 mb-1">⚡ พนักงาน E/O ${v(l.label)}</label>
                                <textarea
                                    id="dutyEditEo_${f}"
                                    rows="2"
                                    ${o?"disabled":""}
                                    oninput="window.__peaDutyUpdateModalPreview()"
                                    placeholder="เช่น นายสมชาย ใจดี"
                                    class="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg resize-y"
                                >${v(u.eoNames.join(`
`))}</textarea>
                            </div>
                            <div>
                                <label for="dutyEditRepair_${f}" class="block text-xs font-bold text-slate-700 mb-1">⚡ พนักงานซ่อมไฟ ${v(l.label)} <span class="font-normal text-slate-400">(1 บรรทัดต่อ 1 คน)</span></label>
                                <textarea
                                    id="dutyEditRepair_${f}"
                                    rows="3"
                                    ${o?"disabled":""}
                                    oninput="window.__peaDutyUpdateModalPreview()"
                                    placeholder="เช่น นายวิชัย สายฟ้า&#10;นายอนันต์ การช่าง"
                                    class="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg resize-y"
                                >${v(u.repairNames.join(`
`))}</textarea>
                            </div>
                            <div>
                                <div class="flex items-center justify-between gap-1 mb-1">
                                    <label for="dutyEditSup_${f}" class="text-xs font-bold text-slate-700">⚡ ชชง.</label>
                                    ${o?"":`<button type="button" onclick="window.__peaDutyApplySupAll('${f}')" class="text-[11px] font-semibold text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0">ใช้ทั้ง 3 กะ</button>`}
                                </div>
                                <input
                                    type="text"
                                    id="dutyEditSup_${f}"
                                    ${o?"disabled":""}
                                    oninput="window.__peaDutyUpdateModalPreview()"
                                    value="${v(u.supervisorNames.join(", "))}"
                                    placeholder="เช่น นายประเสริฐ หัวหน้า"
                                    class="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                                >
                            </div>
                        </div>
                    `}).join("");r=`
                <div class="space-y-4">
                    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-1.5">
                            <button type="button" onclick="window.__peaDutyStepModalDay(-1)" class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0">◀ วันก่อนหน้า</button>
                            <input
                                type="date"
                                id="dutyModalDateInput"
                                aria-label="เลือกวันที่ต้องการแก้ไขตารางเวร"
                                value="${v(C)}"
                                onchange="window.__peaDutyOnModalDateChange(this.value)"
                                class="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-xs sm:text-sm font-bold text-slate-900 pea-duty-tabular"
                            >
                            <button type="button" onclick="window.__peaDutyStepModalDay(1)" class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0">วันถัดไป ▶</button>
                            <button type="button" onclick="window.__peaDutyOnModalDateChange('${v(a.dateIso)}')" class="px-2.5 py-1.5 rounded-lg bg-slate-200/80 hover:bg-slate-300/80 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0">วันนี้ตามหน้าฟอร์ม</button>
                        </div>
                        <div class="flex items-center gap-2">
                            <span class="text-xs font-bold text-slate-700 pea-duty-tabular">วันที่ ${v(P(C))} (${v($t(C))})</span>
                            ${o?"":'<button type="button" onclick="window.__peaDutyCopyPrevDay()" class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-xs font-semibold whitespace-nowrap shrink-0">คัดลอกรายชื่อจากเมื่อวาน</button>'}
                        </div>
                    </div>

                    <div class="duty-modal-shifts-grid">
                        ${p}
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                        <div>
                            <label for="dutyEditPhoneStatus" class="block text-xs font-bold text-slate-700 mb-1">☎️ สถานะโทรศัพท์รับแจ้งท้ายรายงาน LINE</label>
                            <input
                                type="text"
                                id="dutyEditPhoneStatus"
                                ${o?"disabled":""}
                                oninput="window.__peaDutyUpdateModalPreview()"
                                value="${v(s.phoneStatus)}"
                                class="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                            >
                        </div>
                        <div>
                            <label for="dutyEditRadioStatus" class="block text-xs font-bold text-slate-700 mb-1">📻 สถานะวิทยุสื่อสารท้ายรายงาน LINE</label>
                            <input
                                type="text"
                                id="dutyEditRadioStatus"
                                ${o?"disabled":""}
                                oninput="window.__peaDutyUpdateModalPreview()"
                                value="${v(s.radioStatus)}"
                                class="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                            >
                        </div>
                    </div>

                    <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                        <div class="text-xs font-bold text-slate-700">ตัวอย่างข้อความส่งรายงานเข้า LINE (${v(M[i]?.label||"กะ 2")})</div>
                        <pre id="dutyModalDailyLinePreview" class="text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed pea-duty-tabular">${v(m)}</pre>
                    </div>
                </div>
            `}else if(j==="import"){const[n,i]=I.split("-"),d=Number(i)||12,m=(Number(n)||2026)+543,p=tt.map((g,w)=>`<option value="${String(w+1).padStart(2,"0")}" ${w+1===d?"selected":""}>${g}</option>`).join(""),f=[m-1,m,m+1].map(g=>`<option value="${g}" ${g===m?"selected":""}>พ.ศ. ${g}</option>`).join(""),l=_?.days?.length?P(_.days[0].dateIso):"",u=_?.days?.length?P(_.days[_.days.length-1].dateIso):"",b=_?.targetYearMonth&&/^\d{4}-\d{2}$/.test(_.targetYearMonth)?_.targetYearMonth:I,[c,y]=b.split("-"),x=tt[(Number(y)||d)-1]||tt[d-1],D=(Number(c)||Number(n)||2026)+543,h=_?`
                    <div class="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/60 space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <div class="text-sm font-bold text-emerald-950 pea-duty-tabular">
                                    อ่านตารางเวรครบ ${_.totalDays} วัน (รวม ${_.totalAssignedShifts} กะ · วันที่ ${v(l)} – ${v(u)})
                                </div>
                                <div class="text-xs text-emerald-800">
                                    ไฟล์: ${v(xt)} · ${v(_.notes||"")}
                                </div>
                            </div>
                            <button
                                type="button"
                                id="btnApplyImportedDutyRoster"
                                onclick="window.__peaDutyApplyImport()"
                                class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm whitespace-nowrap shrink-0 pea-duty-tabular"
                            >
                                บันทึกตารางเวรทั้งเดือน (${_.totalDays} วัน)
                            </button>
                        </div>

                        <label class="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                            <input type="checkbox" id="dutyImportReplaceMonthChk" ${_.totalDays>=25?"checked":""} class="rounded border-slate-300">
                            <span>เขียนทับข้อมูลเดิมของเดือน ${v(x)} ${D} ทั้งเดือนด้วยตารางเวรชุดใหม่นี้</span>
                        </label>

                        <div class="max-h-72 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                            <table class="w-full text-left border-collapse text-xs">
                                <thead class="bg-slate-100 text-slate-700 sticky top-0">
                                    <tr>
                                        <th class="py-2 px-2.5 border-b border-slate-200 whitespace-nowrap">วันที่</th>
                                        <th class="py-2 px-2.5 border-b border-slate-200">ช่วงที่ 1 / กะ 1 (00.30-08.30)</th>
                                        <th class="py-2 px-2.5 border-b border-slate-200">ช่วงที่ 2 / กะ 2 (08.30-16.30)</th>
                                        <th class="py-2 px-2.5 border-b border-slate-200">ช่วงที่ 3 / กะ 3 (16.30-00.30)</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${_.days.map(g=>{const w=N=>{if(!L(N))return'<span class="text-slate-400">-</span>';const B=[];return N.eoNames.length&&B.push(`<div><strong>E/O:</strong> ${v(N.eoNames.join(", "))}</div>`),N.repairNames.length&&B.push(`<div><strong>ซ่อมไฟ:</strong> ${v(N.repairNames.join(", "))}</div>`),N.supervisorNames.length&&B.push(`<div><strong>ชชง.:</strong> ${v(N.supervisorNames.join(", "))}</div>`),B.join("")},S=g.shifts.find(N=>N.shift==="1")||F("1"),U=g.shifts.find(N=>N.shift==="2")||F("2"),A=g.shifts.find(N=>N.shift==="3")||F("3");return`
                                                <tr class="border-b border-slate-100 align-top">
                                                    <td class="py-2 px-2.5 font-bold text-slate-900 whitespace-nowrap pea-duty-tabular">${v(P(g.dateIso))}</td>
                                                    <td class="py-2 px-2.5 text-slate-700 space-y-0.5">${w(S)}</td>
                                                    <td class="py-2 px-2.5 text-slate-700 space-y-0.5">${w(U)}</td>
                                                    <td class="py-2 px-2.5 text-slate-700 space-y-0.5">${w(A)}</td>
                                                </tr>
                                            `}).join("")}
                                </tbody>
                            </table>
                        </div>
                    </div>
                `:"";r=`
                <div class="space-y-4">
                    <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h4 class="text-sm font-bold text-slate-900">นำเข้าไฟล์ตารางเวร PDF / Excel / รูปถ่ายตารางเวร (ลงข้อมูลครบทั้งเดือนในครั้งเดียว)</h4>
                                <p class="text-xs text-slate-600 mt-0.5">
                                    อัปโหลดตารางเวรประจำเดือน (.pdf, .xlsx, .xls, .csv หรือรูปภาพตารางเวรทั้งเดือน เช่น ช่วงที่ 1 / ช่วงที่ 2 / ช่วงที่ 3) ระบบจะอ่านตั้งแต่วันที่ 1 ถึงสิ้นเดือน แยก พนักงาน E/O (คนแรก), พนักงานซ่อมไฟ (คนกลาง) และ ชชง. (คนสุดท้าย) แล้วจำไว้สลับรายชื่อตามวันและกะอัตโนมัติตลอดทั้งเดือน
                                </p>
                            </div>
                            <button
                                type="button"
                                onclick="window.__peaDutyDownloadSampleCsv()"
                                class="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold whitespace-nowrap shrink-0"
                            >
                                ดาวน์โหลดตัวอย่างตารางทั้งเดือน (.csv)
                            </button>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                                <label for="dutyImportMonthSelect" class="block text-xs font-bold text-slate-700 mb-1">เดือนของตารางเวร (ตรวจจับอัตโนมัติหากหัวตารางระบุเดือน)</label>
                                <select id="dutyImportMonthSelect" class="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg font-semibold">
                                    ${p}
                                </select>
                            </div>
                            <div>
                                <label for="dutyImportYearBeSelect" class="block text-xs font-bold text-slate-700 mb-1">ปี พ.ศ. ของตารางเวร</label>
                                <select id="dutyImportYearBeSelect" class="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg font-semibold pea-duty-tabular">
                                    ${f}
                                </select>
                            </div>
                        </div>

                        <div class="pt-1">
                            <input
                                type="file"
                                id="dutyRosterFileInput"
                                accept=".pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg,.webp,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv,image/*"
                                class="hidden"
                                onchange="window.__peaDutyHandleFileInput(this)"
                            >
                            <button
                                type="button"
                                id="btnTriggerDutyFilePicker"
                                ${W?"disabled":""}
                                onclick="document.getElementById('dutyRosterFileInput').click()"
                                class="w-full py-3.5 px-4 rounded-xl border-2 border-dashed border-slate-300 hover:border-slate-500 bg-white hover:bg-slate-50 text-slate-900 text-xs sm:text-sm font-bold transition-colors"
                            >
                                ${W?"AI กำลังอ่านรายชื่อตั้งแต่วันที่ 1 ถึงสิ้นเดือนครบทุกกะ...":"เลือกไฟล์ตารางเวรทั้งเดือน PDF / Excel / รูปตาราง (.pdf / .xlsx / .xls / .csv / .jpg)"}
                            </button>
                        </div>

                        <div id="dutyImportStatusBox" class="${W?"p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-900":"hidden"}">
                            ${W?`กำลังอ่านข้อมูลทั้งเดือนจากไฟล์ "${v(xt)}" กรุณารอสักครู่...`:""}
                        </div>
                    </div>

                    ${h}
                </div>
            `}else{const[n,i]=I.split("-"),d=Number(n)||2026,m=Number(i)||12,p=new Date(Date.UTC(d,m,0)).getUTCDate(),f=`${tt[m-1]||""} ${d+543}`,l=[];let u=0;for(let b=1;b<=p;b++){const c=`${d}-${String(m).padStart(2,"0")}-${String(b).padStart(2,"0")}`,y=s.days[c]||O();["1","2","3"].some(g=>L(y[g]))&&u++;const D=c===a.dateIso,h=g=>{if(!L(g))return'<span class="text-slate-300">-</span>';const w=[];return g.eoNames.length&&w.push(`<div><span class="text-slate-500">E/O:</span> <span class="font-semibold text-slate-900">${v(g.eoNames.join(", "))}</span></div>`),g.repairNames.length&&w.push(`<div><span class="text-slate-500">ซ่อมไฟ:</span> <span class="font-semibold text-slate-800">${v(g.repairNames.join(", "))}</span></div>`),g.supervisorNames.length&&w.push(`<div><span class="text-slate-500">ชชง.:</span> <span class="text-slate-700">${v(g.supervisorNames.join(", "))}</span></div>`),w.join("")};l.push(`
                    <tr class="border-b border-slate-100 hover:bg-slate-50 align-top ${D?"bg-amber-50/50":""}">
                        <td class="py-2 px-2.5 font-bold text-slate-900 whitespace-nowrap pea-duty-tabular">
                            ${v(P(c))}
                            ${D?'<div class="text-[10px] font-semibold text-amber-700">วันที่หน้าฟอร์ม</div>':""}
                        </td>
                        <td class="py-2 px-2.5 text-xs space-y-0.5">${h(y[1])}</td>
                        <td class="py-2 px-2.5 text-xs space-y-0.5">${h(y[2])}</td>
                        <td class="py-2 px-2.5 text-xs space-y-0.5">${h(y[3])}</td>
                        <td class="py-2 px-2.5 text-right whitespace-nowrap">
                            <button
                                type="button"
                                onclick="window.openPeaDutyRosterModal('daily', '${c}')"
                                class="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
                            >
                                ${o?"ดูรายละเอียด":"แก้ไข"}
                            </button>
                        </td>
                    </tr>
                `)}r=`
                <div class="space-y-3">
                    <div class="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <div class="flex items-center gap-2">
                            <button type="button" onclick="window.__peaDutyStepMonthly(-1)" class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0">◀ เดือนก่อน</button>
                            <span class="text-sm font-bold text-slate-900 pea-duty-tabular">${v(f)}</span>
                            <button type="button" onclick="window.__peaDutyStepMonthly(1)" class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0">เดือนถัดไป ▶</button>
                        </div>
                        <div class="text-xs text-slate-600 pea-duty-tabular">
                            ลงข้อมูลเวรแล้ว ${u} / ${p} วัน
                        </div>
                    </div>

                    <div class="max-h-[58vh] overflow-auto rounded-xl border border-slate-200 bg-white">
                        <table class="w-full text-left border-collapse text-xs">
                            <thead class="bg-slate-100 text-slate-700 sticky top-0 z-10">
                                <tr>
                                    <th class="py-2.5 px-2.5 border-b border-slate-200 whitespace-nowrap">วันที่</th>
                                    <th class="py-2.5 px-2.5 border-b border-slate-200">กะ 1 (00.30-08.30)</th>
                                    <th class="py-2.5 px-2.5 border-b border-slate-200">กะ 2 (08.30-16.30)</th>
                                    <th class="py-2.5 px-2.5 border-b border-slate-200">กะ 3 (16.30-00.30)</th>
                                    <th class="py-2.5 px-2.5 border-b border-slate-200 text-right whitespace-nowrap">จัดการ</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${l.join("")}
                            </tbody>
                        </table>
                    </div>
                </div>
            `}t.innerHTML=`
            <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92dvh] flex flex-col overflow-hidden">
                <div class="pea-duty-header px-4 py-3.5 flex items-center justify-between gap-3 shrink-0">
                    <div class="min-w-0">
                        <h3 id="peaDutyRosterModalTitle" class="text-base font-bold text-white truncate">จัดการตารางเวรแก้กระแสไฟฟ้าขัดข้อง · ${v(e)}</h3>
                        <p class="text-xs text-blue-100 truncate">ซิงค์รายชื่ออัตโนมัติตามวันและกะในหน้ารับแจ้งไฟฟ้าขัดข้อง</p>
                    </div>
                    <button
                        type="button"
                        onclick="window.closePeaDutyRosterModal()"
                        aria-label="ปิดหน้าต่างตารางเวร"
                        class="w-8 h-8 rounded-lg pea-duty-hdr-btn-edit text-white font-bold text-base flex items-center justify-center shrink-0"
                    >&times;</button>
                </div>

                <div class="px-4 pt-3 pb-2 border-b border-slate-200 bg-slate-50 flex items-center gap-1.5 overflow-x-auto shrink-0">
                    <button
                        type="button"
                        onclick="window.switchPeaDutyRosterModalTab('daily')"
                        class="px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${j==="daily"?"pea-duty-modal-tab-active":"bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"}"
                    >
                        ✏️ แก้ไขรายชื่อรายวัน / รายกะ
                    </button>
                    ${o?"":`
                        <button
                            type="button"
                            onclick="window.switchPeaDutyRosterModalTab('import')"
                            class="px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${j==="import"?"pea-duty-modal-tab-active":"bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"}"
                        >
                            📄 นำเข้า PDF / Excel ด้วย AI
                        </button>
                    `}
                    <button
                        type="button"
                        onclick="window.switchPeaDutyRosterModalTab('monthly')"
                        class="px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${j==="monthly"?"pea-duty-modal-tab-active":"bg-white text-slate-700 border border-slate-200 hover:bg-slate-100"}"
                    >
                        📅 ตารางเวรทั้งเดือน
                    </button>
                </div>

                <div class="p-4 overflow-y-auto flex-1">
                    ${r}
                </div>

                <div class="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
                    <button
                        type="button"
                        onclick="window.closePeaDutyRosterModal()"
                        class="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
                    >
                        ปิดหน้าต่าง
                    </button>
                    ${j==="daily"&&!o?`
                        <button
                            type="button"
                            id="btnSaveModalDailyDutyRoster"
                            onclick="window.savePeaDutyRosterDailyModal()"
                            class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm whitespace-nowrap shrink-0"
                        >
                            บันทึกตารางเวรวันนี้
                        </button>
                    `:""}
                </div>
            </div>
        `}function De(t){const[e,s]=String(I||"").split("-"),o=new Date(Date.UTC(Number(e)||2026,(Number(s)||12)-1+t,1));I=`${o.getUTCFullYear()}-${String(o.getUTCMonth()+1).padStart(2,"0")}`,T()}function $e(){const t=()=>{!W&&j==="monthly"&&T()},e=()=>{const{dateIso:s,shift:o}=K(),a=J(),r=String(Z()?.updatedAt||""),n=`${a}|${s}|${o}|${r}`;n!==Y&&(Y=n,E(),t())};["reportDate","shift"].forEach(s=>{const o=document.getElementById(s);o&&!o._peaDutyBound&&(o._peaDutyBound=!0,o.addEventListener("input",()=>{Y="",E()}),o.addEventListener("change",()=>{Y="",E()}))}),setInterval(e,2500),document.addEventListener("visibilitychange",()=>{document.visibilityState==="visible"&&(Y="",E())}),window.addEventListener("storage",s=>{(!s.key||s.key===lt||s.key===ct||s.key==="elec_app_current_group")&&(Y="",E(),t())}),wt&&(wt.onmessage=()=>{Y="",E(),t()}),window.PeaCore&&typeof window.PeaCore.onRealtimeChange=="function"&&window.PeaCore.onRealtimeChange(s=>{Array.isArray(s)&&s.some(o=>o===lt||o===ct||o==="elec_app_current_group"||o==="elec_app_current_role")&&(Y="",E(),t())}),document.addEventListener("change",s=>{const o=s.target;o&&typeof o.closest=="function"&&o.closest("#adminBranchScopeBar")&&setTimeout(()=>{Y="",E(),T()},0)}),window.PeaIdbStore&&window.PeaIdbStore.ready&&typeof window.PeaIdbStore.ready.then=="function"&&window.PeaIdbStore.ready.then(()=>{Y="",E(),T()}).catch(()=>{})}function Yt(){document.getElementById("peaDutyRosterCard")&&(E(),$e())}window.renderPeaDutyRosterCard=E,window.refreshPeaDutyRosterCard=E,window.refreshPeaDutyRoster=E,window.selectPeaDutyRosterShift=se,window.copyCurrentPeaDutyRosterLine=ae,window.sendCurrentPeaDutyRosterToLine=re,window.togglePeaDutyRosterPreview=function(){ft=!ft,E()},window.openPeaDutyRosterModal=ie,window.closePeaDutyRosterModal=Bt,window.switchPeaDutyRosterModalTab=de,window.savePeaDutyRosterDailyModal=pe,window.__peaDutyFillWorkerDecode=function(t){try{oe(decodeURIComponent(t))}catch{}},window.__peaDutyStepModalDay=le,window.__peaDutyOnModalDateChange=function(t){const e=R(t);e&&(C=e,I=e.slice(0,7),T())},window.__peaDutyCopyPrevDay=ce,window.__peaDutyApplySupAll=ue,window.__peaDutyUpdateModalPreview=_t,window.__peaDutyHandleFileInput=we,window.__peaDutyApplyImport=ve,window.__peaDutyDownloadSampleCsv=Se,window.__peaDutyStepMonthly=De,document.readyState==="loading"?document.addEventListener("DOMContentLoaded",Yt):Yt(),window.addEventListener("load",()=>{Y="",E()})})();
