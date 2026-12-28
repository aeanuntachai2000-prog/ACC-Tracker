/* =========================================================
   ACC TRACKER - หน้า "ตรวจงบ" (กระดาษทำการเทียบแยกประเภทและเอกสาร)
   - ใช้รายชื่อบริษัทจาก app.js แบบอ่านอย่างเดียว ไม่แก้ข้อมูลเดิม
   - รายงานภาษีซื้อ/ขายดึงจากหน้า "ภาษีมูลค่าเพิ่ม" แบบอ่านอย่างเดียว
   - ไฟล์และผลตรวจเก็บใน IndexedDB ของเครื่องนี้เท่านั้น ไม่ส่งขึ้น Supabase หรือ Google Sheet
   - ทั้งหน้าอยู่ใน Shadow DOM กฎตรวจอยู่ใน audit-core.js สีตามธีมอยู่ใน audit.css
   ========================================================= */
(function () {
"use strict";
const host=document.createElement('div');host.id='auditHost';host.className='v2 v2-more';
const root=host.attachShadow({mode:'open'});
root.innerHTML=`<style>
*{box-sizing:border-box;min-width:0}
h1{font-size:20px;font-weight:600;margin:0;line-height:1.4}h2{font-size:16px;font-weight:600;margin:0}h3{font-size:14px;font-weight:600;margin:22px 0 6px}p{margin:0}.mut{color:var(--mut)}
button,select,input{font:inherit;color:inherit}button{cursor:pointer}
.b{min-height:38px;padding:5px 14px;border:1px solid var(--rule);border-radius:4px;background:none}.b:hover{background:var(--hov)}.b.pri{background:var(--ink);border-color:var(--ink);color:var(--on);font-weight:500}.b:disabled{opacity:.4;cursor:default}
.lk{border:0;background:none;padding:4px 0;color:var(--gold);text-decoration:underline;text-underline-offset:3px}
:focus-visible{outline:2px solid var(--gold);outline-offset:2px}[hidden]{display:none!important}
.bad{color:var(--red)}.ask{color:var(--amb)}.miss{color:var(--ink)}.ok{color:var(--mut)}
table{border-collapse:collapse;width:100%}th,td{padding:9px 12px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top;font-weight:400}thead th{font-size:13px;color:var(--mut);border-bottom:1px solid var(--rule);white-space:nowrap}.n{text-align:right;white-space:nowrap}.scroll{overflow-x:auto}
tr.tot td{border-top:1px solid var(--rule);border-bottom:3px double var(--rule);font-weight:500}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}

#pg{color:var(--ink);font:400 14px/1.5 "IBM Plex Sans Thai",Tahoma,sans-serif;font-variant-numeric:tabular-nums}.top{display:flex;flex-wrap:wrap;gap:10px;align-items:end;padding-bottom:16px}.top>div{flex:1 1 300px}
#drop{border:1px dashed var(--rule);background:var(--pan);padding:clamp(28px,7vw,72px) 20px;text-align:center;display:grid;gap:14px;justify-items:center}#drop.on{border-color:var(--gold);background:var(--hov)}#drop h2{font-size:18px}#drop p{max-width:60ch}#msg:empty{display:none}#msg{margin:12px 0;color:var(--red)}
#tabs{display:flex;gap:24px;overflow-x:auto;border-bottom:1px solid var(--line);margin:0 0 16px}#tabs button{flex:none;border:0;background:none;padding:0;min-height:42px;color:var(--mut);border-bottom:2px solid transparent}#tabs [aria-selected=true]{color:var(--ink);font-weight:500;border-color:var(--gold)}
.tool select{min-height:40px;padding:4px 10px;border:1px solid var(--rule);border-radius:4px;background:var(--pan);color:var(--ink);font-size:16px}

.tool{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center;margin-bottom:12px}.tool label{display:flex;gap:8px;align-items:center;min-height:40px}.tool input{width:16px;height:16px;accent-color:var(--gold)}.tool p{flex:1 1 260px;color:var(--mut)}
.sheet{--ink:#15181b;--mut:#555c63;--line:#d5d8db;--rule:#15181b;--red:#b3261e;--amb:#855300;--gold:#15181b;background:#fff;color:var(--ink);padding:28px clamp(14px,2vw,28px) 36px;max-width:none;overflow-x:auto}
.sheet .hd{text-align:center;padding-bottom:20px;line-height:1.6}.sheet .hd b{display:block;font-size:16px;font-weight:600}
.sh{table-layout:fixed;min-width:780px}.sh th,.sh td{padding:6px 8px;border-bottom:1px solid var(--line);font-size:14px}.sh thead th{color:var(--ink);font-weight:600;border-top:1px solid var(--rule);border-bottom:1px solid var(--rule);text-align:center}
.sh .sec td{padding-top:22px;border-bottom:1px solid var(--rule);font-weight:600;font-size:15px}.sh .sec span{float:right;font-weight:500;font-size:14px}.sh .nt td{padding-left:28px;line-height:1.6}.sh .nt td+td{padding-left:8px}.sh .nt .lk{padding:0;min-height:24px}.sh .jv td{border-bottom:0;padding-block:2px;padding-left:28px}.sh .jv.z td{border-bottom:1px solid var(--line);padding-bottom:8px}.sh .jv td:first-child.cr{padding-left:56px}
.sh .lk{font-size:14px}.sh .mon{padding:0}.sh .mon table{min-width:0}.sh .mon th,.sh .mon td{font-size:12.5px;padding:5px 4px}.sh .mon thead th{border-top:0;text-align:right;font-weight:400}.sh .mon thead th:first-child{text-align:left}
.sh{min-width:1030px}.sh th,.sh td{padding-inline:6px}.sh td .lk{padding:0;text-align:left}.sh .un td{color:var(--mut)}.sh .un .n{color:var(--ink)}.sh td{vertical-align:baseline}.sh .iss td{border-bottom:0}.sh .nt td{padding:0 8px 7px}.sh .dt td{padding:4px 8px 16px}.sh .dt table{min-width:0;max-width:560px;margin-bottom:8px}.sh .dt .mon table{max-width:none}.sheet .act input{background:#fff}.sheet .b.pri{background:#15181b;border-color:#15181b;color:#fff}.sheet .b:hover{background:#eceeef}.sheet .b.pri:hover{background:#33383d}.sh tfoot td{border-top:1px solid var(--rule);border-bottom:3px double var(--rule);font-weight:600}
.act{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.act input{flex:1 1 240px;min-height:38px;padding:4px 10px;border:1px solid var(--rule);border-radius:4px;font-size:16px}.mon .x{outline:1px solid var(--red);outline-offset:-3px;color:var(--red)}.sh thead tr+tr th{border-top:0}.sh td{overflow-wrap:break-word}.sh th,.sh td{font-size:13.5px}.note{color:var(--mut)}.sh .nt td{padding:0 6px 3px}.sh .nt.z td{padding-bottom:8px}.sh .nt:not(.z) td{border-bottom:0}.sh .dt .ls{max-width:none;table-layout:auto}.sh .dt .ls td,.sh .dt .ls th{font-size:13px;padding:4px 6px;border-top:0;text-align:left}.sh .dt .ls .n{text-align:right}.sh .dt h4{margin:8px 0 2px;font-size:13px;font-weight:600}.sh tfoot tr+tr td{border-top:0}

:host{display:block;max-width:none}#who{display:flex;flex-wrap:wrap;gap:10px;align-items:end}#who label{display:grid;gap:4px;font-size:12.5px;color:var(--mut)}#who select{min-height:44px;min-width:150px;max-width:100%;padding:6px 10px;border:1px solid var(--gold);border-radius:9px;background:var(--fld);color:var(--ink);font-size:16px}
option{background:#1b1f26;color:#f2f0e9}.b{border-radius:9px}#acts{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}#msg[data-ok]{color:var(--mut)}#drop{border-radius:12px}h1{font-size:20px}@media(min-width:1180px){h1{font-size:24px}}
.ans{max-width:1000px;margin-bottom:30px}.ans .big{font-size:20px;font-weight:500;margin:2px 0 10px}.okk{color:#7fd6b4}.ans td:first-child{width:34%}.ans td:last-child{width:110px}.ans .lk{padding:0}.lst{display:block;color:var(--mut);font-size:13px;margin-top:3px;overflow-wrap:anywhere}.tool label input{width:18px;height:18px}
@media(max-width:700px){.ans td{padding:8px 6px}.ans td:last-child{width:82px;white-space:normal}#who,#who label,#who select{width:100%}}
</style>
<div id="pg"><div class="top"><div><h1>ตรวจงบ</h1><p class="mut">กระดาษทำการเทียบแยกประเภทและเอกสาร</p></div><div id="who" style="flex:0 1 auto"><label>บริษัท<select id="co"></select></label><label>รอบบัญชี<select id="yr"></select></label></div></div>
<div id="acts"><button class="b" id="more">เพิ่มหรือเปลี่ยนไฟล์</button><button class="b" id="xls">บันทึกผลเป็น Excel</button><button class="b" id="del">ลบข้อมูลรอบนี้</button></div>
<div id="drop"><h2>วางไฟล์กระดาษทำการและแยกประเภทตรงนี้</h2><p class="mut">Excel จาก Express (.xls หรือ .xlsx) ไฟล์เดียวกันหรือแยกไฟล์ก็ได้ วางตารางค่าใช้จ่ายจ่ายล่วงหน้าเพิ่มได้ ส่วนรายงานภาษีซื้อ/ขายดึงจากหน้าภาษีมูลค่าเพิ่มให้เอง</p><div class="act" style="justify-content:center;margin:0"><button class="b pri" id="pick">เลือกไฟล์</button><button class="b" id="demo">ดูด้วยข้อมูลสมมติ</button></div></div>
<input type="file" id="file" multiple accept=".xls,.xlsx,.xlsm" hidden><p id="msg" role="status"></p>
<div id="tabs" role="tablist"></div><div id="view"></div>
<p class="mut" style="margin-top:14px;font-size:12.5px">ไฟล์และผลตรวจเก็บในเครื่องนี้เท่านั้น เปิดจากเครื่องอื่นจะไม่เห็น ผลตรวจเป็นตัวช่วย ผู้ทำบัญชีต้องตรวจเอกสารก่อนปิดงบ</p></div>`;
const $=i=>root.getElementById(i),E=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const Audit=window.Audit,VC=window.VatCore,{fmt,thD,GROUPS}=Audit,LB={bad:'ต้องแก้ไข',ask:'รอพิจารณา',miss:'ขาดเอกสาร',note:'ข้อสังเกต',ok:'ผ่าน'},O=['bad','ask','miss','note','ok'],z=v=>v?fmt(v):'';
let small=10000;try{const v=localStorage.getItem('acc-audit:small');if(v!=null&&isFinite(v))small=+v}catch(e){}
let extra=false;try{extra=localStorage.getItem('acc-audit:extra')==='1'}catch(e){} // ตรวจเรื่องอื่นนอกจากสองคำถามหลัก
let uid0=null,idb=null,co='',ym='',list=[],vat=null,last=[],D=null,R=null,tab='lead',flt='all',open='',done={},stm={},demo=false,turn=0;
const say=(t,ok)=>{$('msg').textContent=t||'';$('msg').toggleAttribute('data-ok',!!ok)};

// ---- เก็บในเครื่อง: คีย์ "บริษัท:ปี-เดือนสิ้นงวด"
const openDb=n=>new Promise(r=>{try{const q=indexedDB.open(n,1);q.onupgradeneeded=()=>q.result.createObjectStore('kv');q.onsuccess=()=>r(q.result);q.onerror=q.onblocked=()=>r(null)}catch(e){r(null)}});
const tx=(db,m,f)=>new Promise((ok,no)=>{if(!db)return no(new Error('no idb'));const t=db.transaction('kv',m),q=f(t.objectStore('kv'));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)});
const endYm=()=>D.end.y+'-'+String(D.end.m).padStart(2,'0');
async function save(){if(demo||!R)return;brief();try{await tx(idb,'readwrite',s=>s.put({sheets:last,done,stm,at:Date.now()},co+':'+ym))}catch(e){say('บันทึกในเครื่องไม่สำเร็จ พื้นที่อาจเต็ม')}}
// สรุปสำหรับการ์ดในหน้าบริษัท: จำนวนอย่างเดียว ไม่มีข้อมูลบัญชี
const BK=()=>'acc-audit-brief:'+(currentUser?.id||'local'),briefs=()=>{try{return JSON.parse(localStorage.getItem(BK()))||{}}catch(e){return{}}};
function brief(){const q={ym,bad:0,ask:0,miss:0};for(const r of R.rows){const s=st(r);if(s in q)q[s]++}const b=briefs();if(b[co]&&b[co].ym>ym)return;b[co]=q;try{localStorage.setItem(BK(),JSON.stringify(b))}catch(e){}}

// ---- รายงานภาษีของบริษัทจากหน้า "ภาษีมูลค่าเพิ่ม" (อ่านอย่างเดียว ใช้ชุดที่ใหม่กว่าระหว่างเครื่องนี้กับฐานข้อมูล)
async function loadVat(id){const k='c:'+id;let here=null,rev=0,cloud=null;const db=await openDb('acc-vat-'+uid0);
 if(db){try{here=await tx(db,'readonly',s=>s.get(k));rev=(await tx(db,'readonly',s=>s.get('~sync:'+k)))?.rev||0}catch(e){}db.close()}
 if(uid0!=='local'&&window.accSupabaseClient)try{const r=await Promise.race([window.accSupabaseClient.from('page_docs').select('data,rev').eq('user_id',uid0).eq('page','vat').eq('key',k).maybeSingle(),new Promise(o=>setTimeout(o,6000,{}))]);cloud=r&&r.data}catch(e){}
 const d=cloud&&(!here||cloud.rev>rev)?cloud.data:here;return d&&Array.isArray(d.rows)?d.rows:[]}
const vatYear=()=>{if(demo||!vat?.length)return null;const start=VC.addM(endYm(),-11),e=endYm(),rows=vat.filter(r=>r.per>=start&&r.per<=e);if(!rows.length)return null;const v=VC.calc({start,rows,open:0,ext:''});v.rows=rows;return v};
const run=()=>Audit.check(D,stm,vatYear(),extra?small:0,!extra);
const st=r=>r.s&&r.s!=='ok'&&r.no in done?'ok':r.s;

// ---- อ่านไฟล์ใน worker แยก ไฟล์ที่ผิดปกติจึงแตะหน้าแอปและการล็อกอินไม่ได้
const LIB=['https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js','sha384-vtjasyidUo0kW94K5MXDXntzOJpQgBKXmE7e2Ga4LG0skTTLeBi97eFAXsqewJjw'];
let wsrc=null;const workerSrc=()=>wsrc=wsrc||(async()=>{try{const x=await fetch(LIB[0],{integrity:LIB[1]});if(!x.ok)throw 0;return URL.createObjectURL(new Blob([await x.text(),'\nonmessage=e=>{try{const w=XLSX.read(e.data,{type:"array",codepage:874});postMessage({ok:w.SheetNames.map(n=>({name:n,rows:XLSX.utils.sheet_to_json(w.Sheets[n],{header:1,defval:null,blankrows:true})}))})}catch(x){postMessage({err:String(x&&x.message||x)})}}'],{type:'text/javascript'}))}catch(e){wsrc=null;throw new Error('โหลดตัวอ่านไฟล์ไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่')}})();
async function readBook(b){const w=new Worker(await workerSrc());try{return await new Promise((ok,no)=>{const t=setTimeout(()=>no(new Error('อ่านไฟล์นานเกินไป')),60000);w.onmessage=e=>{clearTimeout(t);e.data.ok?ok(e.data.ok):no(new Error(/password/i.test(e.data.err)?'ไฟล์ติดรหัสผ่าน':'เปิดไฟล์ไม่ได้'))};w.onerror=()=>{clearTimeout(t);no(new Error('เปิดไฟล์ไม่ได้'))};w.postMessage(b)})}finally{w.terminate()}}
const kindOf=x=>Audit.kind(x.rows)[0],isMain=x=>['gl','wp','tb'].includes(kindOf(x));
async function take(files){files=[...files];if(!files.length)return;say('กำลังอ่านไฟล์',1);const S=[],W=[];
 for(const f of files)try{const T=(await readBook(await f.arrayBuffer())).filter(kindOf);T.length?S.push(...T):W.push(f.name+': ไม่พบกระดาษทำการ แยกประเภท หรือตารางจ่ายล่วงหน้า (รายงานภาษีให้ใส่ที่หน้าภาษีมูลค่าเพิ่ม)')}catch(e){W.push(f.name+': '+e.message)}
 say('');if(S.length)await use(S);if(W.length)say([$('msg').textContent,...W].filter(Boolean).join(' / '))}
const bare=s=>String(s||'').replace(/บริษัท|บจก\.?|บมจ\.?|หจก\.?|ห้างหุ้นส่วน(จำกัด)?|จำกัด|\(มหาชน\)|[\s().,\-]/g,'').toLowerCase();
const namesOf=c=>[getCompanyName(c),c.full_name].map(bare).filter(x=>x.length>2);
const findCo=t=>{const k=bare(t);if(k.length<3)return null;return companies.find(c=>namesOf(c).includes(k))||(L=>L.length===1?L[0]:null)(companies.filter(c=>namesOf(c).some(n=>k.includes(n)||n.includes(k))))};
/** รวมไฟล์ใหม่กับของเดิม: ชนิดที่ส่งมาใหม่แทนชนิดเดิม */
async function use(S){const add=!S.some(isMain);if(add&&!R){say('ต้องวางกระดาษทำการหรือแยกประเภทก่อน');return}
 let sheets=S;if(R&&!demo){const d=Audit.load(S),same=add||d.end&&d.end.k===D.end.k&&(!d.title||bare(d.title)===bare(D.title));if(same){const ks=new Set(S.map(kindOf));sheets=[...last.filter(x=>!ks.has(kindOf(x))),...S]}}
 const d=Audit.load(sheets);if(!d.G&&!d.W){say('ไม่พบกระดาษทำการหรือแยกประเภทในไฟล์นี้');return}
 if(!d.end){say('หาวันสิ้นงวดในไฟล์ไม่พบ ตรวจว่าหัวกระดาษทำการมี "ณ วันที่ 31/12/25xx"');return}
 const hit=findCo(d.title),id=hit?String(hit.company_id):co,moved=id!==co;let warn='';
 if(moved)warn=`ไฟล์นี้เป็นของ ${getCompanyName(hit)} จึงเปิดบริษัทนั้นให้`;else if(d.title&&!hit)warn=`ชื่อในไฟล์คือ "${d.title}" ไม่พบในรายชื่อบริษัท จึงเก็บไว้กับบริษัทที่เลือกอยู่`;
 const n=++turn;if(moved){co=id;vat=null}ym=d.end.y+'-'+String(d.end.m).padStart(2,'0');const old=await tx(idb,'readonly',s=>s.get(co+':'+ym)).catch(()=>null);if(vat===null)vat=await loadVat(co);if(n!==turn)return;
 last=sheets;D=d;demo=false;done=old?.done||{};stm=old?.stm||{};tab='sum';flt='all';open='';R=run();await save();await years();say([warn,notes()].filter(Boolean).join(' / '),moved&&!notes());draw()}
const notes=()=>!D.G?'ไม่มีแยกประเภท จึงตรวจได้แค่เดบิตเท่ากับเครดิต':!D.W?'ไม่มีกระดาษทำการ ยอดที่แสดงมาจากแยกประเภท':R.warn.join(' / ');
async function years(){const K=await tx(idb,'readonly',s=>s.getAllKeys()).catch(()=>[]);list=K.filter(k=>typeof k==='string'&&k.startsWith(co+':')).map(k=>k.slice(co.length+1)).sort().reverse()}
async function load(id,y){const n=++turn;co=String(id);D=R=null;last=[];demo=false;vat=null;say('');await years();ym=y&&list.includes(y)?y:list[0]||'';
 const d=ym?await tx(idb,'readonly',s=>s.get(co+':'+ym)).catch(()=>null):null;if(n!==turn)return;
 if(d){D=Audit.load(d.sheets);last=d.sheets;done=d.done||{};stm=d.stm||{};tab='sum';flt='all';open='';vat=[];R=run();draw();say('กำลังดึงรายงานภาษี',1)}else draw();
 const v=await loadVat(co);if(n!==turn)return;vat=v;if(R){const typing=/^(INPUT)$/.test(root.activeElement?.tagName||'');R=run();if(!typing)draw();say(notes());brief()}}

const ents=(f)=>{const L=f.rows,n=30;return`<h4>${E(f.by)}</h4><table class="ls"><thead><tr><th>วันที่</th><th>ใบสำคัญ</th><th>คำอธิบาย</th><th class="n">เดบิต</th><th class="n">เครดิต</th></tr></thead><tbody>${L.slice(0,n).map(e=>`<tr><td style="white-space:nowrap">${thD(e.t)}</td><td>${E(e.doc)}</td><td>${E(e.text)}</td><td class="n">${z(e.dr)}</td><td class="n">${z(e.cr)}</td></tr>`).join('')}</tbody></table>${L.length>n?`<p class="mut">และอีก ${L.length-n} รายการ</p>`:''}`};
function detail(r){const cs=r.F.filter(f=>f.cmp),cell=v=>v==null?'ไม่มี':Math.round(v).toLocaleString('en-US'),m=r.F.find(f=>f.m)?.m,L=r.F.filter(f=>f.rows&&f.rows.length&&f.s!=='ok');
 const b=r.F.some(f=>f.stm),v=stm[r.no];
 return`<tr class="dt"><td></td><td colspan="9">${b?`<div class="act"><label for="bal" style="align-self:center">ยอดคงเหลือตาม Statement ณ ${thD(D.end)}${/USD|EUR|JPY|CNY|ต่างประเทศ/i.test(r.name)?' (แปลงเป็นบาทแล้ว)':''}</label><input id="bal" inputmode="decimal" value="${v==null?'':fmt(v)}" placeholder="0.00" style="flex:0 1 200px;text-align:right"><button class="b pri" data-bal="${E(r.no)}">เทียบยอด</button>${v==null?'':`<button class="b" data-nob="${E(r.no)}">ล้างยอด</button>`}</div>`:''}${m?`<div class="mon"><table><thead><tr>${R.mon.map(x=>`<th style="text-align:right">${x}</th>`).join('')}</tr></thead><tbody><tr>${m.map(v=>`<td class="${v?'':'x'}" style="text-align:right">${v?Math.round(v).toLocaleString('en-US'):'ไม่มี'}</td>`).join('')}</tr></tbody></table></div>`:''}${cs.map(({cmp:q})=>`<div class="mon"><table><thead><tr><th style="width:130px"></th>${R.mon.map(x=>`<th style="text-align:right">${x}</th>`).join('')}</tr></thead><tbody>${[[q.la,q.a],[q.lb,q.b],['ต่าง',q.a.map((v,i)=>q.b[i]==null?null:Audit.r2(v-q.b[i]))]].map(([t,v],k)=>`<tr><td style="text-align:left">${t}</td>${v.map(x=>`<td class="${k===2&&x&&Math.abs(x)>1||k===1&&x==null?'x':''}" style="text-align:right">${k===2&&x==null?'':cell(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`).join('')}${L.map(ents).join('')}${r.s==='ok'||b&&r.s==='miss'?'':r.no in done?`<div class="act"><span class="mut" style="flex:1;align-self:center">ตรวจแล้ว: ${E(done[r.no]||'ไม่มีหมายเหตุ')}</span><button class="b" data-un="${E(r.no)}">ยกเลิก</button></div>`:`<div class="act"><input id="note" aria-label="หมายเหตุ" placeholder="หมายเหตุหรือเลขที่เอกสาร"><button class="b pri" data-ok="${E(r.no)}">ตรวจแล้ว</button></div>`}</td></tr>`}
function foot(same){const t=k=>[0,1].map(q=>Audit.r2(R.rows.filter(r=>(r.g>3)===k).reduce((a,r)=>a+(q?r.cr:r.dr),0))),P=t(true),B=t(false),n=R.profit,l=Math.max(-n,0),g=Math.max(n,0),row=(nm,v,c='')=>`<tr class="${c}"><td></td><td>${nm}</td>${v.map(x=>`<td class="n">${x===''?'':fmt(x)}</td>`).join('')}`;
 const T=[P[0]+g,P[1]+l,B[0]+l,B[1]+g].map(Audit.r2);
 return`<tfoot>${row('รวมทั้งสิ้น',[R.sum.dr,R.sum.cr,...P,...B])}<td colspan="2" class="${same?'':'bad'}">${same?'เดบิตเท่ากับเครดิต':'ต่างกัน '+fmt(Audit.r2(R.sum.dr-R.sum.cr))}</td></tr>${row(n<0?'ขาดทุนสุทธิ':'กำไรสุทธิ',['','',g||'',l||'',l||'',g||''])}<td colspan="2"></td></tr>${row('',['','',...T])}<td colspan="2"></td></tr></tfoot>`}
function lead(){const q={};R.rows.forEach(r=>{const s=r.light?'tie':st(r)||'ok';q[s]=(q[s]||0)+1});const same=R.sum.dr===R.sum.cr;
 return`<div class="tool"><p>${R.rows.length} บัญชี: ${O.filter(o=>q[o]).map(o=>`${LB[o]} ${q[o]}`).join(', ')}${q.tie?`, ตรงยอดอย่างเดียว ${q.tie}`:''}</p><label for="flt">แสดง <select id="flt">${[['all','ทุกบัญชี'],['iss','เฉพาะที่ยังไม่ผ่าน'],['bad',LB.bad],['ask',LB.ask],['miss',LB.miss],...(extra?[['note',LB.note]]:[])].map(o=>`<option value="${o[0]}" ${flt===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select></label><label for="extra"><input type="checkbox" id="extra" ${extra?'checked':''}>ตรวจเรื่องอื่นด้วย</label>${!extra?'':`<label for="sm">เรื่องเล็กน้อยไม่เกิน <select id="sm">${[0,5000,10000,50000,100000].map(v=>`<option value="${v}" ${v===small?'selected':''}>${v?v.toLocaleString('en-US')+' บาท':'ไม่กรอง'}</option>`).join('')}</select></label>`}</div>
<div class="sheet" tabindex="0" role="region" aria-label="กระดาษทำการ"><div class="hd"><b>${E(D.title||'ไม่พบชื่อบริษัทในไฟล์')}</b>กระดาษทำการ${demo?' (ข้อมูลสมมติ)':''}<br>ณ วันที่ ${thD(D.end)}</div>
<table class="sh"><colgroup><col style="width:64px"><col>${'<col style="width:95px">'.repeat(6)}<col style="width:122px"><col style="width:82px"></colgroup><thead><tr><th rowspan="2">เลขที่บัญชี</th><th rowspan="2">ชื่อบัญชี</th><th colspan="2">งบทดลอง</th><th colspan="2">งบกำไรขาดทุน</th><th colspan="2">งบดุล</th><th rowspan="2">ตรวจกับ</th><th rowspan="2">ผลตรวจ</th></tr><tr>${'<th>เดบิต</th><th>เครดิต</th>'.repeat(3)}</tr></thead>
${GROUPS.map((g,i)=>{const L=R.rows.filter(r=>r.g===i+1&&(flt==='all'||(flt==='iss'?!['ok','note'].includes(st(r)):st(r)===flt)));return L.length?`<tbody><tr class="sec"><td colspan="10">หมวด ${i+1} ${g}</td></tr>${L.map(r=>{const s=st(r),W=r.F.filter(f=>f.msg),bf=r.F.filter(f=>f.by!=='แยกประเภท'),by=[...new Set((bf.some(f=>f.s!=='ok')?bf.filter(f=>f.s!=='ok'):bf).map(f=>f.by))].slice(0,2).join(', '),more=!r.light&&(r.s!=='ok'||r.F.some(f=>f.m||f.stm||f.cmp)),op=open===r.no,pl=r.g>3;
return`<tr class="${r.light?'un':''} ${W.length||op?'iss':''}"><td>${E(r.no)}</td><td>${more?`<button class="lk" data-o="${E(r.no)}" aria-expanded="${op}">${E(r.name)}</button>`:E(r.name)}</td><td class="n">${z(r.dr)}</td><td class="n">${z(r.cr)}</td><td class="n">${pl?z(r.dr):''}</td><td class="n">${pl?z(r.cr):''}</td><td class="n">${pl?'':z(r.dr)}</td><td class="n">${pl?'':z(r.cr)}</td><td class="mut">${E(by)}</td><td class="${s||'ok'}">${r.light?'ตรงยอด':LB[s]||''}</td></tr>`+W.map((f,j)=>`<tr class="nt ${j===W.length-1&&!op?'z':''}"><td></td><td colspan="9" class="${r.no in done||f.s==='note'?'mut':f.s}">${E(f.msg)}</td></tr>`).join('')+(op?detail(r):'')}).join('')}</tbody>`:''}).join('')||'<tbody><tr><td colspan="10" class="mut">ไม่มีบัญชีในสถานะนี้</td></tr></tbody>'}
${flt==='all'?foot(same):''}</table></div>`}
function summary(){const bk=R.books.map(b=>({...b,s:b.s!=='ok'&&'#'+b.k in done?'ok':b.s,was:b.s})),has=(r,g,q)=>!(r.no in done)&&r.F.some(f=>f.grp===g&&q.includes(f.s)),W=R.rows.filter(r=>r.inW&&r.ev!=null);
 const cr=R.rows.filter(r=>has(r,'c',['bad','ask','miss'])),diff=R.rows.filter(r=>has(r,'r',['bad','ask'])),wait=R.rows.filter(r=>!diff.includes(r)&&has(r,'r',['miss'])),tie=W.filter(r=>Audit.r2(r.book-r.ev)===0).length,doc=R.rows.filter(r=>r.F.some(f=>f.grp==='r'&&f.by!=='แยกประเภท')),same=R.sum.dr===R.sum.cr;
 const nC=bk.filter(b=>b.s!=='ok').length+cr.length,line=(s,t,m)=>`<tr><td>${t}</td><td class="${s==='ok'?'mut':s}">${m}</td><td class="${s} n">${LB[s]}</td></tr>`,acc=(r,g,q)=>line(st(r)==='bad'?'bad':q,`<button class="lk" style="text-align:left" data-go="${E(r.no)}">${E(r.no+' '+r.name)}</button>`,r.F.filter(f=>f.grp===g&&f.s!=='ok').map(f=>E(f.msg||'รอ '+f.need)).join('<br>'));
 return`<section class="ans"><h2>บันทึกบัญชีครบหรือไม่</h2><p class="big ${!D.G?'miss':nC?'ask':'okk'}">${!D.G?'ยังตอบไม่ได้ ต้องมีแยกประเภท':nC?`มี ${nC} เรื่องที่อาจยังบันทึกไม่ครบ`:'ไม่พบรายการที่ขาด'}</p><table><tbody>${bk.map(b=>`<tr><td>${E(b.t)}</td><td class="${b.s==='ok'?'mut':b.s}">${E(b.msg)}${b.list?.length?`<span class="lst">${b.list.slice(0,60).map(E).join(b.k==='typo'?'<br>':', ')}${b.list.length>60?` และอีก ${b.list.length-60}`:''}</span>`:''}</td><td class="${b.s} n">${LB[b.s]}${b.was==='ask'?`<br><button class="lk" data-${b.s==='ok'?'un':'okb'}="#${b.k}">${b.s==='ok'?'ยกเลิก':'ตรวจแล้ว'}</button>`:''}</td></tr>`).join('')}${cr.map(r=>acc(r,'c','ask')).join('')}${D.G&&!cr.length?line('ok','ค่าใช้จ่ายประจำครบ 12 เดือน','ไม่พบเดือนที่ขาด'):''}</tbody></table></section>
 <section class="ans"><h2>กระทบยอดครบหรือไม่</h2><p class="big ${diff.length||!same?'bad':wait.length?'ask':'okk'}">${diff.length||!same?`ไม่ตรง ${diff.length+(same?0:1)} เรื่อง`:''}${(diff.length||!same)&&wait.length?' และ':''}${wait.length?`ยังขาดเอกสารเทียบ ${wait.length} บัญชี`:''}${!diff.length&&!wait.length&&same?'กระทบครบแล้ว':''}</p><table><tbody>${line(same?'ok':'bad','งบทดลองเดบิตเท่ากับเครดิต',same?fmt(R.sum.dr):'ต่างกัน '+fmt(Audit.r2(R.sum.dr-R.sum.cr)))}${D.W&&D.G?line(tie===W.length?'ok':'bad','กระดาษทำการตรงแยกประเภท',`${tie} จาก ${W.length} บัญชี`):''}${line(diff.length?'ask':wait.length?'miss':'ok','เทียบเอกสารหรือยอดอื่น',`ผ่าน ${doc.length-diff.filter(r=>doc.includes(r)).length-wait.length} จาก ${doc.length} บัญชี`)}${diff.map(r=>acc(r,'r','ask')).join('')}${wait.map(r=>acc(r,'r','miss')).join('')}</tbody></table></section>
 <p class="mut" style="margin-top:14px">แอปรู้เฉพาะรายการที่อยู่ในไฟล์ เอกสารที่ลูกค้าไม่ได้ส่งและไม่เคยลงบัญชี ต้องถามลูกค้าโดยตรง</p>`}
function top(){const L=R.rows.filter(r=>['bad','ask'].includes(st(r))).sort((x,y)=>y.amt-x.amt||(x.no<y.no?-1:1));return L.length?`<p class="mut" style="margin-bottom:10px">${L.length} บัญชี เรียงจากยอดเงินที่เกี่ยวข้องมากไปน้อย กดชื่อบัญชีเพื่อดูรายละเอียด</p><table style="max-width:1100px"><thead><tr><th>บัญชี</th><th>สิ่งที่พบ</th><th class="n">ยอดที่เกี่ยวข้อง</th></tr></thead><tbody>${L.map(r=>`<tr><td><button class="lk" style="text-align:left" data-go="${E(r.no)}">${E(r.no+' '+r.name)}</button></td><td class="${st(r)==='bad'?'bad':'mut'}">${r.F.filter(f=>f.msg&&(f.s==='bad'||f.s==='ask')).map(f=>E(f.msg)).join('<br>')}</td><td class="n">${r.amt?fmt(Audit.r2(r.amt)):''}</td></tr>`).join('')}</tbody></table>`:'<p>ไม่มีเรื่องที่ต้องดู</p>'}
const needs=()=>{const m=new Map();for(const r of R.rows)for(const f of r.F)if(f.need&&!(r.no in done))(m.get(f.need)||m.set(f.need,[]).get(f.need)).push(r);return m};

function docs(){const m=needs(),v=vatYear(),sum=(k)=>v?v.reduce((s,x)=>s+x[k],0):0,mo=k=>v?v.filter(x=>x[k]).length:0;
 return `<h3 style="margin-top:0">รายงานภาษีจากหน้าภาษีมูลค่าเพิ่ม</h3>${v?`<table style="max-width:1000px"><tbody><tr><td>ภาษีขาย</td><td class="mut">${mo('ns')} จาก 12 เดือน</td><td class="n">${fmt(Audit.r2(sum('out')))}</td></tr><tr><td>ภาษีซื้อ</td><td class="mut">${mo('np')} จาก 12 เดือน</td><td class="n">${fmt(Audit.r2(sum('inn')))}</td></tr></tbody></table>`:'<p class="mut">ยังไม่มีรายงานของรอบบัญชีนี้</p>'}<div class="act"><button class="b" id="goVat">เปิดหน้าภาษีมูลค่าเพิ่ม</button></div><h3>เอกสารที่ยังขาด</h3>`+(m.size?`<table style="max-width:1000px"><thead><tr><th>เอกสาร</th><th>ใช้ตรวจบัญชี</th></tr></thead><tbody>${[...m].map(([k,L])=>`<tr><td>${E(k)}</td><td class="mut">${L.map(r=>E(r.no+' '+r.name)).join('<br>')}</td></tr>`).join('')}</tbody></table><div class="act"><button class="b" id="cp">คัดลอกรายการไปขอเอกสาร</button></div>`:'<p>ไม่มีเอกสารที่ต้องขอเพิ่ม</p>')}
const yLabel=y=>{const[a,b]=y.split('-').map(Number);return `${new Date(a,b,0).getDate()} ${Audit.MS[b-1]} ${a+543}`};
function draw(){const on=!!R;$('drop').hidden=on;$('acts').hidden=$('tabs').hidden=!on;$('del').textContent=demo?'ปิดข้อมูลสมมติ':'ลบข้อมูลรอบนี้';
 $('co').innerHTML=companies.map(c=>`<option value="${E(c.company_id)}"${String(c.company_id)===co?' selected':''}>${E(getCompanyName(c))}</option>`).join('');
 $('yr').innerHTML=(demo?['']:list).map(y=>`<option value="${y}"${y===ym?' selected':''}>${y?yLabel(y):'ข้อมูลสมมติ'}</option>`).join('')||'<option value="">ยังไม่มีข้อมูล</option>';if(!demo&&list.length&&R)$('yr').insertAdjacentHTML('beforeend','<option value="+">เพิ่มรอบใหม่</option>');
 if(!on){$('view').innerHTML='';return}
 $('tabs').innerHTML=[['sum','สรุป'],['lead','กระดาษทำการ'],...(extra?[['top','ควรดูก่อน']]:[]),['docs','เอกสาร']].map(t=>`<button role="tab" data-t="${t[0]}" aria-selected="${t[0]===tab}">${t[1]}</button>`).join('');
 const x=root.querySelector('.sheet')?.scrollLeft||0;$('view').innerHTML=tab==='sum'?summary():tab==='lead'?lead():tab==='top'&&extra?top():docs();if(x)root.querySelector('.sheet')?.scrollTo(x,0)}
async function excel(){const A=[[D.title],['ผลตรวจกระดาษทำการ ณ วันที่ '+thD(D.end)],[],['เลขที่บัญชี','ชื่อบัญชี','เดบิต','เครดิต','แยกประเภท','ผลตรวจ','ประเด็น','หมายเหตุผู้ตรวจ']];
 for(const r of R.rows)A.push([r.no,r.name,r.dr||null,r.cr||null,r.ev==null?null:Math.abs(r.ev),r.light?'ตรงยอด':LB[st(r)]||'',r.F.filter(f=>f.msg).map(f=>f.msg).join('; ')||r.F.filter(f=>f.need).map(f=>'รอ '+f.need).join('; '),done[r.no]||'']);A.push(['','รวม',R.sum.dr,R.sum.cr]);
 const B=[['เลขที่บัญชี','ชื่อบัญชี','เรื่อง','วันที่','ใบสำคัญ','คำอธิบาย','เดบิต','เครดิต']];for(const r of R.rows)for(const f of r.F)if(f.rows&&f.s!=='ok')for(const e of f.rows)B.push([r.no,r.name,f.by,thD(e.t),e.doc,e.text,e.dr||null,e.cr||null]);
 const w=XLSX.utils.book_new(),s=XLSX.utils.aoa_to_sheet(A),t=XLSX.utils.aoa_to_sheet(B);s['!cols']=[12,36,16,16,16,12,80,30].map(wch=>({wch}));t['!cols']=[12,30,20,14,14,50,14,14].map(wch=>({wch}));for(const q of[s,t])for(const k in q)if(q[k].t==='n')q[k].z='#,##0.00';
 XLSX.utils.book_append_sheet(w,s,'ผลตรวจ');XLSX.utils.book_append_sheet(w,t,'รายการที่ต้องดู');
 XLSX.writeFile(w,'ผลตรวจงบ_'+(D.title||'').replace(/[^ก-๙A-Za-z0-9]+/g,'_')+'_'+(D.end.y+543)+'.xlsx')}

const redo=()=>{save();R=run();draw()};
root.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
 if(b.id==='pick'||b.id==='more')$('file').click();else if(b.id==='demo'){++turn;last=sample();D=Audit.load(last);demo=true;done={};stm={};tab='sum';flt='all';open='';R=run();draw()}
 else if(b.id==='xls'){window.XLSX?excel():say('ตัวเขียน Excel ยังโหลดไม่เสร็จ')}
 else if(b.id==='del'){if(demo)return load(co);if(!confirm(`ลบไฟล์และผลตรวจรอบ ${yLabel(ym)} ของบริษัทนี้ออกจากเครื่องนี้? ลบแล้วกู้คืนไม่ได้`))return;await tx(idb,'readwrite',s=>s.delete(co+':'+ym)).catch(()=>{});const q=briefs();if(q[co]?.ym===ym){delete q[co];try{localStorage.setItem(BK(),JSON.stringify(q))}catch(x){}}load(co)}
 else if(b.id==='goVat'){document.querySelector('[data-page="vat"]')?.click()}
 else if(b.id==='cp'){navigator.clipboard.writeText('รบกวนขอเอกสารประกอบการปิดงบ '+thD(D.end)+'\n'+[...needs().keys()].map((k,i)=>`${i+1}. ${k}`).join('\n')).then(()=>b.textContent='คัดลอกแล้ว',()=>b.textContent='คัดลอกไม่ได้')}
 else if(d.t){tab=d.t;draw()}else if(d.go){tab='lead';flt='all';open=d.go;draw();const q=root.querySelector(`[data-o="${CSS.escape(d.go)}"]`);q?.scrollIntoView({block:'center'});q?.focus({preventScroll:true})}else if(d.o){open=open===d.o?'':d.o;draw();root.querySelector(`[data-o="${CSS.escape(d.o)}"]`)?.focus({preventScroll:true})}
 else if(d.bal){const t=$('bal').value.trim(),q=Number(t.replace(/[,()\s]/g,''));if(!t||!isFinite(q)){$('bal').focus();return}stm[d.bal]=/^\(/.test(t)?-q:q;R=run();redo()}
 else if(d.nob){delete stm[d.nob];R=run();redo()}
 else if(d.okb){done[d.okb]='';redo()}
 else if(d.ok){done[d.ok]=$('note').value.trim();redo()}else if(d.un){delete done[d.un];redo()}});
root.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.target.id==='bal'||e.target.id==='note'))e.target.closest('.act').querySelector('.pri').click()});
root.addEventListener('change',e=>{const t=e.target,i=t.id;if(i==='co')load(t.value);else if(i==='extra'){extra=t.checked;try{localStorage.setItem('acc-audit:extra',extra?'1':'0')}catch(x){}R=run();save();draw();$('extra').focus()}else if(i==='yr'){if(t.value==='+'){++turn;D=R=null;last=[];ym='';say('วางไฟล์ของรอบบัญชีใหม่ได้เลย',1);draw()}else if(t.value)load(co,t.value)}
 else if(i==='sm'){small=+t.value;try{localStorage.setItem('acc-audit:small',small)}catch(x){}redo();$('sm').focus()}else if(i==='flt'){flt=t.value;draw();$('flt').focus()}else if(i==='file'){take(t.files);t.value=''}});
let dn=0;host.addEventListener('dragover',e=>{e.preventDefault();$('drop').classList.add('on');clearTimeout(dn);dn=setTimeout(()=>$('drop').classList.remove('on'),200)});host.addEventListener('drop',e=>{e.preventDefault();$('drop').classList.remove('on');take(e.dataTransfer.files)});
// ข้อมูลสมมติ ผ่านตัวอ่านเดียวกับไฟล์จริง
function sample(){const G=[['บริษัท ตัวอย่าง จำกัด'],['รายงานแยกประเภททั่วไป'],['วันที่','สมุด','ใบสำคัญ','คำอธิบาย','เดบิต','เครดิต','ยอดคงเหลือ']],W=[['บริษัท ตัวอย่าง จำกัด'],['กระดาษทำการ ณ วันที่ 31/12/2569'],['เลขที่บัญชี','ชื่อบัญชี','งบทดลอง',null,'งบกำไรขาดทุน',null,'งบดุล']];
 const A={'1111-00':['เงินสด',20000],'1113-01':['ธนาคาร 000-0-00000-1',900000],'1190-00':['บัญชีพักรอตรวจสอบ',0],'1410-01':['อุปกรณ์สำนักงาน',240000],'1420-01':['ค่าเสื่อมราคาสะสม-อุปกรณ์สำนักงาน',-48000],'2132-03':['ภาษีหัก ณ ที่จ่ายค้างจ่าย ภงด.53',-750],'3100-00':['ทุน',-1000000],'3200-00':['กำไรสะสม',-111250],'4100-01':['รายได้จากการขาย',0],'5310-01':['เงินเดือน',0],'5320-01':['ค่าเช่าสำนักงาน',0],'5330-02':['ค่าไฟฟ้า',0],'5340-01':['ค่าเสื่อมราคา-อุปกรณ์สำนักงาน',0],'5370-03':['ค่ารับรอง',0],'5320-08':['ค่าวัสดุอุปกรณ์',0]},Q={};for(const k in A)Q[k]=[];
 let n=0;const J=(d,m,t,...L)=>{n++;const v='JV69'+String(m).padStart(2,'0')+String(n).padStart(3,'0');for(const[a,dr,cr]of L)Q[a].push([`${d}/${m}/2569`,'ทั่วไป',v,t,dr||null,cr||null])};const B='1113-01';
 for(let m=1;m<=12;m++){J(5,m,'ขายเงินสดเดือน '+m,[B,310000],['4100-01',0,310000]);J(7,m,'นำส่งภาษีหัก ณ ที่จ่าย',['2132-03',750],[B,0,750]);J(28,m,'เงินเดือน เดือน '+m,['5310-01',150000],[B,0,150000]);J(28,m,'ค่าเช่า เดือน '+m,['5320-01',15000],['2132-03',0,750],[B,0,14250]);J(28,m,'ค่าเสื่อมราคา เดือน '+m,['5340-01',4000],['1420-01',0,4000]);if(m<12)J(20,m,'ค่าไฟฟ้า เดือน '+m,['5330-02',4000+m*90],[B,0,4000+m*90])}
 J(14,8,'คอมพิวเตอร์พกพา',['5320-08',28900],[B,0,28900]);J(3,9,'เงินออกไม่ทราบรายการ',['1190-00',6500],[B,0,6500]);J(12,6,'เลี้ยงรับรองลูกค้า',['5370-03',26000],['1111-00',0,26000]);J(15,6,'เบิกเงินสด',['1111-00',26000],[B,0,26000]);
 for(const k in A){const[t,o]=A[k];G.push([k,null,t,null,null,null,o],...Q[k]);const c=Audit.r2(Q[k].reduce((s,e)=>s+(e[4]||0)-(e[5]||0),o));W.push([k,t,c>0?c:null,c<0?-c:null])}
 return[{name:'กระดาษทำการ',rows:W},{name:'GL',rows:G}]}

async function render(id){currentPage='audit';location.hash='audit';
 if(!companies.length){pageContent.innerHTML='<div class="v2 v2-more"><div class="v2-company-head"><h1>ตรวจงบ</h1></div><section class="v2-card" style="padding:14px 16px">ยังไม่มีรายชื่อบริษัทในระบบ</section></div>';return}
 if(!pageContent.contains(host))pageContent.replaceChildren(host);const u=String(currentUser?.id||'local');
 if(uid0!==u){uid0=u;idb?.close();co='';R=D=null;$('view').innerHTML='';idb=await openDb('acc-audit-'+u)}
 const want=id?String(id):companies.some(c=>String(c.company_id)===co)?co:String(Object.keys(briefs()).find(k=>companies.some(c=>String(c.company_id)===k))||companies[0].company_id);
 await load(want,want===co?ym:'')}
window.AccAudit={render,brief:id=>{const b=briefs()[String(id)];return b?{...b,label:yLabel(b.ym)}:null}};
})();
