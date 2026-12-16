import{c as i}from"./index-CiU4HHsT.js";/**
 * @license lucide-react v0.312.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const v=i("CheckCircle2",[["circle",{cx:"12",cy:"12",r:"10",key:"1mglay"}],["path",{d:"m9 12 2 2 4-4",key:"dzmm74"}]]);/**
 * @license lucide-react v0.312.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const O=i("FlaskConical",[["path",{d:"M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2",key:"pzvekw"}],["path",{d:"M8.5 2h7",key:"csnxdl"}],["path",{d:"M7 16h10",key:"wp8him"}]]);/**
 * @license lucide-react v0.312.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const S=i("Hand",[["path",{d:"M18 11V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v0",key:"aigmz7"}],["path",{d:"M14 10V4a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v2",key:"1n6bmn"}],["path",{d:"M10 10.5V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v8",key:"a9iiix"}],["path",{d:"M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15",key:"1s1gnw"}]]);/**
 * @license lucide-react v0.312.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const x=i("WifiOff",[["line",{x1:"2",x2:"22",y1:"2",y2:"22",key:"a6p6uj"}],["path",{d:"M8.5 16.5a5 5 0 0 1 7 0",key:"sej527"}],["path",{d:"M2 8.82a15 15 0 0 1 4.17-2.65",key:"11utq1"}],["path",{d:"M10.66 5c4.01-.36 8.14.9 11.34 3.76",key:"hxefdu"}],["path",{d:"M16.85 11.25a10 10 0 0 1 2.22 1.68",key:"q734kn"}],["path",{d:"M5 13a10 10 0 0 1 5.24-2.76",key:"piq4yl"}],["line",{x1:"12",x2:"12.01",y1:"20",y2:"20",key:"of4bc4"}]]),s="labOutbox.v1",f="labLocalResults.v1",r=(e,t)=>{try{return JSON.parse(localStorage.getItem(e))??t}catch{return t}},o=(e,t)=>{try{localStorage.setItem(e,JSON.stringify(t))}catch{}},y=()=>crypto!=null&&crypto.randomUUID?crypto.randomUUID():`${Date.now()}-${Math.random().toString(16).slice(2)}`;function l(){const e=Number(localStorage.getItem("telegramId"));return Number.isFinite(e)&&e!==0?e:null}function p(){return localStorage.getItem("userRole")}const m=()=>["student","parent_student"].includes(p());function g(){return r(f,[])}function k(e){const t=g();t.unshift(e),o(f,t.slice(0,60))}function M(){return r(s,[]).length}async function h(e){const t=await fetch("/api/lab/attempts",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(e)});if(t.status>=400&&t.status<500){const n=await t.json().catch(()=>({})),a=new Error(n.detail||`HTTP ${t.status}`);throw a.permanent=!0,a}if(!t.ok)throw new Error(`HTTP ${t.status}`);return t.json()}async function C(e){const t={...e,client_id:y(),finished_at:new Date().toISOString()};k({...t,saved_at:Date.now()});const n=l();if(!n||!m())return{status:"local"};if(t.telegram_id=n,!navigator.onLine)return d(t),{status:"queued"};try{return await h(t),{status:"sent"}}catch(a){return a.permanent?{status:"local",error:a.message}:(d(t),{status:"queued"})}}function d(e){const t=r(s,[]);t.push(e),o(s,t.slice(-100))}let u=!1;async function w(){if(u||!navigator.onLine)return 0;u=!0;let e=0;try{const t=r(s,[]),n=[];for(const a of t)try{await h(a),e++}catch(c){c.permanent||n.push(a)}o(s,n)}finally{u=!1}return e}typeof window<"u"&&window.addEventListener("online",()=>{w()});async function I(){const e=l();if(!e)return[];try{const t=await fetch(`/api/lab/attempts/student?telegram_id=${e}`);if(t.ok)return await t.json()}catch{}return[]}async function L(){const e=l();if(!e)return[];try{const t=await fetch(`/api/assignments/student?telegram_id=${e}`);if(t.ok){const n=await t.json(),a=Array.isArray(n)?n.filter(c=>c.lab_experiment):[];return o("labAssignmentsCache.v1",a),a}}catch{}return r("labAssignmentsCache.v1",[])}export{v as C,O as F,S as H,x as W,L as a,I as b,w as f,m as i,g as l,M as p,C as s};
