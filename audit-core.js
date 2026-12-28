// ตรวจงบ: อ่านกระดาษทำการ + แยกประเภท (Express) แล้วตรวจทีละบัญชี ไม่ยุ่งกับหน้าจอ
(function(root){
"use strict";
const MS=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const r2=v=>Math.round((v+Number.EPSILON)*100)/100;
const tx=v=>v==null?'':String(v).replace(/\s+/g,' ').trim();
const num=v=>typeof v==='number'?v:(s=>{if(!/\d/.test(s))return 0;const n=parseFloat(s.replace(/[(),\s]/g,''));return isNaN(n)?0:/^\(/.test(s)?-n:n})(tx(v));
const fmt=v=>(v<0?'(':'')+Math.abs(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})+(v<0?')':'');
const CODE=/^\d{3,6}([-.]\d{1,4})*$/;
// วันที่: เลขซีเรียลของ Excel (ปี พ.ศ. หรือ ค.ศ.) หรือข้อความ ว/ด/ป คืน {y ค.ศ., m 1-12, d, k เรียงลำดับ}
function day(v){let y,m,d;
 if(typeof v==='number'&&v>20000&&v<300000){const t=new Date(Date.UTC(1899,11,30)+Math.floor(v)*864e5);y=t.getUTCFullYear();m=t.getUTCMonth()+1;d=t.getUTCDate()}
 else{const q=tx(v).match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);if(!q)return null;d=+q[1];m=+q[2];y=+q[3];if(y<100)y+=y>=40?2500:2000}
 if(y>2400)y-=543;return m>=1&&m<=12&&d>=1&&d<=31?{y,m,d,k:y*10000+m*100+d}:null}
const thD=t=>`${t.d} ${MS[t.m-1]} ${t.y+543}`;

/* ---------- อ่านตาราง: แต่ละแผ่นเป็นอาร์เรย์ของแถว ---------- */
const at=(r,re)=>r.findIndex(c=>re.test(tx(c)));
const DR=/^เดบิ[ตท]/,CR=/^เครดิต/,NO=/^(เลขที่|รหัส)บัญชี$/;
function kind(g){for(let i=0;i<Math.min(g.length,20);i++){const r=g[i]||[],j=r.map(tx).join('|');
  if(at(r,/บัญชี\s*จ่ายล่วงหน้า/)>=0&&at(r,/คงเหลือสิ้นปี/)>=0)return['pp',i];
  if(at(r,DR)>=0&&at(r,CR)>=0&&/วันที่/.test(j)&&/ใบสำคัญ|เลขที่เอกสาร/.test(j))return['gl',i];
  if(at(r,NO)>=0&&/งบทดลอง/.test(j)&&/กำไรขาดทุน|งบดุล|ฐานะการเงิน/.test(j))return['wp',i];
  if(at(r,NO)>=0&&/ยอดยกมา/.test(j)&&/คงเหลือ/.test(j))return['tb',i]}return[null,0]}
function readGL(g,h){const H=g[h],cD=at(H,/^วันที่/),cB=at(H,/^สมุด/),cV=at(H,/ใบสำคัญ|เลขที่เอกสาร/),cT=at(H,/คำอธิบาย|รายการ/),dr=at(H,DR),cr=at(H,CR),bal=at(H,/คงเหลือ/);
 const A=new Map();let cur=null;
 for(const r of g.slice(h+1)){if(!r)continue;const a=tx(r[cD]),t=day(r[cD]);
  if(CODE.test(a)&&!t&&typeof r[cD]!=='number'){if(!A.has(a))A.set(a,{no:a,name:tx(r.slice(cD+1,dr).find(x=>/[ก-๙A-Za-z]/.test(tx(x)))),open:bal>=0?num(r[bal]):0,rows:[]});cur=A.get(a);continue}
  if(t&&cur)cur.rows.push({t,book:cB>=0?tx(r[cB]):'',doc:cV>=0?tx(r[cV]):'',text:cT>=0?tx(r[cT]):'',dr:num(r[dr]),cr:num(r[cr])})}
 // ท้ายรายงาน: "รวมทั้งสิ้น 2747 รายการ 103 บัญชี เดบิต เครดิต"
 const fr=g.slice(h+1).find(r=>r&&tx(r[cD]).startsWith('รวมทั้งสิ้น'));if(fr){const n=fr.filter(x=>typeof x==='number'||/^[\d,.]+$/.test(tx(x))).map(num);if(n.length>=4)A.foot={n:n[0],acc:n[1],dr:n[n.length-2],cr:n[n.length-1]}}
 for(const a of A.values())a.close=r2(a.rows.reduce((s,e)=>s+e.dr-e.cr,a.open));return A}
function readSum(g,h,k){const H=g[h],n=at(H,NO),nm=at(H,/^ชื่อบัญชี/);const c=k==='wp'?at(H,/งบทดลอง/):at(H,/คงเหลือ/);const A=new Map();
 for(const r of g.slice(h+1)){const a=tx(r&&r[n]);if(CODE.test(a))A.set(a,{no:a,name:tx(r[nm]),dr:num(r[c]),cr:num(r[c+1])})}return A}
// เทมเพลตค่าใช้จ่ายจ่ายล่วงหน้า: รวมยอดคงเหลือตามเลขที่บัญชี
function readPP(g,h){const H=g[h],a=at(H,/บัญชี\s*จ่ายล่วงหน้า/),b=at(H,/คงเหลือสิ้นปี/),t=at(H,/^รายการ$/),k=at(H,/^ตรวจข้อมูล/),by=new Map();let bad=0;
 for(const r of g.slice(h+1)){if(!r||tx(r[t])==='รวม')break;if(!tx(r[t])&&!tx(r[a]))continue;if(k>=0&&tx(r[k])!=='ถูกต้อง'){bad++;continue}const no=tx(r[a]);by.set(no,r2((by.get(no)||0)+num(r[b])))}
 let end=null;for(const r of g.slice(0,h)){const i=at(r||[],/^วันสิ้นงวด/);if(i>=0)end=r.slice(i+1).map(day).find(Boolean)||null}return{by,bad,end}}
/** sheets: [{name, rows}] จากทุกไฟล์ */
function load(sheets){const gl=[],sum=[];let P=null;let title='',end=null;
 for(const s of sheets){const[k,h]=kind(s.rows);if(!k)continue;if(k==='pp'){P=readPP(s.rows,h);continue}const top=s.rows.slice(0,h).map(r=>(r||[]).map(tx).join(' ')).join('\n');
  const co=top.match(/((บริษัท|ห้างหุ้นส่วน).+?(จำกัด(\s*\(มหาชน\))?|นิติบุคคล|$))/m);if(co&&!title)title=co[1].trim();
  if(k==='wp'){const d=top.match(/ณ วันที่\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/);if(d)end=day(d[1])}
  if(k==='gl'){const A=readGL(s.rows,h);if(A.size)gl.push({name:s.name,A})}else{const A=readSum(s.rows,h,k);if(A.size)sum.push({name:s.name,k,A})}}
 gl.sort((a,b)=>b.A.size-a.A.size);sum.sort((a,b)=>(a.k==='wp'?0:1)-(b.k==='wp'?0:1));
 const G=gl[0]||null;if(G){const last=[...G.A.values()].flatMap(a=>a.rows).reduce((m,e)=>e.t.k>m.k?e.t:m,{k:0});if(!end&&last.k)end={...last,d:new Date(Date.UTC(last.y,last.m,0)).getUTCDate()}}
 return{title,end,G,subs:gl.slice(1),W:sum[0]||null,P}}

/* ---------- กฎตรวจ ---------- */
const GROUPS=['สินทรัพย์','หนี้สิน','ส่วนของผู้ถือหุ้น','รายได้','ค่าใช้จ่าย'];
const RANK={bad:0,ask:1,miss:2,note:3,ok:4};
const LIM=20000; // รายการวัสดุตั้งแต่เท่านี้ให้ดูว่าเป็นสินทรัพย์ไหม
/** vat: ผล VatCore.calc 12 เดือน (sales,out,inn,ns,np) หรือ null */
/** เรื่องที่อยู่ในสองคำถามหลัก: c = บันทึกครบไหม, r = กระทบยอดครบไหม, '' = เรื่องอื่น */
function groupOf(by,g){if(/^ครบ 12 เดือน$|^ปรับอัตราแลกเปลี่ยน$/.test(by))return'c';if(by==='ยอดยกมาต้นปี')return g===3?'r':'';
 return/^(แยกประเภท|Statement|ตารางจ่ายล่วงหน้า|แผ่นรายละเอียด|รายงานภาษีขาย|รายงานภาษีซื้อ|แบบที่ยื่น|ทะเบียนสินทรัพย์|รายงานตรวจนับ|งบปีก่อน|ควรเป็นศูนย์)$|^ค่าเสื่อมปีนี้|^ยอดตั้งเดือน/.test(by)?'r':''}
/** ความครบถ้วนของสมุดบัญชีทั้งเล่ม */
function books(G){const L=[];if(!G)return L;const E=[...G.A.values()].flatMap(a=>a.rows),f=G.A.foot,dr=r2(E.reduce((s,e)=>s+e.dr,0)),cr=r2(E.reduce((s,e)=>s+e.cr,0));
 if(f){const ok=f.n===E.length&&f.dr===dr&&f.cr===cr;L.push({k:'read',s:ok?'ok':'bad',t:'อ่านแยกประเภทครบทั้งไฟล์',msg:ok?`${E.length.toLocaleString('en-US')} รายการ ยอดตรงท้ายรายงาน`:`อ่านได้ ${E.length} รายการ แต่ท้ายรายงานมี ${f.n} รายการ`})}
 const bal=new Map(),ser=new Map(),odd=[];for(const e of E)if(e.doc)bal.set(e.doc,(bal.get(e.doc)||0)+e.dr-e.cr);
 const un=[...bal].filter(([,v])=>Math.abs(v)>=.005);L.push({k:'bal',s:un.length?'bad':'ok',t:'ใบสำคัญทุกใบเดบิตเท่ากับเครดิต',msg:un.length?un.slice(0,30).map(([d,v])=>`${d} ต่าง ${fmt(r2(v))}`).join(', '):`${bal.size.toLocaleString('en-US')} ใบ`});
 for(const d of bal.keys()){const m=d.match(/^([A-Za-zก-ฮ]+)(\d{4})(\d{3,5})$/);if(m){const q=ser.get(m[1]+m[2])||{w:m[3].length,has:new Set()};q.has.add(+m[3]);ser.set(m[1]+m[2],q)}else odd.push(d)}
 const gap=[],typo=[];for(const[k,q]of[...ser].sort((a,b)=>a[0]<b[0]?-1:1)){const max=Math.max(...q.has);for(let i=1;i<=max;i++)if(!q.has.has(i)){const near=odd.find(d=>d.startsWith(k)&&+d.slice(k.length)===i);if(near)typo.push(`${near} น่าจะเป็น ${k+String(i).padStart(q.w,'0')}`);else gap.push(k+String(i).padStart(q.w,'0'))}}
 if(ser.size)L.push({k:'gap',s:gap.length?'ask':'ok',t:'เลขที่ใบสำคัญไม่ขาดช่วง',msg:gap.length?`ขาด ${gap.length} เลข ตรวจว่ายกเลิกหรือยังไม่ได้บันทึก`:`${ser.size} ชุดเลขที่ต่อเนื่อง`,list:gap});
 if(typo.length)L.push({k:'typo',s:'ask',t:'รูปแบบเลขที่ใบสำคัญ',msg:'เลขที่พิมพ์ไม่ครบหลัก',list:typo});return L}
function check(D,stm={},vat=null,small=0,main=false){ // small: เรื่องรอพิจารณาที่ยอดไม่เกินนี้ลดเป็นข้อสังเกต // stm: {เลขที่บัญชี: ยอดตาม Statement วันสิ้นปี}
 const{G,W,subs,end,P}=D,gl=G?G.A:new Map(),wp=W?W.A:new Map();
 const mi=t=>(t.y-end.y)*12+t.m-end.m+11,mon=[...Array(12)].map((_,i)=>MS[(end.m+i)%12]);
 const byDoc=new Map();for(const a of gl.values())for(const e of a.rows)if(e.doc)(byDoc.get(e.doc)||byDoc.set(e.doc,[]).get(e.doc)).push({...e,a});
 const isWht=a=>/หัก ณ ที่จ่าย/.test(a.name)&&/^2/.test(a.no),isCash=a=>/^11/.test(a.no)&&/เงินสด|เงินฝาก|ธนาคาร|\d{3}-\d-\d{4,}/.test(a.name)&&!/ลูกหนี้/.test(a.name);
 const total=(re,g)=>[...gl.values()].filter(a=>re.test(a.name)&&a.no[0]===g).reduce((s,a)=>s+a.close,0);
 const rev=-[...gl.values()].filter(a=>a.no[0]==='4').reduce((s,a)=>s+a.close,0),cap=-[...gl.values()].filter(a=>a.no[0]==='3'&&/ทุน/.test(a.name)).reduce((s,a)=>s+a.close,0);
 const entTop=[...gl.values()].filter(a=>a.no[0]==='5'&&/รับรอง/.test(a.name)).reduce((m,a)=>!m||a.close>m.close?a:m,null);
 const ent=total(/รับรอง/,'5'),entMax=Math.min(Math.max(rev,cap)*0.003,1e7);
 const revA=[...gl.values()].filter(a=>a.no[0]==='4'&&/ขาย|บริการ/.test(a.name)),mainRev=revA.reduce((m,a)=>!m||a.close<m.close?a:m,null);
 // เทียบรายเดือน: เฉพาะเดือนที่มีรายงาน
 const cmpV=(add,label,A,k,nk,what,src,sg,skip)=>{const has=vat.map(m=>m[nk]>0),B=vat.map(m=>m[k]);if(!has.some(Boolean)){add('miss',label,'',{need:label+' ทั้งปี'});return}
  const D=A.map((x,i)=>has[i]?r2(x-B[i]):null),bad=D.map((d,i)=>d&&Math.abs(d)>1?i:-1).filter(i=>i>=0),no=mon.filter((_,i)=>!has[i]&&Math.abs(A[i])>0),t=r2(D.reduce((x,d)=>x+(d||0),0)),x={amt:t||null,cmp:{a:A,b:B.map((v,i)=>has[i]?v:null),la:what,lb:label}};
  const nd=no.length?{need:label+' เดือน '+no.join(' ')}:{};
  if(bad.length){ // จับคู่ด้วยยอดเงินในเดือนที่ต่าง เหลือเฉพาะใบที่ไม่มีคู่
   const side=nk==='ns'?'s':'p',f=k==='sales'?'base':'vat',ym=t=>t.y+'-'+String(t.m).padStart(2,'0'),un=[];
   for(const i of bad){const P=vat[i].p,gl1=src.flatMap(a=>a.rows).filter(e=>ym(e.t)===P&&!(skip&&closing(e.doc))),rp=(vat.rows||[]).filter(e=>e.type===side&&e.per===P&&e[f]);const left=[...rp];
    for(const e of gl1){const v=r2(sg*(e.dr-e.cr)),j=left.findIndex(q=>Math.abs(q[f]-v)<.02);if(j>=0)left.splice(j,1);else un.push({...e,text:'มีในบัญชี ไม่มีในรายงาน: '+e.text})}
    for(const q of left){const[y,m,d]=(q.date||P+'-01').split('-').map(Number),neg=(sg<0)!==(q[f]<0);un.push({t:{y,m,d,k:y*10000+m*100+d},doc:q.doc,text:'มีในรายงาน ไม่มีในบัญชี: '+q.party,dr:neg?0:Math.abs(q[f]),cr:neg?Math.abs(q[f]):0})}}
   x.rows=un;Object.assign(x,nd)}
  if(bad.length)add('ask',label,`ไม่ตรงเดือน ${bad.map(i=>mon[i]).join(' ')} ${what}ต่างจากรายงานรวม ${fmt(t)}${no.length?' และยังขาดรายงานเดือน '+no.join(' '):''}`,x);else add(no.length?'miss':'ok',label,no.length?`ตรงทุกเดือนที่มีรายงาน ยังขาดรายงานเดือน ${no.join(' ')}`:'',{...x,...nd})};
 // ใบสำคัญที่โอนปิดภาษีสิ้นเดือน ไม่นับเป็นภาษีของเดือน
 const closing=d=>{const L=byDoc.get(d)||[];return L.some(x=>/สรรพากร|ภาษีมูลค่าเพิ่ม/.test(x.a.name))||L.some(x=>/^ภาษีซื้อ$/.test(x.a.name))&&L.some(x=>/^ภาษีขาย$/.test(x.a.name))};
 const perM=(L,sg,skip)=>{const v=Array(12).fill(0);for(const a of L)for(const e of a.rows){const i=mi(e.t);if(i>=0&&i<12&&!(skip&&closing(e.doc)))v[i]=r2(v[i]+sg*(e.dr-e.cr))}return v};
 const out=[];
 for(const no of [...new Set([...wp.keys(),...gl.keys()])].sort()){
  const w=wp.get(no),a=gl.get(no),name=(w||a).name,book=w?r2(w.dr-w.cr):a.close,g=+no[0],F=[];
  const add=(s,by,msg,x={})=>F.push({s:s==='ask'&&x.amt!=null&&Math.abs(x.amt)<=small?'note':s,by,msg,...x});
  // 1) กระดาษทำการต้องเท่ากับแยกประเภท
  if(W&&G){if(!a)add('bad','แยกประเภท','ไม่มีบัญชีนี้ในแยกประเภท');else if(!w){if(a.close)add('bad','แยกประเภท','มียอดในแยกประเภทแต่ไม่อยู่ในกระดาษทำการ',{ev:a.close})}else{const d=r2(book-a.close);add(d?'bad':'ok','แยกประเภท',d?`ต่างจากแยกประเภท ${fmt(d)}`:'',{ev:a.close})}}
  for(const s of subs){const b=s.A.get(no);if(b&&a&&b.close!==a.close){const fx=r2(a.rows.filter(e=>(byDoc.get(e.doc)||[]).some(x=>/อัตราแลกเปลี่ยน/.test(x.a.name))&&mi(e.t)===11).reduce((q,e)=>q+e.dr-e.cr,0));if(fx&&fx===r2(a.close-b.close))add('ok','แผ่นรายละเอียด','');else add('ask','แผ่นรายละเอียด',`แผ่น "${s.name}" ยอด ${fmt(Math.abs(b.close))} ต่างจากแยกประเภท ${fmt(Math.abs(r2(b.close-a.close)))} อาจพิมพ์ก่อนปรับปรุง`,{amt:b.close-a.close})}}
  if(a){const R=a.rows,m=Array(12).fill(0),cnt=Array(12).fill(0);for(const e of R){const i=mi(e.t);if(i>=0&&i<12){m[i]=r2(m[i]+e.dr-e.cr);cnt[i]++}}
   const days=[];{let b=a.open;R.map((e,i)=>[e,i]).sort((x,y)=>x[0].t.k-y[0].t.k||x[1]-y[1]).forEach(([e])=>{b=r2(b+e.dr-e.cr);const z=days[days.length-1];if(z&&z.t.k===e.t.k)z.b=b;else days.push({t:e.t,b})})}
   const decCr=r2(R.filter(e=>mi(e.t)===11).reduce((s,e)=>s+e.cr,0));
   // 2) ธนาคาร: ยอดสิ้นปีต้องตรง Statement (ไม่ดูยอดระหว่างปี)
   if(isCash(a)&&!/เงินสด/.test(name)&&(book||no in stm)){if(no in stm){const d=r2(book-stm[no]);add(d?'bad':'ok','Statement',d?`Statement ${fmt(stm[no])} ต่างจากกระดาษทำการ ${fmt(d)}`:'',{stm:true})}else add('miss','Statement','',{need:'Statement ธนาคาร ณ วันสิ้นปี',stm:true})}
   // 3) บัญชีที่ต้องล้าง
   if(/บัญชีพัก|รอตรวจสอบ|ทดรองจ่าย/.test(name)&&g<=2)add(book?'ask':'ok','ควรเป็นศูนย์',book?`คงค้าง ${fmt(Math.abs(book))} ควรเคลียร์หรือระบุเจ้าของรายการ`:'',{amt:book});
   if(/^ภาษี(ซื้อ|ขาย)$/.test(name))add(book?'bad':'ok','ควรเป็นศูนย์',book?`ยังไม่โอนปิด ${fmt(Math.abs(book))}`:'');
   if(/ยังไม่ถึงกำหนด/.test(name)&&book){const old=R.filter(e=>e.dr&&mi(e.t)<=5),s=r2(old.reduce((x,e)=>x+e.dr,0)+Math.max(a.open,0)-R.reduce((x,e)=>x+e.cr,0));if(s>0)add('ask','อายุรายการ',`มียอดตั้งไว้เกิน 6 เดือนประมาณ ${fmt(s)} ตรวจว่ายังได้ใบกำกับหรือไม่`,{rows:old,amt:s});else add('ok','อายุรายการ','')}
   if(g===1&&/จ่ายล่วงหน้า/.test(name)&&!/ภาษี|เงินเดือน/.test(name)&&(book||P&&P.by.has(no))){if(!P||!P.by.has(no))add('miss','ตารางจ่ายล่วงหน้า',P?'ไม่มีเลขที่บัญชีนี้ในตารางจ่ายล่วงหน้า':'',{need:'ตารางค่าใช้จ่ายจ่ายล่วงหน้า'});else{const v=P.by.get(no),d=r2(book-v);add(d?'bad':'ok','ตารางจ่ายล่วงหน้า',d?`ควรเหลือ ${fmt(v)} ต่างจากกระดาษทำการ ${fmt(d)} ${d>0?'ยังตัดจ่ายไม่ครบ':'ตัดจ่ายเกินหรือบันทึกขาด'}`:'')}}
   // 4) สินค้า สินทรัพย์ถาวร ค่าเสื่อม
   if(g===1&&/สินค้า|งานระหว่างทำ|วัตถุดิบ/.test(name)&&book)add('miss','รายงานตรวจนับ','',{need:'รายงานสินค้าคงเหลือ/งานระหว่างทำ'});
   if(/ค่าเสื่อมราคาสะสม/.test(name)){const suf=no.split('-')[1],key=s=>s.replace(/ค่าเสื่อมราคา(สะสม)?|[-\s]/g,'');const e=[...gl.values()].find(b=>b.no[0]==='5'&&/ค่าเสื่อม/.test(b.name)&&key(b.name)===key(name))||[...gl.values()].find(b=>b.no[0]==='5'&&/ค่าเสื่อม/.test(b.name)&&b.no.split('-')[1]===suf);
    if(e){const ev=r2(a.open-e.close),d=r2(a.close-ev);add(d?'ask':'ok','ค่าเสื่อมปีนี้ '+e.no,d?`ยอดเพิ่มไม่เท่าค่าเสื่อมในค่าใช้จ่าย ต่าง ${fmt(d)}`:'',{amt:d})}else add('ask','ค่าเสื่อมปีนี้','ไม่พบบัญชีค่าเสื่อมราคาที่คู่กัน')}
   else if(g===1&&[...gl.values()].some(b=>/ค่าเสื่อมราคาสะสม/.test(b.name)&&b.name.replace(/ค่าเสื่อมราคาสะสม|[-\s]/g,'')===name.replace(/[-\s]/g,''))&&book){add('miss','ทะเบียนสินทรัพย์','',{need:'ทะเบียนสินทรัพย์'});const o=R.filter(e=>e.cr);if(o.length)add('ask','รายการลดระหว่างปี',`มีรายการลด ${fmt(o.reduce((s,e)=>s+e.cr,0))} ตรวจว่าขาย ตัดจำหน่าย หรือแก้รายการ`,{rows:o,amt:o.reduce((s,e)=>s+e.cr,0)})}
   // 5) หนี้สินค้าง
   if(g===2&&(isWht(a)||/ประกันสังคม/.test(name))){const ev=-decCr,d=r2(a.close-ev);if(book||decCr)add(d?'ask':'ok','ยอดตั้งเดือน '+mon[11],d?`คงค้าง ${fmt(Math.abs(a.close))} แต่ตั้งเดือน ${mon[11]} ${fmt(decCr)} อาจมีเดือนก่อนค้างนำส่งหรือนำส่งเกิน`:'',{amt:d});if(book)add('miss','แบบที่ยื่น','',{need:/สังคม/.test(name)?'สปส.1-10':(name.match(/ภ\.?ง\.?ด\.?\s*\d+/)||['แบบภาษีหัก ณ ที่จ่าย'])[0]+' ทั้งปี'})}
   else if(g===2&&/ค้างจ่าย/.test(name)&&book){const paid=R.reduce((s,e)=>s+e.dr,0),left=r2(-a.open-paid);if(left>0)add('ask','ยอดยกมาต้นปี',`ยอดยกมายังไม่ได้จ่าย ${fmt(left)}`,{amt:left});
    const big=/เงินเดือน/.test(name)?[]:R.filter(e=>e.cr>=100000);if(big.length)add('ask','เอกสารประกอบ',`ตั้งรายการละ 100,000 ขึ้นไป ${big.length} รายการ รวม ${fmt(big.reduce((s,e)=>s+e.cr,0))} ดูใบแจ้งหนี้`,{rows:big,amt:big.reduce((s,e)=>s+e.cr,0)});else if(left<=0)add('ok','ยอดยกมาต้นปี','')}
   // 6) กรรมการ
   if(/กรรมการ/.test(name)&&g<=2){if(book)add('miss','สัญญาเงินกู้','',{need:'สัญญาเงินกู้ยืมกรรมการ'});const hi=days.reduce((x,y)=>y.b>x.b?y:x,{b:a.open,t:null});if(g===1&&hi.b>0)add('ask','ดอกเบี้ยรับ',`ระหว่างปีมียอดให้กู้สูงสุด ${fmt(hi.b)}${hi.t?' เมื่อ '+thD(hi.t):''} พิจารณาดอกเบี้ยรับ`,{amt:hi.b})}
   // 7) เงินตราต่างประเทศ
   if(g<=2&&/ต่างประเทศ|USD|EUR|JPY|CNY/i.test(name)&&book){const fx=R.some(e=>mi(e.t)===11&&(byDoc.get(e.doc)||[]).some(x=>/อัตราแลกเปลี่ยน/.test(x.a.name)));add(fx?'ok':'ask','ปรับอัตราแลกเปลี่ยน',fx?'':'ไม่พบรายการปรับอัตราแลกเปลี่ยนในเดือนสิ้นปี',{amt:book})}
   // 8) ทุน กำไรสะสม
   if(g===3)add(R.length?'ask':'ok','ยอดยกมาต้นปี',R.length?`มีการเคลื่อนไหวระหว่างปี ${R.length} รายการ`:'',{rows:R.length?R:null});
   if(g===3&&book)add('miss','งบปีก่อน','',{need:'งบการเงินปีก่อนและหนังสือรับรอง'});
   // 9) รายได้ และยอดผิดฝั่ง
   if(g===4&&/ขาย|บริการ/.test(name)&&!/ส่วนลด|รับคืน/.test(name)){if(!vat)add('miss','รายงานภาษีขาย','',{need:'รายงานภาษีขาย ทั้งปี'});else if(a===mainRev)cmpV(add,'รายงานภาษีขาย',perM(revA,-1),'sales','ns','รายได้ในบัญชี',revA,-1,false)}
   if(vat&&/^ภาษีขาย$/.test(name))cmpV(add,'รายงานภาษีขาย',perM([a],-1,true),'out','ns','ภาษีขายในบัญชี',[a],-1,true);
   if(vat&&/^ภาษีซื้อ$/.test(name))cmpV(add,'รายงานภาษีซื้อ',perM([a],1,true),'inn','np','ภาษีซื้อในบัญชี',[a],1,true);
   const contra=/สะสม|ส่วนลด|รับคืน|ส่งคืน|อัตราแลกเปลี่ยน|ส่วนขาด/.test(name);
   if(book&&!contra&&((g===1||g===5)&&book<0||(g===2||g===4)&&book>0))add('bad','ฝั่งของยอด',`ยอดอยู่ฝั่ง${book>0?'เดบิต':'เครดิต'} ผิดจากปกติ`);
   if(g===4&&/ส่วนลดจ่าย|รับคืน/.test(name)&&book<0)add('ask','ฝั่งของยอด','ส่วนลดจ่ายควรอยู่ฝั่งเดบิต ตรวจว่าใช้บัญชีถูกหรือไม่',{rows:R,amt:book});
   // 10) ค่าใช้จ่ายประจำ
   if(g===5&&/ค่าเช่า|^เงินเดือน|ประกันสังคม|ค่าไฟ|ค่าน้ำประปา|ค่าโทรศัพท์|อินเทอร์เน็ต|บริการส่วนกลาง|บริการ(ทาง)?บัญชี|ทำบัญชี|ค่าเสื่อมราคา/.test(name)){
    const miss=mon.filter((_,i)=>!cnt[i]),v=m.filter(x=>x>0).sort((x,y)=>x-y),md=v[v.length>>1]||0,odd=m.map((x,i)=>v.length>=6&&x>md*2.5?i:-1).filter(i=>i>=0);
    if(miss.length)add(cnt[11]?'ask':'bad','ครบ 12 เดือน',`ไม่มีรายการเดือน ${miss.join(' ')}`,{m,est:md*miss.length});else add('ok','ครบ 12 เดือน','',{m});
    if(odd.length)add('ask','ยอดรายเดือน',`เดือน ${odd.map(i=>mon[i]).join(' ')} สูงกว่าเดือนทั่วไปเกิน 2.5 เท่า`,{m,amt:odd.reduce((x,i)=>x+m[i]-md,0)})}
   // 11) ภาษีเงินได้
   if(g===5&&/รับรอง/.test(name)&&book&&a===entTop){const o=r2(ent-entMax);add(o>0?'ask':'ok','เพดานทางภาษี',o>0?`ค่ารับรองทุกบัญชีรวม ${fmt(ent)} เพดาน 0.3% ${fmt(entMax)} อาจต้องบวกกลับ ${fmt(o)}`:'',{amt:o})}
   if(g===5&&/ต้องห้าม|เบี้ยปรับ|เงินเพิ่ม$|ค่าปรับ|ไม่ขอคืน|ขอคืนไม่ได้|ภาษีออกให้/.test(name)&&book)add('ask','รายจ่ายต้องห้าม',`ตรวจว่าต้องบวกกลับในการคำนวณภาษีหรือไม่`,{rows:R,amt:book});
   // 12) หัก ณ ที่จ่าย: ใบสำคัญที่จ่ายเงินแล้ว แต่ไม่มีบัญชีภาษีหักในใบเดียวกัน
   if(g===5&&/ค่าบริการ|ค่าจ้าง|ซ่อม|โฆษณา|ค่าเช่า|ค่าขนส่ง|ตรวจสอบบัญชี|ที่ปรึกษา/.test(name)&&!/นำเข้า/.test(name)){const q=R.filter(e=>{if(e.dr<1000||!e.doc)return false;const L=byDoc.get(e.doc);return L.some(x=>isCash(x.a)&&x.cr)&&!L.some(x=>isWht(x.a))});
    if(q.length)add('ask','หัก ณ ที่จ่าย',`จ่ายแล้วแต่ใบสำคัญไม่มีภาษีหัก ${q.length} รายการ รวม ${fmt(q.reduce((s,e)=>s+e.dr,0))}`,{rows:q,amt:q.reduce((s,e)=>s+e.dr,0)});else add('ok','หัก ณ ที่จ่าย','')}
   // 13) อาจเป็นสินทรัพย์
   if(g===5&&/วัสดุ|เครื่องมือ|อุปกรณ์|เบ็ดเตล็ด/.test(name)&&!/^51|ค่าเสื่อม|วัตถุดิบ/.test(no+name)){const q=R.filter(e=>e.dr>=LIM).sort((x,y)=>y.dr-x.dr);if(q.length)add('ask','รายการใหญ่',`ดูว่าเป็นสินทรัพย์หรือต้นทุน รายการละ ${LIM.toLocaleString()} ขึ้นไป ${q.length} รายการ รวม ${fmt(q.reduce((s,e)=>s+e.dr,0))}`,{rows:q,amt:q.reduce((s,e)=>s+e.dr,0)})}
   // 14) บันทึกซ้ำ: ยอดและคำอธิบายเดียวกัน คนละใบสำคัญ ห่างกันไม่เกิน 20 วัน (เกิน 3 ครั้งถือเป็นรายการประจำ)
   if(!/ค่าเสื่อม/.test(name)&&(g===5||g===1&&/ภาษีซื้อ|เครื่อง|อุปกรณ์/.test(name))){const K=new Map();for(const e of R)if(e.dr>=500&&e.text.length>5){const k=e.dr+'|'+e.text.replace(/\s/g,'');(K.get(k)||K.set(k,[]).get(k)).push(e)}
    const q=[];for(const L of K.values()){if(L.length>3)continue;const s=L.filter((e,i)=>L.some((f,j)=>i!==j&&f.doc!==e.doc&&Math.abs(Date.UTC(f.t.y,f.t.m-1,f.t.d)-Date.UTC(e.t.y,e.t.m-1,e.t.d))<=20*864e5));q.push(...s)}
    if(q.length)add('ask','รายการซ้ำ',`ยอดและคำอธิบายเหมือนกัน ${q.length} รายการ คนละใบสำคัญ`,{rows:q,amt:q.reduce((s,e)=>s+e.dr,0)/2})}
   if(main){const k=F.filter(f=>groupOf(f.by,g));F.splice(0,F.length,...k)}
   if(!w&&!F.some(f=>!['ok','note'].includes(f.s)||f.cmp))continue;
  }else if(!w)continue;
  for(const f of F)f.grp=groupOf(f.by,g);
  F.sort((x,y)=>RANK[x.s]-RANK[y.s]);
  const only=F.length&&F.every(f=>f.by==='แยกประเภท');
  out.push({no,name,g,dr:book>0?book:0,cr:book<0?-book:0,ev:a?a.close:null,book,F,s:F.length?F[0].s:'',amt:Math.max(0,...F.filter(f=>f.s==='bad'||f.s==='ask').map(f=>Math.abs(f.amt??f.est??(f.s==='bad'?book:0)))),light:only&&F[0].s==='ok',inW:!!w})}
 const sg=n=>r2(out.filter(x=>n.includes(x.g)).reduce((s,x)=>s+x.book,0)),profit=r2(-sg([4,5])),equity=r2(-sg([3])+profit);
 const warn=[];if(P){if(P.end&&P.end.k!==end.k)warn.push(`ตารางจ่ายล่วงหน้าเป็นงวด ${thD(P.end)} ไม่ตรงกับกระดาษทำการ`);if(P.bad)warn.push(`ตารางจ่ายล่วงหน้ามี ${P.bad} รายการที่ข้อมูลไม่ครบ`);const un=[...P.by].filter(([k,v])=>v&&!wp.has(k)&&!gl.has(k));if(un.length)warn.push('ตารางจ่ายล่วงหน้ามีเลขที่บัญชีที่ไม่พบในกระดาษทำการ: '+un.map(x=>x[0]).join(', '))}
 return{rows:out,warn,books:books(G),mon,profit,equity,sum:{dr:r2(out.reduce((s,x)=>s+x.dr,0)),cr:r2(out.reduce((s,x)=>s+x.cr,0))}}}
root.Audit={load,check,kind,fmt,thD,day,r2,GROUPS,RANK,MS};
})(typeof window!=='undefined'?window:globalThis);
