/* รายงานผลการตรวจงบ: แปลงผลจาก Audit.quest เป็นเอกสาร A4 ใช้ทั้งแสดงในหน้าและพิมพ์/บันทึกเป็น PDF */
(()=>{'use strict';
const A=window.Audit,{fmt,thD,r2}=A,E=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const MF=['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'],full=t=>`${t.d} ${MF[t.m-1]} ${t.y+543}`;
const ST={ok:'ผ่าน',bad:'ไม่ตรง',ask:'ต้องตรวจเพิ่ม',miss:'รอเอกสาร'};
// ชื่อหัวข้อในรายงาน และสิ่งที่ต้องทำเมื่อไม่ผ่าน
const N={bank:['เงินฝากธนาคาร','ไล่รายการที่ต่างกับ Statement แล้วบันทึกปรับปรุง'],fx:['รายการเงินตราต่างประเทศ','ตรวจสกุลเงินและอัตราแลกเปลี่ยนกับใบแจ้งหนี้ แล้วคำนวณปรับปรุงสิ้นงวดใหม่'],pre:['ค่าใช้จ่ายจ่ายล่วงหน้า','ตรวจระยะเวลาตามเอกสาร แล้วบันทึกตัดจ่ายให้ครบถึงวันสิ้นงวด'],dep:['ทรัพย์สินและค่าเสื่อมราคา','แก้ข้อมูลในทะเบียนทรัพย์สิน คำนวณค่าเสื่อมใหม่ แล้วปรับปรุงบัญชีให้ตรงกัน'],vin:['ภาษีซื้อ','โอนปิดภาษีซื้อที่ยังคงเหลือ'],vout:['ภาษีขาย','โอนปิดภาษีขายที่ยังคงเหลือ'],rev:['รายได้เทียบกับ ภ.พ.30','หาสาเหตุของเดือนที่ต่างกัน เช่น งวดที่รับรู้รายได้ไม่ตรงกับงวดภาษี'],tax:['ลูกหนี้และเจ้าหนี้กรมสรรพากร','กระทบยอดกับ ภ.พ.30 เดือนที่ต่างกัน'],wht:['ภาษีหัก ณ ที่จ่ายและประกันสังคม','ตรวจกับแบบที่ยื่นและใบเสร็จ หากนำส่งขาดให้ยื่นเพิ่มเติม'],sus:['ค่าใช้จ่ายที่อาจต้องหักภาษี ณ ที่จ่าย','ดูเอกสารว่าเป็นค่าบริการหรือค่าสินค้า และต้องหักภาษีหรือไม่'],per:['ค่าใช้จ่ายประจำงวด','หาเอกสารของเดือนที่ขาด หรือตั้งค้างจ่าย'],dup:['รายการที่อาจบันทึกซ้ำ','เทียบเลขที่ใบกำกับภาษีและหลักฐานการจ่ายเงิน'],odd:['ยอดที่ต้องมีหลักฐานประกอบ','ขอรายละเอียดหรือหนังสือยืนยันยอด']};
// เดือนติดกันตั้งแต่ 3 เดือนย่อเป็นช่วง ครบ 12 เดือนเขียนว่าครบ
let MO=[];const rng=t=>{const T=String(t??'').split(' ');const o=[];for(let i=0;i<T.length;){const clean=x=>x.replace(/[^ก-๙.]/g,'');const k=MO.indexOf(clean(T[i]));let j=i;if(k>=0)while(j+1<T.length&&MO.indexOf(clean(T[j+1]))===k+(j+1-i)&&!/[),]$/.test(T[j]))j++;if(j-i>=2){o.push(T[i]+'–'+T[j]);i=j+1}else{o.push(T[i]);i++}}return o.join(' ')};
const need=L=>{const S=new Set(L.map(x=>{const r=rng(x);return MO.length&&r.endsWith(` เดือน ${MO[0]}–${MO[11]}`)?r.replace(/ เดือน [^ ]+$/,' ครบ 12 เดือน'):r}));return[...S]};
/** cols: ชื่อคอลัมน์ ขึ้นต้นด้วย # คือตัวเลขชิดขวา */
const tbl=(cols,rows,max=20)=>rows.length?`<table><thead><tr>${cols.map(c=>`<th${c[0]==='#'?' class="n"':''}>${E(c.replace('#',''))}</th>`).join('')}</tr></thead><tbody>${rows.slice(0,max).map(r=>`<tr>${r.map((v,i)=>`<td${cols[i][0]==='#'?' class="n"':cols[i]==='วันที่'||cols[i]==='แบบ'&&String(v).length<11?' class="d"':''}>${typeof v==='number'?fmt(v):E(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>${rows.length>max?`<p class="s">แสดง ${max} จาก ${rows.length} รายการ ดูทั้งหมดได้ในแท็บ "ตรวจทีละข้อ"</p>`:''}`:'';
const months=(q,mon)=>tbl(['เดือน','#'+q.la,'#'+q.lb,'#ต่าง'],q.cmp.bad.map(i=>[mon[i],q.cmp.a[i],q.cmp.b[i],q.cmp.d[i]]));
const dt=e=>`${thD(e.t)}`;
const X={
 bank:q=>tbl(['บัญชี','#ตามบัญชี','#ตาม Statement','#ต่าง'],q.banks.filter(b=>b.d).map(b=>[b.no+' '+b.name,b.book,b.st,b.d])),
 fx:q=>tbl(['บัญชี','#ก่อนปรับ','#ปรับปรุง','#หลังปรับ','ข้อสังเกต'],q.fx.filter(x=>x.msg).map(x=>[x.no+' '+x.name,x.pre,x.adj,x.close,x.msg]))+q.fx.map(x=>tbl(['วันที่','ผู้ขายหรือผู้ซื้อ','#ยอดบาทที่ลง','#ยอดต่างประเทศ','#เรตที่ใช้','#ตีราคาไว้','#ควรเป็น'],x.wrong.map(i=>[i.t?dt(i):'',i.text.replace(/^(ซื้อเชื่อจาก|ขายเชื่อให้)\s*/,''),i.base,fmt(i.amt)+' '+i.cur,i.im.toFixed(4),i.re,i.fix==null?'ดูใบแจ้งหนี้':fmt(i.fix)+' ('+i.alt+')']))).join('')+tbl(['วันที่','รายการ','#ยอดที่ลง','#คูณตามคำอธิบาย'],q.calc.map(e=>[dt(e),e.text,e.dr,e.v])),
 pre:q=>tbl(['บัญชี','#คงเหลือ','ข้อสังเกต'],q.pre.filter(x=>x.msg).map(x=>[x.no+' '+x.name,x.book,x.msg]))+tbl(['วันที่','รายการที่อาจต้องตั้งเป็นจ่ายล่วงหน้า','#จำนวนเงิน'],q.sus.map(e=>[dt(e),e.text,e.dr])),
 dep:q=>tbl(['หมวด','#ราคาทุน','#ค่าเสื่อมงวดนี้','ข้อสังเกต'],q.dep.filter(x=>x.msg).map(x=>[x.name,x.cost||0,x.got||0,x.msg]))+q.dep.map(x=>x.bad&&x.bad.length?tbl(['ทรัพย์สิน','วันที่เริ่มใช้ในทะเบียน','#ค่าเสื่อมในทะเบียน','#ควรเป็น','#ต่าง'],[...x.bad.map(i=>[i.name,thD(i.t)+(i.yr?` (น่าจะเป็น ${thD(i.real)})`:''),i.dep,i.exp==null?'':i.exp,i.d]),['รวม','',r2(x.bad.reduce((s,i)=>s+i.dep,0)),r2(x.bad.reduce((s,i)=>s+(i.exp||0),0)),r2(x.bad.reduce((s,i)=>s+i.d,0))]],60):'').join(''),
 vin:q=>tbl(['บัญชี','#คงเหลือสิ้นงวด'],q.zero.filter(x=>x.s==='bad').map(x=>[x.no+' '+x.name,x.book])),
 rev:(q,m)=>months(q,m),
 tax:(q,m)=>tbl(['บัญชี','#ยอดยกมา','#คงเหลือสิ้นงวด'],q.tax.map(x=>[x.no+' '+x.name,x.open,x.book]))+months(q,m),
 wht:(q,m)=>tbl(['แบบ','#ค้างหรือ (เกิน)','ข้อสังเกต'],q.wa.filter(x=>x.s==='bad'||x.s==='ask').map(x=>[x.t,x.old,x.msg]))+tbl(['แบบ','#ยอดที่ค้าง','น่าจะมาจากรายการ'],q.wa.flatMap(x=>x.src.map(s=>[x.t,s.amt,s.hit.length?s.hit.map(h=>h.map(e=>`${thD(e.t)} ${e.who} ${fmt(e.cr)}`).join(' และ ')).join(' หรือ '):'หารายการที่ยอดตรงกันไม่ได้ เดือน '+m[s.i]])))+tbl(['แบบ','เดือน','ผู้รับเงิน','#ภาษี','ข้อสังเกต'],q.wa.flatMap(x=>(x.cmpP||[]).flatMap(c=>[...c.P.map(p=>[x.t,m[c.i],p.name,p.tax,'อยู่ในแบบ ไม่พบในบัญชี']),...c.L.map(e=>[x.t,m[c.i],e.who,e.cr,'อยู่ในบัญชี ไม่พบในแบบ'])]))),
 sus:q=>tbl(['วันที่','รายการ','#จำนวนเงิน','#ภาษีโดยประมาณ','แบบ'],q.sus.map(e=>[dt(e),e.text,e.dr,e.tax,'ภ.ง.ด.'+e.f])),
 per:(q,m)=>tbl(['บัญชี','เดือนที่ไม่มีรายการ'],q.per.filter(x=>x.miss.length).map(x=>[x.no+' '+x.name,rng(x.miss.map(i=>m[i]).join(' '))])),
 dup:q=>q.dup.length?tbl(['ชุด','วันที่','เอกสาร','รายการ','#ยอดรวมทั้งใบ'],q.dup.flatMap((d,k)=>d.L.map((e,i)=>[i?'':String(k+1),dt(e),e.doc,e.text,e.dr])),40):'',
 odd:q=>tbl(['บัญชี','#จำนวนเงิน','ข้อสังเกต'],q.odd.map(x=>[x.no+' '+x.name,x.amt,x.msg]))};
X.vout=X.vin;
const CSS=`.rp{max-width:210mm;margin:0 auto;background:#fff;color:#1b1d21;padding:18mm 16mm;font-size:14px;line-height:1.6;color-scheme:light}
.rp h1{font-size:21px;font-weight:600;margin:0;line-height:1.4;color:#1b1d21}.rp h2{font-size:16px;font-weight:600;margin:28px 0 10px;color:#1b1d21;break-after:avoid}.rp h3{font-size:14.5px;font-weight:600;margin:20px 0 4px;color:#1b1d21;break-after:avoid}.rp p{margin:0 0 6px;color:#1b1d21}.rp .s{color:#555b64;font-size:12.5px;margin-top:4px}
.rp .hd{text-align:center;padding-bottom:16px;border-bottom:1.5px solid #1b1d21;margin-bottom:14px}.rp .hd p{margin:2px 0 0}
.rp table{width:100%;border-collapse:collapse;margin:8px 0 6px;font-size:12.5px;line-height:1.5}.rp th,.rp td{border:0;border-bottom:1px solid #d5d8dd;padding:6px 8px;text-align:left;vertical-align:top;color:#1b1d21;background:none;position:static}.rp th{font-weight:600;border-bottom:1px solid #1b1d21;background:#fff}.rp .n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}.rp td{overflow-wrap:break-word}.rp .d{white-space:nowrap}.rp tr{break-inside:avoid}.rp thead{display:table-header-group}
.rp .bad{color:#a8221c;font-weight:600}.rp .ask{color:#8a5200;font-weight:600}.rp .miss{color:#3d4650;font-weight:600}.rp .ok{color:#1c6b45}.rp .r td:first-child,.rp .r th:first-child{width:34px}.rp .r td:last-child,.rp .r th:last-child{width:104px}.rp ol{margin:4px 0 0;padding-left:22px}
.rp .sg{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:52px;text-align:center;break-inside:avoid}.rp .sg i{display:block;border-bottom:1px dotted #1b1d21;height:26px;margin:0 18px 6px}
.rp .w{overflow-x:auto}@media(max-width:700px){.rp{padding:22px 16px}.rp .w table{min-width:560px}}`;
/** o={Q,mon,title,end,at:Date,files:[ข้อความ],needs:[ข้อความ],notes:[[บัญชี,หมายเหตุ]],demo} */
function html(o){MO=o.mon;const Q=o.Q.filter(q=>q.s!=='none'),none=o.Q.filter(q=>q.s==='none'),by=s=>Q.filter(q=>q.s===s),n=s=>by(s).length,now={d:o.at.getDate(),m:o.at.getMonth()+1,y:o.at.getFullYear()};
 const wrap=h=>h.replace(/<table/g,'<div class="w"><table').replace(/<\/table>/g,'</table></div>'),b=by('bad'),a=by('ask');let sec=1;
 const part=(t,L)=>{if(!L.length)return'';sec++;const s=sec;return`<h2>${s}. ${t}</h2>`+L.map((q,i)=>`<h3>${s}.${i+1} ${N[q.id][0]}</h3><p>${E(rng(q.a))}</p>${wrap(X[q.id]?X[q.id](q,o.mon):'')}<p><b>สิ่งที่ต้องทำ</b> ${N[q.id][1]}</p>`).join('')};
 return`<article class="rp"><div class="hd"><h1>${E(o.title||'')}</h1><p style="font-size:17px;font-weight:600">รายงานผลการตรวจงบการเงิน</p><p>สำหรับรอบบัญชีสิ้นสุดวันที่ ${full(o.end)}</p>${o.demo?'<p class="bad">ตัวอย่างจากข้อมูลสมมติ</p>':''}</div>
<p>วันที่ตรวจ ${full(now)}</p><p>เอกสารที่ใช้ตรวจ ${E(o.files.join(' / '))}</p>
<h2>1. สรุปผลการตรวจ</h2><p>ตรวจ ${Q.length} เรื่อง ผ่าน ${n('ok')} ไม่ตรง ${n('bad')} ต้องตรวจเพิ่ม ${n('ask')} รอเอกสาร ${n('miss')}</p>
${wrap(`<table class="r"><thead><tr><th>ที่</th><th>เรื่อง</th><th>ผลที่พบ</th><th>สถานะ</th></tr></thead><tbody>${Q.map((q,i)=>`<tr><td>${i+1}</td><td>${N[q.id][0]}</td><td>${E(rng(q.a))}</td><td class="${q.s}">${ST[q.s]}</td></tr>`).join('')}</tbody></table>`)}
${none.length?`<p class="s">ไม่ได้ตรวจเพราะไม่มีบัญชีหรือรายการ: ${none.map(q=>N[q.id][0]).join(', ')}</p>`:''}
${part('เรื่องที่ไม่ตรง ต้องแก้ไขหรือหาสาเหตุ',b)}${part('เรื่องที่ต้องตรวจเพิ่ม',a)}
${o.needs.length?`<h2>${++sec}. เอกสารที่ยังขาด</h2><ol>${need(o.needs).map(x=>`<li>${E(x)}</li>`).join('')}</ol>`:''}
${o.notes.length?`<h2>${++sec}. หมายเหตุของผู้ตรวจ</h2>${wrap(tbl(['บัญชี','หมายเหตุ'],o.notes,200))}`:''}
<p class="s" style="margin-top:22px">รายงานนี้จัดทำจากข้อมูลในกระดาษทำการ แยกประเภท และเอกสารที่ระบุไว้ข้างต้น รายการที่ต้องตรวจเพิ่มเป็นข้อสังเกต ต้องยืนยันกับเอกสารต้นฉบับก่อนปรับปรุงบัญชี ไม่ใช่รายงานของผู้สอบบัญชี</p>
<div class="sg"><div><i></i>ผู้จัดทำ<br>วันที่ ............................</div><div><i></i>ผู้ตรวจทาน<br>วันที่ ............................</div></div></article>`}
/** พิมพ์ผ่านกรอบแยก หน้าแอปจึงไม่ติดไปด้วย ในหน้าต่างพิมพ์เลือก "บันทึกเป็น PDF" ได้ */
function print(h,name){const f=document.createElement('iframe');f.setAttribute('aria-hidden','true');f.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0';document.body.append(f);const d=f.contentDocument,font='<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600&display=swap">';
 d.open();d.write(`<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>${E(name)}</title>${font}<style>@page{size:A4;margin:16mm 15mm 18mm;@bottom-right{content:"หน้า " counter(page) " / " counter(pages);font-size:9pt;color:#555b64}}body{margin:0;font-family:"IBM Plex Sans Thai","Sarabun","Leelawadee UI","Noto Sans Thai",sans-serif}${CSS}.rp{max-width:none;padding:0}.rp .w{overflow:visible}</style></head><body>${h}</body></html>`);d.close();
 const old=document.title,end=()=>{document.title=old;setTimeout(()=>f.remove(),500)};const go=()=>{document.title=name;f.contentWindow.onafterprint=end;f.contentWindow.focus();f.contentWindow.print();setTimeout(()=>{document.title=old},1500)};
 Promise.race([d.fonts?d.fonts.ready:0,new Promise(r=>setTimeout(r,2500))]).then(()=>setTimeout(go,250))}
window.AuditReport={html,print,CSS};
})();
